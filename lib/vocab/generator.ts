import {
  computePromptSignature,
  getRecentServedSignatures,
  getVocabDb,
} from "./db";
import type { SelectedWordTarget } from "./selector";
import {
  DIMENSION_LABELS,
  type OptionKey,
  type QuestionDimension,
  type QuestionFormat,
  type QuizOption,
  type SelectionReason,
  type VocabDefinitionEntry,
  type VocabKind,
} from "./types";

export interface GeneratedQuestionPayload {
  wordId: number;
  senseId?: number | null;
  term: string;
  kind: VocabKind;
  questionFormat: QuestionFormat;
  selectionReason: SelectionReason;
  dimension: QuestionDimension;
  prompt: string;
  promptSignature: string;
  hint: string;
  options: QuizOption[];
  correctKey: OptionKey;
  usageNote: string;
  definitions: VocabDefinitionEntry[];
  source: "gemini" | "cache";
}

interface CacheRow {
  id: number;
  word_id: number;
  sense_id?: number | null;
  dimension: string;
  prompt: string;
  prompt_signature: string;
  hint: string;
  options_json: string;
  correct_key: string;
  usage_note: string;
  definitions_json: string;
  last_served_at: string | null;
}

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

export function getUnusedCachedWordIds(days = 7): Set<number> {
  const db = getVocabDb();
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = db
    .prepare(
      `SELECT DISTINCT word_id
       FROM question_cache
       WHERE last_served_at IS NULL OR last_served_at < ?`
    )
    .all(cutoff) as Array<{ word_id: number }>;
  return new Set(rows.map((r) => r.word_id));
}

function findCachedQuestion(
  wordId: number,
  preferredDimension: QuestionDimension,
  recentSignatures: Set<string>,
  senseId?: number | null,
  requireExactSense = false
): CacheRow | null {
  const db = getVocabDb();
  const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();

  // First try exact dimension + fresh (>7d or never served) and NEVER in recentSignatures
  const freshExact = (
    requireExactSense && senseId != null
      ? db
          .prepare(
            `SELECT * FROM question_cache
             WHERE word_id = ? AND sense_id = ? AND dimension = ?
               AND (last_served_at IS NULL OR last_served_at < ?)
             ORDER BY last_served_at IS NOT NULL ASC, last_served_at ASC, id ASC`
          )
          .all(wordId, senseId, preferredDimension, cutoff)
      : db
          .prepare(
            `SELECT * FROM question_cache
             WHERE word_id = ? AND dimension = ?
               AND (last_served_at IS NULL OR last_served_at < ?)
             ORDER BY last_served_at IS NOT NULL ASC, last_served_at ASC, id ASC`
          )
          .all(wordId, preferredDimension, cutoff)
  ) as unknown as CacheRow[];

  for (const row of freshExact) {
    if (!recentSignatures.has(row.prompt_signature)) return row;
  }

  // Next try any dimension for this word (+ exact sense if polysemous) that is fresh
  const freshAny = (
    requireExactSense && senseId != null
      ? db
          .prepare(
            `SELECT * FROM question_cache
             WHERE word_id = ? AND sense_id = ?
               AND (last_served_at IS NULL OR last_served_at < ?)
             ORDER BY last_served_at IS NOT NULL ASC, last_served_at ASC, id ASC`
          )
          .all(wordId, senseId, cutoff)
      : db
          .prepare(
            `SELECT * FROM question_cache
             WHERE word_id = ?
               AND (last_served_at IS NULL OR last_served_at < ?)
             ORDER BY last_served_at IS NOT NULL ASC, last_served_at ASC, id ASC`
          )
          .all(wordId, cutoff)
  ) as unknown as CacheRow[];

  for (const row of freshAny) {
    if (!recentSignatures.has(row.prompt_signature)) return row;
  }

  // Strictly enforce the 7-day anti-repetition rule: never return a prompt served in the last 7 days
  return null;
}

