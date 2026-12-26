import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search as SearchIcon, X, Tag as TagIcon, Loader2, ArrowLeft, AlertCircle } from 'lucide-react';
import { MasonryFeed } from '../components/MasonryFeed.js';
import { api } from '../services/api.js';
import { useToast } from '../components/ui/Toast.js';
import { bookmarkEvents } from '../services/bookmarkEvents.js';
import type { Bookmark, TagCount, Platform } from '../types/index.js';

interface SearchScreenProps {
  onSelectBookmark: (bookmark: Bookmark) => void;
  onBackToHome?: () => void;
}

type PlatformFilter = Platform | 'all';

const PLATFORMS: { id: PlatformFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'x', label: 'X' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'reddit', label: 'Reddit' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'website', label: 'Web' }
];

export const SearchScreen: React.FC<SearchScreenProps> = ({ onSelectBookmark, onBackToHome }) => {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const term = query.trim();
  const [results, setResults] = useState<Bookmark[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [tagsFailed, setTagsFailed] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformFilter>('all');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const unsubDeleted = bookmarkEvents.on('deleted', (deletedId) => {
      setResults((prev) => prev.filter((b) => b.id !== deletedId));
    });

    const unsubUpdated = bookmarkEvents.on('updated', (updated) => {
      setResults((prev) =>
        prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b))
      );
    });

    return () => {
      unsubDeleted();
      unsubUpdated();
    };
  }, []);

  useEffect(() => {
    let active = true;
    api.bookmarks.getTags().then((items) => {
      if (active) setTags([...items].sort((a, b) => b.count - a.count).slice(0, 15));
    }).catch(() => {
      if (active) setTagsFailed(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!term) return;

    // The search API does not accept an AbortSignal. Ignore late responses after edits.
    let active = true;
    const handler = setTimeout(async () => {
      try {
        const { items } = await api.bookmarks.search(term);
        if (!active) return;
        setResults(items);
        setStatus('ready');
      } catch {
        if (active) setStatus('error');
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(handler);
    };
  }, [term, retry]);

  const visibleResults = useMemo(
    () => selectedPlatform === 'all' ? results : results.filter((item) => item.platform === selectedPlatform),
    [results, selectedPlatform]
  );

  function changeQuery(value: string) {
    const nextTerm = value.trim();
    if (nextTerm !== term) {
      setStatus('loading');
      setResults([]);
    }
    if (!nextTerm) setSelectedPlatform('all');
    setQuery(value);
  }

  function clearSearch() {
    changeQuery('');
    inputRef.current?.focus();
  }

  function showAllPlatforms() {
    setSelectedPlatform('all');
    filtersRef.current?.scrollTo({ left: 0 });
  }

  const handleToggleFavorite = async (bookmark: Bookmark) => {
    const newFav = !bookmark.is_favorite;
    setResults((prev) =>
      prev.map((b) => (b.id === bookmark.id ? { ...b, is_favorite: newFav } : b))
    );
    try {
      await api.bookmarks.update(bookmark.id, { is_favorite: newFav });
      toast({
        title: newFav ? 'Added to Favorites' : 'Removed from Favorites',
        variant: 'default',
        duration: 2000
      });
    } catch {
      setResults((prev) =>
        prev.map((b) => (b.id === bookmark.id ? { ...b, is_favorite: !newFav } : b))
      );
      toast({ title: 'Couldn’t update Favorites', variant: 'error' });
    }
  };

  return (
    <div className="flex flex-col min-h-full pb-[calc(5rem+env(safe-area-inset-bottom))] bg-background transition-colors">
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur-xl px-4 pb-3 border-b border-border pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex min-h-12 items-center gap-2 mb-2">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="-ml-2 size-12 grid place-items-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer"
              aria-label="Back to library"
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </button>
          )}
          <h1 className="text-lg font-semibold text-foreground tracking-tight">Search</h1>
        </div>

        <form
          role="search"
          className="relative flex items-center"
          onSubmit={(event) => {
            event.preventDefault();
            inputRef.current?.blur();
          }}
        >
          <SearchIcon className="absolute left-3 size-[18px] text-muted-foreground pointer-events-none" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            aria-label="Search bookmarks"
            placeholder="Title, summary or tag"
            value={query}
            onChange={(event) => changeQuery(event.target.value)}
            className="w-full min-h-12 bg-muted border border-transparent rounded-xl pl-10 pr-12 py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-foreground transition-colors [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="absolute right-0 size-12 grid place-items-center rounded-xl text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-[18px]" aria-hidden="true" />
            </button>
          )}
        </form>

        {term && (
          <div
            ref={filtersRef}
            data-no-swipe
            role="group"
            aria-label="Filter by platform"
            className="-mx-4 px-4 overflow-x-auto no-scrollbar mt-1 -mb-1.5 flex items-center gap-1.5"
          >
            {PLATFORMS.map((item) => {
              const isSelected = selectedPlatform === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedPlatform(item.id)}
                  className="shrink-0 min-w-12 min-h-12 rounded-full whitespace-nowrap text-[13px] font-medium transition-all cursor-pointer"
                >
                  <span className={`block rounded-full px-3 py-1.5 border ${
                    isSelected
                      ? 'bg-foreground text-background border-foreground'
                      : 'text-muted-foreground hover:text-foreground border-border'
                  }`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="flex-grow">
        {!term ? (
          tags.length > 0 ? (
            <section className="px-4 py-5">
              <h2 className="text-sm font-semibold text-foreground mb-3">Saved tags</h2>
              <div className="flex flex-wrap gap-2">
                {tags.map(({ tag, count }) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => changeQuery(tag)}
                    className="inline-flex max-w-full min-h-12 items-center gap-2 px-3 rounded-xl text-sm bg-card hover:bg-muted text-foreground border border-border transition-all cursor-pointer active:scale-95"
                  >
                    <TagIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{tag}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="text-center py-14 px-6">
              <SearchIcon className="size-7 mx-auto mb-3 text-muted-foreground" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">Find a saved bookmark</h2>
              <p className="text-sm text-muted-foreground mt-1">
                {tagsFailed ? 'Saved tags couldn’t load. You can still search.' : 'Try a word from the title or summary.'}
              </p>
            </div>
          )
        ) : status === 'loading' ? (
          <div role="status" className="flex items-center justify-center py-16 text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-foreground" aria-hidden="true" />
            <span className="text-sm">Searching…</span>
          </div>
        ) : status === 'error' ? (
          <div className="text-center py-14 px-6">
            <AlertCircle className="size-7 mx-auto mb-3 text-muted-foreground" aria-hidden="true" />
            <h2 role="alert" className="text-base font-semibold text-foreground">Couldn’t load results</h2>
            <button
              type="button"
              onClick={() => { setStatus('loading'); setRetry((n) => n + 1); }}
              className="mt-3 min-h-12 rounded-xl px-5 text-sm font-medium bg-foreground text-background"
            >
              Try again
            </button>
          </div>
        ) : visibleResults.length === 0 ? (
          <div className="text-center py-14 px-6">
            <h2 role="status" className="text-base font-semibold text-foreground">
              {results.length ? 'No matches on this platform' : 'No matching bookmarks'}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {results.length ? 'Your search matched bookmarks on other platforms.' : 'Try a different keyword or saved tag.'}
            </p>
            <button
              type="button"
              onClick={results.length ? showAllPlatforms : clearSearch}
              className="mt-4 min-h-12 rounded-xl px-5 text-sm font-medium bg-foreground text-background"
            >
              {results.length ? 'Show all platforms' : 'Start over'}
            </button>
          </div>
        ) : (
          <>
            <p className="px-4 py-3 text-sm text-muted-foreground" role="status">
              {visibleResults.length} {visibleResults.length === 1 ? 'result' : 'results'}
            </p>
            <MasonryFeed
              bookmarks={visibleResults}
              onSelectBookmark={onSelectBookmark}
              onToggleFavorite={handleToggleFavorite}
            />
          </>
        )}
      </main>
    </div>
  );
};
