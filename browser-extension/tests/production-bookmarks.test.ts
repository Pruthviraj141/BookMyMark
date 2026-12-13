import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock storage
let mockStorage: Record<string, any> = {};

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: mockStorage[key] })),
        set: vi.fn(async (obj: Record<string, any>) => {
          Object.assign(mockStorage, obj);
        }),
        remove: vi.fn(async (key: string) => {
          delete mockStorage[key];
        })
      }
    },
    action: {
      setBadgeText: vi.fn(async () => {}),
      setBadgeBackgroundColor: vi.fn(async () => {})
    }
  }
}));

// Mock Supabase
let mockUser: any = { id: 'user-uuid-1234', email: 'test@bookmymark.app' };
let mockToken: string | null = 'mock-jwt-token';
let mockDbBookmarks: any[] = [];
let shouldFailInsert = false;
let insertErrorCode: string | null = null;

vi.mock('../src/services/auth.service.js', () => ({
  AuthService: {
    getAuthStatus: vi.fn(async () => ({
      isAuthenticated: Boolean(mockUser),
      user: mockUser,
      token: mockToken
    }))
  }
}));

vi.mock('../src/services/supabase-client.js', () => ({
  getSupabase: () => ({
    from: (_table: string) => ({
      insert: (record: any) => ({
        select: () => ({
          single: async () => {
            if (shouldFailInsert) {
              return { data: null, error: { code: insertErrorCode || '500', message: 'DB Error' } };
            }
            // Check unique constraint violation
            const duplicate = mockDbBookmarks.find(
              (b) => b.user_id === record.user_id && b.normalized_url === record.normalized_url
            );
            if (duplicate) {
              return { data: null, error: { code: '23505', message: 'Duplicate bookmark' } };
            }
            mockDbBookmarks.push(record);
            return { data: record, error: null };
          }
        })
      }),
      select: (_cols?: string, options?: { count?: string; head?: boolean }) => {
        let filters: { col: string; val: any }[] = [];
        const builder = {
          eq: (col: string, val: any) => {
            filters.push({ col, val });
            return builder;
          },
          order: () => builder,
          limit: async (limit: number) => {
            let matches = [...mockDbBookmarks];
            for (const f of filters) {
              matches = matches.filter((b) => b[f.col] === f.val);
            }
            return { data: matches.slice(0, limit), error: null };
          },
          maybeSingle: async () => {
            let matches = [...mockDbBookmarks];
            for (const f of filters) {
              matches = matches.filter((b) => b[f.col] === f.val);
            }
            return { data: matches[0] || null, error: null };
          },
          then: (resolve: any) => {
            let matches = [...mockDbBookmarks];
            for (const f of filters) {
              matches = matches.filter((b) => b[f.col] === f.val);
            }
            if (options?.head) {
              return Promise.resolve(resolve({ count: matches.length, data: null, error: null }));
            }
            return Promise.resolve(resolve({ data: matches, count: matches.length, error: null }));
          }
        };
        return builder;
      },
      update: (updates: any) => {
        let filters: { col: string; val: any }[] = [];
        const builder = {
          eq: (col: string, val: any) => {
            filters.push({ col, val });
            return builder;
          },
          select: () => ({
            single: async () => {
              const item = mockDbBookmarks.find((b) => filters.every((f) => b[f.col] === f.val));
              if (item) Object.assign(item, updates);
              return { data: item || null, error: null };
            }
          }),
          then: (resolve: any) => {
            const item = mockDbBookmarks.find((b) => filters.every((f) => b[f.col] === f.val));
            if (item) Object.assign(item, updates);
            return Promise.resolve(resolve({ data: null, error: null }));
          }
        };
        return builder;
      },
      delete: () => {
        let filters: { col: string; val: any }[] = [];
        const builder = {
          eq: (col: string, val: any) => {
            filters.push({ col, val });
            return builder;
          },
          then: (resolve: any) => {
            mockDbBookmarks = mockDbBookmarks.filter((b) => !filters.every((f) => b[f.col] === f.val));
            return Promise.resolve(resolve({ data: null, error: null }));
          }
        };
        return builder;
      }
    })
  })
}));

// Mock fetch for Cloudflare Worker enrichment endpoint
global.fetch = vi.fn(async () => ({
  ok: true,
  status: 202,
  json: async () => ({ success: true, message: 'Enrichment accepted' })
})) as any;

import { ProductionBookmarksService } from '../src/services/production-bookmarks.service.js';
import { PendingQueueService } from '../src/services/pending-queue.service.js';
import { normalizeUrlForProduction } from '../src/utils/url-validator.js';

