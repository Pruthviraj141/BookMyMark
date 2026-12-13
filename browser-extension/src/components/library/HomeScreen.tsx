import React, { useMemo } from 'react';
import type { Bookmark } from '../../types/index.js';
import { DesktopBookmarkCard } from './DesktopBookmarkCard.js';

interface HomeScreenProps {
  bookmarks: Bookmark[];
  loading: boolean;
  selectedPlatform: string;
  onSelectPlatform: (platform: string) => void;
  selectedBookmarkId?: string;
  onSelectBookmark: (bookmark: Bookmark) => void;
  onToggleFavorite: (bookmark: Bookmark, e: React.MouseEvent) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  bookmarks,
  loading,
  selectedPlatform,
  onSelectPlatform,
  selectedBookmarkId,
  onSelectBookmark,
  onToggleFavorite
}) => {
  // Derive dynamic platforms solely from real saved bookmarks
  const availablePlatforms = useMemo(() => {
    const set = new Set<string>();
    bookmarks.forEach((b) => {
      if (b.platform) set.add(b.platform.toLowerCase());
    });
    return Array.from(set);
  }, [bookmarks]);

  // Filter bookmarks by platform
  const filteredBookmarks = useMemo(() => {
    if (selectedPlatform === 'all') return bookmarks;
    return bookmarks.filter((b) => (b.platform || '').toLowerCase() === selectedPlatform);
  }, [bookmarks, selectedPlatform]);

  const platformLabels: Record<string, string> = {
    youtube: 'YouTube',
    instagram: 'Instagram',
    x: 'X',
    reddit: 'Reddit',
    tiktok: 'TikTok',
    website: 'Web'
  };

  return (
    <div className="flex flex-col flex-1 p-6 lg:p-8 max-w-7xl mx-auto w-full">
      {/* Top Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
            Home
          </h1>
          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
            {bookmarks.length} {bookmarks.length === 1 ? 'bookmark' : 'bookmarks'} in your library
          </p>
        </div>

        {/* Dynamic Platform Filters (Derived from actual user data, NO category chips!) */}
        {availablePlatforms.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-none">
            <button
              type="button"
              onClick={() => onSelectPlatform('all')}
              className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium transition-all cursor-pointer shrink-0 ${
                selectedPlatform === 'all'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] shadow-2xs'
                  : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
              }`}
            >
              All ({bookmarks.length})
            </button>

            {availablePlatforms.map((plat) => {
              const count = bookmarks.filter((b) => (b.platform || '').toLowerCase() === plat).length;
              const isSelected = selectedPlatform === plat;
              return (
                <button
                  key={plat}
                  type="button"
                  onClick={() => onSelectPlatform(plat)}
                  className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium transition-all cursor-pointer shrink-0 ${
                    isSelected
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] shadow-2xs'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  {platformLabels[plat] || plat} ({count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Responsive Waterfall Gallery Content */}
      <div className="pt-6 flex-1">
        {loading ? (
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                style={{ breakInside: 'avoid' }}
                className="inline-block w-full mb-4 h-64 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] animate-pulse"
              />
            ))}
          </div>
        ) : filteredBookmarks.length === 0 ? (
          <div className="py-24 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center mb-3 text-[var(--text-muted)]">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                <path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
              {selectedPlatform === 'all' ? 'No bookmarks yet' : 'No bookmarks on this platform'}
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1 max-w-sm">
              Save links, videos or social posts using the extension icon or Alt+Shift+B shortcut.
            </p>
          </div>
        ) : (
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4 [column-fill:_balance]">
            {filteredBookmarks.map((bookmark) => (
              <DesktopBookmarkCard
                key={bookmark.id}
                bookmark={bookmark}
                isSelected={selectedBookmarkId === bookmark.id}
                onClick={onSelectBookmark}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
