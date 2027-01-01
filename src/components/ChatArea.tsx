import React, { useRef, useEffect, useState, useCallback, Suspense } from 'react';
import {
  Menu,
  Bell,
  Sparkles,
  Settings,
  Check,
  SquarePen,
  MoreVertical,
  Share2,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  X,
  User as UserIcon,
  Archive,
  ChevronRight,
  ArrowDown,
  Globe,
  MapPin,
  Loader2,
} from 'lucide-react';
import { Message, Conversation, AiMode, MediaAttachment, VoicePersonaGender, LaunchAction } from '../types/index.ts';
import { ChatInput } from './ChatInput.tsx';
import { MariaLogo } from './MariaLogo.tsx';
import { DynamicHomeScreen } from './DynamicHomeScreen.tsx';
import type { GeminiLiveConfig } from './GeminiLiveOverlay.tsx';

import { lazyWithRetry } from '../lib/lazyRetry.ts';

const MessageItem = lazyWithRetry(() =>
  import('./MessageItem.tsx').then((m) => ({ default: m.MessageItem }))
);
const GeminiLiveOverlay = lazyWithRetry(() =>
  import('./GeminiLiveOverlay.tsx').then((m) => ({ default: m.GeminiLiveOverlay }))
);
import { useLanguage } from '../context/LanguageContext.tsx';
import type { MariaMood } from '../lib/mariaContextAnalyzer.ts';
import type { ConnectionUiStatus } from '../lib/networkAdaptive.ts';

