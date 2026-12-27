import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { isValidHttpUrl, isSafePublicUrl } from './utils/url.utils.js';
import { PlatformService } from './services/platform.service.js';
import { ExtractorService } from './services/extractor.service.js';
import { GroqClassifierService } from './services/groq-classifier.service.js';
import { CoverService, COVER_BUCKET_NAME } from './services/cover.service.js';

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_JWKS_URL: string;
  GROQ_API_KEY: string;
  GROQ_API_KEY_FALLBACK_1?: string;
  GROQ_API_KEY_FALLBACK_2?: string;
  GROQ_API_KEY_FALLBACK_3?: string;
  GROQ_API_KEY_FALLBACK_4?: string;
  GROQ_API_KEYS?: string;
  GROQ_MODEL: string;
  CORS_ORIGINS?: string;
}

type Variables = {
  userId: string;
  userToken: string;
  supabase: SupabaseClient;
};

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// Cache for JWKS to avoid re-fetching on every request
let cachedJWKS: any = null;
let cachedJWKSUrl: string | null = null;

function getJWKS(jwksUrl: string) {
  if (cachedJWKS && cachedJWKSUrl === jwksUrl) {
    return cachedJWKS;
  }
  cachedJWKS = createRemoteJWKSet(new URL(jwksUrl));
  cachedJWKSUrl = jwksUrl;
  return cachedJWKS;
}

// 1. CORS Middleware
app.use('*', async (c, next) => {
  const corsMiddleware = cors({
    origin: (origin) => {
      if (!origin) return '*';
      if (
        origin.startsWith('http://localhost') ||
        origin.startsWith('capacitor://') ||
        origin.startsWith('http://127.0.0.1')
      ) {
        return origin;
      }
      return c.env.CORS_ORIGINS && c.env.CORS_ORIGINS !== '*' ? c.env.CORS_ORIGINS : origin;
    },
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type', 'Accept', 'X-Requested-With', 'apikey'],
    exposeHeaders: ['Content-Length', 'Content-Type'],
    maxAge: 86400
  });
  return corsMiddleware(c, next);
});

// 2. Health check (Public)
app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'savr-api',
    time: new Date().toISOString(),
    cloudflare: true
  });
});

// 3. Link Preview Endpoint (Display-only, Cloudflare Edge Cached)
app.get('/api/link-preview', async (c) => {
  const url = c.req.query('url');
  if (!url || !isValidHttpUrl(url) || !isSafePublicUrl(url)) {
    return c.json({ success: false, error: 'Invalid URL' }, 400);
  }

  // 1. Construct stable cache key derived from normalized public URL (no auth tokens)
  const cleanUrl = url.trim().replace(/\/$/, '');
  const cacheKeyUrl = new URL(c.req.url);
  cacheKeyUrl.search = `?url=${encodeURIComponent(cleanUrl)}`;
  const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  // 2. Check Cloudflare default edge cache
  let cache: any = null;
  try {
    // @ts-ignore
    cache = typeof caches !== 'undefined' ? caches.default : null;
    if (cache) {
      const cachedResponse = await cache.match(cacheKey);
      if (cachedResponse) {
        const res = new Response(cachedResponse.body, cachedResponse);
        res.headers.set('X-Cache', 'HIT');
        return res;
      }
    }
  } catch (e) {
    console.warn('Cache lookup error:', e);
  }

  // 3. Extract metadata
  try {
    const metadata = await ExtractorService.extract(url);
    const body = {
      success: true,
      data: {
        platform: metadata.platform,
        title: metadata.title,
        description: metadata.description,
        imageUrl: metadata.thumbnail_url || null
      }
    };

    const response = c.json(body, 200, {
      'Cache-Control': metadata.thumbnail_url
        ? 'public, max-age=900, s-maxage=3600'
        : 'public, max-age=60, s-maxage=180',
      'X-Cache': 'MISS'
    });

    if (cache) {
      c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    return response;
  } catch {
    const fallbackBody = {
      success: true,
      data: {
        platform: PlatformService.detectPlatform(url),
        title: null,
        description: null,
        imageUrl: null
      }
    };
    return c.json(fallbackBody, 200, {
      'Cache-Control': 'public, max-age=300',
      'X-Cache': 'MISS'
    });
  }
});

// 3b. Edge-Cached Cover Image Proxy (serves <=100KB covers from Supabase bookmark-covers)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COVER_FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png|gif)$/i;

const MIME_BY_EXT: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif'
};

