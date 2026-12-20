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
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=43200',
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
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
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
    .select('*')
    .eq('id', bookmarkId)
    .eq('user_id', userId)
    .maybeSingle();

  // Retry once with a brief backoff in case of read replica propagation delay
  if (!bookmark) {
    await new Promise((r) => setTimeout(r, 400));
    const retry = await supabase
      .from('bookmarks')
      .select('*')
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
      bookmark.id,
      userId,
      bookmark.original_url,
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
  bookmarkId: string,
  userId: string,
  url: string,
  sharedText: string | null | undefined,
  supabase: SupabaseClient,
  env: Env,
  force: boolean = false
) {
  try {
    // 1. Fetch current bookmark state and check for existing manual edits
    const { data: currentBookmark } = await supabase
      .from('bookmarks')
      .select('category, tags, ai_status, cover_storage_path')
      .eq('id', bookmarkId)
      .eq('user_id', userId)
      .maybeSingle();

    if (currentBookmark?.ai_status === 'completed' && !force) {
      return;
    }

    const hasCustomCategory =
      currentBookmark?.category &&
      currentBookmark.category !== 'Other' &&
      currentBookmark.category !== 'Uncategorized';
    const hasCustomTags =
      Array.isArray(currentBookmark?.tags) && currentBookmark.tags.length > 0;

    // Transition state to processing
    await supabase
      .from('bookmarks')
      .update({ ai_status: 'processing', updated_at: new Date().toISOString() })
      .eq('id', bookmarkId)
      .eq('user_id', userId);

    // 2. Extract textual metadata and cover URL
    const metadata = await ExtractorService.extract(url, sharedText);

    // 2b. Persist <=100KB cover to Supabase bookmark-covers storage (skip YouTube; CDN-cached via /api/covers)
    let coverUpdate: {
      cover_storage_path?: string;
      cover_source?: string | null;
      cover_status?: string;
    } = {};

    if ((!currentBookmark?.cover_storage_path || force) && metadata.thumbnail_url && metadata.platform !== 'youtube') {
      const storedCover = await CoverService.persistCoverToStorage({
        supabase,
        userId,
        bookmarkId,
        thumbnailUrl: metadata.thumbnail_url,
        platform: metadata.platform
      });
      if (storedCover) {
        coverUpdate = {
          cover_storage_path: storedCover.cover_storage_path,
          cover_source: metadata.cover_source || metadata.platform,
          cover_status: storedCover.cover_status
        };
      }
    }

    // 3. Classify with low-token text-only Groq model (with automatic fallback key rotation)
    const aiResult = await GroqClassifierService.classify(
      {
        title: metadata.title,
        description: metadata.description || sharedText,
        sharedText: sharedText,
        extractedText: metadata.extracted_text,
        authorName: metadata.author_name,
        platform: metadata.platform
      },
      GroqClassifierService.collectApiKeys(env),
      env.GROQ_MODEL
    );

    // 4. Update bookmark in Supabase, preserving manual tags/categories
    const finalStatus = aiResult.insufficient_content ? 'insufficient_content' : 'completed';

    const cleanWorkerTitle = metadata.title && !metadata.title.startsWith('http')
      ? metadata.title
      : (aiResult.topic && !aiResult.topic.startsWith('http') ? aiResult.topic : undefined);

    await supabase
      .from('bookmarks')
      .update({
        title: cleanWorkerTitle,
        description: metadata.description || undefined,
        extracted_text: metadata.extracted_text || undefined,
        category: hasCustomCategory ? currentBookmark.category : aiResult.category,
        tags: hasCustomTags ? currentBookmark.tags : aiResult.tags,
        content_type: aiResult.content_type,
        summary: aiResult.summary,
        ai_status: finalStatus,
        ai_confidence: aiResult.confidence,
        ...coverUpdate,
        updated_at: new Date().toISOString()
      })
      .eq('id', bookmarkId)
      .eq('user_id', userId);
  } catch (err: any) {
    console.error(`Enrichment failed for ${bookmarkId}:`, err?.message || err);
    try {
      const sanitizedMsg = (err?.message || 'Classification unavailable').slice(0, 80);
      await supabase
        .from('bookmarks')
        .update({
          ai_status: 'failed',
          ai_evidence: sanitizedMsg,
          updated_at: new Date().toISOString()
        })
        .eq('id', bookmarkId)
        .eq('user_id', userId);
    } catch {
      // Ignore background failure
    }
  }
}

export default app;
