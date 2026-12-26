import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Cpu,
  Brain,
  GraduationCap,
  BookOpen,
  Film,
  Smile,
  Flame,
  Dumbbell,
  Compass,
  Briefcase,
  Coins,
  Music,
  Gamepad2,
  Palette,
  Newspaper,
  Utensils,
  Shirt,
  Home,
  Camera,
  HeartPulse,
  Sparkles,
  TrendingUp,
  Folder
} from 'lucide-react';
import { BookmarkCollection, CollectionEmpty, CollectionHeader, CollectionNotice } from '../components/BookmarkCollection.js';
import { api } from '../services/api.js';
import { PreviewService } from '../services/preview.service.js';
import { LocalDbService } from '../services/local-db.service.js';
import { useAuth } from '../context/AuthContext.js';
import { bookmarkEvents } from '../services/bookmarkEvents.js';
import type { Bookmark, CategoryCount } from '../types/index.js';

interface CategoriesScreenProps {
  selectedCategory: string | null;
  onSelectCategory: (category: string | null) => void;
  onSelectBookmark: (bookmark: Bookmark) => void;
  onBackToHome: () => void;
}

interface CategoryCardData {
  category: string;
  count: number;
  previewImageUrl: string | null;
}

// Deterministic vibrant palettes for custom AI categories
const DYNAMIC_PALETTES = [
  { gradient: 'from-violet-600/90 to-indigo-950/95', badgeBg: 'bg-violet-500 text-white shadow-violet-500/30' },
  { gradient: 'from-pink-600/90 to-rose-950/95', badgeBg: 'bg-pink-500 text-white shadow-pink-500/30' },
  { gradient: 'from-emerald-600/90 to-green-950/95', badgeBg: 'bg-emerald-500 text-white shadow-emerald-500/30' },
  { gradient: 'from-cyan-600/90 to-blue-950/95', badgeBg: 'bg-cyan-500 text-white shadow-cyan-500/30' },
  { gradient: 'from-amber-600/90 to-orange-950/95', badgeBg: 'bg-amber-500 text-white shadow-amber-500/30' },
  { gradient: 'from-fuchsia-600/90 to-purple-950/95', badgeBg: 'bg-fuchsia-500 text-white shadow-fuchsia-500/30' },
  { gradient: 'from-rose-600/90 to-red-950/95', badgeBg: 'bg-rose-500 text-white shadow-rose-500/30' },
  { gradient: 'from-teal-600/90 to-cyan-950/95', badgeBg: 'bg-teal-500 text-white shadow-teal-500/30' },
  { gradient: 'from-sky-600/90 to-indigo-950/95', badgeBg: 'bg-sky-500 text-white shadow-sky-500/30' },
  { gradient: 'from-orange-600/90 to-amber-950/95', badgeBg: 'bg-orange-500 text-white shadow-orange-500/30' }
];

function stringHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

