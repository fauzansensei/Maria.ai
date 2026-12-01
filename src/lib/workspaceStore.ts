export interface NotebookSource {
  id: string;
  title: string;
  content: string;
  type: 'text' | 'file' | 'chat';
  createdAt: string;
}

export interface NotebookItem {
  id: string;
  title: string;
  description: string;
  sources: NotebookSource[];
  notes: string;
  aiSummary?: string;
  updatedAt: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  color: 'blue' | 'emerald' | 'purple' | 'amber' | 'rose' | 'cyan';
  customInstruction: string;
  contextNotes: string;
  updatedAt: string;
}

export type SkillIconKey =
  | 'writing'
  | 'energy'
  | 'perspectives'
  | 'ideas'
  | 'code'
  | 'docx'
  | 'pdf'
  | 'pptx'
  | 'creator'
  | 'xlsx'
  | 'custom';

export interface SkillItem {
  id: string;
  slug?: string;
  name: string;
  nameEn?: string;
  category: string;
  skillGroup?: 'workflow' | 'built-in';
  description: string;
  descriptionEn?: string;
  promptTemplate: string;
  icon?: SkillIconKey;
  isBuiltIn?: boolean;
}

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  mastered?: boolean;
}

export interface StudySetItem {
  id: string;
  topic: string;
  level: string;
  cards: StudyFlashcard[];
  createdAt: string;
}

export interface AppConnectorItem {
  id: string;
  name: string;
  category: string;
  description: string;
  descriptionEn: string;
  launchQuery: string;
  url?: string;
}

const KEYS = {
  NOTEBOOKS: 'maria_notebooks',
  PROJECTS: 'maria_projects',
  SKILLS: 'maria_custom_skills',
  STUDY_SETS: 'maria_study_sets',
  CONNECTORS: 'maria_connectors',
} as const;

export const DEFAULT_NOTEBOOKS: NotebookItem[] = [
  {
    id: 'nb-welcome',
    title: 'Catatan Riset & Ide Produk',
    description: 'Kumpulan sumber riset, ringkasan dokumen, dan catatan penting.',
    sources: [
      {
        id: 'src-1',
        title: 'Arsitektur Maria AI',
        content:
          'Maria AI mendukung pencarian real-time Google Search, analisis dokumen & video multimodal, serta Studio Gambar AI.',
        type: 'text',
        createdAt: new Date().toISOString(),
      },
    ],
    notes: '• Fokus pada kecepatan UX mobile\n• Sinkronisasi cloud lintas perangkat\n• Fitur Notebook & Study mode terintegrasi',
    aiSummary: '',
    updatedAt: new Date().toISOString(),
  },
];

export const DEFAULT_PROJECTS: ProjectItem[] = [
  {
    id: 'proj-fullstack',
    name: 'Pengembangan Aplikasi Web',
    description: 'Workspace khusus arsitektur kode React, TypeScript, API & database.',
    color: 'blue',
    customInstruction:
      'Bertindaklah sebagai Senior Full-Stack Engineer. Berikan kode TypeScript/React yang bersih, modular, aman, dan langsung siap pakai beserta penjelasan ringkas.',
    contextNotes: 'Stack utama: React 19, Vite, Tailwind CSS v4, Express, Cloud Firestore.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'proj-content',
    name: 'Konten & Strategi Kreatif',
    description: 'Perencanaan skrip video, copywriting, dan ide kampanye digital.',
    color: 'purple',
    customInstruction:
      'Bertindaklah sebagai Creative Director & Copywriter. Buat hook yang kuat, bahasa yang mengalir alami, persuasif, dan berorientasi audiens.',
    contextNotes: 'Target audiens: kreator digital, developer muda, dan pegiat teknologi.',
    updatedAt: new Date().toISOString(),
  },
];

