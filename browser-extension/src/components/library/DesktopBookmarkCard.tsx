import React, { useState, useEffect, useRef } from 'react';
import { Heart, Loader2 } from 'lucide-react';
import type { Bookmark } from '../../types/index.js';
import { PlatformBadge } from '../PlatformBadge.js';
import { ProductionBookmarksService } from '../../services/production-bookmarks.service.js';

interface DesktopBookmarkCardProps {
  bookmark: Bookmark;
  isSelected?: boolean;
  onClick: (bookmark: Bookmark) => void;
  onToggleFavorite?: (bookmark: Bookmark, e: React.MouseEvent) => void;
}

export const DesktopBookmarkCard: React.FC<DesktopBookmarkCardProps> = ({
  bookmark,
  isSelected = false,
  onClick,
  onToggleFavorite
}) => {
  const targetUrl = bookmark.original_url || '';
  const directCoverUrl = ProductionBookmarksService.getCoverUrl(bookmark);
  const [imageError, setImageError] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(directCoverUrl);
  const cardRef = useRef<HTMLDivElement>(null);

  const isPortrait = bookmark.platform === 'instagram' || bookmark.platform === 'tiktok';
  const aspectClass = isPortrait ? 'aspect-[4/5]' : 'aspect-video';

  // Format relative timestamp
  const getRelativeTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const diffSec = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
      if (diffSec < 60) return 'Just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
      return new Date(isoString).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  };

  // Clean host name
  const cleanHost = (() => {
    try {
      return new URL(targetUrl).hostname.replace(/^www\./, '');
    } catch {
      return bookmark.platform || 'web';
    }
  })();

  // Resolve display title
  const displayTitle = bookmark.title || bookmark.shared_text || cleanHost || 'Saved Link';

  // Resolve preview image: prefer permanent R2/Storage cover or YouTube URL first
  useEffect(() => {
    setImageError(false);
    if (directCoverUrl) {
      setPreviewImage(directCoverUrl);
      return;
    }

    setPreviewImage(null);
    let isMounted = true;
    ProductionBookmarksService.getLinkPreview(targetUrl)
      .then((data) => {
        if (isMounted && data?.imageUrl) {
          setPreviewImage(data.imageUrl);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [targetUrl, directCoverUrl]);

  const activeImageUrl = !imageError ? previewImage : null;

  return (
    <div
      ref={cardRef}
      onClick={() => onClick(bookmark)}
      style={{ breakInside: 'avoid' }}
      className={`group inline-block w-full mb-4 bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] transition-all duration-150 cursor-pointer select-none rounded-xl border p-2.5 overflow-hidden shadow-2xs hover:shadow-xs ${
        isSelected
          ? 'border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
      }`}
    >
      {/* Visual Media Preview Container */}
      <div className={`relative w-full ${aspectClass} rounded-lg bg-[var(--bg-secondary)] overflow-hidden flex items-center justify-center border border-[var(--border-subtle)]`}>
        {activeImageUrl ? (
          <>
            <img
              src={activeImageUrl}
              alt={displayTitle}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              crossOrigin="anonymous"
              onError={() => setImageError(true)}
              className="w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-[1.02]"
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/40 via-black/10 to-transparent" />
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-[var(--bg-secondary)]">
            <PlatformBadge platform={bookmark.platform} />
            <span className="text-[11px] text-[var(--text-muted)] font-mono mt-2 truncate max-w-[85%]">
              {cleanHost}
            </span>
          </div>
        )}

        {/* Platform Badge overlay */}
        <div className="absolute top-2 left-2 z-10 pointer-events-none">
          <PlatformBadge platform={bookmark.platform} />
        </div>

        {/* Favorite toggle button */}
        {onToggleFavorite && (
          <button
            type="button"
            onClick={(e) => onToggleFavorite(bookmark, e)}
            title={bookmark.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
            className={`absolute top-2 right-2 z-10 p-1.5 rounded-md backdrop-blur-xs transition-colors cursor-pointer ${
              bookmark.is_favorite
                ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-2xs border border-[var(--border-subtle)]'
                : 'bg-black/30 text-white/80 hover:text-white hover:bg-black/50 opacity-0 group-hover:opacity-100'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${bookmark.is_favorite ? 'fill-current text-red-500' : ''}`}
            />
          </button>
        )}

        {/* AI Processing Status */}
        {(bookmark.ai_status === 'pending' || bookmark.ai_status === 'processing') && (
          <div className="absolute bottom-2 left-2 bg-[var(--bg-primary)]/90 backdrop-blur-xs px-2 py-0.5 rounded-md text-[10px] font-mono text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center gap-1.5 shadow-2xs">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>AI Working...</span>
          </div>
        )}
      </div>

      {/* Typography & Metadata - Natural Content Height (No stretching!) */}
      <div className="pt-2.5 px-1 flex flex-col">
        {/* Category Label */}
        {bookmark.category && bookmark.category !== 'Other' && (
          <span className="text-[10px] font-mono tracking-wider uppercase text-[var(--text-secondary)] font-medium mb-1 truncate">
            {bookmark.category}
          </span>
        )}

        {/* Bookmark Title */}
        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] line-clamp-2 leading-snug tracking-tight">
          {displayTitle}
        </h3>

        {/* Bookmark Summary */}
        {bookmark.summary ? (
          <p className="text-[12px] text-[var(--text-secondary)] font-normal line-clamp-3 leading-relaxed mt-1.5">
            {bookmark.summary}
          </p>
        ) : null}

        {/* Footer: Date & Host */}
        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono mt-2.5 pt-2 border-t border-[var(--border-subtle)]">
          <span className="truncate max-w-[130px]">{cleanHost}</span>
          <span className="shrink-0">{getRelativeTime(bookmark.created_at)}</span>
        </div>
      </div>
    </div>
  );
};