describe('Production Bookmarks Service', () => {
  beforeEach(() => {
    mockStorage = {};
    mockDbBookmarks = [];
    mockUser = { id: 'user-uuid-1234', email: 'test@bookmymark.app' };
    mockToken = 'mock-jwt-token';
    shouldFailInsert = false;
    insertErrorCode = null;
    vi.clearAllMocks();
  });

  it('should save a valid webpage directly to Supabase production schema', async () => {
    const res = await ProductionBookmarksService.saveBookmark({
      url: 'https://news.ycombinator.com',
      title: 'Hacker News',
      sourceType: 'page'
    });

    expect(res.success).toBe(true);
    expect(res.isDuplicate).toBe(false);
    expect(res.bookmark).toBeDefined();
    expect(res.bookmark?.user_id).toBe('user-uuid-1234');
    expect(res.bookmark?.original_url).toBe('https://news.ycombinator.com');
    expect(res.bookmark?.normalized_url).toBe('https://news.ycombinator.com');
    expect(res.bookmark?.platform).toBe('website');
    expect(res.bookmark?.thumbnail_url).toBeNull(); // No image persistence
    expect(res.bookmark?.ai_status).toBe('pending');
    expect(res.enrichmentTriggered).toBe(true);
  });

  it('should normalize tracking parameters matching mobile BookmarksService', () => {
    const raw = 'https://example.com/post?utm_source=twitter&utm_medium=social&fbclid=12345&id=99#content';
    const normalized = normalizeUrlForProduction(raw);
    expect(normalized).toBe('https://example.com/post?id=99');
    expect(normalized).not.toContain('utm_source');
    expect(normalized).not.toContain('fbclid');
    expect(normalized).not.toContain('#content');
  });

  it('should handle duplicate URL saving by returning existing record with isDuplicate true', async () => {
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

    // First save
    const first = await ProductionBookmarksService.saveBookmark({
      url,
      sourceType: 'link'
    });
    expect(first.success).toBe(true);
    expect(first.isDuplicate).toBe(false);

    // Second save (triggers 23505 duplicate constraint)
    const second = await ProductionBookmarksService.saveBookmark({
      url,
      sourceType: 'link'
    });

    expect(second.success).toBe(true);
    expect(second.isDuplicate).toBe(true);
    expect(second.bookmark?.id).toBe(first.bookmark?.id);
  });

  it('should queue locally in pending storage if user is not authenticated', async () => {
    mockUser = null;
    mockToken = null;

    const res = await ProductionBookmarksService.saveBookmark({
      url: 'https://github.com/trending',
      title: 'GitHub Trending',
      sourceType: 'page'
    });

    expect(res.success).toBe(true);
    expect(res.isPendingOffline).toBe(true);

    const pending = await PendingQueueService.getPending();
    expect(pending.length).toBe(1);
    expect(pending[0].url).toBe('https://github.com/trending');
  });

  it('should drain and sync pending queue when authenticated', async () => {
    // Add pending item
    await PendingQueueService.enqueue({
      url: 'https://example.com/pending-sync',
      title: 'Pending Item',
      sourceType: 'page'
    });

    expect(await PendingQueueService.getCount()).toBe(1);

    // User is logged in, process queue
    const synced = await ProductionBookmarksService.processPendingQueue();
    expect(synced).toBe(1);
    expect(await PendingQueueService.getCount()).toBe(0);
    expect(mockDbBookmarks.length).toBe(1);
    expect(mockDbBookmarks[0].original_url).toBe('https://example.com/pending-sync');
  });

  it('should reject invalid URLs without querying database', async () => {
    const res = await ProductionBookmarksService.saveBookmark({
      url: 'javascript:alert(1)',
      sourceType: 'page'
    });

    expect(res.success).toBe(false);
    expect(res.error).toBeDefined();
    expect(mockDbBookmarks.length).toBe(0);
  });

  it('should correctly extract YouTube video IDs from various formats client-side', () => {
    expect(ProductionBookmarksService.extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(ProductionBookmarksService.extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(ProductionBookmarksService.extractYouTubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(ProductionBookmarksService.extractYouTubeVideoId('https://example.com/not-youtube')).toBeNull();
  });

  it('should resolve YouTube previews client-side without worker fetch', async () => {
    const preview = await ProductionBookmarksService.getLinkPreview('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(preview).toBeDefined();
    expect(preview?.platform).toBe('youtube');
    expect(preview?.imageUrl).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  });

  it('should toggle favorite status in database', async () => {
    mockDbBookmarks.push({
      id: 'bmk-fav-1',
      user_id: 'user-uuid-1234',
      original_url: 'https://example.com/fav',
      is_favorite: false
    });

    const success = await ProductionBookmarksService.toggleFavorite('bmk-fav-1', true);
    expect(success).toBe(true);
    expect(mockDbBookmarks[0].is_favorite).toBe(true);
  });

  it('should delete a bookmark from database', async () => {
    mockDbBookmarks.push({
      id: 'bmk-del-1',
      user_id: 'user-uuid-1234',
      original_url: 'https://example.com/delete-me'
    });
    expect(mockDbBookmarks.length).toBe(1);

    const success = await ProductionBookmarksService.deleteBookmark('bmk-del-1');
    expect(success).toBe(true);
    expect(mockDbBookmarks.length).toBe(0);
  });

  it('should list all bookmarks filtered by category and favorite', async () => {
    mockDbBookmarks.push(
      { id: '1', user_id: 'user-uuid-1234', original_url: 'https://a.com', category: 'Tech', is_favorite: true },
      { id: '2', user_id: 'user-uuid-1234', original_url: 'https://b.com', category: 'Design', is_favorite: false },
      { id: '3', user_id: 'user-uuid-1234', original_url: 'https://c.com', category: 'Tech', is_favorite: false }
    );

    const techBookmarks = await ProductionBookmarksService.listAllBookmarks({ category: 'Tech' });
    expect(techBookmarks.length).toBe(2);

    const favBookmarks = await ProductionBookmarksService.listAllBookmarks({ is_favorite: true });
    expect(favBookmarks.length).toBe(1);
    expect(favBookmarks[0].id).toBe('1');
  });

  it('should return exact total count of user bookmarks', async () => {
    mockDbBookmarks.push(
      { id: '1', user_id: 'user-uuid-1234', original_url: 'https://a.com' },
      { id: '2', user_id: 'user-uuid-1234', original_url: 'https://b.com' },
      { id: '3', user_id: 'other-user', original_url: 'https://c.com' }
    );

    const count = await ProductionBookmarksService.getTotalCount();
    expect(count).toBe(2);
  });
});
