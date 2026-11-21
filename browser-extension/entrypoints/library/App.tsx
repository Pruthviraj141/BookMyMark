import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { Bookmark, AppUser } from '../../src/types/index.js';
import { AuthService } from '../../src/services/auth.service.js';
import { ProductionBookmarksService } from '../../src/services/production-bookmarks.service.js';
import { getSupabase } from '../../src/services/supabase-client.js';
import { DesktopSidebar, type DesktopScreenType } from '../../src/components/library/DesktopSidebar.js';
import { HomeScreen } from '../../src/components/library/HomeScreen.js';
import { CategoriesScreen } from '../../src/components/library/CategoriesScreen.js';
import { SearchScreen } from '../../src/components/library/SearchScreen.js';
import { FavoritesScreen } from '../../src/components/library/FavoritesScreen.js';
import { BookmarkDetailDrawer } from '../../src/components/library/BookmarkDetailDrawer.js';
import { Toast } from '../../src/components/Toast.js';
import { Loader2 } from 'lucide-react';

export const App: React.FC = () => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [loadingBookmarks, setLoadingBookmarks] = useState(true);

  const [currentScreen, setCurrentScreen] = useState<DesktopScreenType>('home');
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [selectedBookmark, setSelectedBookmark] = useState<Bookmark | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Theme management: 'light' | 'dark'
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('bookmymark_theme');
      if (stored === 'light' || stored === 'dark') return stored;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  });

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((c) => (c === msg ? null : c));
    }, 2400);
  }, []);

  // Synchronize theme to document root
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.add('light');
      root.classList.remove('dark');
    }
    localStorage.setItem('bookmymark_theme', theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // 1. Initial Authentication Check
  const checkAuth = useCallback(async () => {
    try {
      const status = await AuthService.getAuthStatus();
      setUser(status.user);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  // 2. Fetch all bookmarks
  const loadBookmarks = useCallback(async () => {
    setLoadingBookmarks(true);
    try {
      const list = await ProductionBookmarksService.listAllBookmarks({ limit: 500 });
      setBookmarks(list);
    } finally {
      setLoadingBookmarks(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (user?.id) {
      loadBookmarks();
    }
  }, [user?.id, loadBookmarks]);

  // 3. Realtime Synchronisation (Section 14 of phase3.md)
  useEffect(() => {
    if (!user?.id) return;

    const supabase = getSupabase();
    const channelName = `desktop-library-${user.id}`;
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
        (payload: any) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            setBookmarks((prev) => {
              const exists = prev.some((b) => b.id === payload.new.id);
              if (exists) return prev;
              return [payload.new as Bookmark, ...prev];
            });
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            setBookmarks((prev) =>
              prev.map((b) => (b.id === payload.new.id ? { ...b, ...(payload.new as Bookmark) } : b))
            );
            setSelectedBookmark((cur) =>
              cur && cur.id === payload.new.id ? { ...cur, ...(payload.new as Bookmark) } : cur
            );
          } else if (payload.eventType === 'DELETE' && payload.old) {
            setBookmarks((prev) => prev.filter((b) => b.id !== payload.old.id));
            setSelectedBookmark((cur) => (cur && cur.id === payload.old.id ? null : cur));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel).catch(() => {});
    };
  }, [user?.id]);

  // Handle Favorite Toggle
  const handleToggleFavorite = async (bookmark: Bookmark, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const nextFavorite = !bookmark.is_favorite;

    // Optimistic UI update
    setBookmarks((prev) =>
      prev.map((b) => (b.id === bookmark.id ? { ...b, is_favorite: nextFavorite } : b))
    );
    if (selectedBookmark?.id === bookmark.id) {
      setSelectedBookmark({ ...selectedBookmark, is_favorite: nextFavorite });
    }

    const success = await ProductionBookmarksService.toggleFavorite(bookmark.id, nextFavorite);
    if (!success) {
      // Revert on failure
      setBookmarks((prev) =>
        prev.map((b) => (b.id === bookmark.id ? { ...b, is_favorite: !nextFavorite } : b))
      );
      showToast("Couldn't update favorite");
    } else {
      showToast(nextFavorite ? 'Saved to Favorites' : 'Removed from Favorites');
    }
  };

  // Handle Delete Bookmark
  const handleDeleteBookmark = async (id: string) => {
    // Optimistic delete
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
    if (selectedBookmark?.id === id) {
      setSelectedBookmark(null);
    }

    const success = await ProductionBookmarksService.deleteBookmark(id);
    if (!success) {
      loadBookmarks();
      showToast("Couldn't delete bookmark");
    } else {
      showToast('Bookmark deleted');
    }
  };

  // Handle Sign Out
  const handleSignOut = async () => {
    await AuthService.signOut();
    setUser(null);
    setBookmarks([]);
    showToast('Signed out');
  };

  // Computed summary counts for sidebar
  const counts = useMemo(() => {
    const categoriesSet = new Set<string>();
    let favCount = 0;
    for (const b of bookmarks) {
      if (b.category?.trim()) categoriesSet.add(b.category.trim());
      if (b.is_favorite) favCount++;
    }
    return {
      total: bookmarks.length,
      categories: categoriesSet.size,
      favorites: favCount
    };
  }, [bookmarks]);

  // Loading state during auth check
  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[var(--bg-primary)]">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--text-primary)]" />
      </div>
    );
  }

  // Unauthenticated screen
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-primary)] text-center">
        <div className="max-w-sm w-full flex flex-col items-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex items-center justify-center shadow-xs">
            <svg
              viewBox="0 0 48 48"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-8 h-8 text-[var(--text-primary)]"
            >
              <rect x="8" y="4" width="32" height="40" rx="5" fill="currentColor" />
              <path d="M17 4H31V25L24 19.5L17 25V4Z" fill="var(--bg-primary)" />
              <rect x="16" y="30" width="16" height="2.5" rx="1.25" fill="var(--bg-primary)" />
              <rect x="16" y="35.5" width="10" height="2.5" rx="1.25" fill="var(--bg-primary)" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              BookMyMark
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Everything worth keeping.
            </p>
          </div>
          <p className="text-xs text-[var(--text-muted)] max-w-xs leading-relaxed">
            Please sign in from the BookMyMark browser extension icon in your toolbar to access your desktop library.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* 1. Persistent Left Navigation Sidebar */}
      <DesktopSidebar
        currentScreen={currentScreen}
        onNavigate={(screen) => setCurrentScreen(screen)}
        user={user}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onSignOut={handleSignOut}
        counts={counts}
      />

      {/* 2. Main Content Area */}
      <main className="flex-1 flex flex-col h-screen overflow-y-auto bg-[var(--bg-primary)]">
        {currentScreen === 'home' && (
          <HomeScreen
            bookmarks={bookmarks}
            loading={loadingBookmarks}
            selectedPlatform={selectedPlatform}
            onSelectPlatform={setSelectedPlatform}
            selectedBookmarkId={selectedBookmark?.id}
            onSelectBookmark={setSelectedBookmark}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {currentScreen === 'categories' && (
          <CategoriesScreen
            bookmarks={bookmarks}
            loading={loadingBookmarks}
            selectedBookmarkId={selectedBookmark?.id}
            onSelectBookmark={setSelectedBookmark}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {currentScreen === 'search' && (
          <SearchScreen
            bookmarks={bookmarks}
            selectedBookmarkId={selectedBookmark?.id}
            onSelectBookmark={setSelectedBookmark}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {currentScreen === 'favorites' && (
          <FavoritesScreen
            bookmarks={bookmarks}
            loading={loadingBookmarks}
            selectedBookmarkId={selectedBookmark?.id}
            onSelectBookmark={setSelectedBookmark}
            onToggleFavorite={handleToggleFavorite}
          />
        )}
      </main>

      {/* 3. Bookmark Detail Drawer (Right slide-over panel) */}
      <BookmarkDetailDrawer
        bookmark={selectedBookmark}
        isOpen={Boolean(selectedBookmark)}
        onClose={() => setSelectedBookmark(null)}
        onToggleFavorite={handleToggleFavorite}
        onDeleteBookmark={handleDeleteBookmark}
      />

      {/* 4. Action Toast */}
      <Toast message={toastMessage} />
    </div>
  );
};
