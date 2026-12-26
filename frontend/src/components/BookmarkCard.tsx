import React, { useState, useEffect } from 'react';
import { PlatformBadge } from './PlatformBadge.js';
import { formatRelativeTime } from '../utils/date.js';
import { AlertCircle, Loader2, Heart } from 'lucide-react';
import { api } from '../services/api.js';
import { useBookmarkCover } from '../hooks/useBookmarkCover.js';
import { Skeleton } from './ui/Skeleton.js';
import { useToast } from './ui/Toast.js';
import { cleanCaption } from '../utils/text.js';
import type { Bookmark } from '../types/index.js';

// Single high-performance shared IntersectionObserver for all cards
type ObserverCallback = () => void;
const observerCallbacks = new Map<Element, ObserverCallback>();
let sharedObserverInstance: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return null;
  if (!sharedObserverInstance) {
    sharedObserverInstance = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const cb = observerCallbacks.get(entry.target);
            if (cb) {
              cb();
              observerCallbacks.delete(entry.target);
              sharedObserverInstance?.unobserve(entry.target);
            }
          }
        }
      },
      { rootMargin: '350px' }
    );
  }
  return sharedObserverInstance;
}

function observeNearViewport(element: Element, callback: ObserverCallback): () => void {
  const observer = getSharedObserver();
  if (!observer) {
    callback();
    return () => {};
  }
  observerCallbacks.set(element, callback);
  observer.observe(element);
  return () => {
    observerCallbacks.delete(element);
    observer.unobserve(element);
  };
}

interface BookmarkCardProps {
  bookmark: Bookmark;
  onClick: (bookmark: Bookmark) => void;
  onToggleFavorite?: (bookmark: Bookmark) => void;
}

