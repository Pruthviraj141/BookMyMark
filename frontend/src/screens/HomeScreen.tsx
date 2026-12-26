import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { BookmarkPlus, Sun, Moon, RotateCw, Heart } from 'lucide-react';
import { MasonryFeed } from '../components/MasonryFeed.js';
import { BookMyMarkBrand } from '../components/BookMyMarkLogo.js';
import { AccountModal } from '../components/AccountModal.js';
import { AlertDialog, AlertDialogBackdrop, AlertDialogContent, AlertDialogHeader, AlertDialogBody, AlertDialogFooter } from '../components/ui/AlertDialog.js';
import { api } from '../services/api.js';
import { NativeSessionBridge } from '../services/nativeBridge.js';
import { useAuth } from '../context/AuthContext.js';
import { useTheme } from '../theme/ThemeProvider.js';
import { supabase } from '../config/supabase.js';
import { LocalDbService } from '../services/local-db.service.js';
import { useToast } from '../components/ui/Toast.js';
import { App as CapacitorApp } from '@capacitor/app';
import { bookmarkEvents } from '../services/bookmarkEvents.js';
import type { Bookmark, Platform } from '../types/index.js';

interface HomeScreenProps {
  onSelectBookmark: (bookmark: Bookmark) => void;
  onOpenAddModal: () => void;
  onOpenFavorites: () => void;
}