function markCacheServed(cacheId: number): void {
  const db = getVocabDb();
  db.prepare(
    "UPDATE question_cache SET last_served_at = ? WHERE id = ?"
  ).run(new Date().toISOString(), cacheId);
}

function saveToQuestionCache(item: {
  wordId: number;
  senseId?: number | null;
  dimension: QuestionDimension;
  prompt: string;
  promptSignature: string;
  hint: string;
  options: QuizOption[];
  correctKey: OptionKey;
  usageNote: string;
  definitions: VocabDefinitionEntry[];
}): void {
  const db = getVocabDb();
  db.prepare(
    `INSERT OR IGNORE INTO question_cache (
      word_id, sense_id, dimension, prompt, prompt_signature, hint,
      options_json, correct_key, usage_note, definitions_json, generator, last_served_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'gemini', ?)`
  ).run(
    item.wordId,
    item.senseId ?? null,
    item.dimension,
    item.prompt,
    item.promptSignature,
    item.hint,
    JSON.stringify(item.options),
    item.correctKey,
    item.usageNote,
    JSON.stringify(item.definitions ?? []),
    new Date().toISOString()
  );
}

function parseDefinitionsJson(raw: string | undefined): VocabDefinitionEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as VocabDefinitionEntry[];
  } catch {
    // ignore malformed json
  }
  return [];
}

function shuffleOptions(options: QuizOption[]): {
  options: QuizOption[];
  correctKey: OptionKey;
} {
  const copy = [...options];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  let correctKey: OptionKey = "A";
  const relabeled = copy.map((opt, idx) => {
    const key = OPTION_KEYS[idx] ?? "A";
    if (opt.isCorrect) correctKey = key;
    return {
      ...opt,
      key,
    };
  });
  return { options: relabeled, correctKey };
}

interface GeminiBatchQuestion {
  targetIndex: number;
  dimension: QuestionDimension;
  prompt: string;
  hint: string;
  usageNote: string;
  definitions: Array<{
    term: string;
    partOfSpeech?: string;
    definition: string;
  }>;
  options: Array<{
    text: string;
    isCorrect: boolean;
    explanation: string;
  }>;
}

