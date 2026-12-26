import { supabase } from '../config/supabase.js';
import { LocalDbService } from './local-db.service.js';
import { EnrichmentService } from './enrichment.service.js';
import { cleanCaption } from '../utils/text.js';
import { bookmarkEvents } from './bookmarkEvents.js';
import type { Bookmark, Platform } from '../types/index.js';

export class BookmarksService {
  /**
   * Helper: Normalize URL
   */
  private static normalizeUrl(rawUrl: string): string {
    try {
      const url = new URL(rawUrl.trim());
      url.hash = '';
      const trackingParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid', 'igshid'];
      trackingParams.forEach((p) => url.searchParams.delete(p));
      return url.toString().replace(/\/$/, '');
    } catch {
      return rawUrl.trim();
    }
  }

  /**
   * Helper: Detect Platform
   */
  private static detectPlatform(url: string): Platform {
    const l = url.toLowerCase();
    if (l.includes('instagram.com')) return 'instagram';
    if (l.includes('twitter.com') || l.includes('x.com')) return 'x';
    if (l.includes('youtube.com') || l.includes('youtu.be')) return 'youtube';
    if (l.includes('tiktok.com')) return 'tiktok';
    if (l.includes('reddit.com')) return 'reddit';
    return 'website';
  }

  static getDefaultTitle(platform: Platform, url: string): string {
    switch (platform) {
      case 'instagram':
        return 'Instagram Reel';
      case 'x':
        return 'X Post';
      case 'youtube':
        return 'YouTube Video';
      case 'reddit':
        return 'Reddit Post';
      case 'tiktok':
        return 'TikTok Video';
      default:
        try {
          return new URL(url).hostname.replace('www.', '');
        } catch {
          return 'Saved Bookmark';
        }
    }
  }

  static normalizeBookmarkRow(row: any): Bookmark {
    if (!row) return row;
    const rawUrl = row.original_url || row.url || '';
    const platform: Platform = row.platform || 'website';
    const isUrl = (s?: string | null) => Boolean(s && (s.startsWith('http://') || s.startsWith('https://') || s.includes('://')));
    const rawText = row.title || row.shared_text;
    const cleaned = cleanCaption(rawText);
    const cleanTitle = cleaned && !isUrl(cleaned)
      ? cleaned.slice(0, 90)
      : BookmarksService.getDefaultTitle(platform, rawUrl);

    return {
      ...row,
      url: rawUrl,
      original_url: rawUrl,
      title: cleanTitle,
      summary: row.summary ? cleanCaption(row.summary) : row.summary,
      description: row.description ? cleanCaption(row.description) : row.description
    };
  }

  /**
   * 1. CREATE BOOKMARK
   * - Saves to local storage immediately (0ms instant response).
   * - Inserts directly into Supabase PostgreSQL.
   * - Triggers Cloudflare Worker AI enrichment.
   */
  static async createBookmark(
    userId: string,
    token: string,
    data: {
      url: string;
      sharedText?: string | null;
      title?: string | null;
      notes?: string | null;
    }
  ): Promise<Bookmark> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const normalized = this.normalizeUrl(data.url);
    const platform = this.detectPlatform(data.url);

    const cleanedShared = cleanCaption(data.sharedText);
    const cleanInitialTitle = data.title && !data.title.startsWith('http')
      ? cleanCaption(data.title)
      : (cleanedShared
          ? cleanedShared.slice(0, 90)
          : this.getDefaultTitle(platform, data.url));

    const newBookmark: Bookmark = {
      id,
      user_id: userId,
      url: data.url,
      original_url: data.url,
      normalized_url: normalized,
      platform,
      title: cleanInitialTitle,
      description: cleanedShared || null,
      shared_text: cleanedShared || null,
      thumbnail_url: null, // Critical: No image persistence
      notes: data.notes || null,
      summary: null,
      category: 'Other',
      tags: [],
      ai_status: 'pending',
      created_at: now,
      updated_at: now,
      synced_at: now
    };

    // 1. Instant local store update
    LocalDbService.upsertBookmark(userId, newBookmark);

