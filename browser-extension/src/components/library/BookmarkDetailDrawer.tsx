import React, { useState, useEffect } from 'react';
import {
  X,
  ExternalLink,
  Heart,
  Trash2,
  Copy,
  Check,
  Calendar,
  Folder,
  Tag,
  Loader2
} from 'lucide-react';
import type { Bookmark } from '../../types/index.js';
import { PlatformBadge } from '../PlatformBadge.js';
import { ConfirmationModal } from './ConfirmationModal.js';
import { ProductionBookmarksService } from '../../services/production-bookmarks.service.js';

interface BookmarkDetailDrawerProps {
  bookmark: Bookmark | null;
  isOpen: boolean;
  onClose: () => void;
  onToggleFavorite: (bookmark: Bookmark) => Promise<void>;
  onDeleteBookmark: (id: string) => Promise<void>;
}

export const BookmarkDetailDrawer: React.FC<BookmarkDetailDrawerProps> = ({
  bookmark,
  isOpen,
  onClose,
  onToggleFavorite,
  onDeleteBookmark
}) => {
  const [copied, setCopied] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [imageError, setImageError] = useState(false);
  const directCover = ProductionBookmarksService.getCoverUrl(bookmark);
  const [previewImage, setPreviewImage] = useState<string | null>(directCover);

  const targetUrl = bookmark?.original_url || '';

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Load preview image: prefer permanent stored cover first
  useEffect(() => {
    setImageError(false);
    if (!bookmark) {
      setPreviewImage(null);
      return;
    }
    if (directCover) {
      setPreviewImage(directCover);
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
  }, [bookmark, targetUrl, directCover]);

  if (!isOpen || !bookmark) return null;

  const handleCopyLink = async () => {
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleOpenSource = () => {
    if (!targetUrl) return;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeleteBookmark(bookmark.id);
      setIsDeleteModalOpen(false);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const formattedDate = (() => {
    try {
      return new Date(bookmark.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  })();

  const cleanHost = (() => {
    try {
      return new URL(targetUrl).hostname.replace(/^www\./, '');
    } catch {
      return bookmark.platform || 'web';
    }
  })();

  return (
    <>
      {/* Background backdrop on small screens */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs lg:hidden animate-in fade-in duration-150"
      />

      {/* Slide-over Drawer Panel */}
      <aside
        className="fixed top-0 right-0 z-40 h-full w-full sm:w-[460px] lg:w-[480px] bg-[var(--bg-primary)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col transform transition-transform duration-200 ease-out animate-in slide-in-from-right duration-200"
        role="dialog"
        aria-label="Bookmark details"
      >
        {/* Top Header & Actions */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0 bg-[var(--bg-primary)]">
          <div className="flex items-center gap-2">
            <PlatformBadge platform={bookmark.platform} />
            <span className="text-[11px] font-mono text-[var(--text-muted)] truncate max-w-[200px]">
              {cleanHost}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Toggle Favorite */}
            <button
              type="button"
              onClick={() => onToggleFavorite(bookmark)}
              title={bookmark.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              <Heart className={`w-4 h-4 ${bookmark.is_favorite ? 'fill-current text-[var(--text-primary)]' : ''}`} />
            </button>

            {/* Copy Link */}
            <button
              type="button"
              onClick={handleCopyLink}
              title="Copy link to clipboard"
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>

            {/* Delete button */}
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(true)}
              title="Delete bookmark"
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            {/* Close */}
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Cover Media Preview */}
          {previewImage && !imageError && (
            <div
              className={`w-full rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-center ${
                bookmark.platform === 'instagram' || bookmark.platform === 'tiktok'
                  ? 'aspect-[4/5] max-h-[340px]'
                  : 'aspect-video max-h-[240px]'
              }`}
            >
              <img
                src={previewImage}
                alt={bookmark.title || 'Bookmark cover'}
                referrerPolicy="no-referrer"
                crossOrigin="anonymous"
                onError={() => setImageError(true)}
                className="w-full h-full object-cover object-center"
              />
            </div>
          )}

          {/* Title */}
          <div>
            <h2 className="text-[17px] font-bold text-[var(--text-primary)] leading-snug tracking-tight">
              {bookmark.title || bookmark.shared_text || 'Saved Bookmark'}
            </h2>

            {/* URL link */}
            <button
              type="button"
              onClick={handleOpenSource}
              className="flex items-center gap-1.5 mt-2 text-[12px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] truncate max-w-full group cursor-pointer"
            >
              <span className="truncate underline decoration-[var(--border-strong)] underline-offset-4">
                {targetUrl}
              </span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>

          {/* AI Status if processing */}
          {(bookmark.ai_status === 'pending' || bookmark.ai_status === 'processing') && (
            <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center gap-2.5 text-[12px] text-[var(--text-secondary)] font-mono">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--text-primary)]" />
              <span>AI is analyzing content and categorizing...</span>
            </div>
          )}

          {/* Summary */}
          {bookmark.summary && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] font-medium">
                Summary
              </span>
              <p className="text-[13px] leading-relaxed text-[var(--text-primary)] bg-[var(--bg-secondary)]/50 p-3.5 rounded-xl border border-[var(--border-subtle)] whitespace-pre-wrap">
                {bookmark.summary}
              </p>
            </div>
          )}

          {/* Notes / Description if present */}
          {bookmark.description && bookmark.description !== bookmark.summary && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] font-medium">
                Original Description
              </span>
              <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
                {bookmark.description}
              </p>
            </div>
          )}

          {/* Category */}
          {bookmark.category && bookmark.category !== 'Other' && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] font-medium">
                Category
              </span>
              <div className="flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
                <Folder className="w-4 h-4 text-[var(--text-secondary)]" />
                <span className="font-medium">{bookmark.category}</span>
              </div>
            </div>
          )}

          {/* Tags */}
          {bookmark.tags && bookmark.tags.length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] font-medium">
                Tags
              </span>
              <div className="flex flex-wrap gap-1.5">
                {bookmark.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] font-mono"
                  >
                    <Tag className="w-3 h-3 text-[var(--text-muted)]" />
                    #{tag.replace(/^#/, '')}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Saved Date */}
          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-2 text-[11.5px] text-[var(--text-muted)] font-mono">
            <Calendar className="w-3.5 h-3.5" />
            <span>Saved {formattedDate}</span>
          </div>
        </div>

        {/* Bottom Action Footer */}
        <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0 bg-[var(--bg-primary)]">
          <button
            type="button"
            onClick={handleOpenSource}
            className="flex-1 py-2 px-4 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-medium text-[12.5px] flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 active:scale-[0.99] transition-all shadow-xs"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Open Link</span>
          </button>
        </div>
      </aside>

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={isDeleteModalOpen}
        title="Remove Bookmark"
        message="Are you sure you want to delete this bookmark? This action cannot be undone."
        confirmLabel="Remove"
        cancelLabel="Keep"
        isDestructive={true}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setIsDeleteModalOpen(false)}
      />
    </>
  );
};
