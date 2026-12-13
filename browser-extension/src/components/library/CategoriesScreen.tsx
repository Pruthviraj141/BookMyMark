import React, { useState, useMemo } from 'react';
import { ArrowLeft, Layers } from 'lucide-react';
import type { Bookmark } from '../../types/index.js';
import { DesktopBookmarkCard } from './DesktopBookmarkCard.js';
import { getCategoryTheme } from '../../utils/category-themes.js';
import { ProductionBookmarksService } from '../../services/production-bookmarks.service.js';

interface CategoriesScreenProps {
  bookmarks: Bookmark[];
  loading: boolean;
  selectedBookmarkId?: string;
  onSelectBookmark: (bookmark: Bookmark) => void;
  onToggleFavorite: (bookmark: Bookmark, e: React.MouseEvent) => void;
}

interface CategoryInfo {
  name: string;
  count: number;
  previewUrl: string | null;
  items: Bookmark[];
}

export const CategoriesScreen: React.FC<CategoriesScreenProps> = ({
  bookmarks,
  loading,
  selectedBookmarkId,
  onSelectBookmark,
  onToggleFavorite
}) => {
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  // Derive categories strictly from real saved bookmark records
  const categories = useMemo(() => {
    const map = new Map<string, { count: number; previewUrl: string | null; items: Bookmark[] }>();

    for (const b of bookmarks) {
      const cat = b.category?.trim();
      if (!cat) continue;

      const existing = map.get(cat) || { count: 0, previewUrl: null, items: [] };
      existing.count += 1;
      existing.items.push(b);
      const coverUrl = ProductionBookmarksService.getCoverUrl(b);
      if (!existing.previewUrl && coverUrl) {
        existing.previewUrl = coverUrl;
      }
      map.set(cat, existing);
    }

    const list: CategoryInfo[] = [];
    map.forEach((val, key) => {
      list.push({
        name: key,
        count: val.count,
        previewUrl: val.previewUrl,
        items: val.items
      });
    });

    // Sort by count descending
    return list.sort((a, b) => b.count - a.count);
  }, [bookmarks]);

  // If viewing a drilled-down category
  if (activeCategory) {
    const categoryData = categories.find((c) => c.name === activeCategory);
    const categoryBookmarks = categoryData ? categoryData.items : [];
    const theme = getCategoryTheme(activeCategory);
    const Icon = theme.icon;

    return (
      <div className="flex flex-col flex-1 p-6 lg:p-8 max-w-7xl mx-auto w-full">
        {/* Category Header with Back Button */}
        <div className="flex items-center justify-between pb-5 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveCategory(null)}
              className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5 text-[12px] font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Categories</span>
            </button>
            <div className="flex items-center gap-2.5">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${theme.badgeBg}`}>
                <Icon className="w-4 h-4" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                {activeCategory}
              </h1>
            </div>
          </div>

          <span className="text-[12px] font-mono text-[var(--text-muted)]">
            {categoryBookmarks.length} {categoryBookmarks.length === 1 ? 'bookmark' : 'bookmarks'}
          </span>
        </div>

        {/* Filtered Bookmarks Waterfall Gallery */}
        <div className="pt-6 flex-1">
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4 [column-fill:_balance]">
            {categoryBookmarks.map((bookmark) => (
              <DesktopBookmarkCard
                key={bookmark.id}
                bookmark={bookmark}
                isSelected={selectedBookmarkId === bookmark.id}
                onClick={onSelectBookmark}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 p-6 lg:p-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="pb-5 border-b border-[var(--border-subtle)]">
        <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
          Categories
        </h1>
        <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
          {categories.length} {categories.length === 1 ? 'category' : 'categories'} categorized by AI
        </p>
      </div>

      {/* Responsive Visual Category Grid (Matching Android rich identity) */}
      <div className="pt-6 flex-1">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-44 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]" />
            ))}
          </div>
        ) : categories.length === 0 ? (
          <div className="py-24 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center mb-3 text-[var(--text-muted)]">
              <Layers className="w-6 h-6" />
            </div>
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
              No categories yet
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1 max-w-sm">
              As you save bookmarks, AI automatically organizes them into smart categories here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {categories.map((cat) => {
              const theme = getCategoryTheme(cat.name);
              const Icon = theme.icon;

              return (
                <div
                  key={cat.name}
                  onClick={() => setActiveCategory(cat.name)}
                  className={`group relative rounded-2xl p-5 bg-gradient-to-br ${theme.gradient} border border-white/10 hover:border-white/30 text-white shadow-sm hover:shadow-md hover:scale-[1.01] active:scale-[0.99] transition-all duration-200 cursor-pointer overflow-hidden flex flex-col justify-between min-h-[160px] select-none`}
                >
                  <div className="flex items-start justify-between relative z-10">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${theme.badgeBg} shrink-0`}>
                        <Icon className="w-5 h-5 text-white" />
                      </div>
                      <div className="text-left">
                        <h3 className="text-[17px] font-bold text-white tracking-tight leading-snug drop-shadow-xs">
                          {cat.name}
                        </h3>
                        <span className="text-[11.5px] text-white/80 font-mono">
                          {cat.count} {cat.count === 1 ? 'bookmark' : 'bookmarks'}
                        </span>
                      </div>
                    </div>

                    <span className="text-[11.5px] font-medium text-white/70 group-hover:text-white group-hover:translate-x-1 transition-all">
                      View →
                    </span>
                  </div>

                  {/* Thumbnail preview strip */}
                  <div className="relative z-10 flex items-center gap-2 mt-4 pt-3 border-t border-white/10">
                    <div className="flex -space-x-2 overflow-hidden">
                      {cat.items.slice(0, 3).map((item, idx) => (
                        <div
                          key={idx}
                          className="w-7 h-7 rounded-lg border-2 border-black/40 bg-black/30 flex items-center justify-center text-[10px] font-bold text-white/80 overflow-hidden shrink-0"
                        >
                          {item.thumbnail_url ? (
                            <img src={item.thumbnail_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span>{item.platform?.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                      ))}
                    </div>
                    <span className="text-[11px] text-white/70 font-mono ml-2">
                      {cat.items.length > 3 ? `+${cat.items.length - 3} more` : 'Browse collection'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
