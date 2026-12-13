import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CoverService, MAX_COVER_BYTES } from '../src/services/cover.service.js';

describe('CoverService (<= 100 KB Storage & Adaptive Compression)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects private/unsafe SSRF image URLs', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await CoverService.fetchAndFitCover('http://127.0.0.1/secret.jpg', 'website');
    expect(res).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps images <= 100 KB directly without extra compression hops', async () => {
    const smallBytes = new Uint8Array(45 * 1024).fill(7);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(smallBytes, {
        status: 200,
        headers: { 'content-type': 'image/jpeg', 'content-length': String(smallBytes.byteLength) }
      })
    );

    const fitted = await CoverService.fetchAndFitCover('https://cdn.example.com/reel.jpg', 'instagram');
    expect(fitted).not.toBeNull();
    expect(fitted?.compressed).toBe(false);
    expect(fitted?.ext).toBe('jpg');
    expect(fitted?.bytes.byteLength).toBe(45 * 1024);
  });

  it('downscales images > 100 KB via adaptive WebP ladder until <= 100 KB', async () => {
    const largeBytes = new Uint8Array(240 * 1024).fill(3);
    const compressedWebp = new Uint8Array(32 * 1024).fill(9);

    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(largeBytes, {
          status: 200,
          headers: { 'content-type': 'image/png', 'content-length': String(largeBytes.byteLength) }
        })
      )
      .mockResolvedValueOnce(
        new Response(compressedWebp, {
          status: 200,
          headers: { 'content-type': 'image/webp' }
        })
      );

    const fitted = await CoverService.fetchAndFitCover('https://example.com/poster.png', 'website');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fitted).not.toBeNull();
    expect(fitted?.compressed).toBe(true);
    expect(fitted?.ext).toBe('webp');
    expect(fitted?.bytes.byteLength).toBeLessThanOrEqual(MAX_COVER_BYTES);
  });

  it('skips storage upload for YouTube bookmarks', async () => {
    const mockSupabase = { storage: { from: vi.fn() } } as any;
    const result = await CoverService.persistCoverToStorage({
      supabase: mockSupabase,
      userId: '11111111-1111-1111-1111-111111111111',
      bookmarkId: '22222222-2222-2222-2222-222222222222',
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      platform: 'youtube'
    });
    expect(result).toBeNull();
    expect(mockSupabase.storage.from).not.toHaveBeenCalled();
  });
});

