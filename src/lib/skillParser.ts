export interface ParsedSkillPayload {
  name: string;
  category: string;
  description: string;
  promptTemplate: string;
  hasLocalScriptsHint?: boolean;
}

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseSimpleYamlFrontmatter(rawYaml: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = rawYaml.split(/\r?\n/);
  let currentKey: string | null = null;
  let blockBuffer: string[] = [];

  const flushBlock = () => {
    if (currentKey && blockBuffer.length > 0) {
      result[currentKey] = blockBuffer.join(' ').replace(/\s+/g, ' ').trim();
    }
    blockBuffer = [];
  };

  for (const line of lines) {
    if (currentKey && /^\s{2,}\S/.test(line) && !/^\s*[a-zA-Z0-9_-]+\s*:/.test(line)) {
      blockBuffer.push(line.trim());
      continue;
    }

    const match = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (match) {
      flushBlock();
      const key = match[1].toLowerCase();
      const val = match[2].trim();
      if (val === '>' || val === '|') {
        currentKey = key;
      } else {
        currentKey = null;
        result[key] = stripWrappingQuotes(val);
      }
    }
  }
  flushBlock();
  return result;
}

function titleCaseFromSlug(slug: string): string {
  return slug
    .replace(/\.(md|txt|json)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function parseSkillDocument(
  rawText: string,
  fileNameHint = 'Imported Skill'
): ParsedSkillPayload {
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new Error('Isi file skill kosong.');
  }

  // 1. JSON format support
  if (fileNameHint.toLowerCase().endsWith('.json') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      const item = Array.isArray(parsed) ? parsed[0] : parsed;
      if (item && typeof item === 'object') {
        const prompt =
          item.promptTemplate ||
          item.prompt ||
          item.instruction ||
          item.instructions ||
          item.systemPrompt ||
          item.system_prompt ||
          item.content ||
          '';
        if (typeof prompt === 'string' && prompt.trim()) {
          return {
            name: String(item.name || item.title || titleCaseFromSlug(fileNameHint)),
            category: String(item.category || 'GitHub'),
            description: String(
              item.description ||
                item.summary ||
                'Skill impor dari file JSON'
            ).slice(0, 180),
            promptTemplate: prompt.trim(),
          };
        }
      }
    } catch {
      // Fall through to markdown parser if not valid JSON
    }
  }

  // 2. Markdown / SKILL.md with optional YAML frontmatter
  let meta: Record<string, string> = {};
  let body = text;

  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (fmMatch) {
    meta = parseSimpleYamlFrontmatter(fmMatch[1]);
    body = fmMatch[2].trim();
  }

  const headingMatch = body.match(/^#\s+(.+)$/m);
  const cleanFallbackName =
    fileNameHint.toLowerCase() === 'skill.md'
      ? 'GitHub Skill'
      : titleCaseFromSlug(fileNameHint);

  const name =
    meta.name ||
    meta.title ||
    (headingMatch ? headingMatch[1].replace(/[`*_#]/g, '').trim() : '') ||
    cleanFallbackName;

  const category = meta.category || 'GitHub';

  let description = meta.description || meta.summary || '';
  if (!description) {
    const plainLines = body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('---'));
    description = (plainLines[0] || `Skill dari ${fileNameHint}`)
      .replace(/[`*_[\]]/g, '')
      .slice(0, 160);
  }

  const hasLocalScriptsHint = /\b(scripts\/|\.py\b|\.sh\b|bash\s+|python\s+)/i.test(body);

  return {
    name: name.slice(0, 80),
    category: category.slice(0, 40),
    description: description.slice(0, 200),
    promptTemplate: body || text,
    hasLocalScriptsHint,
  };
}
