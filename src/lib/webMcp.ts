import type { AiMode } from '../types/index.ts';

interface ModelContextToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  execute: (input: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface ModelContextApi {
  registerTool?: (tool: ModelContextToolDefinition) => Promise<void> | void;
  unregisterTool?: (name: string) => Promise<void> | void;
}

interface MariaWebMcpHandlers {
  onAskMaria: (prompt: string, mode?: AiMode) => Promise<void> | void;
  onNewChat: () => void;
}

/**
 * Registers WebMCP tools using `document.modelContext` (Chrome 150+ standard) with
 * graceful fallback to legacy `navigator.modelContext`, avoiding collisions with
 * the declarative `<form toolname="ask_maria">` when already mounted in the DOM.
 */
export function registerMariaWebMcpTools(handlers: MariaWebMcpHandlers): () => void {
  if (typeof document === 'undefined' && typeof navigator === 'undefined') {
    return () => {};
  }

  const docModelContext =
    typeof document !== 'undefined'
      ? (document as Document & { modelContext?: ModelContextApi }).modelContext
      : undefined;
  const navModelContext =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { modelContext?: ModelContextApi }).modelContext
      : undefined;

  const modelContext = docModelContext ?? navModelContext;
  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    return () => {};
  }

  const registeredNames: string[] = [];

  const registerSafely = (tool: ModelContextToolDefinition) => {
    try {
      const result = modelContext.registerTool?.(tool);
      registeredNames.push(tool.name);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {});
      }
    } catch {
      // Ignore duplicate tool registration or unsupported browser contexts
    }
  };

  // Avoid duplicate `ask_maria` collision when the declarative chat form is already rendered
  const hasDeclarativeAskForm =
    typeof document !== 'undefined' &&
    Boolean(document.querySelector('form[toolname="ask_maria"]'));

  if (!hasDeclarativeAskForm) {
    registerSafely({
      name: 'ask_maria',
      description:
        'Send a prompt or question to Maria AI assistant and start or continue a conversation.',
      inputSchema: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description: 'The question, request, or prompt to send to Maria AI.',
          },
          mode: {
            type: 'string',
            enum: ['search', 'thinking', 'general', 'science'],
            description: 'Optional AI reasoning or search mode.',
          },
        },
        required: ['prompt'],
      },
      execute: async (input) => {
        const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
        if (!prompt) {
          return { ok: false, error: 'Prompt cannot be empty.' };
        }
        const rawMode = typeof input?.mode === 'string' ? input.mode : 'search';
        const mode: AiMode =
          rawMode === 'thinking' || rawMode === 'general' || rawMode === 'science'
            ? rawMode
            : 'search';
        await handlers.onAskMaria(prompt, mode);
        return {
          ok: true,
          status: 'submitted',
          mode,
          prompt,
        };
      },
    });
  }

  registerSafely({
    name: 'start_new_chat',
    description: 'Start a fresh blank chat session in Maria AI.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    execute: () => {
      handlers.onNewChat();
      return { ok: true, status: 'new_chat_started' };
    },
  });

  return () => {
    if (typeof modelContext.unregisterTool === 'function') {
      for (const name of registeredNames) {
        try {
          const result = modelContext.unregisterTool(name);
          if (result && typeof (result as Promise<void>).catch === 'function') {
            (result as Promise<void>).catch(() => {});
          }
        } catch {}
      }
    }
  };
}