interface ChatAreaProps {
  activeConversation: Conversation | null;
  messages: Message[];
  isLoading: boolean;
  isLoadingMessages?: boolean;
  activeMode: AiMode;
  onModeChange: (mode: AiMode) => void;
  onSendMessage: (
    content: string,
    mode: AiMode,
    imageConfig?: { imageSize: '1K' | '2K' | '4K'; aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' },
    attachments?: MediaAttachment[],
    webSearchEnabled?: boolean
  ) => void;
  onNewConversation?: () => void;
  onDeleteConversation?: (convId: string) => void;
  onRenameConversation?: (convId: string, newTitle: string) => void;
  onTogglePinConversation?: (convId: string) => void;
  isSidebarOpen?: boolean;
  onToggleSidebar: () => void;
  onOpenScienceScout: () => void;
  onOpenSettings: () => void;
  speechSpeed?: string;
  voicePersona?: VoicePersonaGender;
  onSelectVoicePersona?: (p: VoicePersonaGender) => void;
  onEditMessage?: (messageId: string, newContent: string, resend: boolean) => void;
  onRegenerateMessage?: (messageId: string) => void;
  userPhoto?: string | null;
  userName?: string | null;
  activeConnectingAction?: LaunchAction | null;
  onOpenImageStudio?: (baseImage?: string, prompt?: string) => void;
  onOpenMusicVoice?: () => void;
  onOpenCanvasCode?: () => void;
  onOpenBrowser?: (url?: string, query?: string) => void;
  onOpenMaps?: () => void;
  isPlus?: boolean;
  plusPlan?: 'free' | 'plus' | 'pro' | 'ultra';
  onOpenPlusModal?: () => void;
  enterToSend?: boolean;
  voiceLanguage?: 'auto' | 'id-ID' | 'en-US';
  webSearchDefault?: boolean;
  homepageSuggestions?: boolean;
  temporaryChat?: boolean;
  onArchiveConversation?: (convId: string) => void;
  onSaveImageToLibrary?: (data: { id: string; imageUrl: string; title: string; model?: string; sourceMessageId?: string }) => void;
  liveConfig?: GeminiLiveConfig;
  onCommitLiveTurn?: (role: 'user' | 'model', text: string) => void;
  onLiveStateChange?: (active: boolean) => void;
  onChangeLiveVoice?: (voiceName: string) => void;
  spyGuardAlert?: boolean;
  liveMood?: MariaMood;
  connectionStatus?: ConnectionUiStatus;
  outboxCount?: number;
  lowMotionMode?: boolean;
  onContinueMessage?: (message: Message) => void;
  hasOlderMessages?: boolean;
  isLoadingOlderMessages?: boolean;
  onLoadOlderMessages?: () => void;
  onOpenCookiePreferences?: () => void;
}

interface NotificationItem {
  id: string;
  title: string;
  time: string;
  read: boolean;
}

export const ChatArea: React.FC<ChatAreaProps> = React.memo(({
  activeConversation,
  messages,
  isLoading,
  isLoadingMessages = false,
  activeMode,
  onModeChange,
  onSendMessage,
  onNewConversation,
  onDeleteConversation,
  onRenameConversation,
  onTogglePinConversation,
  isSidebarOpen = false,
  onToggleSidebar,
  onOpenScienceScout,
  onOpenSettings,
  speechSpeed = '1x',
  onEditMessage,
  onRegenerateMessage,
  userPhoto,
  userName,
  activeConnectingAction,
  onOpenImageStudio,
  onOpenMusicVoice,
  onOpenCanvasCode,
  onOpenBrowser,
  onOpenMaps,
  isPlus = false,
  plusPlan = 'free',
  onOpenPlusModal,
  enterToSend = true,
  voiceLanguage = 'auto',
  webSearchDefault = true,
  homepageSuggestions = true,
  temporaryChat = false,
  onArchiveConversation,
  onSaveImageToLibrary,
  liveConfig,
  onCommitLiveTurn,
  onLiveStateChange,
  onChangeLiveVoice,
  spyGuardAlert = false,
  liveMood = 'neutral',
  connectionStatus = 'connected',
  outboxCount = 0,
  lowMotionMode = false,
  onContinueMessage,
  hasOlderMessages = false,
  isLoadingOlderMessages = false,
  onLoadOlderMessages,
  onOpenCookiePreferences,
}) => {
  const { language, isEn } = useLanguage();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const notifContainerRef = useRef<HTMLDivElement>(null);

  const [showNotifications, setShowNotifications] = useState(false);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [loadedInputText, setLoadedInputText] = useState('');
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [showWaitingDetails, setShowWaitingDetails] = useState(false);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);

  useEffect(() => {
    if (!isLoading) setShowWaitingDetails(false);
  }, [isLoading]);

  useEffect(() => {
    onLiveStateChange?.(isLiveActive);
  }, [isLiveActive, onLiveStateChange]);

  const isInChat = messages.length > 0 || activeConversation !== null;
  const isPinned = Boolean(activeConversation?.title?.startsWith('📌 '));

  const handleLoadToInput = useCallback((txt: string) => {
    setLoadedInputText(txt);
  }, []);

  const handleClearLoadedText = useCallback(() => {
    setLoadedInputText('');
  }, []);

  const handleOpenImageStudioEmpty = useCallback(() => {
    onOpenImageStudio?.();
  }, [onOpenImageStudio]);

  // Dismiss header popovers on outside click or Escape
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        showChatMenu &&
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setShowChatMenu(false);
      }
      if (
        showNotifications &&
        notifContainerRef.current &&
        !notifContainerRef.current.contains(e.target as Node)
      ) {
        setShowNotifications(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowChatMenu(false);
        setShowNotifications(false);
        setIsRenaming(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showChatMenu, showNotifications]);

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    try {
      const saved = localStorage.getItem('maria_notifications_state');
      if (saved) {
        const parsed = (JSON.parse(saved) as NotificationItem[]).filter(
          (item) => item.id !== 'notif-3' && !/defcon|spy guard/i.test(item.title || '')
        );
        if (parsed.length > 0) return parsed;
      }
    } catch {}
    return [
      {
        id: 'notif-1',
        title: isEn ? 'Cloud Firestore active & synced' : 'Cloud Firestore aktif & tersinkronisasi',
        time: isEn ? 'Just now' : 'Baru saja',
        read: false,
      },
      {
        id: 'notif-2',
        title: isEn
          ? 'Gemini 4 Hydrogen & 3.8 Flash (6 Voices) active'
          : 'Model Gemini 4 Hydrogen & 3.8 Flash (6 Voice) aktif',
        time: isEn ? '5m ago' : '5m lalu',
        read: false,
      },
    ];
  });

  const handleChatScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 140;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottomBtn(!nearBottom && messages.length > 0);
  }, [messages.length]);

  const scrollToBottom = useCallback((smooth: boolean = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    isNearBottomRef.current = true;
    setShowScrollBottomBtn(false);
  }, []);

  // Reset scroll button when switching conversations
  useEffect(() => {
    isNearBottomRef.current = true;
    setShowScrollBottomBtn(false);
  }, [activeConversation?.id]);

  // Auto-scroll when user is near bottom so streaming typewriter text is never clipped without yanking readers
  useEffect(() => {
    if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages, isLoading]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllRead = () => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, read: true }));
      try {
        localStorage.setItem('maria_notifications_state', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const localizeNotif = (n: NotificationItem) => {
    if (!isEn) return n;
    if (n.id === 'notif-1') return { ...n, title: 'Cloud Firestore active & synced', time: 'Just now' };
    if (n.id === 'notif-2') return { ...n, title: 'Gemini 4 Hydrogen & 3.8 Flash (6 Voices) active', time: '5m ago' };
    return n;
  };

  const handleShareConversation = async () => {
    setShowChatMenu(false);
    const title = activeConversation?.title || (isEn ? 'Maria AI Chat' : 'Percakapan Maria AI');
    const summaryText = messages
      .slice(-6)
      .map((m) => `${m.role === 'user' ? (isEn ? 'You' : 'Anda') : 'Maria AI'}: ${m.content}`)
      .join('\n\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text: summaryText || title,
          url: window.location.href,
        });
        return;
      } catch {}
    }

    try {
      await navigator.clipboard?.writeText(`${title}\n\n${summaryText || window.location.href}`);
      setShareToast(isEn ? 'Conversation copied to clipboard' : 'Percakapan disalin ke papan klip');
      setTimeout(() => setShareToast(null), 2400);
    } catch {}
  };

  const handleOpenRename = () => {
    if (!activeConversation) return;
    setShowChatMenu(false);
    setRenameDraft(activeConversation.title);
    setIsRenaming(true);
  };

  const handleConfirmRename = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (activeConversation && renameDraft.trim()) {
      onRenameConversation?.(activeConversation.id, renameDraft.trim());
    }
    setIsRenaming(false);
  };

  const handleDeleteCurrentChat = () => {
    setShowChatMenu(false);
    if (activeConversation && onDeleteConversation) {
      onDeleteConversation(activeConversation.id);
    } else {
      onNewConversation?.();
    }
  };

  const enStarters: Record<string, { title: string; text: string }> = {
    'starter-1': {
      title: 'Professional Email',
      text: 'Please help me draft a polite, professional customer complaint response email that offers a product replacement solution.',
    },
    'starter-2': {
      title: 'Business Idea Analysis',
      text: 'I have a zero-waste eco-friendly coffee shop business idea. Please provide a concise SWOT analysis and innovative digital marketing strategy.',
    },
    'starter-3': {
      title: 'Grammar Polish',
      text: 'Please rewrite this paragraph so it sounds polished, professional, and persuasive for my portfolio: "I really love learning new things and work great in a team."',
    },
    'starter-4': {
      title: '30-Day Study Plan',
      text: 'I want to learn project management fundamentals and Agile methodology in 30 days as a beginner. Please create a clean weekly study syllabus.',
    },
  };

  const renderNotificationsPopover = () => (
    <div className="absolute right-0 mt-2 w-72 border rounded-2xl shadow-2xl p-3 z-50 text-xs bg-white border-gray-200 dark:bg-[#181a22] dark:border-[#2a2d3a] animate-in fade-in zoom-in-95 duration-100">
      <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-[#262834]">
        <span className="font-bold flex items-center gap-1.5 text-gray-900 dark:text-white">
          <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> {isEn ? 'Notifications' : 'Notifikasi'}
        </span>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            {isEn ? 'Mark all read' : 'Tandai dibaca'}
          </button>
        )}
      </div>

      <div className="space-y-2 pt-2 max-h-56 overflow-y-auto">
        {notifications.map((rawN) => {
          const n = localizeNotif(rawN);
          return (
            <div
              key={n.id}
              className={`p-2.5 rounded-xl border ${
                n.read
                  ? 'bg-gray-50 border-transparent text-gray-400 dark:bg-[#12131a] dark:border-transparent dark:text-slate-500'
                  : 'bg-blue-50/60 border-blue-100 text-gray-800 dark:bg-blue-950/30 dark:border-blue-500/20 dark:text-slate-100'
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <span className="font-medium text-xs leading-snug">{n.title}</span>
                {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0 mt-1" />}
              </div>
              <span className="text-[10px] text-gray-400 mt-1 block">{n.time}</span>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col h-full relative overflow-hidden select-none bg-white text-gray-900 dark:bg-[#0e0f12] dark:text-slate-100">
      {/* Top Bar Header (Minimalist Reference Match: Left Hamburger + Maria AI | Right New Chat + 3-Dot Menu or Bell + Profile) */}
      <header className="sticky top-0 h-14 px-3 sm:px-4 border-b flex items-center justify-between shrink-0 z-30 select-none border-gray-100 bg-white dark:border-[#1e2028] dark:bg-[#0e0f12]">
        {/* Left Zone: Hamburger Menu + Maria AI Brand */}
        <div className="flex items-center gap-2 min-w-0">
          {!isSidebarOpen && (
            <button
              type="button"
              onClick={onToggleSidebar}
              title={isEn ? 'Open Menu' : 'Buka Menu'}
              aria-label={isEn ? 'Open Menu' : 'Buka Menu'}
              className="w-9 h-9 rounded-xl flex items-center justify-center active:scale-95 shrink-0 text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-[#1a1c24] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <div className="flex items-center gap-2 min-w-0">
            <MariaLogo size="sm" />
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-sm sm:text-base tracking-tight text-[#0f172a] dark:text-white whitespace-nowrap shrink-0">
                Maria AI
              </span>
              {isPlus ? (
                <button
                  type="button"
                  onClick={onOpenPlusModal}
                  title={isEn ? 'Manage Maria Plan' : 'Kelola Paket Maria'}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#6366f1] hover:brightness-110 text-white text-[9px] font-extrabold tracking-wide uppercase shrink-0 cursor-pointer transition"
                >
                  <Sparkles className="w-2.5 h-2.5 fill-white" />
                  <span>{plusPlan === 'ultra' ? 'ULTRA' : plusPlan === 'pro' ? 'PRO' : 'PLUS'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenPlusModal}
                  title={isEn ? 'Upgrade Maria Plan' : 'Tingkatkan Paket Maria'}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50/80 dark:bg-indigo-500/15 hover:bg-indigo-100/90 dark:hover:bg-indigo-500/25 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold tracking-tight cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-2.5 h-2.5 text-indigo-600 dark:text-indigo-400 fill-current" />
                  <span>Upgrade</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Center Zone (Desktop): Active Conversation Title or Temporary Chat Tag */}
        <div className="hidden md:flex items-center gap-2 min-w-0 px-4">
          {temporaryChat && (
            <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-semibold whitespace-nowrap">
              {isEn ? 'Temporary Chat' : 'Obrolan Sementara'}
            </span>
          )}
          {activeConversation && !temporaryChat && (
            <span className="text-xs font-medium truncate max-w-xs text-gray-500 dark:text-slate-400">
              {activeConversation.title}
            </span>
          )}
        </div>

        {/* Right Zone: Matches Reference Video */}
        <div className="flex items-center gap-1 shrink-0" ref={notifContainerRef}>
          {onOpenBrowser && (
            <button
              type="button"
              onClick={() => {
                setShowChatMenu(false);
                setShowNotifications(false);
                onOpenBrowser();
              }}
              title={isEn ? 'Maria Browser' : 'Browser Maria'}
              aria-label={isEn ? 'Maria Browser' : 'Browser Maria'}
              className="w-9 h-9 rounded-xl flex items-center justify-center active:scale-95 text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-[#1a1c24] cursor-pointer"
            >
              <Globe className="w-[18px] h-[18px]" />
            </button>
          )}
          {onOpenMaps && (
            <button
              type="button"
              onClick={() => {
                setShowChatMenu(false);
                setShowNotifications(false);
                onOpenMaps();
              }}
              title={isEn ? 'Google Maps' : 'Peta Google'}
              aria-label={isEn ? 'Google Maps' : 'Peta Google'}
              className="w-9 h-9 rounded-xl flex items-center justify-center active:scale-95 text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-[#1a1c24] cursor-pointer"
            >
              <MapPin className="w-[18px] h-[18px]" />
            </button>
          )}
          {isInChat ? (
            <>
              {/* New Chat Button (SquarePen icon) */}
              <button
                type="button"
                onClick={() => {
                  setShowChatMenu(false);
                  setShowNotifications(false);
                  onNewConversation?.();
                }}
                title={isEn ? 'New chat' : 'Chat baru'}
                aria-label={isEn ? 'New chat' : 'Chat baru'}
                className="w-9 h-9 rounded-xl flex items-center justify-center active:scale-95 text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-[#1a1c24] cursor-pointer"
              >
                <SquarePen className="w-[18px] h-[18px]" />
              </button>

              {/* 3-Dot Chat Options Menu (Matches Video Reference) */}
              <div className="relative" ref={menuContainerRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications(false);
                    setShowChatMenu((prev) => !prev);
                  }}
                  title={isEn ? 'Chat options' : 'Opsi percakapan'}
                  aria-label={isEn ? 'Chat options' : 'Opsi percakapan'}
                  aria-expanded={showChatMenu}
                  className="w-9 h-9 rounded-xl flex items-center justify-center active:scale-95 relative text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-[#1a1c24] cursor-pointer"
                >
                  <MoreVertical className="w-[18px] h-[18px]" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                  )}
                </button>

                {showChatMenu && (
                  <div className="absolute right-0 mt-2 w-56 rounded-2xl border shadow-2xl py-1.5 px-1.5 z-50 text-xs bg-white border-gray-200 text-gray-800 dark:bg-[#181a22] dark:border-[#2a2d3a] dark:text-slate-100 animate-in fade-in zoom-in-95 duration-100">
                    <button
                      type="button"
                      onClick={handleShareConversation}
                      className="w-full min-h-[38px] flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#232634] text-left cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0" />
                      <span>{isEn ? 'Share conversation' : 'Bagikan percakapan'}</span>
                    </button>

                    {activeConversation && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onTogglePinConversation?.(activeConversation.id);
                            setShowChatMenu(false);
                          }}
                          className="w-full min-h-[38px] flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#232634] text-left cursor-pointer"
                        >
                          {isPinned ? (
                            <>
                              <PinOff className="w-4 h-4 text-amber-500 shrink-0" />
                              <span>{isEn ? 'Unpin' : 'Lepas sematan'}</span>
                            </>
                          ) : (
                            <>
                              <Pin className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0" />
                              <span>{isEn ? 'Pin' : 'Sematkan'}</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleOpenRename}
                          className="w-full min-h-[38px] flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#232634] text-left cursor-pointer"
                        >
                          <Pencil className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0" />
                          <span>{isEn ? 'Rename' : 'Ubah nama'}</span>
                        </button>

                        {onArchiveConversation && (
                          <button
                            type="button"
                            onClick={() => {
                              onArchiveConversation(activeConversation.id);
                              setShowChatMenu(false);
                            }}
                            className="w-full min-h-[38px] flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#232634] text-left cursor-pointer"
                          >
                            <Archive className="w-4 h-4 text-blue-500 shrink-0" />
                            <span>{isEn ? 'Archive to Library' : 'Arsipkan ke Pustaka'}</span>
                          </button>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowChatMenu(false);
                        setShowNotifications((prev) => !prev);
                      }}
                      className="w-full min-h-[38px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#232634] text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-3">
                        <Bell className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0" />
                        <span>{isEn ? 'Notifications' : 'Notifikasi'}</span>
                      </span>
                      {unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold tabular-nums">
                          {unreadCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowChatMenu(false);
                        onOpenSettings();
                      }}
                      className="w-full min-h-[38px] flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#232634] text-left cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0" />
                      <span>{isEn ? 'Settings' : 'Pengaturan'}</span>
                    </button>

                    <div className="h-px my-1 mx-2 bg-gray-100 dark:bg-[#262834]" />

                    <button
                      type="button"
                      onClick={handleDeleteCurrentChat}
                      className="w-full min-h-[38px] flex items-center gap-3 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10 text-left cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>{isEn ? 'Delete' : 'Hapus'}</span>
                    </button>
                  </div>
                )}

                {showNotifications && renderNotificationsPopover()}
              </div>
            </>
          ) : (
            <>
              {/* Empty Home Screen Top Right: Notifications Bell + User Profile / Settings */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifications((prev) => !prev)}
                  title={isEn ? 'Notifications' : 'Notifikasi'}
                  aria-label={isEn ? 'Notifications' : 'Notifikasi'}
                  className="w-9 h-9 rounded-xl flex items-center justify-center relative text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-[#1a1c24] cursor-pointer"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full ring-2 ring-white dark:ring-[#0e0f12]" />
                  )}
                </button>
                {showNotifications && renderNotificationsPopover()}
              </div>

              <button
                type="button"
                onClick={onOpenSettings}
                title={isEn ? 'Account & Settings' : 'Akun & Pengaturan'}
                aria-label={isEn ? 'Account & Settings' : 'Akun & Pengaturan'}
                className="w-9 h-9 rounded-full flex items-center justify-center active:scale-95 hover:bg-gray-100 dark:hover:bg-[#1a1c24] cursor-pointer"
              >
                {userPhoto ? (
                  <img
                    src={userPhoto}
                    alt={userName || 'User'}
                    className="w-7 h-7 rounded-full object-cover ring-1 ring-gray-200 dark:ring-[#2a2d3a]"
                  />
                ) : userName ? (
                  <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                    {userName[0].toUpperCase()}
                  </span>
                ) : (
                  <span className="w-7 h-7 rounded-full bg-gray-100 dark:bg-[#1a1c24] text-gray-700 dark:text-slate-200 flex items-center justify-center border border-gray-200 dark:border-[#2a2d3a]">
                    <UserIcon className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            </>
          )}
        </div>
      </header>

      {/* Inline Share Toast */}
      {shareToast && (
        <div className="fixed top-16 right-4 z-50 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1d202b] text-slate-900 dark:text-white text-xs font-medium shadow-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 animate-in fade-in duration-150">
          <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
          <span>{shareToast}</span>
        </div>
      )}

      {/* Inline Rename Conversation Modal */}
      {isRenaming && activeConversation && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 animate-in fade-in duration-100">
          <form
            onSubmit={handleConfirmRename}
            className="w-full max-w-sm rounded-2xl border p-4 shadow-2xl space-y-3 bg-white border-gray-200 text-gray-900 dark:bg-[#161822] dark:border-[#2a2d3a] dark:text-white"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {isEn ? 'Rename conversation' : 'Ubah nama percakapan'}
              </h3>
              <button
                type="button"
                onClick={() => setIsRenaming(false)}
                aria-label={isEn ? 'Close' : 'Tutup'}
                className="p-1 rounded-lg text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              placeholder={isEn ? 'Conversation title...' : 'Judul percakapan...'}
              className="w-full px-3 py-2 rounded-xl border text-xs bg-gray-50 border-gray-200 text-gray-900 focus:outline-none focus:border-blue-500 dark:bg-[#0e1017] dark:border-[#2a2d3a] dark:text-white"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsRenaming(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-[#232634] cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Batal'}
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                {isEn ? 'Save' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main Chat Scrollable Content Area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleChatScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col relative"
      >
        {isLoadingMessages && messages.length === 0 ? (
          /* Shimmer Skeleton Chat Loading State (matching ChatGPT reference video) */
          <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 pt-6 pb-20 space-y-6 animate-in fade-in duration-150">
            <div className="flex justify-end">
              <div className="w-[68%] max-w-xs h-11 rounded-3xl rounded-br-md maria-shimmer" />
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full maria-shimmer shrink-0" />
                <div className="w-24 h-3.5 rounded-md maria-shimmer" />
              </div>
              <div className="h-4 w-[92%] rounded-lg maria-shimmer" />
              <div className="h-4 w-[78%] rounded-lg maria-shimmer" />
              <div className="h-4 w-[84%] rounded-lg maria-shimmer" />
              <div className="h-32 w-full max-w-md rounded-2xl maria-shimmer mt-3" />
            </div>
            <div className="flex justify-end pt-2">
              <div className="w-[54%] max-w-[220px] h-10 rounded-3xl rounded-br-md maria-shimmer" />
            </div>
            <div className="space-y-3">
              <div className="h-4 w-[88%] rounded-lg maria-shimmer" />
              <div className="h-4 w-[64%] rounded-lg maria-shimmer" />
            </div>
          </div>
        ) : messages.length === 0 ? (
          /* Dynamic Generated Home Screen (varied layouts, greetings & prompts every session) */
          <DynamicHomeScreen
            isEn={isEn}
            userName={userName}
            homepageSuggestions={homepageSuggestions}
            isLiveActive={isLiveActive}
            activeMode={activeMode}
            webSearchDefault={webSearchDefault}
            onSelectPrompt={(prompt, mode) =>
              onSendMessage(prompt, mode, undefined, undefined, webSearchDefault)
            }
          />
        ) : (
          /* Message Stream */
          <div className="max-w-4xl mx-auto w-full pt-4 pb-28 sm:pb-36 px-1 sm:px-4 space-y-2">
            {hasOlderMessages && onLoadOlderMessages && (
              <div className="flex justify-center pb-2">
                <button
                  type="button"
                  disabled={isLoadingOlderMessages}
                  onClick={onLoadOlderMessages}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#1a1d28] dark:hover:bg-[#232736] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#2a2e3e] disabled:opacity-50 cursor-pointer"
                >
                  {isLoadingOlderMessages && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isLoadingOlderMessages
                      ? isEn
                        ? 'Loading older messages...'
                        : 'Memuat pesan sebelumnya...'
                      : isEn
                      ? 'Load older messages'
                      : 'Muat pesan sebelumnya'}
                  </span>
                </button>
              </div>
            )}
            <Suspense fallback={null}>
              {messages.map((message) => (
                <MessageItem
                  key={message.id}
                  message={message}
                  userPhoto={userPhoto}
                  userName={userName}
                  speechSpeed={speechSpeed}
                  lowMotionMode={lowMotionMode}
                  onEditMessage={onEditMessage}
                  onRegenerateMessage={onRegenerateMessage}
                  onContinueMessage={onContinueMessage}
                  onLoadToInput={handleLoadToInput}
                  onOpenImageStudio={onOpenImageStudio}
                  onSaveImageToLibrary={onSaveImageToLibrary}
                />
              ))}
            </Suspense>

            {/* Loading Indicator (only when no active streaming MessageItem placeholder is already shown) */}
            {isLoading && !messages.some((m) => m.role === 'model' && m.isStreaming) && (
              <div className="py-3 px-3 sm:px-6 max-w-3xl mx-auto w-full space-y-2 animate-in fade-in duration-150">
                {activeConnectingAction ? (
                  <div className="flex items-center gap-3">
                    <MariaLogo size="sm" isResponding={true} />
                    <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-slate-50 dark:bg-[#1e2330] border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-white shadow-sm">
                      <span className="font-medium">{activeConnectingAction.statusText}...</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5">
                      <MariaLogo size="sm" isResponding={true} />
                      <button
                        type="button"
                        onClick={() => setShowWaitingDetails((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                      >
                        {activeMode === 'search' && connectionStatus !== 'reconnecting' && (
                          <Globe className="w-3.5 h-3.5 text-blue-500 animate-pulse shrink-0" />
                        )}
                        <span className="maria-thinking-text">
                          {connectionStatus === 'reconnecting'
                            ? isEn
                              ? 'Reconnecting...'
                              : 'Menghubungkan kembali...'
                            : activeMode === 'search'
                            ? isEn
                              ? 'Searching the web...'
                              : 'Mencari di web...'
                            : isEn
                            ? 'Thinking...'
                            : 'Berpikir...'}
                        </span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                            showWaitingDetails ? 'rotate-90' : ''
                          }`}
                        />
                      </button>
                    </div>
                    {showWaitingDetails && (
                      <div className="pl-3 ml-3 border-l-2 border-slate-200 dark:border-slate-700/70 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {connectionStatus === 'reconnecting'
                          ? isEn
                            ? 'Reconnecting to Maria AI server...'
                            : 'Sedang menyambungkan ulang ke server Maria AI...'
                          : isEn
                          ? 'Preparing conversation context and response...'
                          : 'Menyiapkan konteks percakapan & merangkai jawaban...'}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div ref={messagesEndRef} className="h-8 shrink-0" />
          </div>
        )}
      </div>

      {/* Floating Scroll-to-Bottom Pill Button (matching reference video 01:34 / 01:54) */}
      {showScrollBottomBtn && !isLiveActive && (
        <div className="relative z-20 flex justify-center pointer-events-none h-0">
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            aria-label={isEn ? 'Scroll to bottom' : 'Gulir ke bawah'}
            title={isEn ? 'Scroll to bottom' : 'Gulir ke bawah'}
            className="pointer-events-auto -translate-y-12 w-9 h-9 rounded-full bg-white/95 dark:bg-[#1f222b]/95 hover:bg-slate-100 dark:hover:bg-[#2a2e3a] text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-white/15 shadow-lg flex items-center justify-center transition-all active:scale-95 cursor-pointer animate-in fade-in zoom-in-95 duration-150"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quiet Human Connection Status Strip (only shown when non-normal state or queued offline items exist) */}
      {(connectionStatus !== 'connected' || outboxCount > 0) && !isLiveActive && (
        <div className="shrink-0 px-4 py-1 flex items-center justify-center gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-200">
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              connectionStatus === 'offline'
                ? 'bg-rose-500'
                : connectionStatus === 'slow'
                ? 'bg-amber-500 maria-slow-blink'
                : connectionStatus === 'reconnecting'
                ? 'bg-amber-500'
                : 'bg-blue-500'
            }`}
          />
          <span>
            {connectionStatus === 'offline'
              ? outboxCount > 0
                ? isEn
                  ? `Disconnected · ${outboxCount} message queued locally`
                  : `Terputus · ${outboxCount} pesan disimpan untuk dikirim saat online`
                : isEn
                ? 'Disconnected · Showing saved conversation history'
                : 'Terputus · Percakapan sebelumnya tetap tersedia'
              : connectionStatus === 'reconnecting'
              ? isEn
                ? 'Reconnecting to server...'
                : 'Menghubungkan kembali...'
              : connectionStatus === 'waiting'
              ? isEn
                ? 'Waiting for AI response...'
                : 'Menunggu respons AI...'
              : connectionStatus === 'slow'
              ? isEn
                ? 'Poor connection'
                : 'Koneksi buruk'
              : outboxCount > 0
              ? isEn
                ? `Sending ${outboxCount} queued message...`
                : `Mengirim ${outboxCount} pesan tertunda...`
              : isEn
              ? 'Connected'
              : 'Terhubung'}
          </span>
        </div>
      )}

      {/* Bottom Chat Input Dock OR Maria Live Floating Bar */}
      <div className="shrink-0 pt-2 pb-2 border-t shadow-xs bg-white border-slate-200 dark:bg-[#0e0f12] dark:border-[#1e2028]">
        {isLiveActive ? (
          <Suspense fallback={null}>
            <GeminiLiveOverlay
              liveConfig={{
                voiceName: liveConfig?.voiceName || 'Aoede',
                customInstruction: liveConfig?.customInstruction,
                userMemories: liveConfig?.userMemories,
                userName: liveConfig?.userName,
                allowEmojis: liveConfig?.allowEmojis,
                voiceLanguage: liveConfig?.voiceLanguage || voiceLanguage,
                appLanguage: liveConfig?.appLanguage || language,
                recentContext: messages
                  .slice(-6)
                  .filter((m) => m.content.trim().length > 0)
                  .map((m) => `${m.role === 'user' ? 'Pengguna' : 'Maria'}: ${m.content.slice(0, 400)}`)
                  .join('\n'),
              }}
              mood={liveMood}
              activeView="chat"
              spyGuardAlert={spyGuardAlert}
              onClose={() => setIsLiveActive(false)}
              onCommitLiveTurn={(role, text) => {
                onCommitLiveTurn?.(role, text);
              }}
              onChangeVoice={(voiceName) => {
                onChangeLiveVoice?.(voiceName);
              }}
            />
          </Suspense>
        ) : (
          <ChatInput
            onSendMessage={onSendMessage}
            isLoading={isLoading}
            activeMode={activeMode}
            onModeChange={onModeChange}
            onOpenScienceScout={onOpenScienceScout}
            loadedText={loadedInputText}
            onClearLoadedText={handleClearLoadedText}
            onOpenImageStudio={handleOpenImageStudioEmpty}
            onOpenMusicVoice={onOpenMusicVoice}
            onOpenCanvasCode={onOpenCanvasCode}
            onOpenBrowser={onOpenBrowser ? () => onOpenBrowser() : undefined}
            onOpenMaps={onOpenMaps}
            isPlus={isPlus}
            onOpenPlusModal={onOpenPlusModal}
            enterToSend={enterToSend}
            voiceLanguage={voiceLanguage}
            webSearchDefault={webSearchDefault}
            onStartLive={() => setIsLiveActive(true)}
            onOpenCookiePreferences={onOpenCookiePreferences}
          />
        )}
      </div>
    </div>
  );
});
