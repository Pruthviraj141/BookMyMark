import React from 'react';
import {
  Cpu,
  Brain,
  Briefcase,
  Coins,
  GraduationCap,
  BookOpen,
  Film,
  Music,
  Gamepad2,
  Smile,
  Flame,
  TrendingUp,
  Dumbbell,
  HeartPulse,
  Compass,
  Utensils,
  Palette,
  Newspaper,
  Shirt,
  Home,
  Camera,
  Folder
} from 'lucide-react';

export interface CategoryTheme {
  icon: React.FC<{ className?: string }>;
  gradient: string;
  badgeBg: string;
}

// Deterministic vibrant palettes matching mobile Android implementation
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

/**
 * Exact mobile Android category-to-theme mapping
 */
export function getCategoryTheme(name: string): CategoryTheme {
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
    return { icon: Palette, gradient: 'from-violet-600/90 to-purple-950/95', badgeBg: 'bg-violet-500 text-white shadow-violet-500/30' };
  }

  // News, Politics & Current Affairs
  if (lower.includes('news') || lower.includes('politic') || lower.includes('world') || lower.includes('journal') || lower.includes('report') || lower.includes('press')) {
    return { icon: Newspaper, gradient: 'from-slate-700/90 to-zinc-950/95', badgeBg: 'bg-slate-600 text-white shadow-slate-600/30' };
  }

  // Fashion, Style & Clothing
  if (lower.includes('fashion') || lower.includes('style') || lower.includes('wear') || lower.includes('cloth') || lower.includes('outfit')) {
    return { icon: Shirt, gradient: 'from-pink-600/90 to-rose-950/95', badgeBg: 'bg-pink-500 text-white shadow-pink-500/30' };
  }

  // Real Estate, Architecture & Interior
  if (lower.includes('home') || lower.includes('house') || lower.includes('interior') || lower.includes('decor') || lower.includes('estate') || lower.includes('archit')) {
    return { icon: Home, gradient: 'from-stone-600/90 to-neutral-900/95', badgeBg: 'bg-stone-500 text-white shadow-stone-500/30' };
  }

  // Photography & Video
  if (lower.includes('photo') || lower.includes('camera') || lower.includes('shoot') || lower.includes('video') || lower.includes('cinemat')) {
    return { icon: Camera, gradient: 'from-zinc-700/90 to-neutral-950/95', badgeBg: 'bg-zinc-600 text-white shadow-zinc-600/30' };
  }

  // Fallback: Deterministic palette by string hash
  const palette = DYNAMIC_PALETTES[stringHash(name) % DYNAMIC_PALETTES.length];
  return {
    icon: Folder,
    gradient: palette.gradient,
    badgeBg: palette.badgeBg
  };
}
