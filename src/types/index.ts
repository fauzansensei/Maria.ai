export type AiMode = 'general' | 'thinking' | 'fast' | 'search' | 'maps' | 'science' | 'image';
export type ThinkingEffort = 'low' | 'medium' | 'high';

export interface GroundingLink {
  title?: string;
  uri: string;
}

export interface MediaAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  type: 'image' | 'video' | 'audio' | 'file';
  previewUrl: string;
  originalUrl?: string;
  base64Data: string;
  fileUri?: string;
  duration?: number;
  waveform?: number[];
  isGif?: boolean;
  analysisData?: string;
  analysisMimeType?: string;
  gifMeta?: {
    frameCount?: number;
    durationMs?: number;
    hasAudio?: boolean;
  };
  isLoading?: boolean;
  progress?: number;
}

import { LaunchAction } from '../lib/actionLauncher.ts';
export type { LaunchAction };

export interface Message {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'model' | 'system';
  content: string;
  model?: string;
  mode?: AiMode;
  imageUri?: string;
  videoUri?: string;
  attachments?: MediaAttachment[];
  groundingLinks?: GroundingLink[];
  thinkingProcess?: string;
  audioUri?: string;
  launchAction?: LaunchAction;
  isStreaming?: boolean;
  isIncomplete?: boolean;
  isQueuedOffline?: boolean;
  editedAt?: any;
  createdAt: any;
  createdAtIso?: string;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  model: string;
  mode: AiMode;
  archived?: boolean;
  archivedAt?: any;
  createdAt: any;
  updatedAt: any;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  photoURL?: string;
  theme?: 'light' | 'dark' | 'system';
  customInstructions?: string;
  defaultMode?: AiMode;
  createdAt?: any;
  updatedAt?: any;
}

export * from '../types.ts';
