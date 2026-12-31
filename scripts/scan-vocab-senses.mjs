import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dbPath =
  process.env.VOCAB_DB_PATH?.trim() ||
  path.join(process.cwd(), "data", "vocab.db");
const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";

if (!apiKey) {
  console.error("GEMINI_API_KEY is required.");
  process.exit(1);
}

const forceAll = process.argv.includes("--all");
const onlyIdioms = process.argv.includes("--idioms");
const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

// Ensure schema v6 tables/columns exist in case DB hasn't been opened by Next.js yet
db.exec(`
  CREATE TABLE IF NOT EXISTS word_senses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
    sense_index INTEGER NOT NULL DEFAULT 1,
    part_of_speech TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '',
    definition TEXT NOT NULL DEFAULT '',
    register_tag TEXT NOT NULL DEFAULT 'primary',
    enabled INTEGER NOT NULL DEFAULT 1,
    attempts INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    incorrect INTEGER NOT NULL DEFAULT 0,
    production_attempts INTEGER NOT NULL DEFAULT 0,
    production_passed INTEGER NOT NULL DEFAULT 0,
    last_production_sentence TEXT,
    last_production_score INTEGER,
    last_tested_at TEXT,
    last_result TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_word_senses_word ON word_senses(word_id, sense_index);
`);

const wordCols = db.prepare("PRAGMA table_info(words)").all();
if (!wordCols.some((c) => c.name === "senses_scanned_at")) {
  db.exec("ALTER TABLE words ADD COLUMN senses_scanned_at TEXT");
}
if (!wordCols.some((c) => c.name === "meaning_clarity")) {
  db.exec(
    "ALTER TABLE words ADD COLUMN meaning_clarity TEXT NOT NULL DEFAULT 'clear'"
  );
}
if (!wordCols.some((c) => c.name === "clarity_reason")) {
  db.exec(
    "ALTER TABLE words ADD COLUMN clarity_reason TEXT NOT NULL DEFAULT ''"
  );
}
const sqCols = db.prepare("PRAGMA table_info(session_questions)").all();
if (!sqCols.some((c) => c.name === "sense_id")) {
  db.exec("ALTER TABLE session_questions ADD COLUMN sense_id INTEGER");
}
const qcCols = db.prepare("PRAGMA table_info(question_cache)").all();
if (!qcCols.some((c) => c.name === "sense_id")) {
  db.exec("ALTER TABLE question_cache ADD COLUMN sense_id INTEGER");
}

const query = onlyIdioms
  ? "SELECT * FROM words WHERE kind = 'idiom' ORDER BY id ASC"
  : forceAll
    ? "SELECT * FROM words ORDER BY id ASC"
    : "SELECT * FROM words WHERE senses_scanned_at IS NULL ORDER BY id ASC";
const targets = db.prepare(query).all();

console.log(
  `[scan-senses] Target DB: ${dbPath} | Model: ${model} | Entries to scan: ${targets.length}`
);

if (targets.length === 0) {
  console.log("[scan-senses] All entries already scanned.");
  process.exit(0);
}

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
              required: ["partOfSpeech", "label", "definition", "registerTag"],
            },
          },
        },
        required: ["wordId", "meaningClarity", "clarityReason", "senses"],
      },
    },
  },
  required: ["items"],
};

async function detectChunk(chunk) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
  const generationConfig = {
    temperature: 0.15,
    responseMimeType: "application/json",
    responseSchema,
  };
  if (/gemini-3/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }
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
                entries: chunk.map((w) => ({
                  wordId: w.id,
                  term: w.term,
                  kind: w.kind,
                  notes: w.notes || undefined,
                })),
              }),
            },
          ],
        },
      ],
      generationConfig,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`
    );
  }
  const data = await res.json();
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) return new Map();
  const parsed = JSON.parse(raw);
  const map = new Map();
  for (const item of parsed.items ?? []) {
    if (!Array.isArray(item.senses) || item.senses.length === 0) continue;
    const seen = new Set();
    const cleaned = [];
    for (const s of item.senses) {
      const def = (s.definition ?? "").trim();
      const pos = (s.partOfSpeech ?? "").trim().toLowerCase() || "word";
      const label =
        (s.label ?? "").trim().toLowerCase() || def.slice(0, 42).toLowerCase();
      if (!def) continue;
      const key = `${pos}|${label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push({
        partOfSpeech: pos,
        label,
        definition: def,
        registerTag:
          s.registerTag || (cleaned.length === 0 ? "primary" : "secondary"),
      });
      if (cleaned.length >= 4) break;
    }
    if (cleaned.length > 0) {
      const clarity =
        item.meaningClarity === "ambiguous" ||
        item.meaningClarity === "inscrutable"
          ? item.meaningClarity
          : "clear";
      map.set(item.wordId, {
        senses: cleaned,
        meaningClarity: clarity,
        clarityReason:
          clarity === "clear" ? "" : (item.clarityReason ?? "").trim(),
      });
    }
  }
  return map;
}

