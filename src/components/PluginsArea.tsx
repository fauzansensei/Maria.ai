import React from 'react';
import { Plug, MessageSquare, Zap } from 'lucide-react';
import { UserSettings } from '../types.ts';
import { useLanguage } from '../context/LanguageContext.tsx';
import { SidebarView } from './Sidebar.tsx';

interface PluginsAreaProps {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onBackToChat: () => void;
  onOpenSidebar: () => void;
  onLaunchConnectorPrompt: (prompt: string) => void;
  onOpenScienceScout: () => void;
  onOpenImageStudio: () => void;
  onOpenCanvasCode: () => void;
  onNavigateView?: (view: SidebarView) => void;
}

export const PluginsArea: React.FC<PluginsAreaProps> = React.memo(
  ({ onBackToChat, onOpenSidebar, onNavigateView }) => {
    const { isEn } = useLanguage();

    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-white text-slate-900 dark:bg-[#000000] dark:text-white relative">
        {/* Top Minimal Header Bar */}
        <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-3 pb-1 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label={isEn ? 'Open Menu' : 'Buka Menu'}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-full text-slate-800 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.9}
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="4" y1="9" x2="20" y2="9" />
              <line x1="4" y1="15" x2="20" y2="15" />
            </svg>
          </button>

          <button
            type="button"
            onClick={onBackToChat}
            className="min-h-[40px] px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-[#24262e] bg-slate-50 dark:bg-[#14151a] hover:bg-slate-100 dark:hover:bg-[#1e2028] text-xs font-medium text-slate-800 dark:text-neutral-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Chat</span>
          </button>
        </header>

        {/* Sub-Navigation Tabs: Discover | Connectors | Skills */}
        <nav
          aria-label={isEn ? 'Workspace Hub' : 'Navigasi Hub'}
          className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-1 pb-3 flex items-center gap-2 sm:gap-4 shrink-0 overflow-x-auto scrollbar-none"
        >
          <button
            type="button"
            onClick={() => onNavigateView?.('discover')}
            className="min-h-[36px] px-3 py-1.5 rounded-full text-[13px] font-medium text-slate-500 dark:text-[#9898a2] hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Discover
          </button>
          <button
            type="button"
            aria-current="page"
            className="min-h-[36px] px-4 py-1.5 rounded-full text-[13px] font-medium bg-slate-100 text-slate-900 dark:bg-[#222329] dark:text-white whitespace-nowrap shrink-0 cursor-default"
          >
            Connectors
          </button>
          <button
            type="button"
            onClick={() => onNavigateView?.('skills')}
            className="min-h-[36px] px-3 py-1.5 rounded-full text-[13px] font-medium text-slate-500 dark:text-[#9898a2] hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Skills
          </button>
        </nav>

        {/* Centered Coming Soon Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 flex items-center justify-center pb-16">
          <div className="w-full max-w-md text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-full bg-slate-100 dark:bg-[#1a1b20] text-slate-700 dark:text-neutral-200 flex items-center justify-center">
              <Plug className="w-6 h-6" strokeWidth={1.75} />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
                Coming Soon
              </div>
              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-slate-900 dark:text-white">
                {isEn ? 'Connectors & Plugins' : 'Konektor & Plugin'}
              </h1>
              <p className="text-sm text-slate-500 dark:text-[#9898a2] leading-relaxed">
                {isEn
                  ? 'External app connectors and custom plugin integrations are currently in development and will be available soon.'
                  : 'Integrasi konektor aplikasi eksternal dan plugin kustom sedang dalam tahap pengembangan dan akan segera hadir di Maria AI.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onBackToChat}
                className="w-full sm:w-auto h-11 px-5 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{isEn ? 'Back to Chat' : 'Kembali ke Chat'}</span>
              </button>

              {onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('skills')}
                  className="w-full sm:w-auto h-11 px-5 rounded-full border border-slate-200 dark:border-[#2a2c36] text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Open Skills' : 'Buka Skills'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
);