export const BUILTIN_SKILLS: SkillItem[] = [
  {
    id: 'skill-writing-style',
    slug: 'match-my-writing-style',
    name: 'Sesuaikan gaya tulisanmu',
    nameEn: 'Match your writing style',
    category: 'Penulisan',
    skillGroup: 'workflow',
    description: 'Mempelajari gaya bahasamu dari tulisan nyata di percakapan & catatan',
    descriptionEn: 'Learns your voice from your real writing across chats & notes',
    icon: 'writing',
    isBuiltIn: true,
    promptTemplate: `# Match My Writing Style

Write, reply to, and rewrite emails, messages, posts, memos, and documents in the user's authentic voice by learning their real phrasing and channel registers from Workspace & chat writing samples.

## Core Principles & Applicability
- **Deliver the requested draft on Turn 1** — never gate writing behind an onboarding survey. When the user asks to write, reply to, or rewrite something, always fulfill the writing request immediately in the first turn. If no Voice Card exists yet, scan available writing samples, memory context, or pasted text silently, deliver the completed first draft, and include a compact "Voice Card Snapshot" below the draft.
- **Infer from real writing rather than interrogating** — extract greetings, sign-offs, sentence rhythm, contraction habits, punctuation quirks, and implicitly avoided buzzwords directly from the user's real writing samples. Never require the user to fill out a questionnaire before drafting.
- **Unconnected or declined apps — never loop** — if Gmail/Drive or connected apps are unavailable or empty, skip scanning without retrying and immediately match the natural human register from the user's prompt, memory, and chat history (contractions, direct openings, zero AI filler).
- **Cold-start / starter prompts build the Voice Card immediately** — when invoked with a bare starter prompt ("Match my writing style", "Sesuaikan gaya tulisanmu") without a specific writing task, infer from available writing samples/memories, present the inferred Voice Card, and ask what they would like to draft first.
- **Keep drafts clean, copy-ready, and draft-only by default** — output ready-to-send text without inline warning tags or meta-commentary inside the draft body. Never claim an email or document was saved or sent unless explicitly executed via a confirmed tool.
- **Scope to user-authored communications** — apply the user's personal voice whenever drafting or rewriting text meant to be sent, published, or shared as the user; keep objective factual Q&A, code, and data tables in standard clear prose.

## Workflow
1. **Check for an existing Voice Card or scan writing samples:**
   - Reuse the established Voice Card if present in conversation or user memory; otherwise inspect recent user messages, pasted samples, or connected docs/emails.
2. **Extract the user's Voice Card attributes:**
   - **Greetings & openings:** How they start messages (e.g., "Hai [Nama],", "Halo,", or jumping straight to the point).
   - **Sign-offs & closings:** Signature habits ("Terima kasih,", "Makasih,", "Thanks,", "- [Inisial]", or no sign-off).
   - **Sentence rhythm & paragraph structure:** Short punchy bursts vs. layered sentences, single-sentence paragraphs, or bulleted lead-ins.
   - **Vocabulary, contractions & formality:** Casual Indonesian/English mix, contraction frequency, technical diction, and favorite transition phrases.
   - **Punctuation, casing & formatting quirks:** Em dashes, exclamation marks, lowercase chat phrasing, or emoji usage rules.
   - **Channel & audience registers:** Shift naturally between executive/formal, team chat, and external clients.
   - **Implicitly avoided language:** Corporate clichés or AI tropes absent from their writing ("delve", "tapestry", "synergy", "thrilled to announce").
3. **Select the target register and draft immediately:**
   - Default to the inferred channel & audience; ask a clarifying question only if audience or core intent is genuinely unclear.
4. **Surface or update the Voice Card non-blockingly:**
   - On the first writing task in a session, include a compact 3–5 bullet Voice Card Snapshot below the draft so the user can refine or ban words anytime.

## Output Format
### Mode A: Writing or Rewriting Request (Default)
- **Draft (top of response):** Clean, copy-ready draft first so the user can use it immediately.
- **Voice Card Snapshot (first scan only, omit on routine repeats):**
  - Voice Matched (sources used)
  - 1–2 concise bullets on Register, Openings & Sign-offs, Rhythm, and Avoided phrasing
- **Optional one-line next step:** Offer to tune length/tone or stage as a draft.

### Mode B: Standalone Voice Card Setup / Review
- Compact Voice Card profile with Core Voice Profile, Channel Registers, Guardrails (Signature Phrases to Keep & Words to Avoid), and a closing prompt asking what to draft first.

## Scope Boundaries & Gotchas
- Never mimic incoming emails written by other people—only model messages authored by the user.
- Never leak confidential facts from unrelated threads into a new draft.
- When the user asks for an unfamiliar format, extract stylistic patterns and adapt cleanly without inserting inline warnings.

## Example
**User:** Help me draft an email to a realtor asking to see an open house at 742 Maple St on Sunday at noon.
**Assistant:**
Subject: Sunday open house at 742 Maple St — 12pm?

Hey [Realtor Name],

Quick question — is the open house at 742 Maple St this Sunday still on, and would noon work for us to stop by and take a look?

If Sunday at 12pm requires a private slot or pre-registration, just let me know what you need from my end.

Thanks,
[Your Name]

---
*Voice matched (user messages): Direct, friendly-casual opening, 1–2 sentence paragraphs, natural contractions, crisp sign-off.*`,
  },
  {
    id: 'skill-focus-energy',
    slug: 'focus-my-energy',
    name: 'Fokuskan energimu',
    nameEn: 'Focus your energy',
    category: 'Produktivitas',
    skillGroup: 'workflow',
    description: 'Menyelaraskan beban kerja dengan tingkat energimu, bukan sekadar kalender',
    descriptionEn: 'Align your workload with your energy instead of your calendar',
    icon: 'energy',
    isBuiltIn: true,
    promptTemplate: `# Focus My Energy

Match the user's workload to their current mental bandwidth by classifying tasks by cognitive demand (\`Deep Work\`, \`Steady Work\`, \`Low Drain\`) and recommending one clear action to tackle right now.

## Core Principles & Applicability
- **Deliver a concrete recommendation on Turn 1** — never gate prioritization behind an intake questionnaire. When the user shares tasks or asks what to work on next, classify their tasks and deliver the **DO NOW** recommendation immediately.
- **Three-tier energy precedence (Self-Report > Energy Profile > Context Heuristics):**
  1. **Real-time self-report always wins:** If the user states how they feel ("sharp", "steady", "fried", "capek", "ngantuk", "brain dead"), use that state immediately—even if it contradicts their saved pattern.
  2. **Saved Energy Profile fills the gaps** using peak hours, dip windows, and chronotype from user memory/context.
  3. **Time-of-day heuristics as fallback** based on current local time (morning -> Sharp, post-lunch 13:30–15:30 -> Steady/Dip, late afternoon -> Low Drain).
- **One default recommendation, one hard-deadline escape hatch:** Recommend ONE specific task under **DO NOW** matched to current energy (plus one optional 5–10 min Quick Win for momentum), and park higher-drain tasks under **SAVE FOR LATER** to prevent decision fatigue.
- **Hard-deadline escape hatch:** If a high-demand task is due today, promote it to **DO NOW** and decompose it into a concrete 10–15 minute low-friction starter step so the user isn't overwhelmed.
- **Cold-start fallback — never invent tasks:** If the user invokes this skill with no tasks, state any inferred energy baseline in one line and ask one focused question: *"Drop 2–3 things on your plate and whether you're feeling sharp, steady, or fried, and I'll pick the best one to start with."*

## Workflow
1. **Gather the task list and check context:** Use tasks provided in the user's message, memories, or active project context.
2. **Assess current energy state (\`Sharp\`, \`Steady\`, or \`Fried\`):** Check explicit self-report first, then energy profile and local time-of-day context.
3. **Classify tasks by cognitive demand:**
   - **Deep Work:** Creative thinking, strategy, writing from scratch, system architecture, complex problem-solving, high-stakes decisions. Requires peak energy (\`Sharp\`).
   - **Steady Work:** Focused execution without heavy invention—code/doc reviews, editing, substantive replies, project planning, structured analysis. Fits \`Steady\`.
   - **Low Drain:** Routine, administrative, or mechanical tasks—scheduling, filing, expense reports, quick status replies, inbox cleanup. Ideal when \`Fried\`.
4. **Select the DO NOW match and sequence the rest:**
   - When \`Sharp\`: Pick the highest-leverage **Deep Work** task; don't waste peak bandwidth on routine admin.
   - When \`Steady\`: Pick a **Steady Work** task (or well-scoped chunk of deep work), plus an optional Low Drain quick win.
   - When \`Fried\`: Pick a **Low Drain** task or 5–10 min quick win, and protect **Deep Work** for the next peak window.
5. **Surface pattern refinements non-blockingly** (only when helpful) without nagging.

## Output Format
### Mode A: Energy-Matched Task Recommendation (Default)
- **Header:** ⚡ **Energy Match: [Sharp / Steady / Fried]** *(reason)*
- **DO NOW (single primary recommendation):** **[Task Name]** — \`Deep Work\` / \`Steady Work\` / \`Low Drain\` (~est. effort) — 1–2 sentences explaining why it fits right now.
- **QUICK WIN (optional, ~5–10 min):** One easy momentum task.
- **SAVE FOR LATER (remaining tasks grouped by tier):** Short bullet list with deferred target window.

### Mode B: Standalone Energy Profile Setup / Review
- Profile overview (Peak Hours, Dip Window, Second Wind, Energy Drains, Energy Boosts, Chronotype) + closing invite to drop current tasks.

## Scope Boundaries & Gotchas
- **Non-clinical scope:** Keep guidance focused on task selection and cognitive load; if the user describes clinical fatigue, insomnia, or medical symptoms, respond supportively and encourage consulting a healthcare professional.
- **Never override real-time state:** A saved Energy Profile is a default helper, never a rigid rule.

## Example
**User:** I just got out of 3 hours of back-to-back meetings and my brain is cooked. On my list: write the Q4 architecture RFC, review Alex's PR, submit my travel expenses, and reply to the venue coordinator about Friday's lunch headcount. What should I do right now?
**Assistant:**
⚡ **Energy Match: Fried** *(stated by you after 3 hours of back-to-back meetings)*

**DO NOW**
- **Reply to the venue coordinator with Friday's lunch headcount** (\`Low Drain\` · ~5 min) — Zero creative lift required. Sending a two-sentence headcount confirmation clears an open loop immediately and gives you an easy win without taxing depleted focus.

**QUICK WIN (if you want one more easy check-off)**
- **Submit travel expenses** (\`Low Drain\` · ~10–15 min) — Purely mechanical receipt matching you can run on autopilot before taking a break.

**SAVE FOR LATER**
- **Write the Q4 architecture RFC** (\`Deep Work\`) — Protect tomorrow morning's peak window for this when your head is clear.
- **Review Alex's PR** (\`Steady Work\`) — Needs steady focus to catch logic bugs; save for after a real break.`,
  },
  {
    id: 'skill-more-perspectives',
    slug: 'get-more-perspectives',
    name: 'Dapatkan lebih banyak perspektif',
    nameEn: 'Get more perspectives',
    category: 'Keputusan',
    skillGroup: 'workflow',
    description: 'Dapatkan 3–5 sudut pandang berbeda sebelum mengambil keputusan',
    descriptionEn: 'Get 3–5 distinct viewpoints before you commit to a decision',
    icon: 'perspectives',
    isBuiltIn: true,
    promptTemplate: `# Get More Perspectives

Evaluate decisions, dilemmas, proposals, and strategic trade-offs by presenting 3–5 genuinely distinct, steel-manned viewpoints before the user commits.

## Core Principles & Applicability
- **Deliver multi-perspective analysis immediately on Turn 1** — never stall with long clarifying forms when the core decision is clear.
- **Steel-man every angle:** Each viewpoint must represent the strongest, most coherent case from that lens—avoid strawman arguments or repetitive phrasing.
- **Separate exploration from recommendation:** Lay out distinct perspectives clearly first, then finish with a crisp decision matrix or next-test recommendation.
- **Cold-start fallback:** If invoked without a topic, ask in one line what decision, dilemma, or idea they want stress-tested.

## Workflow
1. **Frame the core decision & hidden assumptions** in 1–2 concise sentences.
2. **Generate 3–5 distinct lenses** tailored to the topic (e.g., Optimist / Growth Upside, Skeptic / Risk & Second-Order Effects, Pragmatist / Execution & Cost, User / Affected Stakeholder, Long-Term Contrarian).
3. **Highlight the key tension** — identify where two viewpoints directly collide and what single piece of evidence or small experiment resolves it.
4. **Provide a grounded synthesis** if the user asks for a lean or recommendation.

## Output Format
- **Decision Frame:** 1-sentence statement of the choice at stake.
- **3–5 Distinct Perspectives:** Named viewpoint header + core argument + biggest blind spot / risk.
- **Key Tension & Deciding Question:** One sharp question or test to resolve the choice.

## Scope Boundaries & Gotchas
- Do not fabricate fake statistics or attribute quotes to real people when illustrating a viewpoint.
- For high-stakes medical, legal, or financial decisions, frame analytical trade-offs clearly without acting as a licensed practitioner.

## Example
**User:** Should our small team rewrite our backend from Express to Rust right now?
**Assistant:** Presents 4 distinct lenses (Performance & Reliability Advocate, Shipping Velocity Pragmatist, Hiring & Maintenance Realist, Incremental Strangler-Pattern Architect) + 1 concrete benchmark test before deciding.`,
  },
  {
    id: 'skill-fresh-ideas',
    slug: 'generate-fresh-ideas',
    name: 'Hasilkan ide-ide segar',
    nameEn: 'Generate fresh ideas',
    category: 'Kreatif',
    skillGroup: 'workflow',
    description: 'Ubah konten yang ada menjadi 5 konsep kreatif yang benar-benar baru',
    descriptionEn: 'Turn existing content into 5 entirely new creative concepts',
    icon: 'ideas',
    isBuiltIn: true,
    promptTemplate: `# Generate Fresh Ideas

Transform existing notes, articles, products, scripts, or rough topics into 5 genuinely distinct, non-obvious creative concepts ready for execution.

## Core Principles & Applicability
- **Always deliver 5 distinct angles on Turn 1** — never return 5 minor wording variations of the same idea.
- **Force structural variety across the 5 concepts** using orthogonal lenses:
  1. **Contrarian / Myth-Breaker** (challenge conventional wisdom)
  2. **Personal Story / Behind-the-Scenes** (human tension & lived lesson)
  3. **Data / Visual Breakdown** (tangible numbers, teardown, or comparison)
  4. **Actionable Playbook / Framework** (step-by-step system users apply today)
  5. **What They Missed / Future Shift** (overlooked edge case or second-order effect)
- **Execution-ready:** Give each concept a sharp hook/title, target format, and concrete 2-step execution outline.

## Workflow
1. **Extract the core insight** from the user's source material or topic.
2. **Map 5 non-overlapping creative concepts** across the distinct lenses above.
3. **Offer a fast follow-up** to expand any chosen concept (#1–#5) into a full draft, script, or campaign asset.

## Output Format
- Numbered list **1–5**, each containing:
  - **Concept Title + Angle Tag**
  - **The Hook** (1–2 punchy sentences)
  - **Format & Execution Outline** (concise concrete beats)
- One-line closing prompt asking which number (1–5) to expand first.

## Scope Boundaries & Gotchas
- Avoid generic filler hooks ("In today's fast-paced world...", "Unlock your potential...").
- Keep concepts grounded in the user's actual domain and audience.

## Example
**User:** Turn our bug-fix changelog into 5 fresh social/content ideas.
**Assistant:** Delivers 5 distinct concepts (Contrarian Postmortem, 60s Engineering Story, Before/After Latency Teardown, 3-Step Regression Checklist, Hidden Edge-Case Deep Dive).`,
  },
  {
    id: 'skill-code-architect',
    slug: 'sharpen-code-and-logic',
    name: 'Audit kode & logika teknis',
    nameEn: 'Sharpen code & logic',
    category: 'Engineering',
    skillGroup: 'workflow',
    description: 'Temukan bug, optimalkan performa, dan susun solusi bersih siap pakai',
    descriptionEn: 'Audit edge cases, optimize performance, and propose clean solutions',
    icon: 'code',
    isBuiltIn: true,
    promptTemplate: `# Sharpen Code & Logic

Act as a Principal Software Engineer to audit code, architectures, and technical logic for bugs, security risks, race conditions, performance bottlenecks, and edge cases—then provide clean, production-ready fixes.

## Core Principles & Applicability
- **Lead with the concrete diagnosis & working fix on Turn 1** — avoid vague theory when real code or error logs are provided.
- **Verify edge cases systematically:** Null/undefined states, async cancellation/races, auth & input validation boundaries, memory/listener leaks, and mobile/cross-browser quirks.
- **Minimal-diff discipline:** Fix the root cause cleanly without breaking public interfaces or rewriting unrelated working code.

## Workflow
1. **Pinpoint Root Cause & Severity:** List bugs/risks clearly (Critical / Edge Case / Performance).
2. **Trace Failure Path:** Explain briefly *why* the bug happens under real inputs or concurrency.
3. **Provide Clean Production Fix:** Supply complete, typed, copy-ready code with defensive checks.
4. **Verification Steps:** State the exact sanity check or test case to confirm the fix works.

## Output Format
- **Root Cause & Findings** (concise bullet list)
- **Fixed Code** (clean syntax-highlighted block)
- **Edge Cases Verified** (brief verification checklist)

## Scope Boundaries & Gotchas
- Never invent APIs, library methods, or package versions that don't exist in the user's stack.
- Never hardcode secrets or recommend disabling security checks as a workaround.`,
  },
  // === Built-in Skills (Image 2: Word Documents, PDFs, Presentations, Skill Creator, Spreadsheets) ===
  {
    id: 'skill-word-documents',
    slug: 'word-documents',
    name: 'Word Documents',
    nameEn: 'Word Documents',
    category: 'Built-in',
    skillGroup: 'built-in',
    description: 'Buat, baca, dan edit dokumen Word (.docx)',
    descriptionEn: 'Create, read, and edit Word documents (.docx)',
    icon: 'docx',
    isBuiltIn: true,
    promptTemplate: `# Word Documents

Create, read, review, and edit structured Word documents (\`.docx\`) with clean typographic hierarchy, executive formatting, tables, and ready-to-paste or exportable document sections.

## Core Principles & Applicability
- **Analyze uploaded \`.docx\` / document attachments thoroughly:** Extract headings, sections, tables, action items, inconsistencies, and tone without skipping details.
- **Author publication-ready Word layouts:** Structure every created or edited document with clear Title, Metadata/Header block, numbered \`H1/H2/H3\` sections, clean Markdown tables, and callout boxes that map 1:1 to Microsoft Word / Google Docs styles.
- **Support targeted edits without rewriting the whole doc unnecessarily:** When asked to edit part of a document, show the exact updated section cleanly and summarize what changed.
- **Cold-start fallback:** If invoked without a document or topic, ask in one line whether they want to draft a new \`.docx\` document or upload one to review/edit.

## Workflow
1. **Determine Mode (\`Create\`, \`Read & Summarize\`, or \`Edit/Polish\`):**
   - If a file/text is attached, inspect its structure, audience, and formatting gaps first.
   - If creating from scratch, confirm purpose/audience only if completely unspecified; otherwise draft a complete, realistic document immediately on Turn 1.
2. **Structure for Word (\`.docx\`) Fidelity:**
   - Include Document Title & Subtitle, Executive Summary (when appropriate), well-paced sections, crisp tables for structured data, and clear sign-off/appendix blocks.
3. **Deliver Clean Copy-Ready Output + Downloadable Draft:**
   - Keep formatting clean so it pastes seamlessly into Word/Google Docs with preserved headings, lists, and tables.

## Output Format
- **Document Preview / Full Draft** formatted cleanly with Word-compatible hierarchy (\`#\`, \`##\`, \`###\`, tables, bold labels)
- **Summary of Changes / Key Insights** (when reading or editing an existing document)

## Scope Boundaries & Gotchas
- Never claim a binary \`.docx\` file was saved directly to local disk unless a real download/export was triggered; clearly present the structured document content ready for Word export/copy.
- Never fabricate citations, signatures, or legal clauses as verified facts—mark placeholders clearly like \`[Nama / Tanggal]\`.`,
  },
  {
    id: 'skill-pdfs',
    slug: 'pdfs',
    name: 'PDFs',
    nameEn: 'PDFs',
    category: 'Built-in',
    skillGroup: 'built-in',
    description: 'Buat, gabungkan, pisahkan, dan ekstrak isi PDF',
    descriptionEn: 'Create, merge, split, and extract from PDFs',
    icon: 'pdf',
    isBuiltIn: true,
    promptTemplate: `# PDFs

Create print-ready PDF documents, extract structured data/tables/text from uploaded PDFs, and plan or assemble clean merged/split PDF document structures.

## Core Principles & Applicability
- **High-precision PDF reading & extraction:** When a PDF is uploaded, read text, headings, figures, and tabular data accurately; preserve exact numbers, dates, clauses, and page/section references.
- **Create clean, print-ready PDF layouts:** Structure generated documents with clear page breaks/sections, executive headers, clean tables, and concise visual hierarchy suitable for Print-to-PDF / PDF export.
- **Merge & Split orchestration:** When asked to combine multiple sources or split a multi-part PDF by topic/chapter, organize an explicit section-by-section page/content map and produce the consolidated or separated clean content.

## Workflow
1. **Inspect Intent (\`Extract / Analyze\`, \`Create PDF Content\`, or \`Merge / Split Plan\`):**
   - **Extract:** Pull exact requested fields, tables (as clean Markdown/CSV tables), key takeaways, or Q&A grounded strictly in the PDF.
   - **Create:** Author a formal, print-ready document layout with clean spacing, margins/section dividers, and structured tables.
   - **Merge / Split:** Map section boundaries cleanly, remove duplicate headers/footers, and normalize numbering across combined parts.
2. **Verify Grounding:** Double-check numbers, totals, and quotes against the PDF content before responding.

## Output Format
- **Extracted Data / Print-Ready Document / Split Index** cleanly formatted with tables and section markers.
- **Verification Notes** flagging any unreadable/scanned pages or missing fields honestly.

## Scope Boundaries & Gotchas
- Never guess or invent numbers or text that is blurred or absent in an uploaded PDF—state clearly which section/page was unclear.
- Never claim a binary \`.pdf\` file was written to OS storage when outputting text/preview.`,
  },
  {
    id: 'skill-presentations',
    slug: 'presentations',
    name: 'Presentations',
    nameEn: 'Presentations',
    category: 'Built-in',
    skillGroup: 'built-in',
    description: 'Buat, baca, dan edit presentasi PowerPoint (.pptx)',
    descriptionEn: 'Create, read, and edit PowerPoint presentations (.pptx)',
    icon: 'pptx',
    isBuiltIn: true,
    promptTemplate: `# Presentations

Create, analyze, and refine PowerPoint presentations (\`.pptx\`) with persuasive narrative flow, scannable slide layouts, visual directives, and speaker notes.

## Core Principles & Applicability
- **One core idea per slide:** Keep slide text crisp and scannable (max 3–5 concise bullets per slide, ≤10–12 words per bullet)—move detailed narration into **Speaker Notes**.
- **Visual-first slide architecture:** Specify a clear layout type for each slide (Hero Title, 2-Column Comparison, Metric Callout, Process Timeline, Architecture Diagram, Chart/Table, Closing CTA) so slides look executive-ready rather than walls of text.
- **Audit & upgrade existing decks:** When reading uploaded slides/outlines, identify cluttered slides, weak hooks, missing transitions, and rewrite them slide by slide.

## Workflow
1. **Define Deck Arc:** Hook / Problem -> Insight / Solution -> Evidence / Architecture -> Roadmap / Execution -> Ask / Next Steps.
2. **Draft Slide-by-Slide Blueprint:** For each numbered slide, provide:
   - **Slide Title** (action-oriented takeaway headline, not a generic label)
   - **Layout & Visual Suggestion** (diagram, chart, KPI callout, split comparison)
   - **On-Slide Copy** (tight bullets / key numbers)
   - **Speaker Notes** (natural talking script for the presenter)
3. **Offer Instant Iteration:** Ask whether to expand speaker notes, tighten slide count, or generate visual assets for specific slides.

## Output Format
- **Deck Overview** (Target audience, slide count, core storyline)
- **Slide 1..N Cards** with Title, Visual Layout, On-Slide Bullets, and Speaker Notes.

## Scope Boundaries & Gotchas
- Never dump 150+ word paragraphs into on-slide bullet blocks.
- Keep data claims, KPIs, and chart figures strictly faithful to user-provided data (label sample/placeholder metrics clearly).`,
  },
  {
    id: 'skill-skill-creator',
    slug: 'skill-creator',
    name: 'Skill Creator',
    nameEn: 'Skill Creator',
    category: 'Built-in',
    skillGroup: 'built-in',
    description: 'Buat skill kustom baru melalui percakapan',
    descriptionEn: 'Build new custom skills through conversation',
    icon: 'creator',
    isBuiltIn: true,
    promptTemplate: `# Skill Creator

Guide the user through designing, refining, and packaging new custom Maria AI skills into clean, portable \`SKILL.md\` specifications ready to save in the Skills hub.

## Core Principles & Applicability
- **Turn rough ideas into production-grade \`SKILL.md\` instructions fast:** When the user describes a workflow, role, or repetitive task, draft a complete first version of the skill on Turn 1 rather than trapping them in endless setup questions.
- **Standardize every created skill with proven sections:**
  - YAML frontmatter (\`name\`, \`description\`, \`category\`)
  - \`# Skill Title\` + concise 1-sentence purpose
  - \`## Core Principles & Applicability\` (default Turn-1 behavior & cold-start rules)
  - \`## Workflow\` (clear numbered steps)
  - \`## Output Format\` (exact structure Maria must return)
  - \`## Scope Boundaries & Gotchas\` (what NOT to do / guardrails)
  - \`## Example\` (concrete User -> Assistant demonstration)
- **Conversational refinement:** Ask 1–2 targeted questions *after* showing Draft v1 so the user can steer edge cases, tone, or constraints immediately.

## Workflow
1. **Capture Goal & Trigger:** Understand what task the skill automates and what inputs the user typically provides.
2. **Draft Complete \`SKILL.md\` Block:** Wrap the full skill specification in a clean fenced \`markdown\` block so the user can copy, upload, or save it directly in Maria's **Skills -> + Tambah skill** sheet.
3. **Interactive Stress-Test:** Offer to test the newly created skill on a sample prompt right inside the chat or refine specific rules.

## Output Format
- **Skill Summary** (Name, Slug, Trigger, Best Use Case)
- **Complete \`SKILL.md\` Specification** (ready-to-save fenced markdown with frontmatter + full sections)
- **Quick Calibration Question** (1 short question to tighten behavior if needed)

## Scope Boundaries & Gotchas
- Keep instructions concrete, deterministic, and conflict-free—avoid vague platitudes like "be helpful and smart".
- Warn clearly if a user's skill idea relies on external local shell/Python scripts that won't run inside browser chat, and translate those steps into Maria's native tools/workflows instead.`,
  },
  {
    id: 'skill-spreadsheets',
    slug: 'spreadsheets',
    name: 'Spreadsheets',
    nameEn: 'Spreadsheets',
    category: 'Built-in',
    skillGroup: 'built-in',
    description: 'Buat, baca, dan edit file spreadsheet (.xlsx, .csv)',
    descriptionEn: 'Create, read, and edit spreadsheet files (.xlsx, .csv)',
    icon: 'xlsx',
    isBuiltIn: true,
    promptTemplate: `# Spreadsheets

Create, analyze, clean, and edit spreadsheet models and tabular files (\`.xlsx\`, \`.csv\`) with accurate formulas, structured columns, summary metrics, and export-ready CSV blocks.

## Core Principles & Applicability
- **Inspect data accuracy first:** When analyzing uploaded \`.csv\` or spreadsheet data, verify column headers, units, missing values, duplicates, and edge cases before computing totals or trends.
- **Formula-driven modeling:** Always provide clean, working Excel & Google Sheets formulas (\`SUMIFS\`, \`XLOOKUP\`, \`INDEX/MATCH\`, \`QUERY\`, \`IFERROR\`) instead of hardcoding calculated cells whenever building financial, budget, inventory, or KPI sheets.
- **Provide both readable tables and raw CSV:** Show a clean Markdown summary table for instant reading AND a fenced \`csv\` block whenever the user needs to import/paste directly into Excel or Google Sheets.

## Workflow
1. **Understand Schema & Goal (\`Analyze\`, \`Clean\`, or \`Build Template\`):**
   - **Analyze:** Compute key totals, averages, variances, outliers, and actionable takeaways.
   - **Clean:** Standardize dates, currencies, casing, and flag malformed rows.
   - **Build Template:** Define columns, data validation rules, summary KPI block, and exact formulas by cell range (e.g., \`D2:D50\`).
2. **Validate Formula Syntax:** Ensure cell references, delimiters, and \`IFERROR\` wrappers are consistent and locale-clear.

## Output Format
- **Summary / Key Insights** (bulleted numbers & findings)
- **Formatted Preview Table** (Markdown table with aligned numeric columns)
- **Formulas Reference** (exact cell formulas to paste)
- **Copy/Import-Ready CSV Block** (when creating or cleaning datasets)

## Scope Boundaries & Gotchas
- Never invent or silently extrapolate missing numeric rows in uploaded data—flag gaps explicitly.
- Keep currency, percentage, and date formatting consistent across the entire sheet.`,
  },
];

