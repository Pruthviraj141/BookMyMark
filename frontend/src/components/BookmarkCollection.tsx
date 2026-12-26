import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Folder, Heart, type LucideIcon } from 'lucide-react';
import { api } from '../services/api.js';
import { bookmarkEvents } from '../services/bookmarkEvents.js';
import type { Bookmark } from '../types/index.js';
import { MasonryFeed } from './MasonryFeed.js';
import { Button } from './ui/Button.js';
import { useToast } from './ui/Toast.js';

interface HeaderProps {
  title: string;
  subtitle: string;
  count?: number;
  onBack?: () => void;
  backLabel?: string;
}

export function CollectionHeader({ title, subtitle, count, onBack, backLabel = 'Back to home' }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 bg-background/95 backdrop-blur-xl px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] border-b border-border">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="-ml-2 size-12 shrink-0 grid place-items-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer focus-visible:outline-2"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="line-clamp-2 [overflow-wrap:anywhere] text-lg leading-snug font-semibold tracking-tight">{title}</h1>
          {count !== undefined && (
            <span className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums">
              {count.toLocaleString()}
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
    </header>
  );
}

export function CollectionEmpty({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) {
  return (
    <div role="status" className="mx-auto max-w-xs py-16 px-5 text-center">
      <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-card border border-border">
        <Icon className="size-6 stroke-[1.5]" aria-hidden="true" />
      </div>
      <h2 className="mb-1 text-base font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground leading-relaxed">{hint}</p>
    </div>
  );
}

export function CollectionNotice({ message, retry, offline = false }: { message: string; retry: () => void; offline?: boolean }) {
  return (
    <div role={offline ? 'status' : 'alert'} className="mx-4 mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3">
      <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
      <p className="flex-1 min-w-32 text-sm">{message}</p>
      <Button type="button" variant="outline" className="min-h-12 bg-card" onClick={retry}>Try again</Button>
    </div>
  );
}

type Page = Awaited<ReturnType<typeof api.bookmarks.list>>;

interface BookmarkCollectionProps {
  category?: string;
  onBack?: () => void;
  onSelectBookmark: (bookmark: Bookmark) => void;
}

export function BookmarkCollection({ category, onBack, onSelectBookmark }: BookmarkCollectionProps) {
  const { toast } = useToast();
  const [page, setPage] = useState<Page>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const pendingFavorites = useRef(new Set<string>());

  const load = useCallback(async (offset = 0) => {
    const id = ++request.current;
    try {
      const filter = category ? { category, limit: 60 } : { is_favorite: true, limit: 50 };
      const result = await api.bookmarks.list({ ...filter, offset });
      if (id !== request.current) return;
      // Never append a cached page to a remote list with different ordering.
      if (offset && result.fromCache) {
        setFailed(true);
        return;
      }
      setPage((previous) => {
        if (!offset || !previous) return result;
        const rows = new Map(previous.bookmarks.map((item) => [item.id, item]));
        for (const item of result.bookmarks) rows.set(item.id, item);
        return { ...result, bookmarks: [...rows.values()] };
      });
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    void load();
    const reconcile = (id: string, item?: Bookmark) => {
      setPage((current) => {
        if (!current) return current;
        const exists = current.bookmarks.some((b) => b.id === id);
        const belongs = item && (category ? (item.category || 'Other') === category : item.is_favorite);
        if (item && belongs) {
          if (!exists) return { ...current, bookmarks: [item, ...current.bookmarks], total: current.total + 1 };
          return { ...current, bookmarks: current.bookmarks.map((b) => b.id === id ? { ...b, ...item } : b) };
        }
        if (!exists) return current;
        return { ...current, bookmarks: current.bookmarks.filter((b) => b.id !== id), total: current.total - 1 };
      });
    };
    const updated = bookmarkEvents.on('updated', (item) => reconcile(item.id, item));
    const created = bookmarkEvents.on('created', (item) => reconcile(item.id, item));
    const deleted = bookmarkEvents.on('deleted', (id) => reconcile(id));
    return () => {
      updated();
      created();
      deleted();
    };
  }, [load, category]);

  const handleToggleFavorite = useCallback(async (item: Bookmark) => {
    if (pendingFavorites.current.has(item.id)) return;
    pendingFavorites.current.add(item.id);
    try {
      // The service publishes the updated bookmark to all mounted collections.
      await api.bookmarks.update(item.id, { is_favorite: !item.is_favorite });
      toast({ title: item.is_favorite ? 'Removed from Favorites' : 'Added to Favorites', duration: 2000 });
    } catch {
      toast({ title: 'Could not update Favorites', description: 'Please try again.', variant: 'error' });
    } finally {
      pendingFavorites.current.delete(item.id);
    }
  }, [toast]);

  function loadPage(offset = 0) {
    setLoading(true);
    setFailed(false);
    void load(offset);
  }

  const bookmarks = page?.bookmarks ?? [];
  const more = page && bookmarks.length < page.total;
  return (
    <div className={`flex min-h-full flex-col bg-background transition-colors ${category ? 'pb-[calc(5rem+env(safe-area-inset-bottom))]' : 'pb-[max(1rem,env(safe-area-inset-bottom))]'}`}>
      <CollectionHeader
        title={category || 'Favorites'}
        subtitle={category ? 'Bookmarks in this category' : 'Your favorite bookmarks'}
        count={page?.total}
        onBack={onBack}
        backLabel={category ? 'Back to categories' : 'Back to home'}
      />
      <main className="mt-4 grow" aria-busy={loading}>
        {loading && <p role="status" className="sr-only">Loading bookmarks…</p>}
        {loading || bookmarks.length > 0 ? (
          <MasonryFeed
            bookmarks={bookmarks}
            onSelectBookmark={onSelectBookmark}
            onToggleFavorite={handleToggleFavorite}
            loading={loading}
          />
        ) : !failed && !page?.fromCache && !more && (
          category ? (
            <CollectionEmpty icon={Folder} title="No bookmarks here" hint="Bookmarks saved to this category will appear here." />
          ) : (
            <CollectionEmpty icon={Heart} title="No favorites yet" hint="Tap the heart on a bookmark to keep it here." />
          )
        )}
        {failed && (
          <CollectionNotice message={category ? 'Couldn’t load bookmarks.' : 'Couldn’t load favorites.'} retry={() => loadPage(bookmarks.length)} />
        )}
        {!failed && page?.fromCache && !loading && (
          <CollectionNotice
            offline
            message={bookmarks.length ? 'Showing saved copies. Some bookmarks may be missing.' : 'No saved copies available. Reconnect to load bookmarks.'}
            retry={() => loadPage()}
          />
        )}
        {more && !failed && !page?.fromCache && (
          <div className="flex justify-center py-3">
            <Button type="button" variant="outline" className="min-h-12" disabled={loading} onClick={() => loadPage(bookmarks.length)}>
              {loading ? 'Loading…' : 'Load more bookmarks'}
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
