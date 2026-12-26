import { getApiBaseUrl } from '../config/api.config.js';
import type { Bookmark } from '../types/index.js';

export interface LinkPreviewData {
  platform: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
}

interface StoredPreviewEntry {
  data: LinkPreviewData;
  expiresAt: number;
}

const PREVIEW_STORAGE_KEY = 'savr_preview_cache_v2';
const MAX_PERSISTED_PREVIEWS = 150;
const TTL_WITH_IMAGE_MS = 30 * 60 * 1000;
const TTL_NO_IMAGE_MS = 2 * 60 * 1000;

// In-memory cache for the current session
const sessionPreviewCache = new Map<string, StoredPreviewEntry>();
const pendingPreviews = new Map<string, Promise<LinkPreviewData | null>>();
let persistedLoaded = false;

function hydratePersistedPreviews(): void {
  if (persistedLoaded || typeof localStorage === 'undefined') return;
  persistedLoaded = true;
  try {
    const raw = localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, StoredPreviewEntry>;
    const now = Date.now();
    for (const [url, entry] of Object.entries(parsed)) {
      if (entry && entry.expiresAt > now && entry.data) {
        sessionPreviewCache.set(url, entry);
      }
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
}

function savePersistedPreview(url: string, entry: StoredPreviewEntry): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(PREVIEW_STORAGE_KEY);
    const current: Record<string, StoredPreviewEntry> = raw ? JSON.parse(raw) : {};
    const now = Date.now();

    // Prune expired entries
    for (const key of Object.keys(current)) {
      if (!current[key] || current[key].expiresAt <= now) {
        delete current[key];
      }
    }

    delete current[url];
    current[url] = entry;

    const keys = Object.keys(current);
    if (keys.length > MAX_PERSISTED_PREVIEWS) {
      const overflow = keys.length - MAX_PERSISTED_PREVIEWS;
      for (let i = 0; i < overflow; i++) {
        delete current[keys[i]];
      }
    }

    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore QuotaExceededError
  }
}

/**
 * Client-Side YouTube URL Recognition
 * Supports:
 * - youtube.com/watch?v=VIDEO_ID
 * - youtu.be/VIDEO_ID
 * - youtube.com/shorts/VIDEO_ID
 * - youtube.com/embed/VIDEO_ID
 */
export function extractYouTubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace('www.', '');

    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0].split('?')[0];
      return id && id.length >= 8 && id.length <= 15 ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        const id = parsed.searchParams.get('v');
        return id && id.length >= 8 && id.length <= 15 ? id : null;
      }
      if (parsed.pathname.startsWith('/shorts/')) {
        const id = parsed.pathname.split('/shorts/')[1].split('/')[0].split('?')[0];
        return id && id.length >= 8 && id.length <= 15 ? id : null;
      }
      if (parsed.pathname.startsWith('/embed/')) {
        const id = parsed.pathname.split('/embed/')[1].split('/')[0].split('?')[0];
        return id && id.length >= 8 && id.length <= 15 ? id : null;
      }
    }
  } catch {
    // Invalid URL format
  }
  return null;
}

export class PreviewService {
  /**
   * Resolves the fastest, permanent cover image URL from the bookmark record itself:
   * 1. YouTube deterministic thumbnail (0 network calls)
   * 2. Persisted cover in Supabase Storage served via Worker edge CDN (/api/covers/...)
   * 3. Legacy thumbnail_url if present
   */
  static getBookmarkCoverUrl(bookmark: Partial<Bookmark> | null | undefined): string | null {
    if (!bookmark) return null;
    const targetUrl = bookmark.original_url || bookmark.url || '';

    const ytVideoId = targetUrl ? extractYouTubeVideoId(targetUrl) : null;
    if (ytVideoId) {
      return `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`;
    }

    if (bookmark.cover_storage_path) {
      const cleanPath = bookmark.cover_storage_path.replace(/^\/+/, '');
      return `${getApiBaseUrl()}/api/covers/${cleanPath}`;
    }

    if (bookmark.thumbnail_url) {
      return bookmark.thumbnail_url;
    }

    return null;
  }

  /**
   * Resolves link preview.
   * Priority:
   * 1. In-memory & persisted localStorage cache (avoids re-fetching on app restart).
   * 2. YouTube client-side thumbnail (Zero Worker network call).
   * 3. Fetch from Worker GET /api/link-preview (display-only).
   */
  static async getPreview(url: string | null | undefined): Promise<LinkPreviewData | null> {
    if (!url) return null;

    hydratePersistedPreviews();

    // 1. Session & persisted cache check
    const cached = sessionPreviewCache.get(url);
    if (cached && cached.expiresAt > Date.now()) return cached.data;
    sessionPreviewCache.delete(url);

    // 2. Client-side YouTube recognition (Instant, 0 Worker calls)
    const ytVideoId = extractYouTubeVideoId(url);
    if (ytVideoId) {
      const ytPreview: LinkPreviewData = {
        platform: 'youtube',
        title: null,
        description: null,
        imageUrl: `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`
      };
      return ytPreview;
    }

    const pending = pendingPreviews.get(url);
    if (pending) return pending;

    const request = this.fetchPreview(url).finally(() => pendingPreviews.delete(url));
    pendingPreviews.set(url, request);
    return request;
  }

  private static async fetchPreview(url: string): Promise<LinkPreviewData | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);
    try {
      const res = await fetch(getApiBaseUrl() + '/api/link-preview?url=' + encodeURIComponent(url), {
        headers: { Accept: 'application/json' },
        signal: controller.signal
      });
      if (!res.ok) return null;
      const { success, data } = await res.json();
      if (!success || !data) return null;

      const preview: LinkPreviewData = {
        platform: data.platform || 'website',
        title: typeof data.title === 'string' ? data.title : null,
        description: typeof data.description === 'string' ? data.description : null,
        imageUrl: typeof data.imageUrl === 'string' && /^https?:\/\//i.test(data.imageUrl) ? data.imageUrl : null
      };
      const entry = { data: preview, expiresAt: Date.now() + (preview.imageUrl ? TTL_WITH_IMAGE_MS : TTL_NO_IMAGE_MS) };
      sessionPreviewCache.set(url, entry);
      if (sessionPreviewCache.size > MAX_PERSISTED_PREVIEWS) {
        const oldest = sessionPreviewCache.keys().next().value;
        if (oldest) sessionPreviewCache.delete(oldest);
      }
      savePersistedPreview(url, entry);
      return preview;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