const batchSize = 20;
const concurrency = 3;
const chunks = [];
for (let i = 0; i < targets.length; i += batchSize) {
  chunks.push(targets.slice(i, i + batchSize));
}

const insertSense = db.prepare(`
  INSERT INTO word_senses (
    word_id, sense_index, part_of_speech, label, definition, register_tag, enabled,
    attempts, correct, incorrect, production_attempts, production_passed,
    last_production_sentence, last_production_score, last_tested_at, last_result
  ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const markScanned = db.prepare(
  "UPDATE words SET senses_scanned_at = datetime('now'), meaning_clarity = ?, clarity_reason = ?, updated_at = datetime('now') WHERE id = ?"
);

let scanned = 0;
let totalSenses = 0;
const polysemous = [];
const flagged = [];

for (let i = 0; i < chunks.length; i += concurrency) {
  const slice = chunks.slice(i, i + concurrency);
  const results = await Promise.all(slice.map((c) => detectChunk(c)));
  db.exec("BEGIN");
  try {
    slice.forEach((chunk, idx) => {
      const map = results[idx];
      for (const word of chunk) {
        const entry = map.get(word.id);
        if (!entry || entry.senses.length === 0) continue;
        const { senses, meaningClarity, clarityReason } = entry;
        if (forceAll || onlyIdioms) {
          db.prepare("DELETE FROM word_senses WHERE word_id = ?").run(word.id);
        } else {
          const existing = db
            .prepare("SELECT COUNT(*) as cnt FROM word_senses WHERE word_id = ?")
            .get(word.id);
          if (existing.cnt > 0) {
            markScanned.run(meaningClarity, clarityReason, word.id);
            scanned += 1;
            if (meaningClarity !== "clear") {
              flagged.push({ term: word.term, clarity: meaningClarity, reason: clarityReason });
            }
            continue;
          }
        }
        senses.forEach((s, sIdx) => {
          const carry = sIdx === 0 && word.attempts > 0;
          insertSense.run(
            word.id,
            sIdx + 1,
            s.partOfSpeech,
            s.label,
            s.definition,
            s.registerTag,
            carry ? word.attempts : 0,
            carry ? word.correct : 0,
            carry ? word.incorrect : 0,
            carry ? word.production_attempts ?? 0 : 0,
            carry ? word.production_passed ?? 0 : 0,
            carry ? word.last_production_sentence ?? null : null,
            carry ? word.last_production_score ?? null : null,
            carry ? word.last_tested_at : null,
            carry ? word.last_result : null
          );
        });
        if (
          senses.length >= 2 &&
          word.attempts > 0 &&
          word.last_result === "Correct"
        ) {
          db.prepare("UPDATE words SET priority = 'medium' WHERE id = ?").run(
            word.id
          );
        }
        markScanned.run(meaningClarity, clarityReason, word.id);
        scanned += 1;
        totalSenses += senses.length;
        if (senses.length >= 2) {
          polysemous.push({
            term: word.term,
            senses: senses.map((s) => `${s.partOfSpeech}: ${s.label}`),
          });
        }
        if (meaningClarity !== "clear") {
          flagged.push({
            term: word.term,
            clarity: meaningClarity,
            reason: clarityReason,
          });
        }
      }
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  console.log(
    `[scan-senses] Progress: ${Math.min((i + concurrency) * batchSize, targets.length)}/${targets.length} processed (${polysemous.length} multi-sense, ${flagged.length} flagged)`
  );
}

console.log(
  `\n[scan-senses] DONE! Scanned ${scanned} entries → ${totalSenses} senses total, ${polysemous.length} multi-sense, ${flagged.length} ambiguous/inscrutable.`
);
if (flagged.length > 0) {
  console.log("\nFlagged ambiguous / inscrutable phrases:");
  for (const f of flagged) {
    console.log(`  - [${f.clarity.toUpperCase()}] ${f.term} — ${f.reason}`);
  }
}