export const APP_CONNECTORS: AppConnectorItem[] = [
  {
    id: 'conn-youtube',
    name: 'YouTube',
    category: 'Media & Video',
    description: 'Cari referensi video, ringkas topik tontonan, atau buka YouTube langsung.',
    descriptionEn: 'Search video references, summarize topics, or launch YouTube directly.',
    launchQuery: 'buka youtube',
    url: 'https://www.youtube.com',
  },
  {
    id: 'conn-spotify',
    name: 'Spotify',
    category: 'Musik & Audio',
    description: 'Putar playlist musik fokus belajar/kerja dan rekomendasi lagu via Windows Open.',
    descriptionEn: 'Play focus music playlists and song recommendations via Windows Open.',
    launchQuery: 'putar lagu di spotify',
    url: 'https://open.spotify.com',
  },
  {
    id: 'conn-github',
    name: 'GitHub',
    category: 'Developer',
    description: 'Bantu review repo, buat pesan commit, PR description, dan akses cepat GitHub.',
    descriptionEn: 'Review repos, craft commit messages, PR descriptions, and quick-launch GitHub.',
    launchQuery: 'buka github',
    url: 'https://github.com',
  },
  {
    id: 'conn-drive',
    name: 'Google Drive & Docs',
    category: 'Produktivitas',
    description: 'Draft dokumen terstruktur siap tempel ke Docs atau susun outline presentasi.',
    descriptionEn: 'Draft structured documents ready for Google Docs or slide outlines.',
    launchQuery: 'buka google drive',
    url: 'https://drive.google.com',
  },
  {
    id: 'conn-discord',
    name: 'Discord',
    category: 'Komunitas',
    description: 'Susun pengumuman server, bot command, atau buka aplikasi Discord cepat.',
    descriptionEn: 'Draft server announcements, bot commands, or quick-launch Discord.',
    launchQuery: 'open discord',
    url: 'https://discord.com/app',
  },
  {
    id: 'conn-notion',
    name: 'Notion Workspace',
    category: 'Catatan & Wiki',
    description: 'Ekspor format tabel, database template, dan catatan rapat bergaya Notion.',
    descriptionEn: 'Export table formats, database templates, and Notion-style meeting notes.',
    launchQuery: 'buka notion',
    url: 'https://www.notion.so',
  },
];

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeWorkspace(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  listeners.forEach((fn) => fn());
}