async function generateWithGemini(
  targets: SelectedWordTarget[],
  recentPrompts: string[]
): Promise<Map<number, GeneratedQuestionPayload>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const results = new Map<number, GeneratedQuestionPayload>();
  if (!apiKey || targets.length === 0) return results;

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const targetSpecs = targets.map((t, idx) => {
    const enabledSenses = t.word.senses.filter((s) => s.enabled);
    const isPolysemous = enabledSenses.length >= 2 && Boolean(t.targetSense);
    return {
      targetIndex: idx,
      term: t.word.term,
      kind: t.word.kind,
      dimension: t.dimension,
      dimensionLabel: DIMENSION_LABELS[t.dimension],
      priorMissDistractor: t.word.lastDistractor,
      attempts: t.word.attempts,
      incorrect: t.word.incorrect,
      notes: t.word.notes || undefined,
      targetSense: isPolysemous && t.targetSense
        ? {
            partOfSpeech: t.targetSense.partOfSpeech,
            label: t.targetSense.label,
            definition: t.targetSense.definition,
            registerTag: t.targetSense.registerTag,
          }
        : undefined,
      siblingSenses: isPolysemous && t.targetSense
        ? enabledSenses
            .filter((s) => s.id !== t.targetSense!.id)
            .map((s) => ({
              partOfSpeech: s.partOfSpeech,
              label: s.label,
              definition: s.definition,
            }))
        : undefined,
    };
  });

  const systemInstruction = [
    "You are an elite lexical sparring partner crafting GRE/editorial-grade multiple-choice vocabulary and mental-model quiz items.",
    "STRICT RULES:",
    "1. Never leak the answer in the prompt or hint.",
    "2. Every question has exactly 4 plausible, high-caliber options with EXACTLY ONE correct option.",
    "3. Every option MUST have a crisp, insightful 1-2 sentence explanation detailing why it fits or why that specific near-synonym/distractor fails in register, connotation, or precision.",
    "4. Dimension rules:",
    "   - nuanced_context: Sentence completion with a blank (__________) requiring exact semantic & tonal fit; distractors must be close in register.",
    "   - analogies: 'Choose the pair that best mirrors the relationship: WORD : PARTNER' (or for idioms/aphorisms, matching a concrete real-world scenario that mirrors the aphorism's exact mechanism).",
    "   - subtle_distractors: Separating the target word/idiom from its closest near-synonyms or commonly confused lookalikes (e.g., panegyric vs. philippic/elegy, extirpate vs. extricate, anodyne vs. innocuous).",
    "5. If a target has a priorMissDistractor, explicitly incorporate or sharpen that exact semantic distinction!",
    "6. For idioms or quoted aphorisms (kind: 'idiom'), test sharp practical discernment of the idiom's meaning, strategic nuance, or real-world application—never trivial fill-in-the-word memorization.",
    "7. Vary domains (engineering, diplomacy, finance, architecture, history, science, rhetoric) and DO NOT repeat any prompt context from recentPrompts.",
    "8. ALWAYS populate the 'definitions' array with crisp dictionary definitions for EVERY vocabulary word or idiom appearing in the question prompt (including both words of any analogy stem, any words contrasted in the prompt like 'factious' and 'fractious', and the target word/idiom itself). This glossary is revealed strictly AFTER the user submits their answer.",
    "9. Represent all vocabulary words, phrases, analogy terms, standalone choice words/phrases, and glossary definition 'term' values in lowercase (only capitalize the first letter of full sentences).",
    "10. MULTI-SENSE TARGETING: Whenever a target includes 'targetSense' and 'siblingSenses', craft the question so it UNIQUELY tests 'targetSense' (NOT any sibling sense). For polysemous words, you may include a sharp distractor or context that separates 'targetSense' from its more everyday sibling meaning, without ever leaking the answer.",
  ].join("\n");

  const userPrompt = JSON.stringify(
    {
      targets: targetSpecs,
      recentPromptsToAvoid: recentPrompts.slice(0, 12),
    },
    null,
    2
  );

  const responseSchema = {
    type: "OBJECT",
    properties: {
      questions: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            targetIndex: { type: "INTEGER" },
            dimension: {
              type: "STRING",
              enum: ["nuanced_context", "analogies", "subtle_distractors"],
            },
            prompt: { type: "STRING" },
            hint: { type: "STRING" },
            usageNote: { type: "STRING" },
            definitions: {
              type: "ARRAY",
              minItems: 1,
              items: {
                type: "OBJECT",
                properties: {
                  term: { type: "STRING" },
                  partOfSpeech: { type: "STRING" },
                  definition: { type: "STRING" },
                },
                required: ["term", "definition"],
              },
            },
            options: {
              type: "ARRAY",
              minItems: 4,
              maxItems: 4,
              items: {
                type: "OBJECT",
                properties: {
                  text: { type: "STRING" },
                  isCorrect: { type: "BOOLEAN" },
                  explanation: { type: "STRING" },
                },
                required: ["text", "isCorrect", "explanation"],
              },
            },
          },
          required: [
            "targetIndex",
            "dimension",
            "prompt",
            "hint",
            "usageNote",
            "definitions",
            "options",
          ],
        },
      },
    },
    required: ["questions"],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  const generationConfig: Record<string, unknown> = {
    temperature: 0.85,
    responseMimeType: "application/json",
    responseSchema,
  };
  // Keep Gemini 3.x fast (~6-8s for a 4-question batch) instead of deep-thinking timeouts
  if (/gemini-3/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.warn(
        `[vocab/generator] Gemini HTTP ${res.status} (${model}): ${errBody.slice(0, 220)}`
      );
      return results;
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return results;

    const parsed = JSON.parse(rawText) as {
      questions?: GeminiBatchQuestion[];
    };
    if (!Array.isArray(parsed.questions)) return results;

    for (const q of parsed.questions) {
      const target = targets[q.targetIndex];
      if (!target) continue;
      if (!Array.isArray(q.options) || q.options.length !== 4) continue;
      const correctCount = q.options.filter((o) => o.isCorrect).length;
      if (correctCount !== 1) continue;
      if (!q.prompt?.trim() || !q.hint?.trim()) continue;

      const rawLabeled: QuizOption[] = q.options.map((opt, idx) => ({
        key: OPTION_KEYS[idx] ?? "A",
        text: opt.text.trim(),
        isCorrect: Boolean(opt.isCorrect),
        explanation: opt.explanation.trim(),
      }));

      const { options, correctKey } = shuffleOptions(rawLabeled);
      const dimension: QuestionDimension =
        q.dimension === "analogies" ||
        q.dimension === "subtle_distractors" ||
        q.dimension === "nuanced_context"
          ? q.dimension
          : target.dimension;
      const sig = computePromptSignature(target.word.term, dimension, q.prompt);

      const definitions: VocabDefinitionEntry[] = Array.isArray(q.definitions)
        ? q.definitions
            .filter((d) => d?.term?.trim() && d?.definition?.trim())
            .map((d) => ({
              term: d.term.trim().toLowerCase(),
              partOfSpeech: d.partOfSpeech?.trim() || undefined,
              definition: d.definition.trim(),
            }))
        : [];

      saveToQuestionCache({
        wordId: target.word.id,
        senseId: target.targetSense?.id ?? null,
        dimension,
        prompt: q.prompt.trim(),
        promptSignature: sig,
        hint: q.hint.trim(),
        options,
        correctKey,
        usageNote: (q.usageNote || "").trim(),
        definitions,
      });

      results.set(q.targetIndex, {
        wordId: target.word.id,
        senseId: target.targetSense?.id ?? null,
        term: target.word.term,
        kind: target.word.kind,
        questionFormat: "mcq",
        selectionReason: target.selectionReason,
        dimension,
        prompt: q.prompt.trim(),
        promptSignature: sig,
        hint: q.hint.trim(),
        options,
        correctKey,
        usageNote: (q.usageNote || "").trim(),
        definitions,
        source: "gemini",
      });
    }
  } catch (err) {
    console.warn(
      "[vocab/generator] Gemini generation failed, falling back to cache:",
      err instanceof Error ? err.message : String(err)
    );
  } finally {
    clearTimeout(timeout);
  }

  return results;
}

