import {
  getWordById,
  listAllWords,
  saveScannedSensesForWord,
} from "./db";
import type {
  MeaningClarity,
  SenseRegister,
  VocabKind,
  VocabWord,
  WordSense,
} from "./types";

export interface DetectedSenseDraft {
  partOfSpeech: string;
  label: string;
  definition: string;
  registerTag: SenseRegister;
}

export interface DetectedEntryAnalysis {
  senses: DetectedSenseDraft[];
  meaningClarity: MeaningClarity;
  clarityReason: string;
}

interface GeminiSenseBatchResult {
  items?: Array<{
    wordId: number;
    meaningClarity?: MeaningClarity;
    clarityReason?: string;
    senses: Array<{
      partOfSpeech: string;
      label: string;
      definition: string;
      registerTag: SenseRegister;
    }>;
  }>;
}

function normalizeRegister(raw: string | undefined, idx: number): SenseRegister {
  if (
    raw === "primary" ||
    raw === "secondary" ||
    raw === "literary" ||
    raw === "contrasting"
  ) {
    return raw;
  }
  return idx === 0 ? "primary" : "secondary";
}

function normalizeClarity(raw: string | undefined): MeaningClarity {
  if (raw === "ambiguous" || raw === "inscrutable") return raw;
  return "clear";
}