// Comprehensive topic & domain mapping for all possible categories
function getCategoryTheme(name: string): {
  icon: React.FC<{ className?: string }>;
  gradient: string;
  badgeBg: string;
} {
  const lower = name.toLowerCase();

  // Technology & Development
  if (lower.includes('tech') || lower.includes('code') || lower.includes('dev') || lower.includes('software') || lower.includes('computer')) {
    return { icon: Cpu, gradient: 'from-blue-600/90 to-indigo-950/95', badgeBg: 'bg-blue-500 text-white shadow-blue-500/30' };
  }

  // Artificial Intelligence & Science
  if (lower.includes('ai') || lower.includes('science') || lower.includes('data') || lower.includes('robot') || lower.includes('physics') || lower.includes('space')) {
    return { icon: Brain, gradient: 'from-purple-600/90 to-fuchsia-950/95', badgeBg: 'bg-purple-500 text-white shadow-purple-500/30' };
  }

  // Business, Startups & Careers
  if (lower.includes('business') || lower.includes('startup') || lower.includes('career') || lower.includes('job') || lower.includes('entrepreneur') || lower.includes('market')) {
    return { icon: Briefcase, gradient: 'from-sky-700/90 to-slate-900/95', badgeBg: 'bg-sky-600 text-white shadow-sky-600/30' };
  }

  // Finance, Money & Crypto
  if (lower.includes('finance') || lower.includes('money') || lower.includes('crypto') || lower.includes('invest') || lower.includes('stock') || lower.includes('bitcoin')) {
    return { icon: Coins, gradient: 'from-emerald-600/90 to-teal-950/95', badgeBg: 'bg-emerald-500 text-white shadow-emerald-500/30' };
  }

  // Education & Learning
  if (lower.includes('edu') || lower.includes('learn') || lower.includes('school') || lower.includes('course') || lower.includes('study') || lower.includes('college')) {
    return { icon: GraduationCap, gradient: 'from-teal-600/90 to-emerald-950/95', badgeBg: 'bg-teal-500 text-white shadow-teal-500/30' };
  }

  // Knowledge, Books & Literature
  if (lower.includes('knowledge') || lower.includes('book') || lower.includes('read') || lower.includes('history') || lower.includes('philosophy')) {
    return { icon: BookOpen, gradient: 'from-amber-700/90 to-stone-900/95', badgeBg: 'bg-amber-600 text-white shadow-amber-600/30' };
  }

  // Movies, Cinema, TV & Entertainment
  if (lower.includes('movie') || lower.includes('film') || lower.includes('enter') || lower.includes('cinema') || lower.includes('series') || lower.includes('show') || lower.includes('anime')) {
    return { icon: Film, gradient: 'from-rose-600/90 to-red-950/95', badgeBg: 'bg-rose-500 text-white shadow-rose-500/30' };
  }

  // Music, Audio & Podcasts
  if (lower.includes('music') || lower.includes('song') || lower.includes('audio') || lower.includes('podcast') || lower.includes('band') || lower.includes('beat')) {
    return { icon: Music, gradient: 'from-pink-600/90 to-purple-950/95', badgeBg: 'bg-pink-500 text-white shadow-pink-500/30' };
  }

  // Gaming & Esports
  if (lower.includes('game') || lower.includes('gaming') || lower.includes('esport') || lower.includes('playstation') || lower.includes('xbox') || lower.includes('nintendo')) {
    return { icon: Gamepad2, gradient: 'from-indigo-600/90 to-violet-950/95', badgeBg: 'bg-indigo-500 text-white shadow-indigo-500/30' };
  }

  // Humor, Memes & Comedy
  if (lower.includes('funny') || lower.includes('meme') || lower.includes('humor') || lower.includes('comedy') || lower.includes('joke')) {
    return { icon: Smile, gradient: 'from-yellow-500/90 to-amber-900/95', badgeBg: 'bg-amber-400 text-zinc-950 shadow-amber-400/30' };
  }

  // Motivation & Self-Improvement
  if (lower.includes('motiv') || lower.includes('insp') || lower.includes('quote') || lower.includes('mindset') || lower.includes('habit')) {
    return { icon: Flame, gradient: 'from-orange-600/90 to-red-900/95', badgeBg: 'bg-orange-500 text-white shadow-orange-500/30' };
  }

  // Productivity & Growth
  if (lower.includes('productiv') || lower.includes('growth') || lower.includes('strategy') || lower.includes('goal')) {
    return { icon: TrendingUp, gradient: 'from-cyan-600/90 to-blue-950/95', badgeBg: 'bg-cyan-500 text-white shadow-cyan-500/30' };
  }

  // Fitness, Gym & Workouts
  if (lower.includes('fit') || lower.includes('gym') || lower.includes('workout') || lower.includes('sport') || lower.includes('bodybuilding') || lower.includes('athlete')) {
    return { icon: Dumbbell, gradient: 'from-teal-600/90 to-emerald-950/95', badgeBg: 'bg-teal-500 text-white shadow-teal-500/30' };
  }

  // Health, Wellness & Nutrition
  if (lower.includes('health') || lower.includes('wellness') || lower.includes('nutri') || lower.includes('diet') || lower.includes('yoga') || lower.includes('meditat')) {
    return { icon: HeartPulse, gradient: 'from-red-600/90 to-rose-950/95', badgeBg: 'bg-red-500 text-white shadow-red-500/30' };
  }

  // Travel, Adventure & Tourism
  if (lower.includes('travel') || lower.includes('place') || lower.includes('world') || lower.includes('trip') || lower.includes('hotel') || lower.includes('vacation')) {
    return { icon: Compass, gradient: 'from-cyan-600/90 to-blue-950/95', badgeBg: 'bg-cyan-500 text-white shadow-cyan-500/30' };
  }

  // Food, Cooking & Recipes
  if (lower.includes('food') || lower.includes('cook') || lower.includes('recipe') || lower.includes('restaurant') || lower.includes('coffee') || lower.includes('baking') || lower.includes('dish')) {
    return { icon: Utensils, gradient: 'from-amber-600/90 to-orange-950/95', badgeBg: 'bg-amber-500 text-white shadow-amber-500/30' };
  }

  // Art, UI/UX & Design
  if (lower.includes('art') || lower.includes('design') || lower.includes('ui') || lower.includes('creative') || lower.includes('draw') || lower.includes('paint')) {
    return { icon: Palette, gradient: 'from-fuchsia-600/90 to-pink-950/95', badgeBg: 'bg-fuchsia-500 text-white shadow-fuchsia-500/30' };
  }

  // Photography & Visuals
  if (lower.includes('photo') || lower.includes('camera') || lower.includes('picture')) {
    return { icon: Camera, gradient: 'from-slate-600/90 to-zinc-950/95', badgeBg: 'bg-slate-500 text-white shadow-slate-500/30' };
  }

  // News, Politics & World Affairs
  if (lower.includes('news') || lower.includes('politic') || lower.includes('affair') || lower.includes('press')) {
    return { icon: Newspaper, gradient: 'from-zinc-700/90 to-slate-950/95', badgeBg: 'bg-zinc-600 text-white shadow-zinc-600/30' };
  }

  // Fashion & Style
  if (lower.includes('fashion') || lower.includes('style') || lower.includes('clothing') || lower.includes('outfit')) {
    return { icon: Shirt, gradient: 'from-pink-600/90 to-rose-950/95', badgeBg: 'bg-pink-500 text-white shadow-pink-500/30' };
  }

  // Home & Architecture
  if (lower.includes('home') || lower.includes('house') || lower.includes('architect') || lower.includes('interior') || lower.includes('diy')) {
    return { icon: Home, gradient: 'from-stone-700/90 to-neutral-950/95', badgeBg: 'bg-stone-600 text-white shadow-stone-600/30' };
  }

  // Lifestyle & Aesthetics
  if (lower.includes('lifestyle') || lower.includes('vibe') || lower.includes('aesthetic')) {
    return { icon: Sparkles, gradient: 'from-violet-600/90 to-fuchsia-950/95', badgeBg: 'bg-violet-500 text-white shadow-violet-500/30' };
  }

  // Deterministic fallback for completely novel categories created by AI
  const fallback = DYNAMIC_PALETTES[stringHash(name) % DYNAMIC_PALETTES.length];
  return {
    icon: Folder,
    gradient: fallback.gradient,
    badgeBg: fallback.badgeBg
  };
}