    // 2. Direct Supabase INSERT
    try {
      const { data: inserted, error } = await supabase
        .from('bookmarks')
        .insert({
          id,
          user_id: userId,
          original_url: data.url,
          normalized_url: normalized,
          platform,
          title: newBookmark.title,
          description: newBookmark.description,
          shared_text: newBookmark.shared_text,
          notes: newBookmark.notes,
          thumbnail_url: null,
          ai_status: 'pending',
          tags: [],
          created_at: now,
          updated_at: now,
          synced_at: now
        })
        .select()
        .single();

      if (error) {
        // If unique constraint violation (duplicate URL for user)
        if (error.code === '23505') {
          const { data: existing } = await supabase
            .from('bookmarks')
            .select('*')
            .eq('user_id', userId)
            .eq('normalized_url', normalized)
            .maybeSingle();
          if (existing) {
            LocalDbService.removeBookmark(userId, id);
            LocalDbService.upsertBookmark(userId, existing);
            return existing;
          }
        }
        throw error;
      }

      const activeRecord = inserted || newBookmark;
      LocalDbService.upsertBookmark(userId, activeRecord);

      // 3. Trigger Cloudflare Worker AI enrichment in background
      EnrichmentService.triggerEnrichment(id, token, data.sharedText).catch(() => {});

      bookmarkEvents.emit('created', activeRecord);
      return activeRecord;
    } catch (err) {
      console.warn('Direct Supabase insert failed, enqueued for offline sync:', err);
      // Queue for offline synchronization
      LocalDbService.enqueueSyncAction(userId, {
        id,
        type: 'create',
        bookmark: newBookmark,
        timestamp: Date.now()
      });
      bookmarkEvents.emit('created', newBookmark);
      return newBookmark;
    }
  }

  /**
   * 2. LIST BOOKMARKS
   * Direct Supabase query with local cache fallback and background sync.
   */
  static async listBookmarks(
    userId: string,
    params?: {
      category?: string;
      platform?: string;
      is_favorite?: boolean;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ bookmarks: Bookmark[]; total: number; fromCache?: boolean }> {
    // 1. Direct Supabase Query
    try {
      let query = supabase
        .from('bookmarks')
        .select('*', { count: 'exact' })
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (params?.category && params.category !== 'All') {
        query = params.category === 'Other'
          ? query.or('category.eq.Other,category.is.null,category.eq.""')
          : query.eq('category', params.category);
      }

      if (params?.platform && params.platform !== 'all') {
        query = query.eq('platform', params.platform);
      }

      if (params?.is_favorite) {
        query = query.eq('is_favorite', true);
      }

      if (params?.limit) {
        const offset = params.offset || 0;
        query = query.range(offset, offset + params.limit - 1);
      }

      const { data, count, error } = await query;
      if (error) throw error;

      const remoteBookmarks = (data || []).map((b) => this.normalizeBookmarkRow(b));
      // Cache fresh bookmarks locally if this was an unfiltered query
      if (!params?.offset && !params?.category && (!params?.platform || params.platform === 'all') && !params?.is_favorite) {
        LocalDbService.saveBookmarks(userId, remoteBookmarks);
      }

      return {
        bookmarks: remoteBookmarks,
        total: count || remoteBookmarks.length
      };
    } catch (err) {
      console.warn('Supabase query failed, returning local cache:', err);
      let cached = LocalDbService.getBookmarks(userId).map((b) => this.normalizeBookmarkRow(b));
      if (params?.category && params.category !== 'All') {
        cached = cached.filter((b) => (b.category || 'Other') === params.category);
      }
      if (params?.platform && params.platform !== 'all') {
        cached = cached.filter((b) => b.platform === params.platform);
      }
      if (params?.is_favorite) {
        cached = cached.filter((b) => Boolean(b.is_favorite));
      }
      const offset = params?.offset ?? 0;
      return {
        bookmarks: cached.slice(offset, params?.limit ? offset + params.limit : undefined),
        total: cached.length,
        fromCache: true
      };
    }
  }

  /**
   * 3. GET SINGLE BOOKMARK
   */
  static async getBookmark(userId: string, id: string): Promise<Bookmark | null> {
    const { data, error } = await supabase
      .from('bookmarks')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) {
      const cached = LocalDbService.getBookmarks(userId).find((b) => b.id === id);
      return cached ? this.normalizeBookmarkRow(cached) : null;
    }

    return this.normalizeBookmarkRow(data);
  }

  /**
   * 4. UPDATE BOOKMARK
   */
  static async updateBookmark(
    userId: string,
    id: string,
    updates: Partial<Bookmark>
  ): Promise<Bookmark> {
    const now = new Date().toISOString();
    const updatePayload = {
      ...updates,
      updated_at: now
    };

    // 1. Instant local update
    const cached = LocalDbService.getBookmarks(userId).find((b) => b.id === id);
    if (cached) {
      LocalDbService.upsertBookmark(userId, { ...cached, ...updatePayload });
    }

    // 2. Direct Supabase UPDATE
    try {
      const { data, error } = await supabase
        .from('bookmarks')
        .update(updatePayload)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) throw error;
      if (data) LocalDbService.upsertBookmark(userId, data);
      const res = data || ({ ...(cached || {}), ...updatePayload } as Bookmark);
      bookmarkEvents.emit('updated', res);
      return res;
    } catch (err) {
      LocalDbService.enqueueSyncAction(userId, {
        id,
        type: 'update',
        bookmark: updatePayload,
        timestamp: Date.now()
      });
      const res = { ...(cached || {}), ...updatePayload } as Bookmark;
      bookmarkEvents.emit('updated', res);
      return res;
    }
  }

  /**
   * 5. DELETE BOOKMARK
   */
  static async deleteBookmark(userId: string, id: string): Promise<boolean> {
    // 1. Capture cover path before removing locally
    const existing = LocalDbService.getBookmarks(userId).find((b) => b.id === id);
    const coverPath = existing?.cover_storage_path;

    // 2. Remove from local store immediately
    LocalDbService.removeBookmark(userId, id);
    bookmarkEvents.emit('deleted', id);

    // 3. Direct Supabase DELETE + optional cover cleanup
    try {
      const { error } = await supabase
        .from('bookmarks')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      if (error) throw error;
      if (coverPath) {
        supabase.storage.from('bookmark-covers').remove([coverPath]).catch(() => {});
      }
      return true;
    } catch (err) {
      LocalDbService.enqueueSyncAction(userId, {
        id,
        type: 'delete',
        bookmark: {},
        timestamp: Date.now()
      });
      return true;
    }
  }

  /**
   * 6. SEARCH BOOKMARKS (PostgreSQL Full-Text Search with GIN Index)
   */
  static async searchBookmarks(userId: string, query: string): Promise<Bookmark[]> {
    const q = query.trim();
    if (!q) return [];

    try {
      // Primary: PostgreSQL Full-Text Search using generated search_vector and GIN index
      const { data, error } = await supabase
        .from('bookmarks')
        .select('*')
        .eq('user_id', userId)
        .textSearch('search_vector', q, {
          type: 'websearch',
          config: 'english'
        })
        .order('created_at', { ascending: false })
        .limit(40);

      if (!error && data && data.length > 0) {
        return data.map((b) => this.normalizeBookmarkRow(b));
      }

      // Secondary fallback: ILIKE search for partial substrings
      const { data: fallbackData, error: fallbackError } = await supabase
        .from('bookmarks')
        .select('*')
        .eq('user_id', userId)
        .or(`title.ilike.%${q}%,description.ilike.%${q}%,summary.ilike.%${q}%,extracted_text.ilike.%${q}%`)
        .order('created_at', { ascending: false })
        .limit(40);

      if (fallbackError) throw fallbackError;
      return (fallbackData || data || []).map((b) => this.normalizeBookmarkRow(b));
    } catch (err) {
      // Offline local search fallback
      const cached = LocalDbService.getBookmarks(userId);
      if (!cached.length) throw err;
      const lower = q.toLowerCase();
      return cached.filter(
        (b) =>
          b.title?.toLowerCase().includes(lower) ||
          b.description?.toLowerCase().includes(lower) ||
          b.summary?.toLowerCase().includes(lower) ||
          b.tags?.some((t) => t.toLowerCase().includes(lower))
      );
    }
  }

  /**
   * 7. GET CATEGORIES
   */
  static async getCategories(userId: string): Promise<{ category: string; count: number }[]> {
    try {
      const { data, error } = await supabase
        .from('bookmarks')
        .select('category')
        .eq('user_id', userId);

      if (error) throw error;

      const counts: Record<string, number> = {};
      (data || []).forEach((row) => {
        const cat = row.category || 'Other';
        counts[cat] = (counts[cat] || 0) + 1;
      });

      return Object.entries(counts).map(([category, count]) => ({ category, count }));
    } catch {
      const cached = LocalDbService.getBookmarks(userId);
      const counts: Record<string, number> = {};
      cached.forEach((b) => {
        const cat = b.category || 'Other';
        counts[cat] = (counts[cat] || 0) + 1;
      });
      return Object.entries(counts).map(([category, count]) => ({ category, count }));
    }
  }

  /**
   * 8. PROCESS OFFLINE SYNC QUEUE
   */
  static async processSyncQueue(userId: string, token: string): Promise<void> {
    const queue = LocalDbService.getSyncQueue(userId);
    if (!queue.length) return;

    for (const action of queue) {
      try {
        if (action.type === 'create') {
          const { error } = await supabase.from('bookmarks').insert({
            ...action.bookmark,
            user_id: userId
          });
          if (!error) {
            LocalDbService.removeSyncAction(userId, action.id);
            EnrichmentService.triggerEnrichment(action.id, token).catch(() => {});
          }
        } else if (action.type === 'update') {
          const { error } = await supabase
            .from('bookmarks')
            .update(action.bookmark)
            .eq('id', action.id)
            .eq('user_id', userId);
          if (!error) {
            LocalDbService.removeSyncAction(userId, action.id);
          }
        } else if (action.type === 'delete') {
          const { error } = await supabase
            .from('bookmarks')
            .delete()
            .eq('id', action.id)
            .eq('user_id', userId);
          if (!error) {
            LocalDbService.removeSyncAction(userId, action.id);
          }
        }
      } catch (err) {
        console.warn('Sync queue action error:', err);
      }
    }
  }
}
