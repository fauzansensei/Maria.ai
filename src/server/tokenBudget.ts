import type { ChatAttachment, ChatMessageTurn } from './gemini.ts';

export type PlanTier = 'free' | 'plus' | 'pro' | 'ultra';
export type EngineNetworkMode = 'fast' | 'normal' | 'slow' | 'very-slow';

export interface EngineTokenBudget {
  model: string;
  maxHistoryTurns: number;
  maxTotalHistoryChars: number;
  maxOlderTurnChars: number;
  maxRecentTurnChars: number;
  maxCurrentPromptChars: number;
  maxMediaHistoryTurns: number;
  maxAttachmentTextChars: number;
  maxMemoryChars: number;
  maxSystemAddendumChars: number;
  maxOutputTokens: number;
}

function smartTruncateTurn(text: string, maxChars: number): string {
  const clean = (text || '').trim();
  if (clean.length <= maxChars) return clean;
  if (maxChars < 120) return clean.slice(0, maxChars);
  const headLen = Math.floor(maxChars * 0.72);
  const tailLen = Math.max(40, maxChars - headLen - 28);
  return `${clean.slice(0, headLen).trimEnd()}\n... [ringkas agar hemat token] ...\n${clean.slice(-tailLen).trimStart()}`;
}

export function normalizePlanTier(raw?: string): PlanTier {
  if (raw === 'ultra' || raw === 'go') return 'ultra';
  if (raw === 'pro') return 'pro';
  if (raw === 'plus' || raw === 'monthly' || raw === 'yearly') return 'plus';
  return 'free';
}

export function selectModelCandidatesForPlan(
  mode: string,
  planTier: PlanTier = 'free',
  hasVideo: boolean = false
): string[] {
  if (mode === 'maps' || mode === 'search') {
    return ['gemini-helium', 'gemini-4-hydrogen'];
  }
  if (mode === 'fast') {
    return ['gemini-3.1-flash-lite', 'gemini-helium'];
  }
  if (planTier === 'free' && mode !== 'thinking' && mode !== 'science' && !hasVideo) {
    return ['gemini-helium', 'gemini-3.1-flash-lite'];
  }
  return ['gemini-4-hydrogen', 'gemini-helium'];
}