interface GeminiProductionBatchItem {
  targetIndex: number;
  prompt: string;
  hint: string;
  usageNote: string;
  definitions: Array<{
    term: string;
    partOfSpeech?: string;
    definition: string;
  }>;
}

function buildFallbackProductionQuestion(
  target: SelectedWordTarget
): GeneratedQuestionPayload {
  const term = target.word.term.toLowerCase();
  const isIdiom = target.word.kind === "idiom";
  const domains = [
    "an engineering postmortem or technical memo",
    "a journalism or public policy piece",
    "a startup strategy or boardroom update",
    "a historical or cultural essay",
    "a product or design critique",
    "a diplomacy or negotiations briefing",
  ];
  const domain = domains[target.word.id % domains.length];

  const enabledSenses = target.word.senses.filter((s) => s.enabled);
  const ts = target.targetSense;
  const isPolysemous = enabledSenses.length >= 2 && Boolean(ts);
  let senseConstraint = "";
  if (isPolysemous && ts) {
    const siblings = enabledSenses.filter((s) => s.id !== ts.id);
    const hasUniquePos =
      Boolean(ts.partOfSpeech) &&
      siblings.every((s) => s.partOfSpeech !== ts.partOfSpeech);
    const masteredSiblings = siblings.filter(
      (s) => s.recallMastered || s.activeMastered
    );
    if (hasUniquePos) {
      senseConstraint = ` as a ${ts.partOfSpeech}`;
    } else if (masteredSiblings.length > 0) {
      const excluded = masteredSiblings
        .map((s) => `"${s.label}"`)
        .join(" or ");
      senseConstraint = ` in a meaning other than ${excluded}`;
    }
  }

  const prompt = isIdiom
    ? `Write 1–2 original sentences set in ${domain} that naturally apply ${term}, giving enough surrounding context to demonstrate its exact meaning.`
    : `Write 1–2 original sentences set in ${domain} using "${term}"${senseConstraint || " (any grammatical form)"}, giving enough surrounding context so a reader can infer its exact meaning without ambiguity.`;
  const hint = isIdiom
    ? `Consider the exact situation where ${term} applies and ground it in a concrete detail rather than explaining it abstractly.`
    : `Think carefully about "${term}"'s exact part of speech${ts?.partOfSpeech ? ` (${ts.partOfSpeech})` : ""}, register, and what makes it sharper than a generic everyday substitute.`;
  const sig = computePromptSignature(term, "active_production", prompt);

  return {
    wordId: target.word.id,
    senseId: ts?.id ?? null,
    term,
    kind: target.word.kind,
    questionFormat: "production",
    selectionReason: target.selectionReason,
    dimension: "active_production",
    prompt,
    promptSignature: sig,
    hint,
    options: [],
    correctKey: "A",
    usageNote: `Strong active usage of "${term}" pairs correct syntax/collocation with unmistakable contextual contrast.`,
    definitions: [
      {
        term,
        partOfSpeech: ts?.partOfSpeech || (isIdiom ? "idiom" : undefined),
        definition:
          ts?.definition ||
          target.word.notes ||
          `Target ${isIdiom ? "idiom/aphorism" : "vocabulary term"} practiced in active sentence production.`,
      },
    ],
    source: "cache",
  };
}

