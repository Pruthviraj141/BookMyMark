import { browser } from 'wxt/browser';
import { getSupabase } from './supabase-client.js';
import { AuthService } from './auth.service.js';
import { PendingQueueService } from './pending-queue.service.js';
import { CONFIG } from '../config/env.config.js';
import type { Bookmark, SaveBookmarkResponse, CaptureSourceType } from '../types/index.js';
import { validateUrl, normalizeUrlForProduction } from '../utils/url-validator.js';
import { detectPlatform, generateDefaultTitle } from '../utils/platform-detector.js';

export class ProductionBookmarksService {
  /**
   * Save a bookmark directly through the authorized production pipeline
   */
  static async saveBookmark(params: {
    url: string;
    title?: string;
    sourceType: CaptureSourceType;
    sourcePageUrl?: string;
    faviconUrl?: string;
  }): Promise<SaveBookmarkResponse> {
    const validation = validateUrl(params.url);
    if (!validation.isValid) {
      return {
        success: false,
        error: validation.error || 'Invalid URL'
      };
    }

    // 1. Check user authentication
    const auth = await AuthService.getAuthStatus();
    if (!auth.isAuthenticated || !auth.user || !auth.token) {
      // Offline/unauthenticated: queue in pending storage
      await PendingQueueService.enqueue({
        url: validation.normalizedUrl,
        title: params.title,
        sourceType: params.sourceType,
        sourcePageUrl: params.sourcePageUrl,
        faviconUrl: params.faviconUrl
      });

      return {
        success: true,
        isPendingOffline: true,
        error: 'Saved locally. Sign in with BookMyMark to sync to your account and Android app.'
      };
    }

    const supabase = getSupabase();
    const userId = auth.user.id;
    const token = auth.token;
    const rawUrl = validation.normalizedUrl;
    const normalizedUrl = normalizeUrlForProduction(rawUrl);
    const platform = detectPlatform(rawUrl);

    // Clean title
    let resolvedTitle = (params.title || '').trim();
    if (!resolvedTitle || resolvedTitle.startsWith('http://') || resolvedTitle.startsWith('https://')) {
      resolvedTitle = generateDefaultTitle(rawUrl, platform);
    }

    const bookmarkId = crypto.randomUUID();
    const now = new Date().toISOString();

    // 2. Direct INSERT to Supabase PostgreSQL table
    try {
      const { data: inserted, error } = await supabase
        .from('bookmarks')
        .insert({
          id: bookmarkId,
          user_id: userId,
          original_url: rawUrl,
          normalized_url: normalizedUrl,
          platform,
          title: resolvedTitle,
          description: null,
          shared_text: null,
          thumbnail_url: null, // Strict no image persistence policy
          ai_status: 'pending',
          tags: [],
          created_at: now,
          updated_at: now,
          synced_at: now
        })
        .select()
        .single();

      if (error) {
        // Handle unique constraint violation (duplicate URL for this user)
        if (error.code === '23505') {
          const { data: existing } = await supabase
            .from('bookmarks')
            .select('*')
            .eq('user_id', userId)
            .eq('normalized_url', normalizedUrl)
            .maybeSingle();

          return {
            success: true,
            isDuplicate: true,
            bookmark: existing || undefined
          };
        }
        throw error;
      }

      // 3. Asynchronously trigger Cloudflare Worker AI Enrichment
      this.triggerWorkerEnrichment(bookmarkId, token).catch(() => {});

      return {
        success: true,
        isDuplicate: false,
        bookmark: inserted,
        enrichmentTriggered: true
      };
    } catch (err: any) {
      console.warn('[BookMyMark] Production insert error:', err);

      // If network failure, queue for offline sync
      await PendingQueueService.enqueue({
        url: rawUrl,
        title: resolvedTitle,
        sourceType: params.sourceType,
        sourcePageUrl: params.sourcePageUrl,
        faviconUrl: params.faviconUrl
      });

      return {
        success: true,
        isPendingOffline: true,
        error: 'Network issue. Saved locally and queued for synchronization.'
      };
    }
  }

  /**
   * Fetch recent production bookmarks for current authenticated user
   */
  static async listRecentBookmarks(limit: number = 20): Promise<Bookmark[]> {
    return this.listAllBookmarks({ limit });
  }

  /**
   * Get total count of bookmarks for current authenticated user
   */
  static async getTotalCount(): Promise<number> {
    const auth = await AuthService.getAuthStatus();
    if (!auth.isAuthenticated || !auth.user) {
      return 0;
    }

    try {
      const supabase = getSupabase();
      const { count, error } = await supabase
        .from('bookmarks')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', auth.user.id);

      if (error) throw error;
      return typeof count === 'number' ? count : 0;
    } catch (err) {
      console.warn('[BookMyMark] Error getting bookmark count:', err);
      return 0;
    }
  }

