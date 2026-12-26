import React, { useState } from 'react';
import {
  X,
  ExternalLink,
  Trash2,
  Edit2,
  Save,
  RotateCw,
  Loader2,
  Calendar,
  Heart,
  FileText
} from 'lucide-react';
import { PlatformBadge } from './PlatformBadge.js';
import { api } from '../services/api.js';
import { useBookmarkCover } from '../hooks/useBookmarkCover.js';
import { Skeleton } from './ui/Skeleton.js';
import { NativeSessionBridge } from '../services/nativeBridge.js';
import { formatRelativeTime } from '../utils/date.js';
import { cleanCaption } from '../utils/text.js';
import { AlertDialog, AlertDialogBackdrop, AlertDialogContent, AlertDialogHeader, AlertDialogBody, AlertDialogFooter } from './ui/AlertDialog.js';
import { useToast } from './ui/Toast.js';
import type { Bookmark } from '../types/index.js';

interface BookmarkDetailModalProps {
  bookmark: Bookmark | null;
  isOpen: boolean;
  onClose: () => void;
  onBookmarkUpdated: (updated: Bookmark) => void;
  onBookmarkDeleted: (id: string) => void;
}

export const BookmarkDetailModal: React.FC<BookmarkDetailModalProps> = ({ bookmark, isOpen, ...props }) => {
  if (!isOpen || !bookmark) return null;
  return <BookmarkDetails key={bookmark.id} bookmark={bookmark} {...props} />;
};

type BookmarkDetailsProps = Omit<BookmarkDetailModalProps, 'bookmark' | 'isOpen'> & { bookmark: Bookmark };

