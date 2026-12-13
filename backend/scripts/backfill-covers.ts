import fs from 'fs';
import { execFileSync } from 'child_process';
import { createClient } from '@supabase/supabase-js';
import { ExtractorService } from '../src/services/extractor.service.js';
import { CoverService, COVER_BUCKET_NAME, MAX_COVER_BYTES } from '../src/services/cover.service.js';
import { isSafePublicUrl, isValidHttpUrl } from '../src/utils/url.utils.js';

function loadEnv(envPath: string): Record<string, string> {
  const raw = fs.readFileSync(envPath, 'utf8');
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      out[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
    }
  }
  return out;
}

/**
 * Local Pillow-based WebP adaptive compressor so images > 100 KB are shrunk crisply to <= 100 KB.
 */
function compressWithPillow(inputBytes: Uint8Array): Uint8Array | null {
  const pyScript = `
import sys, io
from PIL import Image

raw = sys.stdin.buffer.read()
img = Image.open(io.BytesIO(raw))
if img.mode not in ('RGB', 'RGBA'):
    img = img.convert('RGB')

for width in (640, 520, 420, 320, 240):
    resized = img.copy()
    if resized.width > width:
        ratio = width / float(resized.width)
        resized = resized.resize((width, max(1, int(resized.height * ratio))), Image.Resampling.LANCZOS)
    for quality in (80, 68, 55, 42, 30):
        buf = io.BytesIO()
        resized.save(buf, format='WEBP', quality=quality, method=6)
        data = buf.getvalue()
        if len(data) <= ${MAX_COVER_BYTES}:
            sys.stdout.buffer.write(data)
            sys.exit(0)
sys.exit(1)
`;
  try {
    const out = execFileSync('python3', ['-c', pyScript], {
      input: Buffer.from(inputBytes),
      maxBuffer: 10 * 1024 * 1024
    });
    return out.byteLength > 0 && out.byteLength <= MAX_COVER_BYTES ? new Uint8Array(out) : null;
  } catch {
    return null;
  }
}

async function fetchRawImage(url: string, platform: string): Promise<{ bytes: Uint8Array; contentType: string; ext: string } | null> {
  if (!isValidHttpUrl(url) || !isSafePublicUrl(url)) return null;
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: 'image/webp,image/jpeg,image/png,image/gif,image/*;q=0.8'
  };
  if (platform === 'instagram' || url.includes('cdninstagram') || url.includes('fbcdn')) {
    headers.Referer = 'https://www.instagram.com/';
  } else if (platform === 'x' || url.includes('twimg')) {
    headers.Referer = 'https://x.com/';
  }

  try {
    const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(7000) });
    if (!res.ok || !isSafePublicUrl(res.url || url)) return null;
    const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!mime.startsWith('image/')) return null;
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) return null;
    const ext = mime.includes('webp') ? 'webp' : mime.includes('png') ? 'png' : mime.includes('gif') ? 'gif' : 'jpg';
    return { bytes: new Uint8Array(buf), contentType: mime === 'image/jpg' ? 'image/jpeg' : mime, ext };
  } catch {
    return null;
  }
}

async function main() {
  const env = loadEnv('.env');
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data: rows, error } = await supabase
    .from('bookmarks')
    .select('id, user_id, platform, original_url, shared_text, cover_storage_path')
    .is('cover_storage_path', null)
    .neq('platform', 'youtube');

  if (error) {
    console.error('Failed to query bookmarks:', error.message);
    process.exit(1);
  }

  const stats = {
    totalCandidates: rows?.length || 0,
    uploadedDirect: 0,
    uploadedCompressed: 0,
    noThumbnailFound: 0,
    fetchOrUploadFailed: 0,
    byPlatform: {} as Record<string, { ok: number; failed: number }>
  };

  for (const row of rows || []) {
    const plat = row.platform || 'website';
    stats.byPlatform[plat] = stats.byPlatform[plat] || { ok: 0, failed: 0 };

    const meta = await ExtractorService.extract(row.original_url, row.shared_text);
    if (!meta.thumbnail_url) {
      stats.noThumbnailFound++;
      stats.byPlatform[plat].failed++;
      continue;
    }

    // Try direct fetch + local Pillow compression if > 100 KB
    let finalBytes: Uint8Array | null = null;
    let finalMime = 'image/webp';
    let finalExt = 'webp';
    let wasCompressed = false;

    const raw = await fetchRawImage(meta.thumbnail_url, plat);
    if (raw) {
      if (raw.bytes.byteLength <= MAX_COVER_BYTES) {
        finalBytes = raw.bytes;
        finalMime = raw.contentType;
        finalExt = raw.ext;
      } else {
        const shrunk = compressWithPillow(raw.bytes);
        if (shrunk) {
          finalBytes = shrunk;
          finalMime = 'image/webp';
          finalExt = 'webp';
          wasCompressed = true;
        }
      }
    }

    // Fallback to CoverService (wsrv.nl) if raw fetch failed/oversized
    if (!finalBytes) {
      const fitted = await CoverService.fetchAndFitCover(meta.thumbnail_url, plat);
      if (fitted) {
        finalBytes = fitted.bytes;
        finalMime = fitted.contentType;
        finalExt = fitted.ext;
        wasCompressed = fitted.compressed;
      }
    }

    if (!finalBytes) {
      stats.fetchOrUploadFailed++;
      stats.byPlatform[plat].failed++;
      continue;
    }

    const storagePath = `${row.user_id}/${row.id}.${finalExt}`;
    const { error: upErr } = await supabase.storage
      .from(COVER_BUCKET_NAME)
      .upload(storagePath, finalBytes, {
        contentType: finalMime,
        cacheControl: '31536000',
        upsert: true
      });

    if (upErr) {
      stats.fetchOrUploadFailed++;
      stats.byPlatform[plat].failed++;
      continue;
    }

    await supabase
      .from('bookmarks')
      .update({
        cover_storage_path: storagePath,
        cover_source: meta.cover_source || plat,
        cover_status: 'ready',
        updated_at: new Date().toISOString()
      })
      .eq('id', row.id)
      .eq('user_id', row.user_id);

    if (wasCompressed) stats.uploadedCompressed++;
    else stats.uploadedDirect++;
    stats.byPlatform[plat].ok++;
  }

  console.log('Backfill summary:', JSON.stringify(stats, null, 2));
}

main();

