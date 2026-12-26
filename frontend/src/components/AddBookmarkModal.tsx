import React, { useLayoutEffect, useRef, useState } from 'react';
import { X, Clipboard, Loader2, BookmarkPlus } from 'lucide-react';
import { api } from '../services/api.js';
import { useToast } from './ui/Toast.js';
import type { Bookmark } from '../types/index.js';

interface AddBookmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBookmarkCreated: (bookmark: Bookmark) => void;
}

function getLinkHost(value: string) {
  if (!/^https?:\/\//i.test(value)) return '';
  try {
    return new URL(value).hostname;
  } catch {
    return '';
  }
}

export const AddBookmarkModal: React.FC<AddBookmarkModalProps> = ({
  isOpen,
  onClose,
  onBookmarkCreated
}) => {
  const { toast } = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [sharedText, setSharedText] = useState('');
  const [pending, setPending] = useState<'paste' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;

    // Some Android keyboards resize only the visual viewport.
    const viewport = window.visualViewport;
    const fitKeyboard = (event?: Event) => {
      if (!viewport) return;
      dialog.style.height = `${viewport.height}px`;
      dialog.style.top = `${viewport.offsetTop}px`;
      const focused = document.activeElement;
      if (event?.type === 'resize' && dialog.contains(focused)) {
        focused?.scrollIntoView({ block: 'nearest' });
      }
    };
    fitKeyboard();
    viewport?.addEventListener('resize', fitKeyboard);
    viewport?.addEventListener('scroll', fitKeyboard);
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    dialog.showModal();
    urlRef.current?.focus();

    return () => {
      viewport?.removeEventListener('resize', fitKeyboard);
      viewport?.removeEventListener('scroll', fitKeyboard);
      document.documentElement.style.overflow = previousOverflow;
      dialog.close();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePasteClipboard = async () => {
    if (pending) return;
    setPending('paste');
    setError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) {
        setUrl(text);
      } else {
        setError('Your clipboard is empty. Copy a link first.');
      }
    } catch {
      setError('Touch and hold the link field to paste manually.');
    } finally {
      setPending(null);
      urlRef.current?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    if (!url.trim() && !sharedText.trim()) {
      setError('Enter a link or a note to save a bookmark.');
      urlRef.current?.focus();
      return;
    }

    setPending('save');
    setError(null);

    try {
      const created = await api.bookmarks.create({
        url: url.trim(),
        sharedText: sharedText.trim() || undefined
      });
      setUrl('');
      setSharedText('');
      onBookmarkCreated(created);
      onClose();
      toast({ title: 'Bookmark saved', variant: 'default' });
    } catch (err) {
      setError(err instanceof Error && err.message === 'User not authenticated'
        ? 'Sign in again to save your bookmark.'
        : 'Couldn’t save your bookmark. Please try again.');
    } finally {
      setPending(null);
    }
  };

  const saving = pending === 'save';
  const host = getLinkHost(url.trim());
  const dismiss = () => {
    if (!saving) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="add-bookmark-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="fixed inset-x-0 top-0 bottom-auto m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 pt-[env(safe-area-inset-top)] text-foreground backdrop:bg-transparent open:flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        aria-hidden="true"
        onClick={dismiss}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs animate-fade-in"
      />

      <form
        onSubmit={handleSubmit}
        aria-busy={saving}
        className="relative z-10 w-full max-w-lg max-h-full overflow-hidden bg-card border border-border rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col animate-slide-up sm:animate-scale-in transition-colors"
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6">
          <header className="flex items-center justify-between gap-3 pt-4 pb-3 border-b border-border">
            <div className="flex min-w-0 items-center gap-3">
              <div className="size-10 shrink-0 rounded-xl bg-surface-elevated flex items-center justify-center">
                <BookmarkPlus aria-hidden="true" className="size-5 stroke-[1.5]" />
              </div>
              <div className="min-w-0">
                <h2 id="add-bookmark-title" className="text-base font-semibold tracking-tight">Add Bookmark</h2>
                <p className="truncate text-sm text-muted-foreground">{host || 'Save a link or a note.'}</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={dismiss}
              disabled={saving}
              className="-mr-2 size-12 shrink-0 grid place-items-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </header>

          <div className="space-y-4 py-4">
            <div>
              <label htmlFor="bookmark-url" className="block text-sm font-medium mb-1.5">Link</label>
              <div className="flex items-center gap-2">
                <input
                  ref={urlRef}
                  id="bookmark-url"
                  type="text"
                  inputMode="url"
                  enterKeyHint="go"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  readOnly={!!pending}
                  placeholder="https://example.com"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setError(null);
                  }}
                  className="min-w-0 flex-1 min-h-12 select-text bg-background border border-border rounded-xl px-3 text-base placeholder:text-muted-foreground focus:outline-none focus:border-foreground"
                />
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  disabled={!!pending}
                  className="min-h-12 px-3 rounded-xl text-sm font-medium bg-card hover:bg-muted flex items-center gap-1.5 border border-border cursor-pointer active:scale-95 transition-all disabled:opacity-50"
                >
                  <Clipboard aria-hidden="true" className="size-4 text-muted-foreground" />
                  {pending === 'paste' ? 'Pasting…' : 'Paste'}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="bookmark-caption" className="block text-sm font-medium mb-1.5">
                Caption or note <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <textarea
                id="bookmark-caption"
                placeholder="What do you want to remember?"
                value={sharedText}
                readOnly={saving}
                onChange={(event) => {
                  setSharedText(event.target.value);
                  setError(null);
                }}
                rows={2}
                className="block w-full select-text bg-background border border-border rounded-xl p-3 text-base placeholder:text-muted-foreground focus:outline-none focus:border-foreground"
              />
            </div>
          </div>
        </div>

        <footer className="shrink-0 border-t border-border px-5 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {error && (
            <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>
          )}
          <div className="flex items-stretch gap-3">
            <button
              type="button"
              onClick={dismiss}
              disabled={saving}
              className="min-h-12 px-4 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!!pending}
              className="flex-1 min-h-12 px-2 rounded-xl bg-foreground hover:opacity-90 active:scale-95 text-sm font-semibold text-background flex items-center justify-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
            >
              {saving && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              <span aria-live="polite">{saving ? 'Saving…' : 'Save Bookmark'}</span>
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
};