  /**
   * Fetch all production bookmarks with optional filtering
   */
  static async listAllBookmarks(options?: {
    platform?: string;
    category?: string;
    is_favorite?: boolean;
    limit?: number;
  }): Promise<Bookmark[]> {
    const auth = await AuthService.getAuthStatus();
    if (!auth.isAuthenticated || !auth.user) {
      return [];
    }

    try {
      const supabase = getSupabase();
      let query = supabase
        .from('bookmarks')
        .select('*')
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false });

      if (options?.platform && options.platform !== 'all') {
        query = query.eq('platform', options.platform);
      }

      if (options?.category) {
        query = query.eq('category', options.category);
      }

      if (options?.is_favorite) {
        query = query.eq('is_favorite', true);
      }

      if (options?.limit) {
        query = query.limit(options.limit);
      } else {
        query = query.limit(200);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as Bookmark[];
    } catch (err) {
      console.warn('[BookMyMark] Error listing bookmarks:', err);
      return [];
    }
  }

  /**
   * Toggle favorite status in Supabase PostgreSQL
   */
  static async toggleFavorite(id: string, isFavorite: boolean): Promise<boolean> {
    const auth = await AuthService.getAuthStatus();
    if (!auth.isAuthenticated || !auth.user) return false;

    try {
      const supabase = getSupabase();
      const { error } = await supabase
        .from('bookmarks')
        .update({
          is_favorite: isFavorite,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .eq('user_id', auth.user.id);

      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('[BookMyMark] Error toggling favorite:', err);
      return false;
    }
  }

  /**
   * Delete a bookmark from Supabase PostgreSQL
   */
  static async deleteBookmark(id: string): Promise<boolean> {
    const auth = await AuthService.getAuthStatus();
    if (!auth.isAuthenticated || !auth.user) return false;

    try {
      const supabase = getSupabase();
      const { error } = await supabase
        .from('bookmarks')
        .delete()
        .eq('id', id)
        .eq('user_id', auth.user.id);

      if (error) throw error;
      return true;
    } catch (err) {
      console.warn('[BookMyMark] Error deleting bookmark:', err);
      return false;
    }
  }

  /**
   * Update bookmark details (title, notes, tags, category)
   */
  static async updateBookmark(
    id: string,
    updates: {
      title?: string | null;
      notes?: string | null;
      tags?: string[];
      category?: string | null;
    }
  ): Promise<Bookmark | null> {
    const auth = await AuthService.getAuthStatus();
    if (!auth.isAuthenticated || !auth.user) return null;

    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('bookmarks')
        .update({
          ...updates,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .eq('user_id', auth.user.id)
        .select()
        .single();

      if (error) throw error;
      return data as Bookmark;
    } catch (err) {
      console.warn('[BookMyMark] Error updating bookmark:', err);
      return null;
    }
  }

  /**
   * Extract YouTube video ID client-side
   */
  static extractYouTubeVideoId(url: string): string | null {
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
    } catch {}
    return null;
  }

  /**
   * Persistent + in-memory session preview cache
   */
  private static readonly PREVIEW_CACHE_KEY = 'bookmymark_preview_cache_v1';
  private static readonly MAX_CACHED_PREVIEWS = 200;
  private static readonly TTL_WITH_IMAGE_MS = 24 * 60 * 60 * 1000;
  private static readonly TTL_NO_IMAGE_MS = 2 * 60 * 60 * 1000;

  private static previewMemoryCache = new Map<string, Promise<{ platform: string; title: string | null; description: string | null; imageUrl: string | null } | null>>();

  /**
   * Resolves the fastest, permanent cover image URL from a bookmark record:
   * 1. YouTube deterministic thumbnail (0 network calls)
   * 2. Persisted cover in Supabase Storage served via Worker edge CDN (/api/covers/...)
   * 3. Legacy thumbnail_url if present
   */
  static getCoverUrl(bookmark: Partial<Bookmark> | null | undefined): string | null {
    if (!bookmark) return null;
    const targetUrl = bookmark.original_url || '';

    const ytId = targetUrl ? this.extractYouTubeVideoId(targetUrl) : null;
    if (ytId) {
      return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    }

    if (bookmark.cover_storage_path) {
      const cleanPath = bookmark.cover_storage_path.replace(/^\/+/, '');
      return `${CONFIG.API_BASE_URL}/api/covers/${cleanPath}`;
    }

    if (bookmark.thumbnail_url) {
      return bookmark.thumbnail_url;
    }

    return null;
  }

  private static async readPersistedPreview(url: string): Promise<{ platform: string; title: string | null; description: string | null; imageUrl: string | null } | null> {
    try {
      const stored = await browser.storage.local.get(this.PREVIEW_CACHE_KEY);
      const map = (stored?.[this.PREVIEW_CACHE_KEY] || {}) as Record<string, { data: any; expiresAt: number }>;
      const entry = map[url];
      if (entry && entry.expiresAt > Date.now() && entry.data) {
        return entry.data;
      }
    } catch {}
    return null;
  }

  private static async writePersistedPreview(
    url: string,
    data: { platform: string; title: string | null; description: string | null; imageUrl: string | null }
  ): Promise<void> {
    try {
      const stored = await browser.storage.local.get(this.PREVIEW_CACHE_KEY);
      const map = { ...((stored?.[this.PREVIEW_CACHE_KEY] || {}) as Record<string, { data: any; expiresAt: number }>) };
      const now = Date.now();

      for (const key of Object.keys(map)) {
        if (!map[key] || map[key].expiresAt <= now) {
          delete map[key];
        }
      }

      map[url] = {
        data,
        expiresAt: now + (data.imageUrl ? this.TTL_WITH_IMAGE_MS : this.TTL_NO_IMAGE_MS)
      };

      const keys = Object.keys(map);
      if (keys.length > this.MAX_CACHED_PREVIEWS) {
        const overflow = keys.length - this.MAX_CACHED_PREVIEWS;
        for (let i = 0; i < overflow; i++) {
          delete map[keys[i]];
        }
      }

      await browser.storage.local.set({ [this.PREVIEW_CACHE_KEY]: map });
    } catch {}
  }

  /**
   * Resolve link preview (Client-side YouTube + browser.storage.local persistent cache + Cloudflare Worker fallback)
   */
  static async getLinkPreview(url: string | null | undefined): Promise<{ platform: string; title: string | null; description: string | null; imageUrl: string | null } | null> {
    if (!url) return null;

    let promise = this.previewMemoryCache.get(url);
    if (promise) return promise;

    promise = (async () => {
      // 1. YouTube instant client-side resolution
      const ytId = this.extractYouTubeVideoId(url);
      if (ytId) {
        return {
          platform: 'youtube',
          title: null,
          description: null,
          imageUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
        };
      }

      // 2. Persistent extension storage cache check (prevents re-fetching every popup/tab open)
      const persisted = await this.readPersistedPreview(url);
      if (persisted) {
        return persisted;
      }

      // 3. Fetch display preview from worker
      try {
        const res = await fetch(`${CONFIG.API_BASE_URL}/api/link-preview?url=${encodeURIComponent(url)}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5000)
        });

        if (!res.ok) return null;
        const json = await res.json();
        if (json?.success && json.data) {
          const preview = {
            platform: json.data.platform || 'website',
            title: json.data.title || null,
            description: json.data.description || null,
            imageUrl: json.data.imageUrl || null
          };
          await this.writePersistedPreview(url, preview);
          return preview;
        }
      } catch {
        // Fallback gracefully on timeout / network error
      }
      return null;
    })();

    this.previewMemoryCache.set(url, promise);
    return promise;
  }

  /**
   * Trigger Cloudflare Worker AI Enrichment endpoint
   */
  private static async triggerWorkerEnrichment(bookmarkId: string, token: string): Promise<boolean> {
    try {
      const res = await fetch(`${CONFIG.API_BASE_URL}/api/bookmarks/${bookmarkId}/enrich`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(6000)
      });
      return res.ok || res.status === 202;
    } catch {
      return false;
    }
  }

  /**
   * Process all pending offline operations when user is online & authenticated
   */
  static async processPendingQueue(): Promise<number> {
    const auth = await AuthService.getAuthStatus();
    if (!auth.isAuthenticated || !auth.user) {
      return 0;
    }

    const pending = await PendingQueueService.getPending();
    if (!pending.length) return 0;

    let processedCount = 0;

    for (const item of pending) {
      try {
        const res = await this.saveBookmark({
          url: item.url,
          title: item.title,
          sourceType: item.sourceType,
          sourcePageUrl: item.sourcePageUrl,
          faviconUrl: item.faviconUrl
        });

        if (res.success && !res.isPendingOffline) {
          await PendingQueueService.remove(item.id);
          processedCount++;
        }
      } catch {
        // Keep in queue for next cycle
      }
    }

    return processedCount;
  }
}