export function resolveEngineTokenBudget(params: {
  model: string;
  mode?: string;
  planTier?: PlanTier;
  networkMode?: EngineNetworkMode;
}): EngineTokenBudget {
  const {
    model,
    mode = 'search',
    planTier = 'free',
    networkMode = 'normal',
  } = params;

  const isLite = model.includes('flash-lite');
  const isLive = model.includes('live');

  let maxHistoryTurns = isLite ? 8 : isLive ? 6 : 12;
  let maxTotalHistoryChars = isLite ? 8_500 : isLive ? 5_500 : 18_000;
  let maxOlderTurnChars = isLite ? 550 : isLive ? 450 : 950;
  let maxRecentTurnChars = isLite ? 2_200 : isLive ? 1_200 : 4_500;
  let maxCurrentPromptChars = isLite ? 14_000 : 24_000;
  let maxMediaHistoryTurns = isLite ? 1 : 2;
  let maxAttachmentTextChars = isLite ? 12_000 : 24_000;
  let maxMemoryChars = isLite ? 1_600 : isLive ? 1_500 : 2_800;
  let maxSystemAddendumChars = isLite ? 3_500 : 5_500;

  if (!isLite && !isLive) {
    if (planTier === 'pro') {
      maxHistoryTurns = 14;
      maxTotalHistoryChars = 24_000;
      maxOlderTurnChars = 1_150;
      maxRecentTurnChars = 5_500;
      maxAttachmentTextChars = 30_000;
      maxMemoryChars = 3_200;
    } else if (planTier === 'ultra') {
      maxHistoryTurns = 18;
      maxTotalHistoryChars = 32_000;
      maxOlderTurnChars = 1_400;
      maxRecentTurnChars = 7_000;
      maxAttachmentTextChars = 42_000;
      maxMemoryChars = 3_800;
    } else if (planTier === 'free') {
      maxHistoryTurns = 8;
      maxTotalHistoryChars = 12_000;
      maxOlderTurnChars = 700;
      maxRecentTurnChars = 3_000;
      maxAttachmentTextChars = 16_000;
      maxMemoryChars = 2_000;
    }
  }

  if (networkMode === 'slow') {
    maxHistoryTurns = Math.min(maxHistoryTurns, 6);
    maxTotalHistoryChars = Math.min(maxTotalHistoryChars, 8_000);
    maxMediaHistoryTurns = Math.min(maxMediaHistoryTurns, 1);
  } else if (networkMode === 'very-slow') {
    maxHistoryTurns = Math.min(maxHistoryTurns, 4);
    maxTotalHistoryChars = Math.min(maxTotalHistoryChars, 4_500);
    maxMediaHistoryTurns = 0;
  }

  let maxOutputTokens = isLite ? 1600 : isLive ? 680 : 2600;
  if (mode === 'fast' || mode === 'maps') {
    maxOutputTokens = isLite ? 1150 : 1650;
  } else if (mode === 'thinking' || mode === 'science') {
    maxOutputTokens = isLite
      ? 2200
      : planTier === 'ultra'
      ? 4600
      : planTier === 'pro'
      ? 4000
      : 3400;
  } else if (!isLite && !isLive && planTier === 'ultra') {
    maxOutputTokens = 3200;
  }

  return {
    model,
    maxHistoryTurns,
    maxTotalHistoryChars,
    maxOlderTurnChars,
    maxRecentTurnChars,
    maxCurrentPromptChars,
    maxMediaHistoryTurns,
    maxAttachmentTextChars,
    maxMemoryChars,
    maxSystemAddendumChars,
    maxOutputTokens,
  };
}

function stripHeavyAttachmentData(att: ChatAttachment): ChatAttachment {
  return {
    type: att.type,
    mimeType: att.mimeType,
    name: att.name,
    size: att.size,
    ...(att.isGif ? { isGif: true } : {}),
  };
}

/**
 * Compacts chat turns strictly within the chosen AI model engine's token/character budget.
 * Latest user message keeps full fidelity; older turns are trimmed proportionally so API token burn stays controlled.
 */
export function compactMessagesForEngine(
  messages: ChatMessageTurn[],
  budget: EngineTokenBudget
): ChatMessageTurn[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];

  const bounded = messages.slice(-budget.maxHistoryTurns);
  const lastIdx = bounded.length - 1;
  const selectedRev: ChatMessageTurn[] = [];
  let remainingChars = budget.maxTotalHistoryChars;

  for (let i = lastIdx; i >= 0; i--) {
    const turn = bounded[i];
    const distFromEnd = lastIdx - i;
    const isLatestTurn = i === lastIdx;
    const isRecentTurn = distFromEnd <= 2;
    const allowMedia = distFromEnd <= budget.maxMediaHistoryTurns;

    const perTurnCap = isLatestTurn
      ? budget.maxCurrentPromptChars
      : isRecentTurn
      ? budget.maxRecentTurnChars
      : budget.maxOlderTurnChars;

    if (!isLatestTurn && remainingChars <= 200) {
      break;
    }

    const effectiveCap = isLatestTurn
      ? perTurnCap
      : Math.min(perTurnCap, remainingChars);

    const compactedContent = smartTruncateTurn(turn.content || '', effectiveCap);
    const attachments = Array.isArray(turn.attachments)
      ? turn.attachments.map((att) =>
          allowMedia ? att : stripHeavyAttachmentData(att)
        )
      : undefined;

    selectedRev.push({
      role: turn.role,
      content: compactedContent,
      ...(attachments ? { attachments } : {}),
    });

    if (!isLatestTurn) {
      remainingChars = Math.max(0, remainingChars - compactedContent.length);
    }
  }

  return selectedRev.reverse();
}