app.get('/api/covers/:userId/:filename', async (c) => {
  const userId = c.req.param('userId');
  const filename = c.req.param('filename');

  if (!UUID_RE.test(userId) || !COVER_FILE_RE.test(filename)) {
    return c.json({ error: 'Invalid cover path' }, 400);
  }

  const cacheKey = new Request(c.req.url, { method: 'GET' });
  let cache: any = null;
  try {
    // @ts-ignore
    cache = typeof caches !== 'undefined' ? caches.default : null;
    if (cache) {
      const cachedRes = await cache.match(cacheKey);
      if (cachedRes) {
        const res = new Response(cachedRes.body, cachedRes);
        res.headers.set('X-Cache', 'HIT');
        res.headers.set('Access-Control-Allow-Origin', '*');
        res.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
        return res;
      }
    }
  } catch {}

  const secretKey = c.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    return c.json({ error: 'Storage access unconfigured' }, 500);
  }

  const adminClient = createClient(c.env.SUPABASE_URL, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const storagePath = `${userId}/${filename}`;
  const { data, error } = await adminClient.storage.from(COVER_BUCKET_NAME).download(storagePath);
  if (error || !data) {
    return c.json({ error: 'Cover not found' }, 404);
  }

  const ext = filename.split('.').pop()?.toLowerCase() || 'webp';
  const contentType = MIME_BY_EXT[ext] || data.type || 'image/webp';
  const bytes = await data.arrayBuffer();

  const response = new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Cache': 'MISS'
    }
  });

  if (cache) {
    c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
});

