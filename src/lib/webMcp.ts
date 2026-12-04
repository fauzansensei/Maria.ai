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

interface NavigatorModelContext {
  registerTool?: (tool: ModelContextToolDefinition) => void;
  unregisterTool?: (name: string) => void;
}

interface MariaWebMcpHandlers {
  onAskMaria: (prompt: string, mode?: AiMode) => Promise<void> | void;
  onNewChat: () => void;
}

/**
 * Progressively registers WebMCP tools (`navigator.modelContext`) when supported
 * by agentic browsers / Lighthouse WebMCP audits, with zero runtime overhead
 * on standard browsers.
 */
export function registerMariaWebMcpTools(handlers: MariaWebMcpHandlers): () => void {
  if (typeof navigator === 'undefined') return () => {};
  const modelContext = (navigator as Navigator & { modelContext?: NavigatorModelContext })
    .modelContext;
  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    return () => {};
  }

  const registeredNames: string[] = [];

  try {
    modelContext.registerTool({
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
            description: 'Optional AI reasoning/search mode.',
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
    registeredNames.push('ask_maria');
  } catch {
    // Ignore duplicate tool registration or unsupported browser contexts
  }

  try {
    modelContext.registerTool({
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
    registeredNames.push('start_new_chat');
  } catch {
    // Ignore
  }

  return () => {
    if (typeof modelContext.unregisterTool === 'function') {
      for (const name of registeredNames) {
        try {
          modelContext.unregisterTool(name);
        } catch {}
      }
    }
  };
}
