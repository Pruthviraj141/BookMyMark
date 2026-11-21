import React, { useMemo } from 'react';
import { Heart } from 'lucide-react';
import type { Bookmark } from '../../types/index.js';
import { DesktopBookmarkCard } from './DesktopBookmarkCard.js';

interface FavoritesScreenProps {
  bookmarks: Bookmark[];
  loading: boolean;
  selectedBookmarkId?: string;
  onSelectBookmark: (bookmark: Bookmark) => void;
  onToggleFavorite: (bookmark: Bookmark, e: React.MouseEvent) => void;
}

export const FavoritesScreen: React.FC<FavoritesScreenProps> = ({
  bookmarks,
  loading,
  selectedBookmarkId,
  onSelectBookmark,
  onToggleFavorite
}) => {
  const favorites = useMemo(() => {
    return bookmarks.filter((b) => b.is_favorite);
  }, [bookmarks]);

  return (
    <div className="flex flex-col flex-1 p-6 max-w-7xl mx-auto w-full">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-5 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Favorites
          </h1>
          <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
            {favorites.length} {favorites.length === 1 ? 'favorite item' : 'favorite items'}
          </p>
        </div>
      </div>

      {/* Grid of Favorites */}
      <div className="pt-6 flex-1">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-64 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]" />
            ))}
          </div>
        ) : favorites.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center mb-3 text-[var(--text-muted)]">
              <Heart className="w-6 h-6" />
            </div>
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              No favorites yet
            </h3>
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 max-w-sm">
              Click the heart icon on any bookmark to pin your favorite articles, videos, and links here.
            </p>
          </div>
        ) : (
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4 [column-fill:_balance]">
            {favorites.map((bookmark) => (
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