const ALL_PLATFORMS: { id: string; label: string; platform?: Platform }[] = [
  { id: 'all', label: 'All' },
  { id: 'instagram', label: 'Instagram', platform: 'instagram' },
  { id: 'x', label: 'X', platform: 'x' },
  { id: 'youtube', label: 'YouTube', platform: 'youtube' },
  { id: 'reddit', label: 'Reddit', platform: 'reddit' },
  { id: 'tiktok', label: 'TikTok', platform: 'tiktok' },
  { id: 'website', label: 'Web', platform: 'website' }
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onSelectBookmark,
  onOpenAddModal,
  onOpenFavorites
}) => {
  const { user, logout } = useAuth();
  const { isDark, setTheme } = useTheme();
  const { toast } = useToast();
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [availablePlatforms, setAvailablePlatforms] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const closeAccount = useCallback(() => setIsAccountModalOpen(false), []);
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offline, setOffline] = useState(false);
  const pageSize = React.useRef(50);
  const requestId = React.useRef(0);
  const shareSync = React.useRef<Promise<void> | null>(null);

  // Initialize available platforms from local cache
  useEffect(() => {
    if (!user?.id) return;
    const cached = LocalDbService.getBookmarks(user.id);
    if (cached.length > 0) {
      const set = new Set<string>();
      cached.forEach((b) => {
        if (b.platform) set.add(b.platform);
      });
      setAvailablePlatforms(set);
      setBookmarks(cached.slice(0, 50));
      setLoading(false);
    }
  }, [user?.id]);

  const fetchBookmarks = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const request = ++requestId.current;
    setError(null);
    try {
      if (!shareSync.current) {
        shareSync.current = (async () => {
          const pending = await NativeSessionBridge.getPendingShares();
          if (!pending.length) return;
          for (const item of pending) {
            if (item.url) await api.bookmarks.create({ url: item.url, sharedText: item.sharedText });
          }
          await NativeSessionBridge.clearPendingShares();
        })().finally(() => { shareSync.current = null; });
      }
      await shareSync.current.catch(() => {});
      const activePlatform = ALL_PLATFORMS.find((platform) => platform.id === selectedPlatform)?.platform;
      const { bookmarks: fetched, total, fromCache } = await api.bookmarks.list({ platform: activePlatform, limit: pageSize.current });
      if (request !== requestId.current) return;
      setBookmarks(fetched);
      setTotal(total);
      setOffline(Boolean(fromCache));
      setAvailablePlatforms((previous) => {
        const next = new Set(previous);
        fetched.forEach((bookmark) => { if (bookmark.platform) next.add(bookmark.platform); });
        return next;
      });
    } catch {
      if (request === requestId.current) {
        setError('Couldn’t refresh your library. Try again.');
      }
    } finally {
      if (request === requestId.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [selectedPlatform, user?.id]);

  useEffect(() => {
    void fetchBookmarks();
    return () => { requestId.current++; };
  }, [fetchBookmarks]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchBookmarks();
  };

  const loadMore = async () => {
    if (loadingMore) return;
    const request = ++requestId.current;
    setLoadingMore(true);
    try {
      const page = await api.bookmarks.list({
        platform: selectedPlatform, offset: bookmarks.length, limit: 50
      });
      if (request !== requestId.current) return;
      if (Boolean(page.fromCache) !== offline) {
        if (page.fromCache) setOffline(true);
        else await fetchBookmarks();
        return;
      }
      setBookmarks(previous => [...new Map([...previous, ...page.bookmarks].map(b => [b.id, b])).values()]);
      setAvailablePlatforms(previous => new Set([...previous, ...page.bookmarks.map(b => b.platform)]));
      pageSize.current = bookmarks.length + page.bookmarks.length;
      setTotal(page.total);
    } catch {
      toast({ title: 'Couldn’t load older bookmarks. Try again.', variant: 'error' });
    } finally {
      if (request === requestId.current) setLoadingMore(false);
    }
  };

  // Realtime subscription for automatic instant sync & AI updates
  useEffect(() => {
    if (!user?.id) return;

    const channelName = `bookmarks-user-${user.id}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bookmarks',
          filter: `user_id=eq.${user.id}`
        },
        (payload) => {
          if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Bookmark;
            bookmarkEvents.emit('updated', updated);
            LocalDbService.upsertBookmark(user.id, updated);
          } else if (payload.eventType === 'INSERT') {
            const created = payload.new as Bookmark;
            bookmarkEvents.emit('created', created);
            LocalDbService.upsertBookmark(user.id, created);
            if (created.platform) {
              setAvailablePlatforms((prev) => new Set(prev).add(created.platform!));
            }
            toast({
              title: 'Bookmark Saved',
              description: created.title || 'New item added',
              variant: 'default'
            });
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string })?.id;
            if (deletedId) {
              setBookmarks((prev) => prev.filter((b) => b.id !== deletedId));
              LocalDbService.removeBookmark(user.id, deletedId);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, toast]);

  // In-app instant bookmark events (0ms optimistic UI updates on add/edit/delete)
  useEffect(() => {
    const unsubCreated = bookmarkEvents.on('created', (created) => {
      if (selectedPlatform !== 'all' && created.platform !== selectedPlatform) {
        setAvailablePlatforms(previous => new Set(previous).add(created.platform));
        return;
      }
      setBookmarks((prev) => {
        if (prev.some((b) => b.id === created.id)) return prev;
        return [created, ...prev];
      });
      if (created.platform) {
        setAvailablePlatforms((prev) => new Set(prev).add(created.platform!));
      }
    });

    const unsubUpdated = bookmarkEvents.on('updated', (updated) => {
      setBookmarks((prev) =>
        prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b))
      );
    });

    const unsubDeleted = bookmarkEvents.on('deleted', (deletedId) => {
      setBookmarks((prev) => prev.filter((b) => b.id !== deletedId));
    });

    const unsubRefresh = bookmarkEvents.on('refresh', () => {
      fetchBookmarks();
    });

    return () => {
      unsubCreated();
      unsubUpdated();
      unsubDeleted();
      unsubRefresh();
    };
  }, [fetchBookmarks, selectedPlatform]);

  // Coalesce overlapping focus, resume and visibility notifications.
  const lastResume = React.useRef(0);
  // Auto-refresh when app resumes from background (after native share from Instagram, X, YouTube, etc.)
  useEffect(() => {
    const resume = () => {
      if (document.hidden || Date.now() - lastResume.current < 1000) return;
      lastResume.current = Date.now();
      void fetchBookmarks();
    };
    const handle = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) resume();
    });
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    return () => {
      void handle.then(listener => listener.remove()).catch(() => {});
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
    };
  }, [fetchBookmarks]);

  // Realtime is primary. Limit fallback reads for stale pending items.
  const pendingIds = bookmarks
    .filter(b => b.ai_status === 'pending' || b.ai_status === 'processing')
    .map(b => b.id).join(',');
  useEffect(() => {
    if (!pendingIds || offline) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const delays = [3500, 6500, 12000, 24000];
    const schedule = (index: number) => {
      if (stopped || index >= delays.length) return;
      timer = setTimeout(async () => {
        if (!document.hidden) await fetchBookmarks();
        schedule(index + 1);
      }, delays[index]);
    };
    schedule(0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [pendingIds, fetchBookmarks, offline]);

  // Dynamic platform filter calculation: only show platforms with existing bookmarks!
  const visiblePlatforms = useMemo(() => {
    return ALL_PLATFORMS.filter(
      (p) => p.id === 'all' || availablePlatforms.has(p.id)
    );
  }, [availablePlatforms]);

  // Direct toggle between light and dark (no toast message, no system theme)
  const handleToggleTheme = async () => {
    const nextTheme = isDark ? 'light' : 'dark';
    await setTheme(nextTheme);
  };

  const handleToggleFavorite = async (bookmark: Bookmark) => {
    const newFav = !bookmark.is_favorite;
    setBookmarks((prev) =>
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
      toast({ title: 'Couldn’t update Favorites', variant: 'error' });
      setBookmarks((prev) =>
        prev.map((b) => (b.id === bookmark.id ? { ...b, is_favorite: !newFav } : b))
      );
    }
  };

  return (
    <>
      <div className="flex flex-col min-h-full pb-[calc(5rem+env(safe-area-inset-bottom))] bg-background transition-colors">
        {/* Top Header: Extremely minimal, editorial Swiss aesthetic */}
        <header className="sticky top-0 z-30 bg-background/95 backdrop-blur-xl px-4 py-3 border-b border-border flex items-center justify-between pt-[max(0.75rem,env(safe-area-inset-top))]">
          {/* Left: BookMyMark branding (tap to open account details) */}
          <button
            type="button"
            onClick={() => setIsAccountModalOpen(true)}
            className="flex items-center text-left bg-transparent border-none p-0 cursor-pointer active:opacity-75 transition-opacity"
            title="Account"
            aria-label="Account details"
          >
            <BookMyMarkBrand subtitle="Library" />
          </button>

          {/* Right: Favorites button, Refresh button & Light/Dark Theme toggle */}
          <div className="flex items-center">
            {/* Favorites button at top */}
            <button
              type="button"
              onClick={onOpenFavorites}
              className="size-11 grid place-items-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer active:scale-95"
              title="Favorites"
              aria-label="Favorites"
            >
              <Heart className="size-[19px] text-foreground" />
            </button>

            {/* Refresh button */}
            <button
              type="button"
              disabled={refreshing || loadingMore} onClick={handleRefresh}
              className="size-11 grid place-items-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer active:scale-95"
              title="Refresh library"
              aria-label="Refresh library"
            >
              <RotateCw className={`size-[19px] text-foreground ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            {/* Theme toggle: Light / Dark directly */}
            <button
              type="button"
              onClick={handleToggleTheme}
              className="size-11 grid place-items-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer active:scale-95"
              title={`Theme: ${isDark ? 'Dark' : 'Light'}. Tap to switch`}
              aria-label="Toggle Theme"
            >
              {!isDark ? (
                <Sun className="size-[19px] text-foreground" />
              ) : (
                <Moon className="size-[19px] text-foreground" />
              )}
            </button>
          </div>
        </header>

        {/* Dynamic Platform Filters (only platforms with existing bookmarks) */}
        {visiblePlatforms.length > 1 && (
          <div data-no-swipe className="overflow-x-auto no-scrollbar py-2 px-3.5 flex items-center gap-1.5 border-b border-border/60 bg-background">
            {visiblePlatforms.map((item) => {
              const isSelected = selectedPlatform === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (isSelected) return;
                    pageSize.current = 50;
                    setBookmarks([]);
                    setLoading(true);
                    setSelectedPlatform(item.id);
                  }}
                  className={`whitespace-nowrap min-h-10 px-4 rounded-full text-[13px] transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-foreground text-background font-medium'
                      : 'text-muted-foreground hover:text-foreground bg-transparent border border-border/70 font-normal'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {offline && (
          <div role="status" className="mx-4 mt-3 px-3 rounded-xl bg-muted flex items-center justify-between text-sm">
            <span>{bookmarks.length ? 'Showing saved copies' : 'Library offline'}</span>
            <button type="button" onClick={handleRefresh} className="min-h-11 px-2 font-semibold">Retry</button>
          </div>
        )}
        {/* Error state */}
        {error && (
          <div role="alert" className="mx-4 mt-3 p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-xs text-destructive flex items-center gap-2">
            <span>{error}</span>
          </div>
        )}

        {/* Editorial Masonry Feed */}
        <main className="mt-3 flex-grow">
          {!loading && bookmarks.length === 0 && !offline ? (
            <div className="flex flex-col items-center justify-center p-8 mt-16 text-center max-w-xs mx-auto">
              <div className="w-12 h-12 rounded-xl bg-card border border-border flex items-center justify-center mb-3 text-foreground">
                <BookmarkPlus className="w-5 h-5 stroke-[1.5]" />
              </div>
              <h3 className="text-base font-semibold text-foreground mb-1">
                {error ? 'Library unavailable' : selectedPlatform === 'all' ? 'Save your first link' : 'No bookmarks in this filter'}
              </h3>
              <p className="text-xs text-muted-foreground mb-5 leading-relaxed">
                {error ? 'Check your connection and try again.'
                  : selectedPlatform === 'all' ? "Share a link to BookMyMark from Android's share menu, or paste it here."
                  : 'Switch to All to see the rest of your library.'}
              </p>
              <button
                type="button"
                onClick={error ? handleRefresh : selectedPlatform === 'all' ? onOpenAddModal : () => setSelectedPlatform('all')}
                className="min-h-11 px-4 rounded-lg bg-foreground hover:opacity-90 text-xs font-medium text-background transition-transform active:scale-95 cursor-pointer"
              >
                {error ? "Try again" : selectedPlatform === "all" ? "Add a link" : "Show all bookmarks"}
              </button>
            </div>
          ) : (
            <MasonryFeed
              bookmarks={selectedPlatform === 'all' ? bookmarks : bookmarks.filter(b => b.platform === selectedPlatform)}
              onSelectBookmark={onSelectBookmark}
              onToggleFavorite={handleToggleFavorite}
              loading={loading}
            />
          )}
          {!loading && bookmarks.length > 0 && bookmarks.length < total && (
            <button type="button" onClick={loadMore} disabled={loadingMore || refreshing}
              className="block mx-auto my-4 min-h-12 rounded-full bg-muted px-6 text-sm font-semibold">
              {loadingMore ? 'Loading…' : 'Load older bookmarks'}
            </button>
          )}
        </main>
      </div>

      {/* Account Sheet Modal */}
      <AccountModal
        isOpen={isAccountModalOpen}
        onClose={closeAccount}
        onRequestLogout={() => setIsLogoutDialogOpen(true)}
      />

      {/* Logout Confirmation Dialog */}
      <AlertDialog isOpen={isLogoutDialogOpen} onClose={() => setIsLogoutDialogOpen(false)}>
        <AlertDialogBackdrop onClick={() => setIsLogoutDialogOpen(false)} />
        <AlertDialogContent>
          <AlertDialogHeader>Sign Out of BookMyMark</AlertDialogHeader>
          <AlertDialogBody>
            Are you sure you want to sign out? Your saved bookmarks remain securely preserved.
          </AlertDialogBody>
          <AlertDialogFooter>
            <button
              type="button"
              onClick={() => setIsLogoutDialogOpen(false)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-normal text-muted-foreground hover:bg-muted border border-border transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setIsLogoutDialogOpen(false);
                logout();
              }}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-foreground text-background hover:opacity-90 transition-all cursor-pointer"
            >
              Sign Out
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
