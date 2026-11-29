import {
  ClipboardCheck,
  History,
  Monitor,
  PictureInPicture2,
  Puzzle,
} from 'lucide-react';
import { getLanguageLabel } from '../constants/languages';
import { WorkspaceTab } from '../types/translator';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  sourceLang: string;
  targetLang: string;
  isPipOpen: boolean;
  onTogglePip: () => void;
  historyCount: number;
  isAutoActive: boolean;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: typeof Monitor;
}> = [
  { id: 'screen', label: 'Tangkap Layar', icon: Monitor },
  { id: 'clipboard', label: 'Clipboard & Teks', icon: ClipboardCheck },
  { id: 'extension', label: 'Ekstensi Browser', icon: Puzzle },
  { id: 'history', label: 'Riwayat', icon: History },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  sourceLang,
  targetLang,
  isPipOpen,
  onTogglePip,
  historyCount,
  isAutoActive,
}: SidebarProps) {
  return (
    <aside className="w-full lg:w-[248px] shrink-0 bg-[#131A26] border-b lg:border-b-0 lg:border-r border-slate-400/15 flex flex-col justify-between">
      <div>
        {/* Brand Zone — clean single wordmark per design discipline */}
        <div className="px-5 h-16 flex items-center border-b border-slate-400/12">
          <span className="font-display text-lg font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
            LayarLoka
          </span>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Navigasi utama"
          className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  isActive
                    ? 'bg-[#1D283A] text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-[#192231]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'history' && historyCount > 0 && (
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {historyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Floating PiP Quick Control & Active Language Summary */}
      <div className="hidden lg:flex flex-col gap-3 p-4 border-t border-slate-400/12">
        <div className="text-xs text-slate-400 flex items-center justify-between gap-2">
          <span className="truncate">
            {getLanguageLabel(sourceLang)} → {getLanguageLabel(targetLang)}
          </span>
          {isAutoActive && (
            <span className="text-emerald-400 font-medium whitespace-nowrap shrink-0">
              Auto Aktif
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onTogglePip}
          className={`w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
            isPipOpen
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20'
              : 'bg-[#192231] text-slate-200 border border-slate-400/18 hover:bg-[#222E42]'
          }`}
        >
          <PictureInPicture2 className="w-4 h-4 shrink-0" />
          <span>{isPipOpen ? 'Tutup Jendela Mengambang' : 'Buka Jendela Mengambang'}</span>
        </button>
      </div>
    </aside>
  );
}