const BookmarkDetails: React.FC<BookmarkDetailsProps> = ({
  bookmark,
  onClose,
  onBookmarkUpdated,
  onBookmarkDeleted
}) => {
  const { toast } = useToast();
  const isUrl = (s?: string | null) => Boolean(s && (s.startsWith('http://') || s.startsWith('https://') || s.includes('://')));
  const targetUrl = bookmark.original_url || bookmark.url || '';

  const getCleanTitle = () => {
    const raw = bookmark.title || bookmark.shared_text;
    const cleaned = cleanCaption(raw);
    if (cleaned && !isUrl(cleaned)) return cleaned;
    switch (bookmark.platform) {
      case 'instagram': return 'Instagram Reel';
      case 'x': return 'X Post';
      case 'youtube': return 'YouTube Video';
      case 'reddit': return 'Reddit Post';
      case 'tiktok': return 'TikTok Video';
      default: return 'Saved Bookmark';
    }
  };

  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(bookmark.title && !isUrl(bookmark.title) ? bookmark.title : '');
  const [notes, setNotes] = useState(bookmark.notes || '');
  const [category, setCategory] = useState(bookmark.category || '');
  const [tagsInput, setTagsInput] = useState((bookmark.tags ?? []).join(', '));
  const [saving, setSaving] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { imageUrl, preview, loading: coverLoading, onImageError } = useBookmarkCover(bookmark);
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  React.useEffect(() => {
    if (isDeleteDialogOpen) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [isDeleteDialogOpen, onClose]);

  const handleSheetKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (isDeleteDialogOpen) return;
    if (event.key !== 'Tab') return;
    const fields = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href]'
    ) ?? []);
    const first = fields[0];
    const last = fields.at(-1);
    if (event.shiftKey && document.activeElement === first && last) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last && first) {
      event.preventDefault();
      first.focus();
    }
  };

  const beginEdit = () => {
    setTitle(bookmark.title && !isUrl(bookmark.title) ? bookmark.title : '');
    setNotes(bookmark.notes || '');
    setCategory(bookmark.category || '');
    setTagsInput((bookmark.tags ?? []).join(', '));
    setError(null);
    setIsEditing(true);
  };

  const handleOpenOriginal = () => {
    NativeSessionBridge.openAppUrl(targetUrl);
  };

  const handleToggleFavorite = async () => {
    const newFav = !bookmark.is_favorite;
    const updated = { ...bookmark, is_favorite: newFav };
    onBookmarkUpdated(updated);
    try {
      await api.bookmarks.update(bookmark.id, { is_favorite: newFav });
      toast({
        title: newFav ? 'Added to Favorites' : 'Removed from Favorites',
        variant: 'default',
        duration: 2000
      });
    } catch {
      onBookmarkUpdated(bookmark);
    }
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    setError(null);
    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      const updated = await api.bookmarks.update(bookmark.id, {
        title: title.trim() || null,
        notes: notes.trim() || null,
        category: category.trim() || null,
        tags: parsedTags
      });

      onBookmarkUpdated(updated);
      setIsEditing(false);
      toast({
        title: 'Changes Saved',
        variant: 'default'
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to save updates');
    } finally {
      setSaving(false);
    }
  };

  const handleReprocessAI = async () => {
    if (reprocessing) return;
    setReprocessing(true);
    setError(null);
    try {
      await api.bookmarks.reprocess(bookmark.id);
      onBookmarkUpdated({ ...bookmark, ai_status: 'processing' });
      toast({
        title: 'Categorizing with AI',
        description: 'Analyzing content in the background',
        variant: 'default'
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to trigger AI re-classification');
    } finally {
      setReprocessing(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.bookmarks.delete(bookmark.id);
      setIsDeleteDialogOpen(false);
      onBookmarkDeleted(bookmark.id);
      onClose();
      toast({
        title: 'Bookmark Deleted',
        variant: 'default'
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to delete bookmark');
      setDeleting(false);
    }
  };

  const savedTitle = getCleanTitle();
  const displayTitle = preview?.title && /^(Instagram Reel|X Post|Saved Bookmark|TikTok Video|Reddit Post)$/i.test(savedTitle)
    ? cleanCaption(preview.title) || savedTitle
    : savedTitle;
  const isPortrait = bookmark.platform === 'instagram' || bookmark.platform === 'tiktok';

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-end justify-center">
        {/* Dimmed backdrop */}
        <div
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-xs animate-fade-in motion-reduce:animate-none"
        />

        {/* Partially expanded editorial bottom sheet (approx 75vh) */}
        <div ref={sheetRef} role="dialog" aria-modal="true" aria-label={displayTitle} onKeyDown={handleSheetKeys}
          className="relative z-10 w-full max-w-lg bg-card border-t border-x border-border rounded-t-2xl shadow-2xl flex flex-col max-h-[85dvh] overflow-hidden animate-slide-up motion-reduce:animate-none pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Visual Drag Handle */}
          <div className="pt-2.5 pb-1 flex justify-center shrink-0">
            <span className="w-8 h-1 rounded-full bg-border" />
          </div>

          {/* Sheet Header */}
          <div className="px-4 py-2 border-b border-border flex items-center justify-between shrink-0 bg-card">
            <div className="flex items-center gap-2 min-w-0">
              <PlatformBadge platform={bookmark.platform} showLabel />
              {bookmark.ai_status === 'pending' || bookmark.ai_status === 'processing' ? (
                <span className="text-[11px] font-mono uppercase tracking-wide text-foreground px-2 py-0.5 rounded border border-border flex items-center gap-1.5 bg-muted/40">
                  <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none text-foreground" />
                  <span>Preparing preview</span>
                </span>
              ) : bookmark.category ? (
                <span className="truncate text-xs font-medium text-muted-foreground px-2 py-0.5 rounded border border-border">
                  {bookmark.category}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleToggleFavorite}
                aria-label={bookmark.is_favorite ? 'Remove favorite' : 'Add favorite'}
                aria-pressed={Boolean(bookmark.is_favorite)}
                className="min-w-11 min-h-11 grid place-items-center p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer"
                title={bookmark.is_favorite ? 'Favorited' : 'Favorite'}
              >
                <Heart
                  className={`w-4 h-4 ${
                    bookmark.is_favorite ? 'fill-foreground text-foreground' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                ref={closeRef}
                aria-label="Close bookmark"
                onClick={onClose}
                className="min-w-11 min-h-11 grid place-items-center p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Content Body */}
          <div className="overflow-y-auto overscroll-contain [overflow-wrap:anywhere] px-4 py-3.5 space-y-4 flex-grow">
            {error && (
              <div role="alert" className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-xs text-destructive">
                {error}
              </div>
            )}

            {/* Prominent Cover Image Preview */}
            {coverLoading && (
              <Skeleton className="w-full aspect-video max-h-52 motion-reduce:animate-none" aria-hidden="true" />
            )}
            {imageUrl && (
              <button
                type="button"
                aria-label="Open original content"
                onClick={handleOpenOriginal}
                className={`relative w-full ${
                  isPortrait ? 'aspect-[4/5] max-h-72' : 'aspect-video max-h-52'
                } rounded-xl overflow-hidden bg-muted border border-border/70 cursor-pointer group`}
              >
                <img
                  src={imageUrl}
                  alt={displayTitle}
                  referrerPolicy="no-referrer"
                  onError={onImageError}
                  className="w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="px-3 py-1 rounded bg-black/80 text-white text-xs font-medium flex items-center gap-1.5">
                    <ExternalLink className="w-3 h-3" />
                    Open content
                  </span>
                </div>
              </button>
            )}

            {/* Title / Edit Title */}
            {isEditing ? (
              <div className="space-y-1">
                <label htmlFor="edit-title" className="text-sm font-medium text-muted-foreground">Title</label>
                <input
                  type="text"
                  id="edit-title" value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full min-h-12 bg-background border border-border rounded-lg px-3 py-2 text-base font-medium text-foreground focus:outline-none focus:border-foreground"
                />
              </div>
            ) : (
              <div>
                <h2 className="text-lg font-semibold text-foreground leading-snug tracking-tight">
                  {displayTitle}
                </h2>
                <div className="flex items-center gap-1.5 mt-1 text-[11px] text-muted-foreground font-mono">
                  <Calendar className="w-3 h-3" />
                  <span>Saved {formatRelativeTime(bookmark.created_at)}</span>
                </div>
              </div>
            )}

            {/* AI Summary / Description or In-Progress Working Box */}
            {(bookmark.summary || bookmark.description || preview?.description) ? (
              <div className="p-3.5 rounded-lg bg-muted/30 border border-border/80 space-y-1">
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
                  {bookmark.summary ? 'AI Summary' : 'Description'}
                </span>
                <p className="text-sm text-foreground/90 leading-relaxed font-sans">
                  {cleanCaption(bookmark.summary || bookmark.description || preview?.description)}
                </p>
              </div>
            ) : (bookmark.ai_status === 'pending' || bookmark.ai_status === 'processing') ? (
              <div className="p-3.5 rounded-xl bg-card border border-border/80 space-y-1.5">
                <div className="flex items-center gap-2 text-foreground text-xs font-mono">
                  <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none text-foreground" />
                  <span className="font-medium">Preparing bookmark details</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  You can open the original while BookMyMark fetches its details.
                </p>
              </div>
            ) : bookmark.ai_status === 'failed' || bookmark.ai_status === 'insufficient_content' ? (
              <p className="text-sm text-muted-foreground leading-relaxed">
                {bookmark.ai_status === 'failed'
                  ? 'The preview could not be prepared. You can refresh it or open the original.'
                  : 'The source did not provide a public caption. You can still open the original.'}
              </p>
            ) : null}

            {/* Notes / Edit Notes */}
            {isEditing ? (
              <div className="space-y-1">
                <label htmlFor="edit-personal-notes" className="text-sm font-medium text-muted-foreground">Personal Notes</label>
                <textarea
                  id="edit-personal-notes" value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Add notes..."
                  className="w-full min-h-12 bg-background border border-border rounded-lg p-2.5 text-base text-foreground focus:outline-none focus:border-foreground"
                />
              </div>
            ) : bookmark.notes ? (
              <div className="p-3 rounded-lg bg-muted/20 border border-border space-y-1">
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <FileText className="w-3 h-3" />
                  Personal Notes
                </span>
                <p className="text-xs text-foreground/80 leading-relaxed whitespace-pre-wrap">
                  {bookmark.notes}
                </p>
              </div>
            ) : null}

            {/* Category & Tags / Edit Mode */}
            {isEditing ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="edit-category" className="text-sm font-medium text-muted-foreground">Category</label>
                  <input
                    type="text"
                    id="edit-category" value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. Technology"
                    className="w-full min-h-12 bg-background border border-border rounded-lg px-2.5 py-1.5 text-base text-foreground focus:outline-none focus:border-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="edit-tags" className="text-sm font-medium text-muted-foreground">Tags</label>
                  <input
                    type="text"
                    id="edit-tags" value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="tag1, tag2"
                    className="w-full min-h-12 bg-background border border-border rounded-lg px-2.5 py-1.5 text-base text-foreground focus:outline-none focus:border-foreground"
                  />
                </div>
              </div>
            ) : (
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block mb-1.5">
                  Tags
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {bookmark.tags && bookmark.tags.length > 0 ? (
                    bookmark.tags.map((t, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] font-mono px-2 py-0.5 rounded bg-muted/40 text-foreground/90 border border-border"
                      >
                        #{t}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">No tags</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Fixed Bottom Action Bar */}
          <div className="px-4 py-3 border-t border-border bg-card shrink-0 flex items-center justify-between gap-2">
            {isEditing ? (
              <div className="flex items-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="flex-1 min-h-12 py-2 rounded-xl border border-border text-xs font-medium text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={saving}
                  className="flex-1 min-h-12 py-2 rounded-xl bg-foreground hover:opacity-90 text-xs font-medium text-background flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={beginEdit}
                    className="min-w-11 min-h-11 grid place-items-center rounded-lg bg-card hover:bg-muted text-muted-foreground hover:text-foreground border border-border transition-colors cursor-pointer motion-safe:active:scale-95"
                    aria-label="Edit bookmark"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleReprocessAI}
                    aria-disabled={reprocessing}
                    className="min-w-11 min-h-11 grid place-items-center rounded-lg bg-card hover:bg-muted text-muted-foreground hover:text-foreground border border-border transition-colors cursor-pointer motion-safe:active:scale-95 aria-disabled:opacity-50"
                    aria-label="Refresh preview"
                  >
                    <RotateCw className={`w-4 h-4 ${reprocessing ? 'animate-spin motion-reduce:animate-none text-foreground' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsDeleteDialogOpen(true)}
                    className="min-w-11 min-h-11 grid place-items-center rounded-lg bg-card hover:bg-muted text-muted-foreground hover:text-foreground border border-border transition-colors cursor-pointer motion-safe:active:scale-95"
                    aria-label="Delete bookmark"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Primary Action: Inverted Black/White button */}
                <button
                  type="button"
                  onClick={handleOpenOriginal}
                  className="min-h-11 px-3 rounded-lg bg-foreground hover:opacity-90 active:scale-95 text-xs font-medium text-background flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open original</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Delete Confirmation */}
      <AlertDialog isOpen={isDeleteDialogOpen} onClose={() => setIsDeleteDialogOpen(false)}>
        <AlertDialogBackdrop onClick={() => setIsDeleteDialogOpen(false)} />
        <AlertDialogContent>
          <AlertDialogHeader>Delete Bookmark</AlertDialogHeader>
          <AlertDialogBody>
            Are you sure you want to delete <span className="font-semibold text-foreground">"{displayTitle}"</span>? This will remove it from your BookMyMark collection.
          </AlertDialogBody>
          <AlertDialogFooter>
            <button
              type="button"
              onClick={() => setIsDeleteDialogOpen(false)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-normal text-muted-foreground hover:bg-muted border border-border transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-foreground text-background hover:opacity-90 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Delete
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
