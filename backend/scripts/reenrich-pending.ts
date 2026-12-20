import fs from 'fs';
import { createClient } from '@supabase/supabase-js';
import { ExtractorService } from '../src/services/extractor.service.js';
import { GroqClassifierService } from '../src/services/groq-classifier.service.js';
import { CoverService, COVER_BUCKET_NAME } from '../src/services/cover.service.js';

function loadEnv(envPath: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i > 0) out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}

async function main() {
  const env = loadEnv('.env');
  const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const keys = GroqClassifierService.collectApiKeys(env);
  const { data: rows } = await sb
    .from('bookmarks')
    .select('id, user_id, platform, original_url, title, description, shared_text, extracted_text, ai_status, cover_storage_path')
    .in('ai_status', ['pending', 'failed']);

  let completed = 0;
  let insufficient = 0;
  let failed = 0;
  let coversAdded = 0;

  for (const row of rows || []) {
    try {
      const meta = await ExtractorService.extract(row.original_url, row.shared_text);
      let coverUpdate: Record<string, string> = {};
      if (!row.cover_storage_path && meta.thumbnail_url && meta.platform !== 'youtube') {
        const stored = await CoverService.persistCoverToStorage({
          supabase: sb,
          userId: row.user_id,
          bookmarkId: row.id,
          thumbnailUrl: meta.thumbnail_url,
          platform: meta.platform
        });
        if (stored) {
          coverUpdate = {
            cover_storage_path: stored.cover_storage_path,
            cover_source: meta.cover_source || meta.platform,
            cover_status: stored.cover_status
          };
          coversAdded++;
        }
      }

      const ai = await GroqClassifierService.classify(
        {
          title: meta.title || row.title,
          description: meta.description || row.description || row.shared_text,
          sharedText: row.shared_text,
          extractedText: meta.extracted_text || row.extracted_text,
          authorName: meta.author_name,
          platform: meta.platform || row.platform
        },
        keys,
        env.GROQ_MODEL || 'openai/gpt-oss-20b'
      );

      const finalStatus = ai.insufficient_content ? 'insufficient_content' : 'completed';
      await sb
        .from('bookmarks')
        .update({
          title: meta.title && !meta.title.startsWith('http') ? meta.title : (row.title || ai.topic || undefined),
          description: meta.description || row.description || undefined,
          extracted_text: meta.extracted_text || row.extracted_text || undefined,
          category: ai.category,
          tags: ai.tags,
          content_type: ai.content_type,
          summary: ai.summary,
          ai_status: finalStatus,
          ai_confidence: ai.confidence,
          ai_evidence: null,
          ...coverUpdate,
          updated_at: new Date().toISOString()
        })
        .eq('id', row.id)
        .eq('user_id', row.user_id);

      if (finalStatus === 'completed') completed++;
      else insufficient++;
    } catch (e: any) {
      failed++;
      console.warn('Failed row:', row.id, e?.message);
    }
  }

  console.log('Re-enrich summary:', {
    candidates: rows?.length || 0,
    completed,
    insufficient,
    failed,
    coversAdded,
    bucket: COVER_BUCKET_NAME
  });
}

main();

