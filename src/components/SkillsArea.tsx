import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Search,
  Plus,
  Check,
  ChevronRight,
  ChevronDown,
  X,
  Play,
  Trash2,
  Lightbulb,
  Code2,
  Sparkles,
  MessageSquare,
  Upload,
  Link2,
  Loader2,
  FileText,
  Copy,
} from 'lucide-react';
import { UserSettings } from '../types.ts';
import { useLanguage } from '../context/LanguageContext.tsx';
import {
  BUILTIN_SKILLS,
  SkillIconKey,
  SkillItem,
  loadCustomSkills,
  saveCustomSkills,
} from '../lib/workspaceStore.ts';
import { parseSkillDocument } from '../lib/skillParser.ts';
import { SidebarView } from './Sidebar.tsx';
import { authFetch } from '../lib/security.ts';

interface SkillsAreaProps {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onRunSkillInChat: (skill: SkillItem, taskInput: string) => void;
  onBackToChat: () => void;
  onOpenSidebar: () => void;
  onNavigateView?: (view: SidebarView) => void;
}

const SkillGlyph: React.FC<{ iconKey?: SkillIconKey; className?: string }> = ({
  iconKey,
  className = 'w-5 h-5',
}) => {
  switch (iconKey) {
    case 'writing':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 17c2.5-3.5 5-7 7-7 1.8 0 1.2 4.5 3 4.5 1.4 0 2.6-2.2 4-4.5" />
          <path d="M4 20h16" />
        </svg>
      );
    case 'energy':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'perspectives':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 14h10l-1.3 5.5a1 1 0 0 1-.97.76H9.27a1 1 0 0 1-.97-.76L7 14Z" />
          <path d="M12 14V9.5" />
          <path d="M12 10.5c0-3 2.5-5 5.2-4.7-.1 2.8-2.2 4.7-5.2 4.7Z" />
          <path d="M12 11.5c0-2.6-2.2-4.4-4.6-4.1.1 2.4 1.9 4.1 4.6 4.1Z" />
        </svg>
      );
    case 'ideas':
      return <Lightbulb className={className} strokeWidth={1.75} />;
    case 'code':
      return <Code2 className={className} strokeWidth={1.75} />;
    case 'docx':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="4" width="16" height="16" rx="3.5" />
          <path d="M8.5 9.2h7" />
          <path d="M8.5 12.2h7" />
          <path d="M8.5 15.2h4.2" />
        </svg>
      );
    case 'pdf':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="4" width="16" height="16" rx="3.5" />
          <path d="M12 7.8c-.9 2.4-2.2 5.4-4 7.7-.6.7.2 1.5 1 1.1 2.2-1 4.9-1.7 7-1.4.8.1 1.1-.8.5-1.3-1.6-1.4-3.3-3.6-4.5-6.1Z" />
        </svg>
      );
    case 'pptx':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.25" />
          <path d="M12 3.75V12h8.25" />
        </svg>
      );
    case 'creator':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="2.6" />
          <path d="M16 5.3l2.7 4.9h-5.4L16 5.3Z" />
          <circle cx="8" cy="16" r="2.6" />
          <rect x="13.4" y="13.4" width="5.2" height="5.2" rx="1.6" />
        </svg>
      );
    case 'xlsx':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="2.6" />
          <path d="M16 5.3l2.7 4.9h-5.4L16 5.3Z" />
          <circle cx="8" cy="16" r="2.6" />
          <circle cx="16" cy="16" r="2.6" />
        </svg>
      );
    default:
      return <Sparkles className={className} strokeWidth={1.75} />;
  }
};

