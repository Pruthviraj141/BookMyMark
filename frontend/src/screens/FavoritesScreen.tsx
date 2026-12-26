import { BookmarkCollection } from '../components/BookmarkCollection.js';
import type { Bookmark } from '../types/index.js';

interface FavoritesScreenProps {
  onSelectBookmark: (bookmark: Bookmark) => void;
  onBackToHome?: () => void;
}

export function FavoritesScreen({ onSelectBookmark, onBackToHome }: FavoritesScreenProps) {
  return <BookmarkCollection onSelectBookmark={onSelectBookmark} onBack={onBackToHome} />;
}
