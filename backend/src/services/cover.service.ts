import type { SupabaseClient } from '@supabase/supabase-js';
import { isSafePublicUrl, isValidHttpUrl } from '../utils/url.utils.js';

export const MAX_COVER_BYTES = 100 * 1024; // 100 KB strict cap
export const MAX_SOURCE_FETCH_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
export const COVER_BUCKET_NAME = 'bookmark-covers';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif'
]);

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

export interface StoredCoverResult {
  cover_storage_path: string;
  cover_status: 'ready';
  byteSize: number;
  contentType: string;
  compressed: boolean;
}

export class CoverService {
  private static BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  /**
   * Builds a platform-appropriate Referer header so CDNs do not reject hotlink fetches.
   */
  private static getRefererForUrl(url: string, platform?: string | null): string | undefined {
    const p = (platform || '').toLowerCase();
    if (p === 'instagram' || url.includes('cdninstagram.com') || url.includes('fbcdn.net')) {
      return 'https://www.instagram.com/';
    }
    if (p === 'x' || url.includes('twimg.com')) {
      return 'https://x.com/';
    }
    return undefined;
  }

  /**
   * Fetches an image safely (SSRF-checked) and ensures it fits within MAX_COVER_BYTES (100 KB).
   * If the source image is over 100 KB, uses adaptive WebP downscaling via edge image optimization
   * stepping down width and quality until <= 100 KB.
   */
  static async fetchAndFitCover(
    imageUrl: string,
    platform?: string | null
  ): Promise<{ bytes: Uint8Array; contentType: string; ext: string; compressed: boolean } | null> {
    if (!imageUrl || !isValidHttpUrl(imageUrl) || !isSafePublicUrl(imageUrl)) {
      return null;
    }

    const referer = this.getRefererForUrl(imageUrl, platform);
    const headers: Record<string, string> = {
      'User-Agent': this.BROWSER_UA,
      Accept: 'image/webp,image/jpeg,image/png,image/gif,image/*;q=0.8'
    };
    if (referer) {
      headers.Referer = referer;
    }

    try {
      const res = await fetch(imageUrl, {
        headers,
        redirect: 'follow',
        signal: AbortSignal.timeout(7000)
      });

      const finalUrl = res.url || imageUrl;
      if (!res.ok || !isSafePublicUrl(finalUrl)) {
        return null;
      }

      const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_TYPES.has(rawMime)) {
        return null;
      }

      const contentLengthHeader = Number(res.headers.get('content-length') || 0);
      if (contentLengthHeader > MAX_SOURCE_FETCH_BYTES) {
        return null;
      }

      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_SOURCE_FETCH_BYTES) {
        return null;
      }

      // 1. Already <= 100 KB -> store directly without extra CPU/network hops
      if (arrayBuf.byteLength <= MAX_COVER_BYTES) {
        const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
        return {
          bytes: new Uint8Array(arrayBuf),
          contentType: normalizedMime,
          ext: EXT_BY_MIME[normalizedMime] || 'jpg',
          compressed: false
        };
      }

      // 2. Over 100 KB -> adaptive WebP downscale ladder until <= 100 KB
      const attempts = [
        { width: 640, quality: 75 },
        { width: 520, quality: 65 },
        { width: 420, quality: 55 },
        { width: 320, quality: 45 }
      ];

      for (const step of attempts) {
        const compressed = await this.fetchResizedWebp(imageUrl, step.width, step.quality);
        if (compressed && compressed.byteLength > 0 && compressed.byteLength <= MAX_COVER_BYTES) {
          return {
            bytes: compressed,
            contentType: 'image/webp',
            ext: 'webp',
            compressed: true
          };
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  /**
   * Uses wsrv.nl edge image optimizer to resize & convert oversized public covers (> 100 KB) to WebP.
   */
  private static async fetchResizedWebp(
    sourceUrl: string,
    width: number,
    quality: number
  ): Promise<Uint8Array | null> {
    try {
      const optimizerUrl = `https://wsrv.nl/?url=${encodeURIComponent(sourceUrl)}&w=${width}&output=webp&q=${quality}&we`;
      const res = await fetch(optimizerUrl, {
        headers: {
          'User-Agent': this.BROWSER_UA,
          Accept: 'image/webp,image/*;q=0.8'
        },
        signal: AbortSignal.timeout(6000)
      });

      if (!res.ok) return null;
      const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!mime.startsWith('image/')) return null;

      const buf = await res.arrayBuffer();
      return buf.byteLength > 0 ? new Uint8Array(buf) : null;
    } catch {
      return null;
    }
  }

  /**
   * Downloads, enforces <= 100 KB cap, and uploads the cover once to Supabase Storage (`bookmark-covers`).
   * Path format: `<userId>/<bookmarkId>.<ext>` (matches storage RLS folder policy).
   */
  static async persistCoverToStorage(params: {
    supabase: SupabaseClient;
    userId: string;
    bookmarkId: string;
    thumbnailUrl: string | null | undefined;
    platform?: string | null;
  }): Promise<StoredCoverResult | null> {
    const { supabase, userId, bookmarkId, thumbnailUrl, platform } = params;

    // YouTube uses deterministic client-side i.ytimg.com URLs — zero storage needed
    if (!thumbnailUrl || (platform || '').toLowerCase() === 'youtube') {
      return null;
    }

    const fitted = await this.fetchAndFitCover(thumbnailUrl, platform);
    if (!fitted) {
      return null;
    }

    const storagePath = `${userId}/${bookmarkId}.${fitted.ext}`;

    const { error } = await supabase.storage
      .from(COVER_BUCKET_NAME)
      .upload(storagePath, fitted.bytes, {
        contentType: fitted.contentType,
        cacheControl: '31536000',
        upsert: true
      });

    if (error) {
      console.warn(`Cover upload failed for ${bookmarkId}:`, error.message);
      return null;
    }

    return {
      cover_storage_path: storagePath,
      cover_status: 'ready',
      byteSize: fitted.bytes.byteLength,
      contentType: fitted.contentType,
      compressed: fitted.compressed
    };
  }
}