async function generateProductionWithGemini(
  targets: SelectedWordTarget[],
  recentPrompts: string[]
): Promise<Map<number, GeneratedQuestionPayload>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const results = new Map<number, GeneratedQuestionPayload>();
  if (!apiKey || targets.length === 0) return results;

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const systemInstruction = [
    "You are an elite lexical sparring partner crafting ZERO-SPOILER Active Production (sentence-writing) prompts.",
    "STRICT ZERO-SPOILER RULES (CRITICAL):",
    "1. NEVER reveal, hint at, paraphrase, or imply the meaning, definition, synonyms, antonyms, emotional tone (positive/negative), or part of speech of the target word/idiom inside 'prompt'.",
    "2. NEVER describe a specific plot/event that gives away what the word means (e.g., BAD for 'recrudescence': 'describe an unexpected flare-up of an old disease after dormancy'; BAD for 'panegyric': 'write a speech praising a retiring executive'; BAD for 'extirpate': 'describe rooting out flaky tests rather than patching them').",
    "3. INSTEAD, 'prompt' MUST ONLY specify a neutral writing domain or format (e.g., engineering memo, journalism column, boardroom update, product critique, diplomacy briefing, historical essay, book review) that does NOT hint at the word's textbook association (e.g., do NOT pick 'epidemiological report' for 'recrudescence' or 'church history' for 'simony'), and ask the learner to write 1–2 original sentences naturally incorporating the target term with enough surrounding context to demonstrate its exact meaning.",
    "   - GOOD example: 'Write 1–2 sentences as part of a journalism article or policy briefing using \"recrudescence\" (any grammatical form), with enough surrounding context to make its exact meaning unmistakable.'",
    "   - GOOD example: 'Write 1–2 sentences in an engineering memo or postmortem using \"extirpate\" (any grammatical form) so a reader can tell from context why this exact word fits.'",
    "   - GOOD example: 'Write 1–2 sentences from a leadership or strategy memo naturally incorporating \"panegyric\", giving enough context to separate it from looser everyday words.'",
    "4. Keep 'prompt' concise (1–2 sentences) and completely neutral: someone who does NOT know the target word must NOT be able to guess its meaning from reading 'prompt'.",
    "5. 'hint' (hidden unless the learner clicks Hint) may give ONLY part of speech, grammatical frame/transitivity, and a subtle etymology or register clue—NEVER state the definition directly or include an example sentence.",
    "6. 'usageNote' is a concise 1–2 sentence register/collocation takeaway revealed strictly AFTER submission.",
    "7. 'definitions' provides crisp dictionary definitions for the target word/idiom (and any notable words in the prompt), with ALL 'term' values in lowercase.",
    "8. Keep all vocabulary words and phrases lowercase, and NEVER repeat prompts from recentPromptsToAvoid.",
    "9. MULTI-SENSE ZERO-SPOILER STEERING: When a target includes 'multiSenseSteering':",
    "   - If 'uniquePartOfSpeech' is provided (e.g., 'verb' when the other sense is 'noun'), explicitly require ONLY that part of speech inside 'prompt' (e.g., 'Use \"husband\" as a verb in 1–2 sentences from a strategy memo...') — NEVER hint at the meaning!",
    "   - Else if 'excludeAlreadyMasteredLabels' is non-empty, steer via exclusion ONLY of meanings the learner already mastered (e.g., 'Write 1–2 sentences in a policy column using \"sanction\" in a meaning other than \"authorize / officially approve\"...'). NEVER hint at or describe the unmastered target sense!",
    "   - Else (same POS and no sibling sense mastered yet), keep 'prompt' completely neutral with zero meaning clues.",
  ].join("\n");

  const responseSchema = {
    type: "OBJECT",
    properties: {
      questions: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            targetIndex: { type: "INTEGER" },
            prompt: { type: "STRING" },
            hint: { type: "STRING" },
            usageNote: { type: "STRING" },
            definitions: {
              type: "ARRAY",
              minItems: 1,
              items: {
                type: "OBJECT",
                properties: {
                  term: { type: "STRING" },
                  partOfSpeech: { type: "STRING" },
                  definition: { type: "STRING" },
                },
                required: ["term", "definition"],
              },
            },
          },
          required: ["targetIndex", "prompt", "hint", "usageNote", "definitions"],
        },
      },
    },
    required: ["questions"],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35_000);

  const generationConfig: Record<string, unknown> = {
    temperature: 0.85,
    responseMimeType: "application/json",
    responseSchema,
  };
  if (/gemini-3/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: JSON.stringify(
                  {
                    targets: targets.map((t, idx) => {
                      const enabledSenses = t.word.senses.filter(
                        (s) => s.enabled
                      );
                      const ts = t.targetSense;
                      const isPolysemous =
                        enabledSenses.length >= 2 && Boolean(ts);
                      let multiSenseSteering:
                        | {
                            targetPartOfSpeech: string;
                            targetDefinitionForPostAnswerOnly: string;
                            uniquePartOfSpeech?: string;
                            excludeAlreadyMasteredLabels?: string[];
                          }
                        | undefined;
                      if (isPolysemous && ts) {
                        const siblings = enabledSenses.filter(
                          (s) => s.id !== ts.id
                        );
                        const hasUniquePos =
                          Boolean(ts.partOfSpeech) &&
                          siblings.every(
                            (s) => s.partOfSpeech !== ts.partOfSpeech
                          );
                        const masteredSiblings = siblings.filter(
                          (s) => s.recallMastered || s.activeMastered
                        );
                        multiSenseSteering = {
                          targetPartOfSpeech: ts.partOfSpeech,
                          targetDefinitionForPostAnswerOnly: ts.definition,
                          uniquePartOfSpeech: hasUniquePos
                            ? ts.partOfSpeech
                            : undefined,
                          excludeAlreadyMasteredLabels:
                            !hasUniquePos && masteredSiblings.length > 0
                              ? masteredSiblings.map((s) => s.label)
                              : undefined,
                        };
                      }
                      return {
                        targetIndex: idx,
                        term: t.word.term,
                        kind: t.word.kind,
                        priorMissDistractor: t.word.lastDistractor,
                        notes: t.word.notes || undefined,
                        multiSenseSteering,
                      };
                    }),
                    recentPromptsToAvoid: recentPrompts.slice(0, 12),
                  },
                  null,
                  2
                ),
              },
            ],
          },
        ],
        generationConfig,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.warn(
        `[vocab/generator] Gemini production HTTP ${res.status}: ${errBody.slice(0, 200)}`
      );
      return results;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return results;

    const parsed = JSON.parse(raw) as {
      questions?: GeminiProductionBatchItem[];
    };
    if (!Array.isArray(parsed.questions)) return results;

    for (const q of parsed.questions) {
      const target = targets[q.targetIndex];
      if (!target || !q.prompt?.trim() || !q.hint?.trim()) continue;
      const sig = computePromptSignature(
        target.word.term,
        "active_production",
        q.prompt
      );
      const definitions: VocabDefinitionEntry[] = Array.isArray(q.definitions)
        ? q.definitions
            .filter((d) => d?.term?.trim() && d?.definition?.trim())
            .map((d) => ({
              term: d.term.trim().toLowerCase(),
              partOfSpeech: d.partOfSpeech?.trim() || undefined,
              definition: d.definition.trim(),
            }))
        : [];

      results.set(q.targetIndex, {
        wordId: target.word.id,
        senseId: target.targetSense?.id ?? null,
        term: target.word.term,
        kind: target.word.kind,
        questionFormat: "production",
        selectionReason: target.selectionReason,
        dimension: "active_production",
        prompt: q.prompt.trim(),
        promptSignature: sig,
        hint: q.hint.trim(),
        options: [],
        correctKey: "A",
        usageNote: (q.usageNote || "").trim(),
        definitions,
        source: "gemini",
      });
    }
  } catch (err) {
    console.warn(
      "[vocab/generator] Gemini production prompt failed, using fallback:",
      err instanceof Error ? err.message : String(err)
    );
  } finally {
    clearTimeout(timeout);
  }

  return results;
}

