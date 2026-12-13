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

const PREVIEW_STORAGE_KEY = 'savr_preview_cache_v1';
const MAX_PERSISTED_PREVIEWS = 150;
const TTL_WITH_IMAGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const TTL_NO_IMAGE_MS = 2 * 60 * 60 * 1000; // 2 hours

// In-memory cache for the current session
const sessionPreviewCache = new Map<string, LinkPreviewData>();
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
        sessionPreviewCache.set(url, entry.data);
      }
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
}

function savePersistedPreview(url: string, data: LinkPreviewData): void {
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

    current[url] = {
      data,
      expiresAt: now + (data.imageUrl ? TTL_WITH_IMAGE_MS : TTL_NO_IMAGE_MS)
    };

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
    if (sessionPreviewCache.has(url)) {
      return sessionPreviewCache.get(url)!;
    }

    // 2. Client-side YouTube recognition (Instant, 0 Worker calls)
    const ytVideoId = extractYouTubeVideoId(url);
    if (ytVideoId) {
      const ytPreview: LinkPreviewData = {
        platform: 'youtube',
        title: null,
        description: null,
        imageUrl: `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`
      };
      sessionPreviewCache.set(url, ytPreview);
      return ytPreview;
    }

    // 3. Worker metadata extraction (GET /api/link-preview)
    try {
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/link-preview?url=${encodeURIComponent(url)}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000)
      });

      if (!res.ok) {
        return null;
      }

      const json = await res.json();
      if (json && json.success && json.data) {
        const previewData: LinkPreviewData = {
          platform: json.data.platform || 'website',
          title: json.data.title || null,
          description: json.data.description || null,
          imageUrl: json.data.imageUrl || null
        };
        sessionPreviewCache.set(url, previewData);
        savePersistedPreview(url, previewData);
        return previewData;
      }
    } catch {
      // Return null on network or timeout failure
    }

    return null;
  }
}