function cleanDetectedSenses(
  raw: Array<{
    partOfSpeech?: string;
    label?: string;
    definition?: string;
    registerTag?: string;
  }>
): DetectedSenseDraft[] {
  const seen = new Set<string>();
  const cleaned: DetectedSenseDraft[] = [];
  for (const s of raw) {
    const def = (s.definition ?? "").trim();
    const label = (s.label ?? "").trim().toLowerCase();
    const pos = (s.partOfSpeech ?? "").trim().toLowerCase();
    if (!def) continue;
    const dedupKey = `${pos}|${label || def.slice(0, 40).toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    cleaned.push({
      partOfSpeech: pos || "word",
      label: label || def.slice(0, 42).toLowerCase(),
      definition: def,
      registerTag: normalizeRegister(s.registerTag, cleaned.length),
    });
    if (cleaned.length >= 4) break;
  }
  return cleaned;
}

/**
 * Calls Gemini in a single structured batch (recommended <= 20 entries) to detect:
 * 1) Genuinely distinct dictionary senses (for words) or concise meaning (for phrases/idioms).
 * 2) Meaning clarity ('clear' | 'ambiguous' | 'inscrutable') + clarityReason whenever a phrase
 *    or entry is cryptic, personal shorthand, or lacks context to reliably determine its meaning.
 */
export async function detectSensesBatch(
  entries: Array<{ id: number; term: string; kind?: VocabKind; notes?: string }>
): Promise<Map<number, DetectedEntryAnalysis>> {
  const results = new Map<number, DetectedEntryAnalysis>();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || entries.length === 0) return results;

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const systemInstruction = [
    "You are an expert lexicographer analyzing a learner's personal vocabulary & phrase list.",
    "For EACH entry in the input list, return its distinct sense(s) AND evaluate whether its intended meaning is clear, ambiguous, or inscrutable.",
    "SENSE SPLITTING RULES (ANTI-NOISE):",
    "1. Most specialized words (e.g., 'recrudescence', 'panegyric', 'perspicacious', 'extirpate', 'simony', 'inchoate') have ONLY ONE distinct sense. Return EXACTLY 1 sense for them — DO NOT invent hair-splitting micro-distinctions.",
    "2. NEVER split a word solely because it can be used as both a noun and a verb (or adjective and noun) with the EXACT SAME underlying concept (e.g., keep 'harangue', 'bivouac', 'recompense', 'filibuster', 'surfeit', 'itinerant', 'penitent', 'prophylactic', 'anachronistic' as 1 sense!). Only split when the core meaning genuinely changes.",
    "3. Return 2–3 senses (rarely 4) ONLY when a word truly has meaningfully distinct concepts, contrasting/contranym meanings, or a distinct secondary literary/GRE/technical sense (e.g., 'remit', 'husbandry', 'dissolution', 'discursive', 'florid', 'precipitate', 'cavalier', 'sanction', 'barratry', 'accede', 'sententious').",
    "4. For phrases/idioms/quotes (kind: 'idiom'), normally return 1 sense (partOfSpeech: 'idiom' or 'phrase' or 'aphorism') capturing its meaning (or best tentative interpretation if ambiguous).",
    "MEANING CLARITY RULES (ESPECIALLY FOR PHRASES/IDIOMS):",
    "5. Set 'meaningClarity' to:",
    "   - 'clear': Standard dictionary words, well-known idioms/Latin phrases ('caveat emptor', 'pyrrhic victory', 'saber rattling', 'full court press'), self-explanatory quotes/aphorisms ('good judgment comes from experience...'), OR entries whose 'notes' already explain what the learner means.",
    "   - 'ambiguous': Phrases whose intended meaning is unclear or could mean very different things depending on domain/context (e.g., 'loosen the bolts', 'give it more mass', 'exchange dollars for hardware', 'localize the affect', 'the buyer forgot to ask how much', 'guns frowning down').",
    "   - 'inscrutable': Cryptic fragments, inside jokes, obscure references, or personal shorthand whose intended takeaway CANNOT be reliably inferred without the learner adding context (e.g., 'bethlehem steel', '10000 watts', '10000 amps', 'you're an incarnadine crayon', 'everything to the left of this moment...').",
    "6. When meaningClarity is 'ambiguous' or 'inscrutable', write a crisp 1-sentence 'clarityReason' explaining specifically what is unclear and what context the learner should add. When 'clear', set clarityReason to ''.",
    "7. For each sense provide lowercase partOfSpeech, 2–5 word lowercase label, crisp 1-sentence definition, and registerTag ('primary' | 'secondary' | 'literary' | 'contrasting').",
    "8. Always include EVERY input wordId in 'items', with at least 1 sense each.",
  ].join("\n");

  const responseSchema = {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            wordId: { type: "INTEGER" },
            meaningClarity: {
              type: "STRING",
              enum: ["clear", "ambiguous", "inscrutable"],
            },
            clarityReason: { type: "STRING" },
            senses: {
              type: "ARRAY",
              minItems: 1,
              maxItems: 4,
              items: {
                type: "OBJECT",
                properties: {
                  partOfSpeech: { type: "STRING" },
                  label: { type: "STRING" },
                  definition: { type: "STRING" },
                  registerTag: {
                    type: "STRING",
                    enum: ["primary", "secondary", "literary", "contrasting"],
                  },
                },
                required: [
                  "partOfSpeech",
                  "label",
                  "definition",
                  "registerTag",
                ],
              },
            },
          },
          required: ["wordId", "meaningClarity", "clarityReason", "senses"],
        },
      },
    },
    required: ["items"],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 50_000);

  const generationConfig: Record<string, unknown> = {
    temperature: 0.15,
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
                text: JSON.stringify({
                  entries: entries.map((w) => ({
                    wordId: w.id,
                    term: w.term,
                    kind: w.kind ?? "word",
                    notes: w.notes || undefined,
                  })),
                }),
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
      const errText = await res.text().catch(() => "");
      console.warn(
        `[vocab/senses] Gemini batch HTTP ${res.status}: ${errText.slice(0, 200)}`
      );
      return results;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return results;

    const parsed = JSON.parse(rawText) as GeminiSenseBatchResult;
    if (!Array.isArray(parsed.items)) return results;

    const validIds = new Set(entries.map((w) => w.id));
    for (const item of parsed.items) {
      if (!validIds.has(item.wordId) || !Array.isArray(item.senses)) continue;
      const cleaned = cleanDetectedSenses(item.senses);
      if (cleaned.length > 0) {
        const clarity = normalizeClarity(item.meaningClarity);
        results.set(item.wordId, {
          senses: cleaned,
          meaningClarity: clarity,
          clarityReason:
            clarity === "clear" ? "" : (item.clarityReason ?? "").trim(),
        });
      }
    }
  } catch (err) {
    console.warn(
      "[vocab/senses] Batch sense detection error:",
      err instanceof Error ? err.message : String(err)
    );
  } finally {
    clearTimeout(timeout);
  }

  return results;
}

export async function detectAndSaveSensesForWord(
  wordId: number,
  options?: { replaceExisting?: boolean }
): Promise<WordSense[]> {
  const word = getWordById(wordId);
  if (!word) return [];

  const batchMap = await detectSensesBatch([
    { id: word.id, term: word.term, kind: word.kind, notes: word.notes },
  ]);
  const detected = batchMap.get(word.id);
  if (!detected || detected.senses.length === 0) return word.senses;

  return saveScannedSensesForWord(word.id, detected.senses, {
    replaceExisting: Boolean(options?.replaceExisting),
    meaningClarity: detected.meaningClarity,
    clarityReason: detected.clarityReason,
  });
}

export interface LexiconSenseScanResult {
  scannedCount: number;
  polysemousFound: number;
  ambiguousFound: number;
  totalSensesCreated: number;
  remainingUnscanned: number;
  polysemousExamples: Array<{
    wordId: number;
    term: string;
    senseCount: number;
    labels: string[];
  }>;
  ambiguousExamples: Array<{
    wordId: number;
    term: string;
    clarity: MeaningClarity;
    reason: string;
  }>;
}

/**
 * Batch-scans vocabulary words and phrases in SQLite using Gemini (chunks of 20, concurrency 3)
 * to populate distinct senses AND flag phrases with ambiguous/inscrutable meanings.
 */
export async function scanLexiconSenses(options?: {
  onlyUnscanned?: boolean;
  replaceExisting?: boolean;
  wordIds?: number[];
  batchSize?: number;
  concurrency?: number;
}): Promise<LexiconSenseScanResult> {
  const onlyUnscanned = options?.onlyUnscanned ?? true;
  const batchSize = Math.min(Math.max(options?.batchSize ?? 20, 1), 30);
  const concurrency = Math.min(Math.max(options?.concurrency ?? 3, 1), 4);

  const allWords = listAllWords();
  let targets: VocabWord[];
  if (options?.wordIds && options.wordIds.length > 0) {
    const idSet = new Set(options.wordIds);
    targets = allWords.filter((w) => idSet.has(w.id));
  } else {
    targets = allWords.filter((w) => !onlyUnscanned || !w.sensesScanned);
  }

  const chunks: VocabWord[][] = [];
  for (let i = 0; i < targets.length; i += batchSize) {
    chunks.push(targets.slice(i, i + batchSize));
  }

  let scannedCount = 0;
  let polysemousFound = 0;
  let ambiguousFound = 0;
  let totalSensesCreated = 0;
  const polysemousExamples: LexiconSenseScanResult["polysemousExamples"] = [];
  const ambiguousExamples: LexiconSenseScanResult["ambiguousExamples"] = [];

  for (let i = 0; i < chunks.length; i += concurrency) {
    const slice = chunks.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      slice.map((chunk) =>
        detectSensesBatch(
          chunk.map((w) => ({
            id: w.id,
            term: w.term,
            kind: w.kind,
            notes: w.notes,
          }))
        )
      )
    );

    slice.forEach((chunk, idx) => {
      const resultMap = batchResults[idx];
      for (const word of chunk) {
        const detected = resultMap.get(word.id);
        if (!detected || detected.senses.length === 0) continue;
        const saved = saveScannedSensesForWord(word.id, detected.senses, {
          replaceExisting: Boolean(options?.replaceExisting),
          meaningClarity: detected.meaningClarity,
          clarityReason: detected.clarityReason,
        });
        scannedCount += 1;
        totalSensesCreated += saved.length;
        if (saved.length >= 2) {
          polysemousFound += 1;
          polysemousExamples.push({
            wordId: word.id,
            term: word.term,
            senseCount: saved.length,
            labels: saved.map((s) => `${s.partOfSpeech}: ${s.label}`),
          });
        }
        if (detected.meaningClarity !== "clear") {
          ambiguousFound += 1;
          ambiguousExamples.push({
            wordId: word.id,
            term: word.term,
            clarity: detected.meaningClarity,
            reason: detected.clarityReason,
          });
        }
      }
    });
  }

  const remainingUnscanned = listAllWords().filter((w) => !w.sensesScanned).length;

  return {
    scannedCount,
    polysemousFound,
    ambiguousFound,
    totalSensesCreated,
    remainingUnscanned,
    polysemousExamples,
    ambiguousExamples,
  };
}