const BookmarkCardInner: React.FC<BookmarkCardProps> = ({ bookmark, onClick, onToggleFavorite }) => {
  const { toast } = useToast();
  const [favoriting, setFavoriting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [isNearViewport, setIsNearViewport] = useState(bookmark.platform === 'youtube');
  const cardRef = React.useRef<HTMLDivElement>(null);

  const targetUrl = bookmark.url || bookmark.original_url || '';
  const { imageUrl, preview, loading, onImageError } = useBookmarkCover(bookmark, isNearViewport);
  const processing = retrying || bookmark.ai_status === 'pending' || bookmark.ai_status === 'processing';

  useEffect(() => {
    if (isNearViewport || !cardRef.current) return;
    return observeNearViewport(cardRef.current, () => setIsNearViewport(true));
  }, [isNearViewport]);

  const retryPreview = async () => {
    setRetrying(true);
    try {
      await api.bookmarks.reprocess(bookmark.id);
      toast({ title: 'Preview refresh requested', variant: 'default' });
    } catch {
      toast({ title: 'Could not refresh the preview', description: 'Check your connection and try again.', variant: 'error' });
    } finally {
      setRetrying(false);
    }
  };

  // Natural aspect ratio: portrait for Reels/TikTok, landscape for YouTube/Web
  const isPortraitContent = bookmark.platform === 'instagram' || bookmark.platform === 'tiktok';
  const aspectClass = isPortraitContent ? 'aspect-[4/5]' : 'aspect-video';

  const cleanHost = (() => {
    try {
      return new URL(targetUrl).hostname.replace(/^www\./, '');
    } catch {
      return bookmark.platform;
    }
  })();

  const isUrl = (s?: string | null) => Boolean(s && (s.startsWith('http://') || s.startsWith('https://') || s.includes('://')));

  const getCleanTitle = () => {
    const stored = bookmark.title?.trim();
    const placeholder = stored?.toLowerCase() === cleanHost || /^(?:Instagram Reel|X Post|YouTube Video|Saved Bookmark)$/i.test(stored || '');
    const raw = (!placeholder && stored) || preview?.title || bookmark.shared_text || stored;
    const cleaned = cleanCaption(raw);
    if (cleaned && !isUrl(cleaned)) return cleaned.slice(0, 90);
    switch (bookmark.platform) {
      case 'instagram': return 'Instagram Reel';
      case 'x': return 'X Post';
      case 'youtube': return 'YouTube Video';
      case 'reddit': return 'Reddit Post';
      case 'tiktok': return 'TikTok Video';
      default: return cleanHost || 'Saved Bookmark';
    }
  };

  const displayTitle = getCleanTitle();
  const rawSummary = bookmark.summary || preview?.description || bookmark.description;
  const displaySummary = cleanCaption(rawSummary);

  return (
    <div
      ref={cardRef}
      onClick={() => onClick(bookmark)}
      className="group flex flex-col bg-card/60 hover:bg-card/90 active:scale-[0.985] transition-[background-color,transform] duration-150 motion-reduce:transition-none motion-reduce:active:scale-100 cursor-pointer mb-3 select-none rounded-[16px] border border-border/80 shadow-2xs p-2 overflow-hidden"
      style={{ contain: 'layout paint' }}
    >
      {/* Editorial Cover Image Container */}
      <div className={`relative w-full ${aspectClass} rounded-[10px] bg-muted/40 overflow-hidden flex items-center justify-center border border-border/40`}>
        {imageUrl ? (
          <>
            <img
              src={imageUrl}
              alt={displayTitle || 'Bookmark preview'}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={onImageError}
              className="w-full h-full object-cover object-center"
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/35 via-black/10 to-transparent" />
          </>
        ) : loading ? (
          <Skeleton variant="rectangular" className="absolute inset-0 motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-muted/20 relative">
            <span className="text-sm text-foreground font-medium truncate max-w-full mt-4">
              {cleanHost}
            </span>
          </div>
        )}

        {/* Tiny monochrome platform identifier in corner */}
        <div className="absolute top-2 left-2 z-10">
          <PlatformBadge platform={bookmark.platform} />
        </div>

        {/* Quiet favorite toggle (monochrome black/white) */}
        {onToggleFavorite && (
          <button type="button" aria-label={bookmark.is_favorite ? 'Remove favorite' : 'Add favorite'}
            aria-pressed={Boolean(bookmark.is_favorite)} disabled={favoriting}
            className="absolute top-0 right-0 z-10 size-11 grid place-items-center rounded-full cursor-pointer"
            onClick={async event => {
              event.stopPropagation();
              setFavoriting(true);
              try { await onToggleFavorite(bookmark); }
              finally { setFavoriting(false); }
            }}>
            <span className="size-7 grid place-items-center rounded-full bg-background/85 text-foreground backdrop-blur-xs border border-border/80 shadow-2xs">
              <Heart aria-hidden="true" className={bookmark.is_favorite ? 'size-4 fill-foreground' : 'size-4'} />
            </span>
          </button>
        )}

      </div>

      {/* Editorial Typography & Metadata with Enhanced Readability */}
      <div className="pt-2 px-1 pb-0.5 flex flex-col flex-grow">
        {/* Category label / AI Working badge */}
        {processing ? (
          <div className="flex items-center gap-1.5 mb-1 text-[10.5px] font-mono text-foreground/80">
            <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none text-foreground" />
            <span className="uppercase tracking-wider font-medium text-[10px]">Preparing preview</span>
          </div>
        ) : bookmark.category && bookmark.category !== 'Other' ? (
          <span className="truncate text-xs text-muted-foreground font-medium mb-1">
            {bookmark.category}
          </span>
        ) : null}

        {/* Bookmark Title: High contrast, prominent font-semibold, comfortable line height */}
        <h3 className="text-[14px] sm:text-[15px] font-semibold text-foreground leading-[1.35] tracking-tight">
          <button type="button" className="w-full text-left [overflow-wrap:anywhere] line-clamp-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={(event) => { event.stopPropagation(); onClick(bookmark); }}>
            {displayTitle}
          </button>
        </h3>
        {bookmark.ai_status === 'failed' && (
          <button type="button" disabled={retrying}
            onClick={(event) => { event.stopPropagation(); void retryPreview(); }}
            className="min-h-11 self-start flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50">
            <AlertCircle className="size-3" aria-hidden="true" />
            {retrying ? 'Refreshing…' : 'Retry preview'}
          </button>
        )}

        {/* Short description: comfortable reading size, balanced contrast */}
        {displaySummary && !displaySummary.startsWith(displayTitle) ? (
          <p className="text-[12.5px] text-muted-foreground font-normal line-clamp-2 leading-snug mt-1">
            {displaySummary}
          </p>
        ) : null}

        {/* Subtle saved-time information */}
        <span className="text-[11px] text-muted-foreground mt-2">
          {formatRelativeTime(bookmark.created_at)}
        </span>
      </div>
    </div>
  );
};

export const BookmarkCard = React.memo(BookmarkCardInner);
