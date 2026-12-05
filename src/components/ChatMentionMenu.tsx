import React from 'react';
import { getAllPlugins, PluginEntry } from '../lib/pluginsCatalog.ts';
import { PluginBrandIcon } from './PluginBrandIcon.tsx';

interface ChatMentionMenuProps {
  query: string;
  isEn: boolean;
  onSelect: (plugin: PluginEntry) => void;
}

export const ChatMentionMenu: React.FC<ChatMentionMenuProps> = ({ query, isEn, onSelect }) => {
  const all = getAllPlugins([]);
  const q = query.toLowerCase();
  const candidates = all
    .filter((p) => {
      if (p.source !== 'core') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.mentionTag.toLowerCase().includes(q)
      );
    })
    .slice(0, 6);

  if (candidates.length === 0) return null;

  return (
    <div className="mb-2 rounded-2xl border border-slate-200 dark:border-[#2a2e3e] bg-white dark:bg-[#161822] shadow-xl p-1.5 max-h-64 overflow-y-auto animate-in fade-in duration-100">
      <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 flex items-center justify-between">
        <span>{isEn ? 'Maria Core Tools' : 'Alat Inti Maria'}</span>
        <span>@mention</span>
      </div>
      {candidates.map((plugin) => (
        <button
          key={plugin.id}
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onSelect(plugin);
          }}
          className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-100 dark:hover:bg-[#222636] cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <PluginBrandIcon id={plugin.id} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {plugin.name}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isEn ? plugin.shortDescEn : plugin.shortDesc}
              </div>
            </div>
          </div>
          <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 shrink-0">
            {plugin.mentionTag}
          </span>
        </button>
      ))}
    </div>
  );
};
