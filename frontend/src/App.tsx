import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { ThemeProvider } from './theme/ThemeProvider.js';
import { ToastProvider } from './components/ui/Toast.js';
import { HomeScreen } from './screens/HomeScreen.js';
import { LoginScreen } from './screens/LoginScreen.js';
import { BottomNavigation, type NavTab } from './components/BottomNavigation.js';
import { BookMyMarkLogo } from './components/BookMyMarkLogo.js';
import { Loader2 } from 'lucide-react';
import { App as CapacitorApp } from '@capacitor/app';
import { bookmarkEvents } from './services/bookmarkEvents.js';
import type { Bookmark } from './types/index.js';

import { AddBookmarkModal } from './components/AddBookmarkModal.js';
import { BookmarkDetailModal } from './components/BookmarkDetailModal.js';

const SearchScreen = lazy(() => import('./screens/SearchScreen.js').then(({ SearchScreen }) => ({ default: SearchScreen })));
const CategoriesScreen = lazy(() => import('./screens/CategoriesScreen.js').then(({ CategoriesScreen }) => ({ default: CategoriesScreen })));
const FavoritesScreen = lazy(() => import('./screens/FavoritesScreen.js').then(({ FavoritesScreen }) => ({ default: FavoritesScreen })));

const PRIMARY_TABS: NavTab[] = ['home', 'search', 'categories'];

const LoadingPane = () => (
  <div role="status" className="p-5 text-sm text-muted-foreground">Loading bookmarks…</div>
);

const MainApp: React.FC = () => {
  const { user } = useAuth();
  return <Library key={user?.id ?? 'guest'} />;
};