/**
 * Hybrid Quiz Generator:
 * Generates MCQ and Active Production targets in parallel via Gemini when configured,
 * falling back cleanly to SQLite question_cache (MCQ) or deterministic scenarios (Production).
 */
export async function generateQuestionsForTargets(
  targets: SelectedWordTarget[],
  options?: { preferMode?: "hybrid" | "gemini" | "cache" }
): Promise<{
  questions: GeneratedQuestionPayload[];
  generationSource: "gemini" | "cache" | "hybrid";
}> {
  const { signatures: recentSignatures, recentPrompts } =
    getRecentServedSignatures(7);
  const preferMode = options?.preferMode ?? "hybrid";
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());

  const finalQuestions: Array<GeneratedQuestionPayload | null> = targets.map(
    () => null
  );

  const mcqIndices: number[] = [];
  const productionIndices: number[] = [];
  targets.forEach((t, idx) => {
    if (t.questionFormat === "production") productionIndices.push(idx);
    else mcqIndices.push(idx);
  });

  if (hasGemini && preferMode !== "cache") {
    const [mcqMap, prodMap] = await Promise.all([
      mcqIndices.length > 0
        ? generateWithGemini(
            mcqIndices.map((idx) => targets[idx]),
            recentPrompts
          )
        : Promise.resolve(new Map<number, GeneratedQuestionPayload>()),
      productionIndices.length > 0
        ? generateProductionWithGemini(
            productionIndices.map((idx) => targets[idx]),
            recentPrompts
          )
        : Promise.resolve(new Map<number, GeneratedQuestionPayload>()),
    ]);

    for (const [subIdx, payload] of mcqMap.entries()) {
      const origIdx = mcqIndices[subIdx];
      if (origIdx !== undefined && !recentSignatures.has(payload.promptSignature)) {
        finalQuestions[origIdx] = payload;
        recentSignatures.add(payload.promptSignature);
      }
    }

    for (const [subIdx, payload] of prodMap.entries()) {
      const origIdx = productionIndices[subIdx];
      if (origIdx !== undefined && !recentSignatures.has(payload.promptSignature)) {
        finalQuestions[origIdx] = payload;
        recentSignatures.add(payload.promptSignature);
      }
    }
  }

  // Fallback for any unfilled Production slots
  for (const idx of productionIndices) {
    if (!finalQuestions[idx]) {
      finalQuestions[idx] = buildFallbackProductionQuestion(targets[idx]);
    }
  }

  // Fill any remaining MCQ slots from SQLite question_cache
  const usedWordIds = new Set<number>(
    finalQuestions.filter(Boolean).map((q) => q!.wordId)
  );

  for (const i of mcqIndices) {
    if (finalQuestions[i]) continue;
    const target = targets[i];
    const isPolysemous = target.word.enabledSenseCount >= 2;
    const cached = findCachedQuestion(
      target.word.id,
      target.dimension,
      recentSignatures,
      target.targetSense?.id ?? null,
      isPolysemous
    );

    if (cached) {
      const rawOptions = JSON.parse(cached.options_json) as QuizOption[];
      const { options, correctKey } = shuffleOptions(rawOptions);
      markCacheServed(cached.id);
      recentSignatures.add(cached.prompt_signature);
      usedWordIds.add(target.word.id);

      finalQuestions[i] = {
        wordId: target.word.id,
        senseId: cached.sense_id ?? target.targetSense?.id ?? null,
        term: target.word.term,
        kind: target.word.kind,
        questionFormat: "mcq",
        selectionReason: target.selectionReason,
        dimension: cached.dimension as QuestionDimension,
        prompt: cached.prompt,
        promptSignature: cached.prompt_signature,
        hint: cached.hint,
        options,
        correctKey,
        usageNote: cached.usage_note,
        definitions: parseDefinitionsJson(cached.definitions_json),
        source: "cache",
      };
    }
  }

  const db = getVocabDb();
  const cutoff7d = new Date(Date.now() - 7 * 86_400_000).toISOString();
  for (const i of mcqIndices) {
    if (finalQuestions[i]) continue;
    const fallbackRows = db
      .prepare(
        `SELECT qc.*, w.term as word_term, w.kind as word_kind
         FROM question_cache qc
         JOIN words w ON w.id = qc.word_id
         WHERE qc.last_served_at IS NULL OR qc.last_served_at < ?
         ORDER BY qc.last_served_at IS NOT NULL ASC, qc.last_served_at ASC, RANDOM()
         LIMIT 40`
      )
      .all(cutoff7d) as unknown as Array<
      CacheRow & { word_term: string; word_kind: string }
    >;

    const pick = fallbackRows.find(
      (r) =>
        !usedWordIds.has(r.word_id) &&
        !recentSignatures.has(r.prompt_signature)
    );

    if (pick) {
      const rawOptions = JSON.parse(pick.options_json) as QuizOption[];
      const { options, correctKey } = shuffleOptions(rawOptions);
      markCacheServed(pick.id);
      recentSignatures.add(pick.prompt_signature);
      usedWordIds.add(pick.word_id);

      finalQuestions[i] = {
        wordId: pick.word_id,
        term: pick.word_term,
        kind: pick.word_kind === "idiom" ? "idiom" : "word",
        questionFormat: "mcq",
        selectionReason: targets[i].selectionReason,
        dimension: pick.dimension as QuestionDimension,
        prompt: pick.prompt,
        promptSignature: pick.prompt_signature,
        hint: pick.hint,
        options,
        correctKey,
        usageNote: pick.usage_note,
        definitions: parseDefinitionsJson(pick.definitions_json),
        source: "cache",
      };
    }
  }

  const resolved = finalQuestions.filter(
    (q): q is GeneratedQuestionPayload => q !== null
  );
  const geminiCount = resolved.filter((q) => q.source === "gemini").length;
  const cacheCount = resolved.filter((q) => q.source === "cache").length;

  const generationSource: "gemini" | "cache" | "hybrid" =
    geminiCount > 0 && cacheCount > 0
      ? "hybrid"
      : geminiCount > 0
        ? "gemini"
        : "cache";

  return { questions: resolved, generationSource };
}
