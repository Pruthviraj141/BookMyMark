import { useEffect, useState } from 'react';
import { PreviewService, type LinkPreviewData } from '../services/preview.service.js';
import type { Bookmark } from '../types/index.js';

export function useBookmarkCover(bookmark: Bookmark, enabled = true) {
  const target = bookmark.original_url || bookmark.url || '';
  const primary = PreviewService.getBookmarkCoverUrl(bookmark);
  const legacy = bookmark.thumbnail_url;
  const [failed, setFailed] = useState<string[]>([]);
  const [previewResult, setPreviewResult] = useState<{ target: string; data: LinkPreviewData | null }>();
  const preview = previewResult?.target === target ? previewResult.data : null;
  const knownImage = [primary, legacy].find((url) => url && !failed.includes(url));
  const shouldFetch = enabled && Boolean(target) && !knownImage && bookmark.platform !== 'youtube';

  useEffect(() => {
    if (!shouldFetch || previewResult?.target === target) return;
    let current = true;
    void PreviewService.getPreview(target).then((data) => {
      if (current) setPreviewResult({ target, data });
    });
    return () => { current = false; };
  }, [shouldFetch, target, previewResult?.target]);

  const candidate = preview?.imageUrl;
  const imageUrl = knownImage || (candidate && !failed.includes(candidate) ? candidate : null);
  return {
    imageUrl,
    preview,
    loading: shouldFetch && previewResult?.target !== target,
    onImageError: () => {
      if (imageUrl) setFailed((previous) => previous.includes(imageUrl) ? previous : [...previous, imageUrl]);
    }
  };
}