const Library: React.FC = () => {
  const { user, loading } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavTab>('home');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const categoryListOffset = useRef(0);
  const categoryPane = useRef<HTMLDivElement>(null);
  const selectCategory = (category: string | null) => {
    if (category !== null) categoryListOffset.current = categoryPane.current?.scrollTop ?? 0;
    setSelectedCategory(category);
  };
  React.useLayoutEffect(() => {
    if (categoryPane.current) categoryPane.current.scrollTop = selectedCategory ? 0 : categoryListOffset.current;
  }, [selectedCategory]);

  const [visitedTabs, setVisitedTabs] = useState<Set<NavTab>>(() => new Set(['home']));
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedBookmark, setSelectedBookmark] = useState<Bookmark | null>(null);
  useEffect(() => {
    setVisitedTabs((previous) => previous.has(currentTab) ? previous : new Set(previous).add(currentTab));
  }, [currentTab]);

  useEffect(() => bookmarkEvents.on('updated', (updated) => {
    setSelectedBookmark((previous) => previous?.id === updated.id ? { ...previous, ...updated } : previous);
  }), []);

  const selectTab = (tab: NavTab) => {
    if (tab === currentTab) {
      if (tab === 'categories' && selectedCategory) selectCategory(null);
      else document.getElementById(`pane-${tab}`)?.scrollTo(0, 0);
      return;
    }
    setCurrentTab(tab);
  };

  // Swipe navigation tracking refs (guarantee zero interference with vertical scrolling)
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isSwipingRef = useRef<boolean>(false);
  const isVerticalScrollRef = useRef<boolean>(false);

  // Hardware Back Button listener for Android
  useEffect(() => {
    const backHandler = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const dialog = document.querySelector('dialog[open]');
      if (dialog && !dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) return;
      if (!window.dispatchEvent(new Event('app-back', { cancelable: true }))) return;
      if (selectedBookmark !== null) {
        setSelectedBookmark(null);
      } else if (isAddModalOpen) {
        setIsAddModalOpen(false);
      } else if (isFavoritesOpen) {
        setIsFavoritesOpen(false);
      } else if (currentTab === 'categories' && selectedCategory) {
        setSelectedCategory(null);
      } else if (currentTab !== 'home') {
        setCurrentTab('home');
      } else if (canGoBack) {
        window.history.back();
      } else {
        CapacitorApp.exitApp();
      }
    });

    return () => {
      backHandler.then((h) => h.remove()).catch(() => {});
    };
  }, [selectedBookmark, isAddModalOpen, isFavoritesOpen, currentTab, selectedCategory]);

  // Horizontal swipe gesture handlers (Home ↔ Search ↔ Categories)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (selectedBookmark || isAddModalOpen || isFavoritesOpen || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }

    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.closest('input') ||
        target.closest('textarea') ||
        target.closest('nav, [role=dialog], [role=alertdialog]') ||
        target.closest('[data-no-swipe]'))
    ) {
      touchStartRef.current = null;
      return;
    }

    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now()
    };
    isSwipingRef.current = false;
    isVerticalScrollRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || isVerticalScrollRef.current) return;

    const dx = e.touches[0].clientX - touchStartRef.current.x;
    const dy = e.touches[0].clientY - touchStartRef.current.y;

    if (!isSwipingRef.current && (Math.abs(dx) > 12 || Math.abs(dy) > 12)) {
      if (Math.abs(dy) > Math.abs(dx) * 0.75) {
        // Vertical movement detected: pass through directly to native scroll
        isVerticalScrollRef.current = true;
        return;
      } else {
        isSwipingRef.current = true;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || isVerticalScrollRef.current || !isSwipingRef.current) {
      touchStartRef.current = null;
      return;
    }

    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dt = Date.now() - touchStartRef.current.time;
    touchStartRef.current = null;

    const threshold = 65;
    if (Math.abs(dx) > threshold && dt < 450) {
      const currentIndex = PRIMARY_TABS.indexOf(currentTab);
      if (dx < 0 && currentIndex < PRIMARY_TABS.length - 1) {
        // Swipe left -> advance tab
        setCurrentTab(PRIMARY_TABS[currentIndex + 1]);
      } else if (dx > 0 && currentIndex > 0) {
        // Swipe right -> retreat tab
        setCurrentTab(PRIMARY_TABS[currentIndex - 1]);
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center space-y-3">
        <div className="w-12 h-12 rounded-xl bg-card flex items-center justify-center border border-border">
          <BookMyMarkLogo className="w-6 h-6 text-foreground" />
        </div>
        <div className="flex items-center gap-2 text-muted-foreground text-xs font-mono">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-foreground" />
          <span>Opening library...</span>
        </div>
      </div>
    );
  }

  const isPreviewHome = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === 'home';

  if (!user && !isPreviewHome) {
    return <LoginScreen />;
  }

  const handleBookmarkCreated = (newBookmark: Bookmark) => {
    setSelectedBookmark(newBookmark);
    bookmarkEvents.emit('created', newBookmark);
  };

  const handleBookmarkUpdated = (updated: Bookmark) => {
    setSelectedBookmark((previous) => previous?.id === updated.id ? { ...previous, ...updated } : previous);
    bookmarkEvents.emit('updated', updated);
  };

  const handleBookmarkDeleted = (id: string) => {
    setSelectedBookmark(null);
    bookmarkEvents.emit('deleted', id);
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => { touchStartRef.current = null; }}
      className="bg-background text-foreground flex flex-col select-none antialiased transition-colors motion-reduce:transition-none"
    >
      {/* Each pane owns its scroll position. Keep the library mounted underneath Favorites. */}
      <div className="h-screen supports-[height:100dvh]:h-dvh overflow-hidden">
        <div id="pane-home" hidden={isFavoritesOpen || currentTab !== 'home'} className="h-full overflow-y-auto">
          <HomeScreen
            onSelectBookmark={setSelectedBookmark}
            onOpenAddModal={() => setIsAddModalOpen(true)}
            onOpenFavorites={() => setIsFavoritesOpen(true)}
          />
        </div>
        {(currentTab === 'search' || visitedTabs.has('search')) && (
          <div id="pane-search" hidden={isFavoritesOpen || currentTab !== 'search'} className="h-full overflow-y-auto">
            <Suspense fallback={<LoadingPane />}>
              <SearchScreen onSelectBookmark={setSelectedBookmark} onBackToHome={() => setCurrentTab('home')} />
            </Suspense>
          </div>
        )}
        {(currentTab === 'categories' || visitedTabs.has('categories')) && (
          <div id="pane-categories" ref={categoryPane} hidden={isFavoritesOpen || currentTab !== 'categories'} className="h-full overflow-y-auto">
            <Suspense fallback={<LoadingPane />}>
              <CategoriesScreen
                selectedCategory={selectedCategory}
                onSelectCategory={selectCategory}
                onSelectBookmark={setSelectedBookmark}
                onBackToHome={() => setCurrentTab('home')}
              />
            </Suspense>
          </div>
        )}
        {isFavoritesOpen && (
          <div className="h-full overflow-y-auto">
            <Suspense fallback={<LoadingPane />}>
              <FavoritesScreen onSelectBookmark={setSelectedBookmark} onBackToHome={() => setIsFavoritesOpen(false)} />
            </Suspense>
          </div>
        )}
      </div>
      {!isFavoritesOpen && (
        <BottomNavigation currentTab={currentTab} onSelectTab={selectTab} onAdd={() => setIsAddModalOpen(true)} />
      )}

      {isAddModalOpen && (
        <AddBookmarkModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onBookmarkCreated={handleBookmarkCreated}
        />
      )}

      {selectedBookmark !== null && (
        <BookmarkDetailModal
          bookmark={selectedBookmark}
          isOpen={selectedBookmark !== null}
          onClose={() => setSelectedBookmark(null)}
          onBookmarkUpdated={handleBookmarkUpdated}
          onBookmarkDeleted={handleBookmarkDeleted}
        />
      )}
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MainApp />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
