import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Search as SearchIcon, X } from 'lucide-react';
import type { Bookmark } from '../../types/index.js';
import { DesktopBookmarkCard } from './DesktopBookmarkCard.js';

interface SearchScreenProps {
  bookmarks: Bookmark[];
  selectedBookmarkId?: string;
  onSelectBookmark: (bookmark: Bookmark) => void;
  onToggleFavorite: (bookmark: Bookmark, e: React.MouseEvent) => void;
}

export const SearchScreen: React.FC<SearchScreenProps> = ({
  bookmarks,
  selectedBookmarkId,
  onSelectBookmark,
  onToggleFavorite
}) => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // 150ms debounce
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query.trim().toLowerCase());
    }, 150);
    return () => clearTimeout(handler);
  }, [query]);

  // Client-side search across title, URL, summary, description, and tags
  const results = useMemo(() => {
    if (!debouncedQuery) return [];

    return bookmarks.filter((b) => {
      const title = (b.title || '').toLowerCase();
      const url = (b.original_url || '').toLowerCase();
      const summary = (b.summary || '').toLowerCase();
      const desc = (b.description || '').toLowerCase();
      const cat = (b.category || '').toLowerCase();
      const tags = (b.tags || []).join(' ').toLowerCase();

      return (
        title.includes(debouncedQuery) ||
        url.includes(debouncedQuery) ||
        summary.includes(debouncedQuery) ||
        desc.includes(debouncedQuery) ||
        cat.includes(debouncedQuery) ||
        tags.includes(debouncedQuery)
      );
    });
  }, [bookmarks, debouncedQuery]);

  const handleClear = () => {
    setQuery('');
    setDebouncedQuery('');
    inputRef.current?.focus();
  };

  return (
    <div className="flex flex-col flex-1 p-6 lg:p-8 max-w-7xl mx-auto w-full">
      {/* Top Search Input Bar */}
      <div className="pb-6 border-b border-[var(--border-subtle)] space-y-4">
        <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
          Search
        </h1>

        <div className="relative max-w-2xl">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[var(--text-muted)]">
            <SearchIcon className="w-4 h-4" />
          </div>

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, URL, summary, tags, or category..."
            className="w-full pl-10 pr-10 py-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] focus:border-[var(--text-primary)] outline-none text-[13.5px] text-[var(--text-primary)] transition-all placeholder:text-[var(--text-muted)] shadow-2xs"
          />

          {query && (
            <button
              type="button"
              onClick={handleClear}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {debouncedQuery && (
          <p className="text-[12px] font-mono text-[var(--text-muted)]">
            Found {results.length} {results.length === 1 ? 'match' : 'matches'} for "{debouncedQuery}"
          </p>
        )}
      </div>

      {/* Results or Empty States */}
      <div className="pt-6 flex-1">
        {!debouncedQuery ? (
          <div className="py-24 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center mb-3 text-[var(--text-muted)]">
              <SearchIcon className="w-6 h-6" />
            </div>
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
              Search your library
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1 max-w-sm">
              Type any keywords, URLs, topics or tags to instantly find what you saved.
            </p>
          </div>
        ) : results.length === 0 ? (
          <div className="py-24 flex flex-col items-center justify-center text-center">
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
              No results found
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1 max-w-sm">
              No bookmarks matched "{debouncedQuery}". Try another keyword or check spelling.
            </p>
          </div>
        ) : (
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4 [column-fill:_balance]">
            {results.map((bookmark) => (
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