// Collect each category's first usable cover in a single pass over the local rows.
function buildCards(items: Bookmark[], counts?: CategoryCount[]): CategoryCardData[] {
  const cards = new Map<string, CategoryCardData>();
  for (const { category, count } of counts ?? []) {
    if (count > 0) cards.set(category, { category, count, previewImageUrl: null });
  }
  for (const item of items) {
    const category = item.category || 'Other';
    let card = cards.get(category);
    if (!card) {
      if (counts) continue;
      card = { category, count: 0, previewImageUrl: null };
      cards.set(category, card);
    }
    if (!counts) card.count++;
    card.previewImageUrl ??= PreviewService.getBookmarkCoverUrl(item);
  }
  return [...cards.values()];
}

const gridClasses = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 px-3.5 sm:px-4';

export function CategoriesScreen({ onSelectBookmark, onBackToHome, selectedCategory, onSelectCategory }: CategoriesScreenProps) {
  const userId = useAuth().user?.id;
  const [categories, setCategories] = useState<CategoryCardData[]>(() => {
    const cached = userId ? LocalDbService.getBookmarks(userId) : [];
    return Array.isArray(cached) ? buildCards(cached) : [];
  });
  const [loading, setLoading] = useState(categories.length === 0);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const loadCategories = useCallback(async () => {
    const id = ++request.current;
    try {
      const cached = userId ? LocalDbService.getBookmarks(userId) : [];
      const [counts, previews] = await Promise.all([
        api.bookmarks.getCategories(),
        cached.length
          ? { bookmarks: cached, fromCache: false }
          : api.bookmarks.list({ limit: 100 }).catch(() => ({ bookmarks: [], fromCache: true }))
      ]);
      if (id === request.current) {
        if (!counts.length && previews.fromCache) {
          setFailed(true);
        } else {
          setCategories(buildCards(previews.bookmarks, counts));
          setFailed(false);
        }
      }
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadCategories();
    const deleted = bookmarkEvents.on('deleted', loadCategories);
    const created = bookmarkEvents.on('created', loadCategories);
    const updated = bookmarkEvents.on('updated', loadCategories);
    return () => {
      deleted();
      created();
      updated();
    };
  }, [loadCategories]);

  if (selectedCategory) {
    return (
      <BookmarkCollection
        key={selectedCategory}
        category={selectedCategory}
        onSelectBookmark={onSelectBookmark}
        onBack={() => onSelectCategory(null)}
      />
    );
  }

  return (
    <div className="flex flex-col min-h-full pb-[calc(5rem+env(safe-area-inset-bottom))] bg-background transition-colors">
      <CollectionHeader
        title="Categories"
        subtitle="Browse bookmarks by topic"
        count={categories.length || (!loading && !failed ? 0 : undefined)}
        onBack={onBackToHome}
      />
      <main className="mt-4 grow" aria-busy={loading}>
        {failed && (
          <CollectionNotice
            message="Couldn’t refresh categories."
            retry={() => {
              setFailed(false);
              setLoading(true);
              void loadCategories();
            }}
          />
        )}
        {!categories.length && loading ? (
          <div role="status" className={gridClasses}>
            <span className="sr-only">Loading categories…</span>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="min-h-40 rounded-2xl bg-muted/40 animate-pulse border border-border/60" />
            ))}
          </div>
        ) : categories.length ? (
          <div className={gridClasses}>
            {categories.map((item) => {
              const theme = getCategoryTheme(item.category);
              const Icon = theme.icon;
              return (
                <button
                  key={item.category}
                  type="button"
                  data-category={item.category}
                  onClick={() => onSelectCategory(item.category)}
                  className="group relative min-h-40 rounded-2xl overflow-hidden border border-border/80 bg-card active:scale-[0.98] transition-transform cursor-pointer flex flex-col gap-5 justify-between p-3.5 text-left select-none shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {item.previewImageUrl && (
                    <img
                      key={item.previewImageUrl}
                      src={item.previewImageUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={(event) => { event.currentTarget.hidden = true; }}
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-103"
                    />
                  )}
                  <span className={`absolute inset-0 ${item.previewImageUrl ? 'bg-gradient-to-b' : 'bg-gradient-to-br'} ${theme.gradient}`} />
                  <span className={`relative self-start p-2.5 rounded-xl shadow-md ${theme.badgeBg}`}>
                    <Icon className="size-5 stroke-[2]" />
                  </span>
                  <span className="relative flex flex-col text-white">
                    <span className="text-base font-bold tracking-tight leading-snug line-clamp-2 [overflow-wrap:anywhere] drop-shadow-xs">
                      {item.category}
                    </span>
                    <span className="text-xs font-medium tabular-nums mt-1 drop-shadow-2xs">
                      {item.count.toLocaleString()} {item.count === 1 ? 'bookmark' : 'bookmarks'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : !failed && (
          <CollectionEmpty icon={Folder} title="No categories yet" hint="Save your first bookmark and it will be grouped here by topic." />
        )}
      </main>
    </div>
  );
}