export const SkillsArea: React.FC<SkillsAreaProps> = React.memo(
  ({
    settings,
    onUpdateSettings,
    onRunSkillInChat,
    onBackToChat,
    onOpenSidebar,
    onNavigateView,
  }) => {
    const { isEn } = useLanguage();
    const [customSkills, setCustomSkills] = useState<SkillItem[]>(() =>
      loadCustomSkills()
    );
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeExpanded, setActiveExpanded] = useState(true);
    const [inactiveExpanded, setInactiveExpanded] = useState(true);

    // Detail & Run Sheet
    const [selectedSkill, setSelectedSkill] = useState<SkillItem | null>(null);
    const [quickTask, setQuickTask] = useState('');
    const [copiedInstructions, setCopiedInstructions] = useState(false);

    // Create / Import Custom Skill Modal
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [createTab, setCreateTab] = useState<'manual' | 'import'>('manual');
    const [name, setName] = useState('');
    const [category, setCategory] = useState('Custom');
    const [description, setDescription] = useState('');
    const [promptTemplate, setPromptTemplate] = useState('');
    const [githubUrl, setGithubUrl] = useState('');
    const [isImporting, setIsImporting] = useState(false);
    const [importError, setImportError] = useState<string | null>(null);
    const [importNotice, setImportNotice] = useState<string | null>(null);
    const [repoCandidates, setRepoCandidates] = useState<
      Array<{ name: string; path: string; rawUrl: string }>
    >([]);

    // Subtle toast
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const toastTimerRef = useRef<number | null>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const showToast = (msg: string) => {
      setToastMessage(msg);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2400);
    };

    useEffect(() => {
      return () => {
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      };
    }, []);

    useEffect(() => {
      if (searchOpen) {
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    }, [searchOpen]);

    const enabledIds = settings.enabledSkillIds || [];
    const allSkills = useMemo(
      () => [...customSkills, ...BUILTIN_SKILLS],
      [customSkills]
    );

    const isSkillActive = (skill: SkillItem) =>
      enabledIds.includes(skill.id) ||
      (Boolean(settings.customPrompt) &&
        settings.customPrompt.trim() === skill.promptTemplate.trim());

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filteredSkills = useMemo(() => {
      if (!normalizedQuery) return allSkills;
      return allSkills.filter((skill) => {
        const title = (isEn ? skill.nameEn || skill.name : skill.name).toLowerCase();
        const desc = (
          isEn ? skill.descriptionEn || skill.description : skill.description
        ).toLowerCase();
        const slug = (skill.slug || '').toLowerCase();
        return (
          title.includes(normalizedQuery) ||
          desc.includes(normalizedQuery) ||
          slug.includes(normalizedQuery) ||
          skill.category.toLowerCase().includes(normalizedQuery)
        );
      });
    }, [allSkills, normalizedQuery, isEn]);

    const workflowAndCustomSkills = useMemo(
      () => filteredSkills.filter((s) => s.skillGroup !== 'built-in'),
      [filteredSkills]
    );

    const builtInCardSkills = useMemo(
      () => filteredSkills.filter((s) => s.skillGroup === 'built-in'),
      [filteredSkills]
    );

    const activeSkills = useMemo(
      () => workflowAndCustomSkills.filter((s) => isSkillActive(s)),
      [workflowAndCustomSkills, enabledIds, settings.customPrompt]
    );

    const inactiveSkills = useMemo(
      () => workflowAndCustomSkills.filter((s) => !isSkillActive(s)),
      [workflowAndCustomSkills, enabledIds, settings.customPrompt]
    );

    const handleToggleSkill = (skill: SkillItem, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const currentlyActive = isSkillActive(skill);
      const label = isEn ? skill.nameEn || skill.name : skill.name;

      if (currentlyActive) {
        const nextIds = enabledIds.filter((id) => id !== skill.id);
        const patch: Partial<UserSettings> = { enabledSkillIds: nextIds };
        if (settings.customPrompt?.trim() === skill.promptTemplate.trim()) {
          patch.customPrompt = '';
        }
        onUpdateSettings(patch);
        showToast(
          isEn ? `Disabled "${label}"` : `"${label}" dinonaktifkan`
        );
      } else {
        const nextIds = Array.from(new Set([...enabledIds, skill.id]));
        onUpdateSettings({ enabledSkillIds: nextIds });
        showToast(
          isEn ? `Activated "${label}"` : `"${label}" diaktifkan`
        );
      }
    };

    const resetCreateModalState = () => {
      setName('');
      setCategory('Custom');
      setDescription('');
      setPromptTemplate('');
      setGithubUrl('');
      setImportError(null);
      setImportNotice(null);
      setRepoCandidates([]);
      setCreateTab('manual');
      setShowCreateModal(false);
    };

    const handleFetchGitHubSkill = async (targetUrl?: string) => {
      const urlToFetch = (targetUrl ?? githubUrl).trim();
      if (!urlToFetch) {
        setImportError(
          isEn
            ? 'Paste a GitHub repository or SKILL.md URL first.'
            : 'Tempel tautan repositori atau file SKILL.md GitHub terlebih dahulu.'
        );
        return;
      }

      setImportError(null);
      setImportNotice(null);
      setIsImporting(true);

      try {
        const res = await authFetch('/api/skills/import-github', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: urlToFetch }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setImportError(
            data.error ||
              (isEn
                ? 'Could not import skill from that GitHub URL.'
                : 'Gagal mengimpor skill dari URL GitHub tersebut.')
          );
          return;
        }

        if (Array.isArray(data.candidates) && data.candidates.length > 0) {
          setRepoCandidates(data.candidates);
          return;
        }

        if (data.skill) {
          setRepoCandidates([]);
          setName(data.skill.name || 'GitHub Skill');
          setCategory(data.skill.category || 'GitHub');
          setDescription(data.skill.description || '');
          setPromptTemplate(data.skill.promptTemplate || '');
          if (data.skill.hasLocalScriptsHint) {
            setImportNotice(
              isEn
                ? 'Imported instructions successfully. Note: Maria applies all Markdown workflow rules, while local shell/Python scripts in GitHub repos are not executed in the browser.'
                : 'Instruksi skill berhasil diimpor. Catatan: Maria menjalankan seluruh aturan & alur kerja Markdown-nya, sedangkan file script lokal (.py/.sh) dari repo tidak dieksekusi di perangkat.'
            );
          } else {
            setImportNotice(
              isEn
                ? 'Skill imported from GitHub! Review and click Save & Activate below.'
                : 'Skill berhasil diambil dari GitHub! Periksa lalu klik Simpan & Aktifkan di bawah.'
            );
          }
          setCreateTab('manual');
        }
      } catch (err: any) {
        setImportError(
          err?.message ||
            (isEn ? 'Network error while fetching GitHub skill.' : 'Gagal menghubungi server saat mengambil skill GitHub.')
        );
      } finally {
        setIsImporting(false);
      }
    };

    const handleUploadSkillFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      setImportError(null);
      setImportNotice(null);

      try {
        const text = await file.text();
        const parsed = parseSkillDocument(text, file.name);
        setName(parsed.name);
        setCategory(parsed.category || 'Custom');
        setDescription(parsed.description);
        setPromptTemplate(parsed.promptTemplate);
        if (parsed.hasLocalScriptsHint) {
          setImportNotice(
            isEn
              ? `Loaded "${file.name}". Maria applies the prompt/workflow rules; local scripts referenced inside are not executed in browser.`
              : `File "${file.name}" terbaca. Maria menerapkan aturan/workflow-nya; script lokal (.py/.sh) yang dirujuk di dalamnya tidak dijalankan di browser.`
          );
        } else {
          setImportNotice(
            isEn
              ? `Loaded "${file.name}". Review and click Save & Activate below.`
              : `File "${file.name}" berhasil dibaca. Periksa lalu klik Simpan & Aktifkan.`
          );
        }
        setCreateTab('manual');
      } catch (err: any) {
        setImportError(
          err?.message ||
            (isEn ? 'Could not parse skill file.' : 'File skill tidak dapat dibaca.')
        );
      }
    };

    const handleCreateSkill = (e: React.FormEvent) => {
      e.preventDefault();
      if (!name.trim() || !promptTemplate.trim()) return;

      const nextItem: SkillItem = {
        id: `skill-${Date.now()}`,
        name: name.trim(),
        category: category.trim() || 'Custom',
        description:
          description.trim() ||
          (isEn
            ? 'Custom workflow instruction for Maria AI'
            : 'Instruksi alur kerja kustom untuk Maria AI'),
        promptTemplate: promptTemplate.trim(),
        icon: 'custom',
        isBuiltIn: false,
      };
      const next = [nextItem, ...customSkills];
      setCustomSkills(next);
      saveCustomSkills(next);

      const nextIds = Array.from(new Set([...enabledIds, nextItem.id]));
      onUpdateSettings({ enabledSkillIds: nextIds });

      resetCreateModalState();
      showToast(
        isEn
          ? `Skill "${nextItem.name}" created & activated`
          : `Skill "${nextItem.name}" dibuat & diaktifkan`
      );
    };

    const handleDeleteSkill = (skill: SkillItem) => {
      const next = customSkills.filter((s) => s.id !== skill.id);
      setCustomSkills(next);
      saveCustomSkills(next);
      const nextIds = enabledIds.filter((id) => id !== skill.id);
      onUpdateSettings({ enabledSkillIds: nextIds });
      if (selectedSkill?.id === skill.id) {
        setSelectedSkill(null);
      }
      showToast(
        isEn ? `Deleted "${skill.name}"` : `"${skill.name}" dihapus`
      );
    };

    const renderSkillRow = (skill: SkillItem) => {
      const active = isSkillActive(skill);
      const title = isEn ? skill.nameEn || skill.name : skill.name;
      const desc = isEn
        ? skill.descriptionEn || skill.description
        : skill.description;

      return (
        <div
          key={skill.id}
          role="button"
          tabIndex={0}
          onClick={() => {
            setQuickTask('');
            setCopiedInstructions(false);
            setSelectedSkill(skill);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setQuickTask('');
              setCopiedInstructions(false);
              setSelectedSkill(skill);
            }
          }}
          className="w-full min-h-[68px] px-2 -mx-2 py-2.5 rounded-2xl flex items-center justify-between gap-3.5 text-left hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
                  : 'bg-slate-100 text-slate-700 dark:bg-[#1e1f24] dark:text-neutral-200'
              }`}
            >
              <SkillGlyph iconKey={skill.icon} className="w-[18px] h-[18px]" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium text-slate-900 dark:text-neutral-100 truncate leading-snug">
                {title}
              </div>
              <p className="text-[13px] text-slate-500 dark:text-[#9898a2] truncate mt-0.5 leading-snug">
                {desc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => handleToggleSkill(skill, e)}
            aria-label={
              active
                ? isEn
                  ? `Deactivate ${title}`
                  : `Nonaktifkan ${title}`
                : isEn
                ? `Activate ${title}`
                : `Aktifkan ${title}`
            }
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full shrink-0 transition-colors cursor-pointer ${
              active
                ? 'text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10'
                : 'text-slate-600 dark:text-neutral-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
            }`}
          >
            {active ? (
              <Check className="w-5 h-5" strokeWidth={2} />
            ) : (
              <Plus className="w-5 h-5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      );
    };

    const renderBuiltInCard = (skill: SkillItem) => {
      const active = isSkillActive(skill);
      const title = isEn ? skill.nameEn || skill.name : skill.name;
      const desc = isEn
        ? skill.descriptionEn || skill.description
        : skill.description;

      return (
        <div
          key={skill.id}
          role="button"
          tabIndex={0}
          onClick={() => {
            setQuickTask('');
            setCopiedInstructions(false);
            setSelectedSkill(skill);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setQuickTask('');
              setCopiedInstructions(false);
              setSelectedSkill(skill);
            }
          }}
          className="w-full px-4 py-3.5 rounded-2xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/90 dark:bg-[#1a1a1d] hover:bg-slate-100/90 dark:hover:bg-[#222226] flex items-center justify-between gap-3.5 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400 bg-blue-500/10 dark:bg-blue-500/15'
                  : 'text-slate-700 dark:text-neutral-200'
              }`}
            >
              <SkillGlyph iconKey={skill.icon} className="w-6 h-6" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium text-slate-900 dark:text-neutral-100 truncate leading-snug">
                {title}
              </div>
              <p className="text-[13px] text-slate-500 dark:text-[#9898a2] truncate mt-0.5 leading-snug">
                {desc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => handleToggleSkill(skill, e)}
            aria-label={
              active
                ? isEn
                  ? `Deactivate ${title}`
                  : `Nonaktifkan ${title}`
                : isEn
                ? `Activate ${title}`
                : `Aktifkan ${title}`
            }
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full shrink-0 transition-colors cursor-pointer ${
              active
                ? 'text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10'
                : 'text-slate-500 dark:text-neutral-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
            }`}
          >
            {active ? (
              <Check className="w-5 h-5" strokeWidth={2} />
            ) : (
              <Plus className="w-5 h-5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      );
    };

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

          <div className="flex items-center gap-1 -mr-1">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => {
                  const next = !prev;
                  if (!next) setSearchQuery('');
                  return next;
                });
              }}
              aria-label={isEn ? 'Search skills' : 'Cari skill'}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                searchOpen
                  ? 'bg-slate-100 dark:bg-white/12 text-slate-900 dark:text-white'
                  : 'text-slate-800 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              <Search className="w-5 h-5" strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              aria-label={isEn ? 'Create new skill' : 'Buat skill baru'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-800 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="w-5.5 h-5.5" strokeWidth={1.85} />
            </button>
          </div>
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
            onClick={() => onNavigateView?.('plugins')}
            className="min-h-[36px] px-3 py-1.5 rounded-full text-[13px] font-medium text-slate-500 dark:text-[#9898a2] hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Connectors
          </button>
          <button
            type="button"
            aria-current="page"
            className="min-h-[36px] px-4 py-1.5 rounded-full text-[13px] font-medium bg-slate-100 text-slate-900 dark:bg-[#222329] dark:text-white whitespace-nowrap shrink-0 cursor-default"
          >
            Skills
          </button>
        </nav>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 pb-20">
          <div className="w-full max-w-4xl mx-auto">
            {/* Inline Search Input when toggled */}
            {searchOpen && (
              <div className="mb-4">
                <div className="h-11 px-3.5 rounded-2xl border border-slate-200 dark:border-[#24262e] bg-slate-50 dark:bg-[#121318] flex items-center gap-2.5 focus-within:ring-2 focus-within:ring-blue-500">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isEn ? 'Search skills...' : 'Cari skill...'
                    }
                    className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none min-w-0"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={isEn ? 'Clear search' : 'Bersihkan pencarian'}
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Title & Subtitle */}
            <div className="pt-2 pb-5">
              <h1 className="text-[26px] sm:text-[28px] font-medium tracking-tight text-slate-900 dark:text-white leading-tight">
                Skills
              </h1>
              <p className="text-[13px] text-slate-500 dark:text-[#9898a2] mt-1">
                {isEn
                  ? 'Tell Maria how you like things done'
                  : 'Beri tahu Maria cara kerja yang kamu inginkan'}
              </p>
            </div>

            {/* Active Skills Group (shown when at least 1 skill is enabled) */}
            {activeSkills.length > 0 && (
              <section className="mb-5">
                <button
                  type="button"
                  onClick={() => setActiveExpanded((prev) => !prev)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-700 dark:text-neutral-200 hover:opacity-80 mb-1.5 cursor-pointer"
                >
                  <span className="tabular-nums">
                    {isEn
                      ? `Active (${activeSkills.length})`
                      : `Aktif (${activeSkills.length})`}
                  </span>
                  {activeExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 dark:text-neutral-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-400" />
                  )}
                </button>

                {activeExpanded && (
                  <div className="space-y-1">
                    {activeSkills.map(renderSkillRow)}
                  </div>
                )}
              </section>
            )}

            {/* Inactive Skills Group */}
            {inactiveSkills.length > 0 && (
              <section className="mb-6">
                <button
                  type="button"
                  onClick={() => setInactiveExpanded((prev) => !prev)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-700 dark:text-neutral-200 hover:opacity-80 mb-1.5 cursor-pointer"
                >
                  <span className="tabular-nums">
                    {isEn
                      ? `Inactive (${inactiveSkills.length})`
                      : `Inactive (${inactiveSkills.length})`}
                  </span>
                  {inactiveExpanded ? (
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-400 rotate-90 transition-transform" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-400 transition-transform" />
                  )}
                </button>

                {inactiveExpanded && (
                  <div className="space-y-1">
                    {inactiveSkills.map(renderSkillRow)}
                  </div>
                )}
              </section>
            )}

            {/* Built-in Skills Section (Word Documents, PDFs, Presentations, Skill Creator, Spreadsheets) */}
            {builtInCardSkills.length > 0 && (
              <section className="mt-2">
                <div className="text-[13px] font-medium text-slate-500 dark:text-[#9898a2] mb-2.5">
                  Built-in
                </div>
                <div className="space-y-2.5">
                  {builtInCardSkills.map(renderBuiltInCard)}
                </div>
              </section>
            )}

            {/* Empty State when search matches nothing */}
            {filteredSkills.length === 0 && (
              <div className="py-16 text-center space-y-3">
                <p className="text-sm text-slate-500 dark:text-neutral-400">
                  {isEn
                    ? `No skills match "${searchQuery}".`
                    : `Tidak ada skill yang cocok dengan "${searchQuery}".`}
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  {isEn ? 'Reset search' : 'Reset pencarian'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Skill Detail & Quick Run Sheet */}
        {selectedSkill && (
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setSelectedSkill(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-xl max-h-[90dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#121318] border border-slate-200 dark:border-[#24262f] shadow-2xl"
            >
              {/* Fixed Sheet Header */}
              <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-3.5 border-b border-slate-100 dark:border-[#1f212a] shrink-0">
                <div className="w-10 h-1 bg-slate-300 dark:bg-neutral-700 rounded-full mx-auto mb-3 sm:hidden" />

                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-[#1f2026] text-slate-800 dark:text-neutral-100 flex items-center justify-center shrink-0">
                      <SkillGlyph iconKey={selectedSkill.icon} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {isEn
                          ? selectedSkill.nameEn || selectedSkill.name
                          : selectedSkill.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-neutral-400">
                        {selectedSkill.category}
                        {' · '}
                        {isSkillActive(selectedSkill)
                          ? isEn
                            ? 'Active'
                            : 'Aktif'
                          : isEn
                          ? 'Inactive'
                          : 'Nonaktif'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedSkill(null)}
                    aria-label={isEn ? 'Close' : 'Tutup'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4.5 h-4.5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Body: Name (slug), Description, full Instructions */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-neutral-400 block">
                    {isEn ? 'Name' : 'Nama'}
                  </label>
                  <div className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#24262f] bg-slate-50 dark:bg-[#17181f] text-xs font-mono text-slate-800 dark:text-neutral-200 select-all">
                    {selectedSkill.slug ||
                      selectedSkill.name
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-neutral-400 block">
                    {isEn ? 'Description' : 'Deskripsi'}
                  </label>
                  <div className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#24262f] bg-slate-50 dark:bg-[#17181f] text-sm text-slate-700 dark:text-neutral-200 leading-relaxed">
                    {isEn
                      ? selectedSkill.descriptionEn || selectedSkill.description
                      : selectedSkill.description}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-500 dark:text-neutral-400 block">
                      {isEn ? 'Instructions' : 'Instruksi'}
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            selectedSkill.promptTemplate
                          );
                          setCopiedInstructions(true);
                          window.setTimeout(
                            () => setCopiedInstructions(false),
                            1800
                          );
                        } catch {}
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {copiedInstructions ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{isEn ? 'Copied' : 'Disalin'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Copy' : 'Salin'}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-[#24262f] bg-slate-50 dark:bg-[#0b0c10] p-4 max-h-[38dvh] overflow-y-auto">
                    <pre className="whitespace-pre-wrap break-words font-sans text-[12.5px] text-slate-700 dark:text-neutral-300 leading-relaxed">
                      {selectedSkill.promptTemplate}
                    </pre>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-neutral-300 block">
                    {isEn
                      ? 'Optional task to run right away'
                      : 'Tugas cepat (opsional)'}
                  </label>
                  <input
                    type="text"
                    value={quickTask}
                    onChange={(e) => setQuickTask(e.target.value)}
                    placeholder={
                      isEn
                        ? 'Describe what you want Maria to help with...'
                        : 'Tulis topik atau tugas untuk langsung dicoba...'
                    }
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-[#262832] bg-slate-50 dark:bg-[#0b0c10] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Pinned Sheet Footer Actions */}
              <div className="px-5 sm:px-6 pt-3 pb-5 border-t border-slate-100 dark:border-[#1f212a] space-y-2.5 shrink-0 bg-white dark:bg-[#121318]">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleToggleSkill(selectedSkill)}
                    className="flex-1 h-11 rounded-full border border-slate-200 dark:border-[#2a2c36] text-slate-800 dark:text-neutral-100 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isSkillActive(selectedSkill) ? (
                      <>
                        <X className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Deactivate' : 'Nonaktifkan'}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Activate Skill' : 'Aktifkan Skill'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedSkill;
                      const task = quickTask.trim();
                      if (!isSkillActive(target)) {
                        const nextIds = Array.from(
                          new Set([...enabledIds, target.id])
                        );
                        onUpdateSettings({ enabledSkillIds: nextIds });
                      }
                      setSelectedSkill(null);
                      onRunSkillInChat(target, task);
                    }}
                    className="flex-1 h-11 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Run in Chat' : 'Jalankan di Chat'}</span>
                  </button>
                </div>

                {!selectedSkill.isBuiltIn && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => handleDeleteSkill(selectedSkill)}
                      className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1.5 py-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Delete custom skill' : 'Hapus skill kustom'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Create / Import Custom Skill Modal / Sheet */}
        {showCreateModal && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={resetCreateModalState}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#121318] border border-slate-200 dark:border-[#24262f] p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="w-10 h-1 bg-slate-300 dark:bg-neutral-700 rounded-full mx-auto sm:hidden" />

              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {isEn ? 'Add skill' : 'Tambah skill'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                    {isEn
                      ? 'Write your own or import SKILL.md from GitHub'
                      : 'Buat manual atau impor SKILL.md dari GitHub'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetCreateModalState}
                  aria-label={isEn ? 'Close' : 'Tutup'}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>

              {/* Tab Switcher: Manual | Import GitHub / File */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-slate-100 dark:bg-[#1b1c22]">
                <button
                  type="button"
                  onClick={() => setCreateTab('manual')}
                  className={`h-9 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    createTab === 'manual'
                      ? 'bg-white dark:bg-[#2a2c36] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Manual' : 'Buat Manual'}
                </button>
                <button
                  type="button"
                  onClick={() => setCreateTab('import')}
                  className={`h-9 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    createTab === 'import'
                      ? 'bg-white dark:bg-[#2a2c36] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'GitHub / File' : 'Impor GitHub / File'}
                </button>
              </div>

              {createTab === 'import' ? (
                <div className="space-y-4">
                  {/* GitHub URL Import */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-neutral-300 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-slate-400" />
                      <span>{isEn ? 'GitHub URL (repo or SKILL.md)' : 'Tautan GitHub (repo atau SKILL.md)'}</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={githubUrl}
                        onChange={(e) => {
                          setGithubUrl(e.target.value);
                          setImportError(null);
                        }}
                        placeholder="https://github.com/user/repo/blob/main/SKILL.md"
                        className="flex-1 h-10 px-3 rounded-xl border border-slate-200 dark:border-[#262832] bg-slate-50 dark:bg-[#0b0c10] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0"
                      />
                      <button
                        type="button"
                        disabled={isImporting}
                        onClick={() => handleFetchGitHubSkill()}
                        className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-slate-950 text-xs font-semibold shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isImporting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <span>{isEn ? 'Fetch' : 'Ambil'}</span>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Discovered Skills List from Multi-Skill GitHub Repo */}
                  {repoCandidates.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-slate-600 dark:text-neutral-300">
                        {isEn
                          ? `Found ${repoCandidates.length} skills in this repository:`
                          : `Ditemukan ${repoCandidates.length} skill di repositori ini:`}
                      </div>
                      <div className="max-h-44 overflow-y-auto space-y-1 rounded-2xl border border-slate-200 dark:border-[#24262f] p-1.5 bg-slate-50 dark:bg-[#0b0c10]">
                        {repoCandidates.map((cand) => (
                          <button
                            key={cand.rawUrl}
                            type="button"
                            disabled={isImporting}
                            onClick={() => handleFetchGitHubSkill(cand.rawUrl)}
                            className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left hover:bg-white dark:hover:bg-[#191b23] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                                  {cand.name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                                  {cand.path}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Divider */}
                  <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-neutral-500">
                    <div className="flex-1 h-px bg-slate-200 dark:bg-[#22242c]" />
                    <span>{isEn ? 'or upload downloaded file' : 'atau unggah file hasil download'}</span>
                    <div className="flex-1 h-px bg-slate-200 dark:bg-[#22242c]" />
                  </div>

                  {/* File Upload Button */}
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".md,.markdown,.txt,.json"
                      onChange={handleUploadSkillFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full min-h-[68px] px-4 py-3 rounded-2xl border border-dashed border-slate-300 dark:border-[#2d303c] hover:border-blue-500 dark:hover:border-blue-500/70 bg-slate-50 dark:bg-[#0b0c10] flex flex-col items-center justify-center gap-1.5 text-center transition-colors cursor-pointer"
                    >
                      <Upload className="w-4.5 h-4.5 text-slate-500 dark:text-neutral-300" />
                      <span className="text-xs font-medium text-slate-800 dark:text-neutral-200">
                        {isEn
                          ? 'Choose SKILL.md, .md, .txt, or .json'
                          : 'Pilih file SKILL.md, .md, .txt, atau .json'}
                      </span>
                    </button>
                  </div>

                  {importError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{importError}</p>
                  )}

                  <p className="text-[11px] text-slate-500 dark:text-neutral-400 leading-relaxed">
                    {isEn
                      ? 'Instruction-based skills (Markdown/YAML/JSON) run directly in Maria. Local shell/Python scripts bundled in third-party GitHub repos are not executed in the browser.'
                      : 'Skill berbasis instruksi/prompt (SKILL.md, Markdown, JSON) langsung berjalan di Maria. Jika repo GitHub menyertakan script lokal (.py/.sh), Maria membaca panduannya tanpa mengeksekusi script lokal.'}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleCreateSkill} className="space-y-3">
                  {importNotice && (
                    <div className="rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/30 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
                      {importNotice}
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-neutral-300 block">
                      {isEn ? 'Skill name' : 'Nama skill'}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={
                        isEn
                          ? 'e.g., Executive brief writer'
                          : 'Misal: Ringkas laporan singkat'
                      }
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-[#262832] bg-slate-50 dark:bg-[#0b0c10] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-neutral-300 block">
                        {isEn ? 'Category' : 'Kategori'}
                      </label>
                      <input
                        type="text"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        placeholder="Custom / Writing / Coding"
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-[#262832] bg-slate-50 dark:bg-[#0b0c10] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-neutral-300 block">
                        {isEn ? 'Short subtitle' : 'Deskripsi singkat'}
                      </label>
                      <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder={
                          isEn
                            ? 'One-line summary...'
                            : 'Ringkasan 1 baris...'
                        }
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-[#262832] bg-slate-50 dark:bg-[#0b0c10] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-neutral-300 block">
                      {isEn
                        ? 'How should Maria behave?'
                        : 'Bagaimana Maria harus bertindak?'}
                    </label>
                    <textarea
                      rows={5}
                      required
                      value={promptTemplate}
                      onChange={(e) => setPromptTemplate(e.target.value)}
                      placeholder={
                        isEn
                          ? 'Always structure answers with a 3-bullet summary first...'
                          : 'Selalu mulai jawaban dengan ringkasan 3 poin utama lalu langkah eksekusi...'
                      }
                      className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-[#262832] bg-slate-50 dark:bg-[#0b0c10] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                    />
                  </div>

                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetCreateModalState}
                      className="flex-1 h-11 rounded-full border border-slate-200 dark:border-[#2a2c36] text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'Batal'}
                    </button>
                    <button
                      type="submit"
                      className="flex-1 h-11 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                    >
                      {isEn ? 'Save & Activate' : 'Simpan & Aktifkan'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Quick Back to Chat floating button on desktop/bottom-right for instant return if needed */}
        <button
          type="button"
          onClick={onBackToChat}
          aria-label={isEn ? 'Back to Chat' : 'Kembali ke Chat'}
          className="fixed bottom-5 right-5 z-30 h-11 px-4 rounded-full border border-slate-200 dark:border-[#24262e] bg-white/95 dark:bg-[#17181d]/95 backdrop-blur-md shadow-lg text-xs font-medium text-slate-800 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-[#22242c] flex items-center gap-2 cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Chat</span>
        </button>

        {/* Inline Toast Feedback */}
        {toastMessage && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900 dark:bg-[#1e1f26] border border-slate-700 dark:border-[#30323d] text-white text-xs font-medium shadow-xl flex items-center gap-2 pointer-events-none">
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }
);
