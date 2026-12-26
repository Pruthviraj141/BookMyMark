import React from 'react';
import { Home, Search, LayoutGrid, Plus } from 'lucide-react';

export type NavTab = 'home' | 'search' | 'categories';

interface BottomNavigationProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onAdd: () => void;
}

const tabs = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'categories', label: 'Categories', icon: LayoutGrid }
] as const;

export const BottomNavigation: React.FC<BottomNavigationProps> = ({
  currentTab, onSelectTab, onAdd
}) => (
  <nav aria-label="Library" data-no-swipe className="fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur-xl border-t border-border pb-[max(0.375rem,env(safe-area-inset-bottom))] transition-colors">
    <div className="max-w-lg mx-auto flex items-center h-16 px-3 gap-1">
      {tabs.map(({ id, label, icon: Icon }) => {
        const active = currentTab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTab(id)}
            className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-1 h-14 rounded-2xl transition-all duration-150 select-none cursor-pointer active:scale-95 ${
              active ? 'text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground font-medium'
            }`}
            aria-current={active ? 'page' : undefined}
          >
            <Icon aria-hidden="true" className={active ? 'size-[21px] stroke-[2.5]' : 'size-[21px] stroke-[1.75]'} />
            <span className="text-[11px] tracking-tight">{label}</span>
          </button>
        );
      })}
      <button type="button" aria-label="Add bookmark" aria-haspopup="dialog" onClick={onAdd}
        className="size-12 shrink-0 mx-1 grid place-items-center rounded-full bg-foreground text-background shadow-sm cursor-pointer">
        <Plus aria-hidden="true" className="size-6" />
      </button>
    </div>
  </nav>
);