// 4. Authentication Middleware for protected routes (Enrichment only)
const requireAuth = async (c: any, next: any) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'Missing or malformed Authorization header' }, 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return c.json({ error: 'Empty bearer token' }, 401);
  }

  try {
    let userId: string | null = null;

    // Verify token with Supabase JWKS
    try {
      const JWKS = getJWKS(c.env.SUPABASE_JWKS_URL);
      const { payload } = await jwtVerify(token, JWKS);
      userId = payload.sub as string;
    } catch {
      // Fallback verification: use Supabase Auth getUser endpoint
      const tempClient = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { data: userData, error: userError } = await tempClient.auth.getUser(token);
      if (userError || !userData?.user) {
        return c.json({ error: 'Invalid or expired authentication token' }, 401);
      }
      userId = userData.user.id;
    }

    if (!userId) {
      return c.json({ error: 'Failed to extract user ID from token' }, 401);
    }

    // Create user-scoped Supabase client that inherits the user's RLS policies
    const userClient = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_PUBLISHABLE_KEY, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`
        }
      },
      auth: { persistSession: false, autoRefreshToken: false }
    });

    c.set('userId', userId);
    c.set('userToken', token);
    c.set('supabase', userClient);

    await next();
  } catch (err: any) {
    return c.json({ error: 'Authentication verification failed: ' + (err?.message || 'unknown') }, 401);
  }
};

// 5. POST /api/bookmarks/:id/enrich - AI Enrichment Endpoint (Only AI processing responsibility)
const enrichSchema = z.object({
  sharedText: z.string().optional().nullable(),
  title: z.string().optional().nullable(),
  force: z.boolean().optional().nullable()
}).optional();

const enrichmentColumns = 'id, original_url, shared_text, title, description, extracted_text, ai_status, cover_storage_path, updated_at';
type EnrichmentRow = {
  id: string;
  original_url: string;
  shared_text: string | null;
  title: string | null;
  description: string | null;
  extracted_text: string | null;
  ai_status: string;
  cover_storage_path: string | null;
  updated_at: string;
};

async function handleEnrich(c: any) {
  const supabase = c.get('supabase') as SupabaseClient;
  const userId = c.get('userId') as string;
  const bookmarkId = c.req.param('id');

  const body = await c.req.json().catch(() => ({}));
  const parsed = enrichSchema?.safeParse(body);
  const sharedText = parsed && parsed.success ? parsed.data?.sharedText : undefined;
  const isForce = body?.force === true || c.req.path.includes('/reprocess');

  // 1. Fetch bookmark under user's RLS context to confirm ownership
  let { data: bookmark, error } = await supabase
    .from('bookmarks')
    .select(enrichmentColumns)
    .eq('id', bookmarkId)
    .eq('user_id', userId)
    .maybeSingle();

  // Retry once with a brief backoff in case of read replica propagation delay
  if (!bookmark && !error) {
    await new Promise((r) => setTimeout(r, 400));
    const retry = await supabase
      .from('bookmarks')
      .select(enrichmentColumns)
      .eq('id', bookmarkId)
      .eq('user_id', userId)
      .maybeSingle();
    bookmark = retry.data;
    error = retry.error;
  }

  if (error || !bookmark) {
    return c.json({ error: 'Bookmark not found or unauthorized' }, 404);
  }

  // Prevent duplicate AI calls if already completed, unless explicitly forced
  if (bookmark.ai_status === 'completed' && !isForce) {
    return c.json({
      success: true,
      message: 'Bookmark already enriched',
      bookmarkId: bookmark.id,
      status: 'completed'
    }, 200);
  }

  // 2. Return clear accepted response immediately
  const adminClient = c.env.SUPABASE_SECRET_KEY
    ? createClient(c.env.SUPABASE_URL, c.env.SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
      })
    : supabase;

  c.executionCtx.waitUntil(
    enrichBookmark(
      bookmark,
      userId,
      sharedText || bookmark.shared_text,
      adminClient,
      c.env,
      isForce
    )
  );

  return c.json({
    success: true,
    message: 'AI enrichment accepted and queued',
    bookmarkId: bookmark.id
  }, 202);
}

app.post('/api/bookmarks/:id/enrich', requireAuth, handleEnrich);
// Backward compatibility alias for reprocess action
app.post('/api/bookmarks/:id/reprocess', requireAuth, handleEnrich);

// Helper for background text enrichment (No image storage, text-only Groq)
async function enrichBookmark(
  current: EnrichmentRow,
  userId: string,
  sharedText: string | null | undefined,
  supabase: SupabaseClient,
  env: Env,
  force: boolean = false
) {
  const { id: bookmarkId, original_url: url } = current;
  const row = () => supabase.from('bookmarks');
  const updateBookmark = async (fields: Record<string, unknown>) => {
    const { error } = await row()
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', bookmarkId)
      .eq('user_id', userId);
    if (error) throw new Error('Could not update bookmark enrichment');
  };

  const markFailed = async () => {
    console.warn('Bookmark enrichment could not finish', bookmarkId);
    await updateBookmark({
      ai_status: 'failed',
      ai_evidence: 'Enrichment could not finish. Try again later.'
    }).catch(() => console.warn('Bookmark status could not be updated', bookmarkId));
  };

  // Claim the row once, allowing recovery after an interrupted Worker invocation.
  if (current.ai_status === 'processing'
    && Date.now() - Date.parse(current.updated_at) < 120_000) return;
  const { data: claim, error: claimError } = await row()
    .update({ ai_status: 'processing', ai_evidence: null, updated_at: new Date().toISOString() })
    .eq('id', bookmarkId)
    .eq('user_id', userId)
    .eq('ai_status', current.ai_status)
    .eq('updated_at', current.updated_at)
    .select('id')
    .maybeSingle();
  if (claimError || !claim) return;

  try {
    const metadata = await ExtractorService.extract(url, sharedText, null, { fastInstagram: !force });
    const title = metadata.title && !/^https?:\/\//i.test(metadata.title) ? metadata.title : undefined;
    const metadataJob = title || metadata.description || metadata.extracted_text
      ? updateBookmark({
        title,
        description: metadata.description || undefined,
        extracted_text: metadata.extracted_text || undefined
      }).catch(() => console.warn('Bookmark metadata could not be saved', bookmarkId))
      : Promise.resolve();

    const coverJob = (async () => {
      if ((current.cover_storage_path && !force) || metadata.platform === 'youtube') return;
      const storedCover = await CoverService.persistCoverToStorage({
        supabase, userId, bookmarkId, thumbnailUrl: metadata.thumbnail_url, platform: metadata.platform
      });
      if (storedCover) {
        await updateBookmark({
          cover_storage_path: storedCover.cover_storage_path,
          cover_source: metadata.cover_source || metadata.platform,
          cover_status: storedCover.cover_status
        });
      } else if (!current.cover_storage_path) {
        await updateBookmark({ cover_status: 'fallback' });
      }
    })().catch(() => console.warn('Bookmark cover could not be saved', bookmarkId));

    try {
      const hostname = new URL(url).hostname.replace(/^www\./, '');
      const storedTitle = current.title?.trim();
      const genericTitle = !storedTitle || storedTitle === hostname
        || /^(?:https?:\/\/|(?:Instagram Reel|X Post|YouTube Video|Reddit Post|TikTok Video|Saved Bookmark)$)/i.test(storedTitle);
      const aiResult = await GroqClassifierService.classify({
        title: title || (genericTitle ? null : storedTitle),
        description: metadata.description || current.description,
        sharedText,
        extractedText: metadata.extracted_text || current.extracted_text,
        platform: metadata.platform
      }, GroqClassifierService.collectApiKeys(env), env.GROQ_MODEL);

      await metadataJob;
      if (aiResult.insufficient_content) {
        await updateBookmark({
          ai_status: 'insufficient_content',
          ai_evidence: 'No public caption or descriptive text was available.'
        });
      } else {
        const { data: latest, error } = await row().select('category, tags')
          .eq('id', bookmarkId)
          .eq('user_id', userId)
          .maybeSingle();
        if (error || !latest) throw new Error('Could not read bookmark categories');
        await updateBookmark({
          category: latest.category && !['Other', 'Uncategorized'].includes(latest.category) ? undefined : aiResult.category,
          tags: latest.tags?.length ? undefined : aiResult.tags,
          content_type: aiResult.content_type,
          summary: aiResult.summary,
          ai_status: 'completed',
          ai_confidence: aiResult.confidence,
          ai_evidence: null
        });
      }
    } catch {
      await markFailed();
    } finally {
      await Promise.all([metadataJob, coverJob]);
    }
  } catch {
    await markFailed();
  }
}

export default app;
