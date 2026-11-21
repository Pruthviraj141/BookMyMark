import React from 'react';
import { LayoutGrid, Folder, Search, Heart, Sun, Moon, LogOut, User as UserIcon } from 'lucide-react';
import type { AppUser } from '../../types/index.js';

export type DesktopScreenType = 'home' | 'categories' | 'search' | 'favorites';

interface DesktopSidebarProps {
  currentScreen: DesktopScreenType;
  onNavigate: (screen: DesktopScreenType) => void;
  user: AppUser | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => Promise<void>;
  counts: {
    total: number;
    categories: number;
    favorites: number;
  };
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  currentScreen,
  onNavigate,
  user,
  theme,
  onToggleTheme,
  onSignOut,
  counts
}) => {
  const navItems: { id: DesktopScreenType; label: string; icon: React.FC<{ className?: string }>; count?: number }[] = [
    { id: 'home', label: 'Home', icon: LayoutGrid, count: counts.total },
    { id: 'categories', label: 'Categories', icon: Folder, count: counts.categories },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'favorites', label: 'Favorites', icon: Heart, count: counts.favorites }
  ];

  return (
    <aside className="w-60 h-screen border-r border-[var(--border-subtle)] bg-[var(--bg-primary)] flex flex-col justify-between shrink-0 select-none">
      {/* Top Brand Identity */}
      <div className="p-5 flex flex-col space-y-6">
        <div className="flex items-center gap-3">
          {/* Geometric Vector Emblem */}
          <div className="w-8 h-8 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 shadow-2xs">
            <svg
              viewBox="0 0 48 48"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-4.5 h-4.5 text-[var(--text-primary)]"
            >
              <rect x="8" y="4" width="32" height="40" rx="5" fill="currentColor" />
              <path d="M17 4H31V25L24 19.5L17 25V4Z" fill="var(--bg-primary)" />
              <rect x="16" y="30" width="16" height="2.5" rx="1.25" fill="var(--bg-primary)" />
              <rect x="16" y="35.5" width="10" height="2.5" rx="1.25" fill="var(--bg-primary)" />
            </svg>
          </div>

          <div className="flex flex-col">
            <span className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
              BookMyMark
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] font-normal leading-tight">
              Everything worth keeping.
            </span>
          </div>
        </div>

        {/* Navigation items */}
        <nav className="flex flex-col space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </div>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`text-[10.5px] font-mono px-2 py-0.5 rounded-full ${
                      isActive
                        ? 'bg-[var(--btn-primary-fg)]/20 text-[var(--btn-primary-fg)]'
                        : 'bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Area: Theme & User Profile */}
      <div className="p-4 border-t border-[var(--border-subtle)] flex flex-col space-y-3">
        {/* Theme Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            <span>{theme === 'dark' ? 'Dark theme' : 'Light theme'}</span>
          </div>
          <span className="text-[10px] uppercase font-mono text-[var(--text-muted)]">
            Toggle
          </span>
        </button>

        {/* User Account / Sign Out */}
        {user ? (
          <div className="flex items-center justify-between p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 overflow-hidden">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt=""
                  className="w-7 h-7 rounded-full object-cover shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-[var(--border-subtle)] flex items-center justify-center shrink-0">
                  <UserIcon className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                </div>
              )}
              <div className="flex flex-col overflow-hidden text-left">
                <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                  {user.name}
                </span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono truncate" title={user.email}>
                  {user.email}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--bg-primary)] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
};