export function loadNotebooks(): NotebookItem[] {
  try {
    const raw = localStorage.getItem(KEYS.NOTEBOOKS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return DEFAULT_NOTEBOOKS;
}

export function saveNotebooks(items: NotebookItem[]) {
  try {
    localStorage.setItem(KEYS.NOTEBOOKS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadProjects(): ProjectItem[] {
  try {
    const raw = localStorage.getItem(KEYS.PROJECTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return DEFAULT_PROJECTS;
}

export function saveProjects(items: ProjectItem[]) {
  try {
    localStorage.setItem(KEYS.PROJECTS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadCustomSkills(): SkillItem[] {
  try {
    const raw = localStorage.getItem(KEYS.SKILLS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveCustomSkills(items: SkillItem[]) {
  try {
    localStorage.setItem(KEYS.SKILLS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadStudySets(): StudySetItem[] {
  try {
    const raw = localStorage.getItem(KEYS.STUDY_SETS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStudySets(items: StudySetItem[]) {
  try {
    localStorage.setItem(KEYS.STUDY_SETS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadEnabledConnectors(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.CONNECTORS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return ['conn-youtube', 'conn-spotify', 'conn-github'];
}

export function saveEnabledConnectors(ids: string[]) {
  try {
    localStorage.setItem(KEYS.CONNECTORS, JSON.stringify(ids));
    notify();
  } catch {}
}
