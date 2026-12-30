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
  type QuizOption,
  type SelectionReason,
  type VocabDefinitionEntry,
  type VocabKind,
} from "./types";

export interface GeneratedQuestionPayload {
  wordId: number;
  term: string;
  kind: VocabKind;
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
  recentSignatures: Set<string>
): CacheRow | null {
  const db = getVocabDb();
  const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();

  // First try exact dimension + fresh (>7d or never served) and NEVER in recentSignatures
  const freshExact = db
    .prepare(
      `SELECT * FROM question_cache
       WHERE word_id = ? AND dimension = ?
         AND (last_served_at IS NULL OR last_served_at < ?)
       ORDER BY last_served_at IS NOT NULL ASC, last_served_at ASC, id ASC`
    )
    .all(wordId, preferredDimension, cutoff) as unknown as CacheRow[];

  for (const row of freshExact) {
    if (!recentSignatures.has(row.prompt_signature)) return row;
  }

  // Next try any dimension for this word that is fresh (>7d or never served) and NEVER in recentSignatures
  const freshAny = db
    .prepare(
      `SELECT * FROM question_cache
       WHERE word_id = ?
         AND (last_served_at IS NULL OR last_served_at < ?)
       ORDER BY last_served_at IS NOT NULL ASC, last_served_at ASC, id ASC`
    )
    .all(wordId, cutoff) as unknown as CacheRow[];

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
      word_id, dimension, prompt, prompt_signature, hint,
      options_json, correct_key, usage_note, definitions_json, generator, last_served_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'gemini', ?)`
  ).run(
    item.wordId,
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

  const targetSpecs = targets.map((t, idx) => ({
    targetIndex: idx,
    term: t.word.term,
    kind: t.word.kind,
    dimension: t.dimension,
    dimensionLabel: DIMENSION_LABELS[t.dimension],
    priorMissDistractor: t.word.lastDistractor,
    attempts: t.word.attempts,
    incorrect: t.word.incorrect,
    notes: t.word.notes || undefined,
  }));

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
        term: target.word.term,
        kind: target.word.kind,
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

/**
 * Hybrid Quiz Generator:
 * 1. If GEMINI_API_KEY is present (and mode !== "cache"), generates fresh non-repeating
 *    questions via Gemini and persists them into SQLite question_cache.
 * 2. For any target without a fresh Gemini question (or when GEMINI_API_KEY is not set),
 *    serves an unused question from SQLite question_cache (respecting the 7-day anti-repetition rule).
 * 3. If a word has no cached question at all and Gemini isn't configured, falls back to another
 *    unused cached question from the pool so a drill always launches cleanly.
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
  const needGeminiIndices: number[] = [];

  // In "hybrid" mode with Gemini configured:
  // - If we have a fresh unused cached question for this word+dimension AND preferMode === "cache", use cache.
  // - Otherwise call Gemini for fresh infinite variety, falling back to cache on error!
  if (hasGemini && preferMode !== "cache") {
    targets.forEach((_, idx) => needGeminiIndices.push(idx));
  }

  if (needGeminiIndices.length > 0) {
    const subTargets = needGeminiIndices.map((idx) => targets[idx]);
    const geminiMap = await generateWithGemini(subTargets, recentPrompts);
    for (const [subIdx, payload] of geminiMap.entries()) {
      const origIdx = needGeminiIndices[subIdx];
      if (origIdx !== undefined && !recentSignatures.has(payload.promptSignature)) {
        finalQuestions[origIdx] = payload;
        recentSignatures.add(payload.promptSignature);
      }
    }
  }

  // Fill any remaining slots from SQLite question_cache
  const usedWordIds = new Set<number>(
    finalQuestions.filter(Boolean).map((q) => q!.wordId)
  );

  for (let i = 0; i < targets.length; i++) {
    if (finalQuestions[i]) continue;
    const target = targets[i];
    const cached = findCachedQuestion(
      target.word.id,
      target.dimension,
      recentSignatures
    );

    if (cached) {
      const rawOptions = JSON.parse(cached.options_json) as QuizOption[];
      const { options, correctKey } = shuffleOptions(rawOptions);
      markCacheServed(cached.id);
      recentSignatures.add(cached.prompt_signature);
      usedWordIds.add(target.word.id);

      finalQuestions[i] = {
        wordId: target.word.id,
        term: target.word.term,
        kind: target.word.kind,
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

  // If any slot is STILL empty (only happens if a word without a curated question was picked while GEMINI_API_KEY is unset),
  // pull a fresh unused cached question from the SQLite cache pool so the drill is always 4 high-craft questions.
  const db = getVocabDb();
  const cutoff7d = new Date(Date.now() - 7 * 86_400_000).toISOString();
  for (let i = 0; i < targets.length; i++) {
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
