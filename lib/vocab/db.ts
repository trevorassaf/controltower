import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CURATED_QUESTION_BANK } from "./curated-bank";
import {
  SEED_MASTERY_RECORDS,
  SEED_QUIZ_SESSIONS,
  SEED_VOCAB_ENTRIES,
} from "./seed-data";
import type {
  AnswerKey,
  DrillFormat,
  MeaningClarity,
  OptionKey,
  ProductionFeedback,
  QuestionDimension,
  QuestionFormat,
  QuizOption,
  QuizSessionView,
  QuizSlot,
  SelectionReason,
  SenseRegister,
  SessionQuestionView,
  SessionSenseSummary,
  VocabDefinitionEntry,
  VocabKind,
  VocabWord,
  WordPriority,
  WordSense,
} from "./types";

export const DEFAULT_DRIVE_DOC_ID =
  process.env.VOCAB_DRIVE_DOC_ID?.trim() ||
  "1XLNEHhM9QTHmrbbsDj8nK2KcUX3yVMhElb39FHzKZKM";

export const DEFAULT_SHEET_ID =
  process.env.VOCAB_SHEET_ID?.trim() ||
  "1lckzYNw7-PSwpfhWIse_2HI2WWtFIcU43MvGVCTQBdE";

export const DEFAULT_TIMEZONE =
  process.env.VOCAB_TIMEZONE?.trim() || "America/Los_Angeles";

const SCHEMA_VERSION = 6;

declare global {
  var __controlTowerVocabDb: DatabaseSync | undefined;
  var __controlTowerVocabSchemaVersion: number | undefined;
}

export function formatTermLowercase(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeTerm(raw: string): string {
  return raw
    .trim()
    .replace(/^["“”'‘’]+|["“”'‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function computePromptSignature(
  term: string,
  dimension: QuestionDimension,
  prompt: string
): string {
  const canonical = `${normalizeTerm(term)}|${dimension}|${prompt
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")}`;
  return crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 32);
}

export function computePriority(
  attempts: number,
  correct: number,
  incorrect: number,
  lastResult: "Correct" | "Incorrect" | null,
  productionPassed = 0,
  enabledSenses?: WordSense[]
): { priority: WordPriority; label: string } {
  if (enabledSenses && enabledSenses.length >= 2) {
    const totalSenses = enabledSenses.length;
    const anyTested =
      attempts > 0 || enabledSenses.some((s) => s.attempts > 0);
    if (!anyTested) {
      return { priority: "untested", label: "Untested" };
    }
    const hasSenseMiss = enabledSenses.some(
      (s) => s.attempts > 0 && s.lastResult === "Incorrect"
    );
    if (hasSenseMiss || lastResult === "Incorrect") {
      if (incorrect >= 2) {
        return {
          priority: "high",
          label: `High (Repeat Miss - ${correct}/${attempts})`,
        };
      }
      return {
        priority: "high",
        label: `High (Prior Miss - ${correct}/${attempts})`,
      };
    }

    const recallCount = enabledSenses.filter((s) => s.recallMastered).length;
    const activeCount = enabledSenses.filter((s) => s.activeMastered).length;

    if (activeCount >= totalSenses) {
      return {
        priority: "active",
        label: `Active Mastered (${activeCount}/${totalSenses} senses)`,
      };
    }
    if (recallCount >= totalSenses) {
      return {
        priority: "low",
        label:
          activeCount > 0
            ? `Recall Mastered (${activeCount}/${totalSenses} written)`
            : `Recall Mastered (${recallCount}/${totalSenses} senses)`,
      };
    }
    return {
      priority: "medium",
      label: `Partial (${recallCount}/${totalSenses} senses)`,
    };
  }

  if (attempts === 0) {
    return { priority: "untested", label: "Untested" };
  }
  if (lastResult === "Incorrect") {
    if (incorrect >= 2) {
      return {
        priority: "high",
        label: `High (Repeat Miss - ${correct}/${attempts})`,
      };
    }
    return {
      priority: "high",
      label: `High (Prior Miss - ${correct}/${attempts})`,
    };
  }
  if (productionPassed > 0) {
    return {
      priority: "active",
      label: `Active Mastered (${correct}/${attempts})`,
    };
  }
  if (incorrect > 0) {
    return {
      priority: "medium",
      label: `Medium (Recovered - ${correct}/${attempts})`,
    };
  }
  return {
    priority: "low",
    label: `Recall Mastered (${correct}/${attempts})`,
  };
}

function getDbPath(): string {
  const envPath = process.env.VOCAB_DB_PATH?.trim();
  if (envPath) return envPath;
  return path.join(process.cwd(), "data", "vocab.db");
}

function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term TEXT NOT NULL,
      normalized_term TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL DEFAULT 'word',
      source TEXT NOT NULL DEFAULT 'drive',
      notes TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 0,
      correct INTEGER NOT NULL DEFAULT 0,
      incorrect INTEGER NOT NULL DEFAULT 0,
      last_tested_at TEXT,
      last_result TEXT,
      last_distractor TEXT,
      priority TEXT NOT NULL DEFAULT 'untested',
      question_types_tested TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quiz_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_date TEXT NOT NULL,
      slot TEXT NOT NULL,
      label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress',
      total_questions INTEGER NOT NULL DEFAULT 4,
      correct_count INTEGER NOT NULL DEFAULT 0,
      generation_source TEXT NOT NULL DEFAULT 'hybrid',
      summary_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS session_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES quiz_sessions(id) ON DELETE CASCADE,
      question_index INTEGER NOT NULL,
      word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
      term TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'word',
      selection_reason TEXT NOT NULL DEFAULT 'discovery',
      dimension TEXT NOT NULL,
      prompt TEXT NOT NULL,
      prompt_signature TEXT NOT NULL,
      hint TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_key TEXT NOT NULL,
      usage_note TEXT NOT NULL DEFAULT '',
      definitions_json TEXT NOT NULL DEFAULT '[]',
      selected_key TEXT,
      is_correct INTEGER,
      used_hint INTEGER NOT NULL DEFAULT 0,
      answered_at TEXT
    );

    CREATE TABLE IF NOT EXISTS question_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
      dimension TEXT NOT NULL,
      prompt TEXT NOT NULL,
      prompt_signature TEXT NOT NULL UNIQUE,
      hint TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_key TEXT NOT NULL,
      usage_note TEXT NOT NULL DEFAULT '',
      definitions_json TEXT NOT NULL DEFAULT '[]',
      generator TEXT NOT NULL DEFAULT 'curated',
      last_served_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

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

    CREATE INDEX IF NOT EXISTS idx_words_priority ON words(priority, last_tested_at);
    CREATE INDEX IF NOT EXISTS idx_word_senses_word ON word_senses(word_id, sense_index);
    CREATE INDEX IF NOT EXISTS idx_sessions_date_slot ON quiz_sessions(session_date, slot);
    CREATE INDEX IF NOT EXISTS idx_session_questions_session ON session_questions(session_id, question_index);
    CREATE INDEX IF NOT EXISTS idx_session_questions_sig ON session_questions(prompt_signature);
    CREATE INDEX IF NOT EXISTS idx_question_cache_word ON question_cache(word_id, dimension, last_served_at);
  `);

  // Idempotent column migrations for existing SQLite databases
  const sqCols = db
    .prepare("PRAGMA table_info(session_questions)")
    .all() as Array<{ name: string }>;
  if (!sqCols.some((c) => c.name === "definitions_json")) {
    db.exec(
      "ALTER TABLE session_questions ADD COLUMN definitions_json TEXT NOT NULL DEFAULT '[]'"
    );
  }

  const qcCols = db
    .prepare("PRAGMA table_info(question_cache)")
    .all() as Array<{ name: string }>;
  if (!qcCols.some((c) => c.name === "definitions_json")) {
    db.exec(
      "ALTER TABLE question_cache ADD COLUMN definitions_json TEXT NOT NULL DEFAULT '[]'"
    );
  }
  if (!qcCols.some((c) => c.name === "question_format")) {
    db.exec(
      "ALTER TABLE question_cache ADD COLUMN question_format TEXT NOT NULL DEFAULT 'mcq'"
    );
  }

  // Schema v4 migrations: Active Production & Two-Stage Mastery
  const wordCols = db
    .prepare("PRAGMA table_info(words)")
    .all() as Array<{ name: string }>;
  if (!wordCols.some((c) => c.name === "production_attempts")) {
    db.exec(
      "ALTER TABLE words ADD COLUMN production_attempts INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!wordCols.some((c) => c.name === "production_passed")) {
    db.exec(
      "ALTER TABLE words ADD COLUMN production_passed INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!wordCols.some((c) => c.name === "last_production_sentence")) {
    db.exec("ALTER TABLE words ADD COLUMN last_production_sentence TEXT");
  }
  if (!wordCols.some((c) => c.name === "last_production_score")) {
    db.exec("ALTER TABLE words ADD COLUMN last_production_score INTEGER");
  }

  const sessCols = db
    .prepare("PRAGMA table_info(quiz_sessions)")
    .all() as Array<{ name: string }>;
  if (!sessCols.some((c) => c.name === "drill_format")) {
    db.exec(
      "ALTER TABLE quiz_sessions ADD COLUMN drill_format TEXT NOT NULL DEFAULT 'mcq'"
    );
  }

  if (!sqCols.some((c) => c.name === "question_format")) {
    db.exec(
      "ALTER TABLE session_questions ADD COLUMN question_format TEXT NOT NULL DEFAULT 'mcq'"
    );
  }
  if (!sqCols.some((c) => c.name === "user_response")) {
    db.exec("ALTER TABLE session_questions ADD COLUMN user_response TEXT");
  }
  if (!sqCols.some((c) => c.name === "rubric_json")) {
    db.exec(
      "ALTER TABLE session_questions ADD COLUMN rubric_json TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!sqCols.some((c) => c.name === "revision_count")) {
    db.exec(
      "ALTER TABLE session_questions ADD COLUMN revision_count INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!sqCols.some((c) => c.name === "sense_id")) {
    db.exec("ALTER TABLE session_questions ADD COLUMN sense_id INTEGER");
  }

  // Schema v5 migrations: Multi-Sense Mastery (word_senses)
  if (!wordCols.some((c) => c.name === "senses_scanned_at")) {
    db.exec("ALTER TABLE words ADD COLUMN senses_scanned_at TEXT");
  }
  if (!qcCols.some((c) => c.name === "sense_id")) {
    db.exec("ALTER TABLE question_cache ADD COLUMN sense_id INTEGER");
  }

  // Schema v6 migrations: Ambiguous / Inscrutable Phrase Clarity Flagging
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

  // Normalize all stored vocabulary words, phrases, and glossary terms to lowercase
  db.exec(`
    UPDATE words SET term = lower(trim(term)) WHERE term != lower(trim(term));
    UPDATE session_questions SET term = lower(trim(term)) WHERE term != lower(trim(term));
  `);

  const lowercaseDefs = (table: "question_cache" | "session_questions") => {
    const rows = db
      .prepare(
        `SELECT id, definitions_json FROM ${table} WHERE definitions_json != '[]' AND definitions_json != ''`
      )
      .all() as Array<{ id: number; definitions_json: string }>;
    const updateStmt = db.prepare(
      `UPDATE ${table} SET definitions_json = ? WHERE id = ?`
    );
    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.definitions_json);
        if (!Array.isArray(parsed)) continue;
        let changed = false;
        const lowered = parsed.map((entry: VocabDefinitionEntry) => {
          const nextTerm =
            typeof entry.term === "string"
              ? entry.term.trim().toLowerCase()
              : entry.term;
          if (nextTerm !== entry.term) changed = true;
          return { ...entry, term: nextTerm };
        });
        if (changed) {
          updateStmt.run(JSON.stringify(lowered), r.id);
        }
      } catch {
        // ignore malformed json
      }
    }
  };
  lowercaseDefs("question_cache");
  lowercaseDefs("session_questions");
}

function seedIfEmpty(db: DatabaseSync): void {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM words").get() as {
    cnt: number;
  };
  if (row.cnt > 0) {
    ensureCuratedCacheSeeded(db);
    return;
  }

  db.exec("BEGIN");
  try {
    const insertWord = db.prepare(`
      INSERT OR IGNORE INTO words (term, normalized_term, kind, source, priority)
      VALUES (?, ?, ?, 'drive', 'untested')
    `);

    for (const entry of SEED_VOCAB_ENTRIES) {
      const lowered = formatTermLowercase(entry.term);
      const norm = normalizeTerm(lowered);
      if (!norm) continue;
      insertWord.run(lowered, norm, entry.kind);
    }

    const updateMastery = db.prepare(`
      UPDATE words
      SET attempts = ?,
          correct = ?,
          incorrect = ?,
          last_tested_at = ?,
          last_result = ?,
          last_distractor = ?,
          priority = ?,
          question_types_tested = ?,
          updated_at = datetime('now')
      WHERE normalized_term = ?
    `);

    for (const record of SEED_MASTERY_RECORDS) {
      const lowered = formatTermLowercase(record.term);
      const norm = normalizeTerm(lowered);
      const { priority } = computePriority(
        record.attempts,
        record.correct,
        record.incorrect,
        record.lastResult
      );
      insertWord.run(lowered, norm, "word");
      updateMastery.run(
        record.attempts,
        record.correct,
        record.incorrect,
        record.lastTestedAt,
        record.lastResult,
        record.lastDistractor,
        priority,
        JSON.stringify(record.questionTypes),
        norm
      );
    }

    const insertSession = db.prepare(`
      INSERT INTO quiz_sessions (
        session_date, slot, label, status, total_questions, correct_count,
        generation_source, summary_notes, created_at, completed_at
      )
      VALUES (?, ?, ?, 'completed', ?, ?, 'imported', ?, ?, ?)
    `);

    for (const session of SEED_QUIZ_SESSIONS) {
      const stamp = `${session.sessionDate}T18:00:00.000Z`;
      insertSession.run(
        session.sessionDate,
        session.slot,
        session.label,
        session.totalQuestions,
        session.correctCount,
        session.summaryNotes,
        stamp,
        stamp
      );
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  ensureCuratedCacheSeeded(db);
}

function ensureCuratedCacheSeeded(db: DatabaseSync): void {
  const findWord = db.prepare(
    "SELECT id, term FROM words WHERE normalized_term = ?"
  );
  const insertCache = db.prepare(`
    INSERT INTO question_cache (
      word_id, dimension, prompt, prompt_signature, hint,
      options_json, correct_key, usage_note, definitions_json, generator
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'curated')
    ON CONFLICT(prompt_signature) DO UPDATE SET
      definitions_json = CASE
        WHEN question_cache.definitions_json = '[]' OR question_cache.definitions_json = ''
        THEN excluded.definitions_json
        ELSE question_cache.definitions_json
      END
  `);
  const backfillSessionQ = db.prepare(`
    UPDATE session_questions
    SET definitions_json = ?
    WHERE prompt_signature = ? AND (definitions_json = '[]' OR definitions_json = '')
  `);

  db.exec("BEGIN");
  try {
    for (const item of CURATED_QUESTION_BANK) {
      const norm = normalizeTerm(item.term);
      const wordRow = findWord.get(norm) as
        | { id: number; term: string }
        | undefined;
      if (!wordRow) continue;
      const sig = computePromptSignature(
        wordRow.term,
        item.dimension,
        item.prompt
      );
      const defsJson = JSON.stringify(item.definitions ?? []);
      insertCache.run(
        wordRow.id,
        item.dimension,
        item.prompt,
        sig,
        item.hint,
        JSON.stringify(item.options),
        item.correctKey,
        item.usageNote,
        defsJson
      );
      if (item.definitions && item.definitions.length > 0) {
        backfillSessionQ.run(defsJson, sig);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getVocabDb(): DatabaseSync {
  if (globalThis.__controlTowerVocabDb) {
    if (globalThis.__controlTowerVocabSchemaVersion !== SCHEMA_VERSION) {
      ensureSchema(globalThis.__controlTowerVocabDb);
      ensureCuratedCacheSeeded(globalThis.__controlTowerVocabDb);
      globalThis.__controlTowerVocabSchemaVersion = SCHEMA_VERSION;
    }
    return globalThis.__controlTowerVocabDb;
  }

  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  ensureSchema(db);
  seedIfEmpty(db);

  globalThis.__controlTowerVocabDb = db;
  globalThis.__controlTowerVocabSchemaVersion = SCHEMA_VERSION;
  return db;
}

interface WordRow {
  id: number;
  term: string;
  normalized_term: string;
  kind: string;
  source: string;
  notes: string;
  attempts: number;
  correct: number;
  incorrect: number;
  production_attempts?: number;
  production_passed?: number;
  last_production_sentence?: string | null;
  last_production_score?: number | null;
  last_tested_at: string | null;
  last_result: string | null;
  last_distractor: string | null;
  priority: string;
  question_types_tested: string;
  senses_scanned_at?: string | null;
  meaning_clarity?: string | null;
  clarity_reason?: string | null;
  created_at: string;
  updated_at: string;
}

function normalizeMeaningClarity(raw: string | null | undefined): MeaningClarity {
  if (raw === "ambiguous" || raw === "inscrutable") return raw;
  return "clear";
}

interface WordSenseRow {
  id: number;
  word_id: number;
  sense_index: number;
  part_of_speech: string;
  label: string;
  definition: string;
  register_tag: string;
  enabled: number;
  attempts: number;
  correct: number;
  incorrect: number;
  production_attempts: number;
  production_passed: number;
  last_production_sentence: string | null;
  last_production_score: number | null;
  last_tested_at: string | null;
  last_result: string | null;
}

function normalizeSenseRegister(raw: string | undefined): SenseRegister {
  if (
    raw === "secondary" ||
    raw === "literary" ||
    raw === "contrasting" ||
    raw === "primary"
  ) {
    return raw;
  }
  return "primary";
}

export function mapWordSenseRow(row: WordSenseRow): WordSense {
  const lastResult =
    row.last_result === "Correct" || row.last_result === "Incorrect"
      ? row.last_result
      : null;
  const recallMastered =
    row.attempts > 0 && row.correct > 0 && lastResult === "Correct";
  const activeMastered =
    row.production_passed > 0 && lastResult === "Correct";
  return {
    id: row.id,
    wordId: row.word_id,
    senseIndex: row.sense_index,
    partOfSpeech: (row.part_of_speech || "").trim().toLowerCase(),
    label: (row.label || "").trim().toLowerCase(),
    definition: (row.definition || "").trim(),
    registerTag: normalizeSenseRegister(row.register_tag),
    enabled: row.enabled !== 0,
    attempts: row.attempts,
    correct: row.correct,
    incorrect: row.incorrect,
    productionAttempts: row.production_attempts,
    productionPassed: row.production_passed,
    lastProductionSentence: row.last_production_sentence ?? null,
    lastProductionScore: row.last_production_score ?? null,
    lastTestedAt: row.last_tested_at ?? null,
    lastResult,
    recallMastered,
    activeMastered,
  };
}

export function listWordSenses(wordId: number): WordSense[] {
  const db = getVocabDb();
  const rows = db
    .prepare(
      "SELECT * FROM word_senses WHERE word_id = ? ORDER BY sense_index ASC, id ASC"
    )
    .all(wordId) as unknown as WordSenseRow[];
  return rows.map(mapWordSenseRow);
}

export function getWordSenseById(senseId: number): WordSense | null {
  const db = getVocabDb();
  const row = db
    .prepare("SELECT * FROM word_senses WHERE id = ?")
    .get(senseId) as unknown as WordSenseRow | undefined;
  return row ? mapWordSenseRow(row) : null;
}

export function listAllSensesGrouped(): Map<number, WordSense[]> {
  const db = getVocabDb();
  const rows = db
    .prepare(
      "SELECT * FROM word_senses ORDER BY word_id ASC, sense_index ASC, id ASC"
    )
    .all() as unknown as WordSenseRow[];
  const map = new Map<number, WordSense[]>();
  for (const r of rows) {
    const mapped = mapWordSenseRow(r);
    const arr = map.get(mapped.wordId);
    if (arr) arr.push(mapped);
    else map.set(mapped.wordId, [mapped]);
  }
  return map;
}

export function recomputeWordPriority(wordId: number): WordPriority {
  const db = getVocabDb();
  const row = db
    .prepare("SELECT * FROM words WHERE id = ?")
    .get(wordId) as unknown as WordRow | undefined;
  if (!row) return "untested";
  const senses = listWordSenses(wordId);
  const enabledSenses = senses.filter((s) => s.enabled);
  const lastResult =
    row.last_result === "Correct" || row.last_result === "Incorrect"
      ? row.last_result
      : null;
  const computed = computePriority(
    row.attempts,
    row.correct,
    row.incorrect,
    lastResult,
    row.production_passed ?? 0,
    enabledSenses
  );
  db.prepare(
    "UPDATE words SET priority = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(computed.priority, wordId);
  return computed.priority;
}

export function setWordMeaningClarity(
  wordId: number,
  clarity: MeaningClarity,
  reason = ""
): VocabWord | null {
  const db = getVocabDb();
  const normalized = normalizeMeaningClarity(clarity);
  const cleanedReason = normalized === "clear" ? "" : reason.trim();
  const res = db
    .prepare(
      `UPDATE words
       SET meaning_clarity = ?, clarity_reason = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(normalized, cleanedReason, wordId);
  if (Number(res.changes) === 0) return null;
  return getWordById(wordId);
}

export function saveScannedSensesForWord(
  wordId: number,
  senses: Array<{
    partOfSpeech: string;
    label: string;
    definition: string;
    registerTag?: SenseRegister;
    enabled?: boolean;
  }>,
  options?: {
    replaceExisting?: boolean;
    meaningClarity?: MeaningClarity;
    clarityReason?: string;
  }
): WordSense[] {
  const db = getVocabDb();
  const wordRow = db
    .prepare("SELECT * FROM words WHERE id = ?")
    .get(wordId) as unknown as WordRow | undefined;
  if (!wordRow) return [];

  const cleaned = senses
    .filter((s) => s.definition.trim().length > 0)
    .slice(0, 4)
    .map((s, idx) => ({
      senseIndex: idx + 1,
      partOfSpeech: (s.partOfSpeech || "").trim().toLowerCase(),
      label: (s.label || "").trim().toLowerCase(),
      definition: s.definition.trim(),
      registerTag: normalizeSenseRegister(
        s.registerTag ?? (idx === 0 ? "primary" : "secondary")
      ),
      enabled: s.enabled === false ? 0 : 1,
    }));

  const existing = db
    .prepare("SELECT id FROM word_senses WHERE word_id = ?")
    .all(wordId) as Array<{ id: number }>;

  db.exec("BEGIN");
  try {
    if (options?.replaceExisting && existing.length > 0) {
      db.prepare("DELETE FROM word_senses WHERE word_id = ?").run(wordId);
    }

    if (
      (options?.replaceExisting || existing.length === 0) &&
      cleaned.length > 0
    ) {
      const insertStmt = db.prepare(`
        INSERT INTO word_senses (
          word_id, sense_index, part_of_speech, label, definition, register_tag, enabled,
          attempts, correct, incorrect, production_attempts, production_passed,
          last_production_sentence, last_production_score, last_tested_at, last_result
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      cleaned.forEach((s, idx) => {
        // Carry existing historical word-level progress onto Sense 1 so prior progress is preserved
        // while newly discovered sibling senses (Sense 2+) start untested!
        const carryStats = idx === 0 && wordRow.attempts > 0;
        insertStmt.run(
          wordId,
          s.senseIndex,
          s.partOfSpeech,
          s.label,
          s.definition,
          s.registerTag,
          s.enabled,
          carryStats ? wordRow.attempts : 0,
          carryStats ? wordRow.correct : 0,
          carryStats ? wordRow.incorrect : 0,
          carryStats ? wordRow.production_attempts ?? 0 : 0,
          carryStats ? wordRow.production_passed ?? 0 : 0,
          carryStats ? wordRow.last_production_sentence ?? null : null,
          carryStats ? wordRow.last_production_score ?? null : null,
          carryStats ? wordRow.last_tested_at : null,
          carryStats ? wordRow.last_result : null
        );
      });
    }

    if (options?.meaningClarity !== undefined) {
      const clarity = normalizeMeaningClarity(options.meaningClarity);
      const reason = clarity === "clear" ? "" : (options.clarityReason ?? "").trim();
      db.prepare(
        "UPDATE words SET senses_scanned_at = datetime('now'), meaning_clarity = ?, clarity_reason = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(clarity, reason, wordId);
    } else {
      db.prepare(
        "UPDATE words SET senses_scanned_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
      ).run(wordId);
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  recomputeWordPriority(wordId);
  return listWordSenses(wordId);
}

export function addWordSense(
  wordId: number,
  params: {
    partOfSpeech?: string;
    label: string;
    definition: string;
    registerTag?: SenseRegister;
  }
): WordSense {
  const db = getVocabDb();
  const maxRow = db
    .prepare(
      "SELECT COALESCE(MAX(sense_index), 0) as max_idx FROM word_senses WHERE word_id = ?"
    )
    .get(wordId) as { max_idx: number };
  const nextIdx = (maxRow?.max_idx ?? 0) + 1;

  const res = db
    .prepare(
      `INSERT INTO word_senses (
        word_id, sense_index, part_of_speech, label, definition, register_tag, enabled
      ) VALUES (?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      wordId,
      nextIdx,
      (params.partOfSpeech ?? "").trim().toLowerCase(),
      params.label.trim().toLowerCase(),
      params.definition.trim(),
      normalizeSenseRegister(
        params.registerTag ?? (nextIdx === 1 ? "primary" : "secondary")
      )
    );

  db.prepare(
    "UPDATE words SET senses_scanned_at = COALESCE(senses_scanned_at, datetime('now')), meaning_clarity = 'clear', clarity_reason = '', updated_at = datetime('now') WHERE id = ?"
  ).run(wordId);

  recomputeWordPriority(wordId);
  return getWordSenseById(Number(res.lastInsertRowid))!;
}

export function updateWordSense(
  senseId: number,
  updates: {
    partOfSpeech?: string;
    label?: string;
    definition?: string;
    registerTag?: SenseRegister;
    enabled?: boolean;
  }
): WordSense | null {
  const db = getVocabDb();
  const current = db
    .prepare("SELECT * FROM word_senses WHERE id = ?")
    .get(senseId) as unknown as WordSenseRow | undefined;
  if (!current) return null;

  const nextPos =
    updates.partOfSpeech !== undefined
      ? updates.partOfSpeech.trim().toLowerCase()
      : current.part_of_speech;
  const nextLabel =
    updates.label !== undefined
      ? updates.label.trim().toLowerCase()
      : current.label;
  const nextDef =
    updates.definition !== undefined
      ? updates.definition.trim()
      : current.definition;
  const nextReg =
    updates.registerTag !== undefined
      ? normalizeSenseRegister(updates.registerTag)
      : normalizeSenseRegister(current.register_tag);
  const nextEnabled =
    updates.enabled !== undefined ? (updates.enabled ? 1 : 0) : current.enabled;

  db.prepare(
    `UPDATE word_senses
     SET part_of_speech = ?, label = ?, definition = ?, register_tag = ?, enabled = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextPos, nextLabel, nextDef, nextReg, nextEnabled, senseId);

  // If the user explicitly edited the meaning definition, clear any ambiguity flag
  if (updates.definition !== undefined && updates.definition.trim().length > 0) {
    db.prepare(
      "UPDATE words SET meaning_clarity = 'clear', clarity_reason = '', updated_at = datetime('now') WHERE id = ?"
    ).run(current.word_id);
  }

  recomputeWordPriority(current.word_id);
  return getWordSenseById(senseId);
}

export function deleteWordSense(senseId: number): boolean {
  const db = getVocabDb();
  const current = db
    .prepare("SELECT word_id FROM word_senses WHERE id = ?")
    .get(senseId) as { word_id: number } | undefined;
  if (!current) return false;

  db.prepare("DELETE FROM word_senses WHERE id = ?").run(senseId);

  // Re-index remaining senses cleanly
  const remaining = db
    .prepare(
      "SELECT id FROM word_senses WHERE word_id = ? ORDER BY sense_index ASC, id ASC"
    )
    .all(current.word_id) as Array<{ id: number }>;
  const upd = db.prepare("UPDATE word_senses SET sense_index = ? WHERE id = ?");
  remaining.forEach((r, idx) => upd.run(idx + 1, r.id));

  recomputeWordPriority(current.word_id);
  return true;
}

export function mapWordRow(row: WordRow, senses: WordSense[] = []): VocabWord {
  const lastResult =
    row.last_result === "Correct" || row.last_result === "Incorrect"
      ? row.last_result
      : null;
  const productionAttempts = row.production_attempts ?? 0;
  const productionPassed = row.production_passed ?? 0;
  const enabledSenses = senses.filter((s) => s.enabled);
  const computed = computePriority(
    row.attempts,
    row.correct,
    row.incorrect,
    lastResult,
    productionPassed,
    enabledSenses
  );
  let questionTypes: QuestionDimension[] = [];
  try {
    const parsed = JSON.parse(row.question_types_tested);
    if (Array.isArray(parsed)) {
      questionTypes = parsed.filter(
        (v): v is QuestionDimension =>
          v === "nuanced_context" ||
          v === "analogies" ||
          v === "subtle_distractors" ||
          v === "active_production"
      );
    }
  } catch {
    questionTypes = [];
  }

  return {
    id: row.id,
    term: formatTermLowercase(row.term),
    normalizedTerm: row.normalized_term,
    kind: row.kind === "idiom" ? "idiom" : "word",
    source: row.source === "manual" ? "manual" : "drive",
    notes: row.notes || "",
    attempts: row.attempts,
    correct: row.correct,
    incorrect: row.incorrect,
    accuracy: row.attempts > 0 ? row.correct / row.attempts : null,
    productionAttempts,
    productionPassed,
    lastProductionSentence: row.last_production_sentence ?? null,
    lastProductionScore: row.last_production_score ?? null,
    lastTestedAt: row.last_tested_at,
    lastResult,
    lastDistractor: row.last_distractor,
    priority: computed.priority,
    priorityLabel: computed.label,
    questionTypesTested: questionTypes,
    senses,
    enabledSenseCount: enabledSenses.length,
    recallMasteredSenseCount: enabledSenses.filter((s) => s.recallMastered)
      .length,
    activeMasteredSenseCount: enabledSenses.filter((s) => s.activeMastered)
      .length,
    sensesScanned: Boolean(row.senses_scanned_at),
    meaningClarity: normalizeMeaningClarity(row.meaning_clarity),
    clarityReason: (row.clarity_reason || "").trim(),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listAllWords(): VocabWord[] {
  const db = getVocabDb();
  const rows = db
    .prepare("SELECT * FROM words ORDER BY id ASC")
    .all() as unknown as WordRow[];
  const sensesByWord = listAllSensesGrouped();
  return rows.map((row) => mapWordRow(row, sensesByWord.get(row.id) ?? []));
}

export function getWordById(id: number): VocabWord | null {
  const db = getVocabDb();
  const row = db
    .prepare("SELECT * FROM words WHERE id = ?")
    .get(id) as unknown as WordRow | undefined;
  return row ? mapWordRow(row, listWordSenses(row.id)) : null;
}

export function createWord(params: {
  term: string;
  kind: VocabKind;
  notes?: string;
  source?: "drive" | "manual";
}): { word: VocabWord; created: boolean } {
  const db = getVocabDb();
  const cleaned = formatTermLowercase(params.term);
  const norm = normalizeTerm(cleaned);
  if (!norm) {
    throw new Error("Term cannot be empty");
  }

  const existing = db
    .prepare("SELECT * FROM words WHERE normalized_term = ?")
    .get(norm) as unknown as WordRow | undefined;
  if (existing) {
    return { word: mapWordRow(existing), created: false };
  }

  const res = db
    .prepare(
      `INSERT INTO words (term, normalized_term, kind, source, notes, priority)
       VALUES (?, ?, ?, ?, ?, 'untested')`
    )
    .run(
      cleaned,
      norm,
      params.kind,
      params.source ?? "manual",
      (params.notes ?? "").trim()
    );

  const inserted = db
    .prepare("SELECT * FROM words WHERE id = ?")
    .get(Number(res.lastInsertRowid)) as unknown as WordRow;
  return { word: mapWordRow(inserted), created: true };
}

export function updateWord(
  id: number,
  updates: {
    term?: string;
    kind?: VocabKind;
    notes?: string;
    meaningClarity?: MeaningClarity;
    clarityReason?: string;
  }
): VocabWord | null {
  const db = getVocabDb();
  const current = db
    .prepare("SELECT * FROM words WHERE id = ?")
    .get(id) as unknown as WordRow | undefined;
  if (!current) return null;

  const nextTerm =
    updates.term !== undefined
      ? formatTermLowercase(updates.term)
      : formatTermLowercase(current.term);
  const nextNorm = normalizeTerm(nextTerm);
  if (!nextNorm) {
    throw new Error("Term cannot be empty");
  }
  const nextKind = updates.kind ?? (current.kind === "idiom" ? "idiom" : "word");
  const nextNotes = updates.notes !== undefined ? updates.notes.trim() : current.notes;

  // Adding or updating a substantive note resolves an ambiguity flag unless explicitly overridden
  let nextClarity = normalizeMeaningClarity(current.meaning_clarity);
  let nextReason = (current.clarity_reason || "").trim();
  if (updates.meaningClarity !== undefined) {
    nextClarity = normalizeMeaningClarity(updates.meaningClarity);
    nextReason =
      nextClarity === "clear" ? "" : (updates.clarityReason ?? nextReason).trim();
  } else if (
    updates.notes !== undefined &&
    nextNotes.length > 0 &&
    nextNotes !== current.notes
  ) {
    nextClarity = "clear";
    nextReason = "";
  }

  db.prepare(
    `UPDATE words
     SET term = ?, normalized_term = ?, kind = ?, notes = ?,
         meaning_clarity = ?, clarity_reason = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextTerm, nextNorm, nextKind, nextNotes, nextClarity, nextReason, id);

  return getWordById(id);
}

export function deleteWord(id: number): boolean {
  const db = getVocabDb();
  const res = db.prepare("DELETE FROM words WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

interface SessionRow {
  id: number;
  session_date: string;
  slot: string;
  drill_format?: string;
  label: string;
  status: string;
  total_questions: number;
  correct_count: number;
  generation_source: string;
  summary_notes: string;
  created_at: string;
  completed_at: string | null;
}

interface SessionQuestionRow {
  id: number;
  session_id: number;
  question_index: number;
  word_id: number;
  sense_id?: number | null;
  term: string;
  kind: string;
  question_format?: string;
  selection_reason: string;
  dimension: string;
  prompt: string;
  prompt_signature: string;
  hint: string;
  options_json: string;
  correct_key: string;
  usage_note: string;
  definitions_json: string;
  selected_key: string | null;
  is_correct: number | null;
  used_hint: number;
  user_response?: string | null;
  rubric_json?: string;
  revision_count?: number;
  answered_at: string | null;
}

function mapSessionQuestionRow(
  row: SessionQuestionRow,
  wordSenses: WordSense[] = []
): SessionQuestionView {
  const answered = row.selected_key !== null;
  const questionFormat: QuestionFormat =
    row.question_format === "production" ? "production" : "mcq";

  let parsedOptions: QuizOption[] = [];
  try {
    parsedOptions = JSON.parse(row.options_json) as QuizOption[];
  } catch {
    parsedOptions = [];
  }

  let parsedDefinitions: VocabDefinitionEntry[] = [];
  if (answered && row.definitions_json) {
    try {
      const parsed = JSON.parse(row.definitions_json);
      if (Array.isArray(parsed)) {
        parsedDefinitions = parsed as VocabDefinitionEntry[];
      }
    } catch {
      parsedDefinitions = [];
    }
  }

  let parsedProductionFeedback: ProductionFeedback | undefined = undefined;
  if (answered && row.rubric_json) {
    try {
      parsedProductionFeedback = JSON.parse(row.rubric_json) as ProductionFeedback;
    } catch {
      parsedProductionFeedback = undefined;
    }
  }

  const selectionReason: SelectionReason =
    row.selection_reason === "error_bias" ||
    row.selection_reason === "sense_coverage" ||
    row.selection_reason === "targeted" ||
    row.selection_reason === "production_graduation"
      ? row.selection_reason
      : "discovery";

  const enabledSenses = wordSenses.filter((s) => s.enabled);
  const targetSense =
    row.sense_id != null
      ? wordSenses.find((s) => s.id === row.sense_id) ?? null
      : null;
  const senseTotal = enabledSenses.length > 0 ? enabledSenses.length : null;
  const senseIndex = targetSense
    ? Math.max(
        1,
        enabledSenses.findIndex((s) => s.id === targetSense.id) + 1
      ) || targetSense.senseIndex
    : null;

  const allSenses: SessionSenseSummary[] | undefined =
    answered && enabledSenses.length >= 2
      ? enabledSenses.map((s, idx) => ({
          id: s.id,
          senseIndex: idx + 1,
          partOfSpeech: s.partOfSpeech,
          label: s.label,
          definition: s.definition,
          registerTag: s.registerTag,
          recallMastered: s.recallMastered,
          activeMastered: s.activeMastered,
          isTarget: targetSense !== null && s.id === targetSense.id,
        }))
      : undefined;

  return {
    id: row.id,
    questionIndex: row.question_index,
    wordId: row.word_id,
    term: formatTermLowercase(row.term),
    kind: row.kind === "idiom" ? "idiom" : "word",
    questionFormat,
    selectionReason,
    dimension: row.dimension as QuestionDimension,
    senseId: targetSense?.id ?? row.sense_id ?? null,
    senseIndex,
    senseTotal,
    sensePartOfSpeech: targetSense?.partOfSpeech || null,
    senseLabel: answered && targetSense ? targetSense.label : undefined,
    senseDefinition:
      answered && targetSense ? targetSense.definition : undefined,
    allSenses,
    prompt: row.prompt,
    hint: row.hint,
    // Sparring Partner Rule: hide correctness, explanations, sense definitions & Sense Map until answered!
    options: parsedOptions.map((opt) =>
      answered
        ? {
            key: opt.key,
            text: opt.text,
            isCorrect: opt.isCorrect,
            explanation: opt.explanation,
          }
        : {
            key: opt.key,
            text: opt.text,
          }
    ),
    answered,
    selectedKey: row.selected_key as AnswerKey | null,
    correctKey:
      answered && questionFormat === "mcq"
        ? (row.correct_key as OptionKey)
        : undefined,
    isCorrect: row.is_correct === null ? null : row.is_correct === 1,
    usedHint: row.used_hint === 1,
    userResponse: row.user_response ?? null,
    revisionCount: row.revision_count ?? 0,
    productionFeedback: parsedProductionFeedback,
    usageNote: answered ? row.usage_note : undefined,
    definitions: answered ? parsedDefinitions : undefined,
    answeredAt: row.answered_at,
  };
}

function normalizeDrillFormat(raw: string | undefined): DrillFormat {
  if (raw === "mixed" || raw === "write" || raw === "mcq") return raw;
  return "mcq";
}

export function getSessionById(sessionId: number): QuizSessionView | null {
  const db = getVocabDb();
  const row = db
    .prepare("SELECT * FROM quiz_sessions WHERE id = ?")
    .get(sessionId) as unknown as SessionRow | undefined;
  if (!row) return null;

  const qRows = db
    .prepare(
      "SELECT * FROM session_questions WHERE session_id = ? ORDER BY question_index ASC"
    )
    .all(sessionId) as unknown as SessionQuestionRow[];

  const sensesByWord = listAllSensesGrouped();

  return {
    id: row.id,
    sessionDate: row.session_date,
    slot: row.slot as QuizSlot,
    drillFormat: normalizeDrillFormat(row.drill_format),
    label: row.label,
    status: row.status === "completed" ? "completed" : "in_progress",
    totalQuestions: row.total_questions,
    correctCount: row.correct_count,
    generationSource: row.generation_source as QuizSessionView["generationSource"],
    summaryNotes: row.summary_notes || "",
    createdAt: row.created_at,
    completedAt: row.completed_at,
    questions: qRows.map((qr) =>
      mapSessionQuestionRow(qr, sensesByWord.get(qr.word_id) ?? [])
    ),
  };
}

export function listRecentSessions(limit = 50): QuizSessionView[] {
  const db = getVocabDb();
  const rows = db
    .prepare(
      "SELECT * FROM quiz_sessions ORDER BY session_date DESC, id DESC LIMIT ?"
    )
    .all(limit) as unknown as SessionRow[];

  const qStmt = db.prepare(
    "SELECT * FROM session_questions WHERE session_id = ? ORDER BY question_index ASC"
  );
  const sensesByWord = listAllSensesGrouped();

  return rows.map((row) => {
    const qRows = qStmt.all(row.id) as unknown as SessionQuestionRow[];
    return {
      id: row.id,
      sessionDate: row.session_date,
      slot: row.slot as QuizSlot,
      drillFormat: normalizeDrillFormat(row.drill_format),
      label: row.label,
      status: row.status === "completed" ? "completed" : "in_progress",
      totalQuestions: row.total_questions,
      correctCount: row.correct_count,
      generationSource: row.generation_source as QuizSessionView["generationSource"],
      summaryNotes: row.summary_notes || "",
      createdAt: row.created_at,
      completedAt: row.completed_at,
      questions: qRows.map((qr) =>
        mapSessionQuestionRow(qr, sensesByWord.get(qr.word_id) ?? [])
      ),
    };
  });
}

// --- Settings & Encrypted Token Storage ---

function deriveEncryptionKey(): Buffer {
  const secret =
    process.env.AUTH_SECRET?.trim() || "controltower-local-dev-fallback-secret";
  return crypto.createHash("sha256").update(secret).digest();
}

export function getSetting(key: string): string | null {
  const db = getVocabDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  const db = getVocabDb();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}

export function deleteSetting(key: string): void {
  const db = getVocabDb();
  db.prepare("DELETE FROM app_settings WHERE key = ?").run(key);
}

export function setEncryptedSetting(key: string, payload: unknown): void {
  const encKey = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const envelope = `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
  setSetting(key, envelope);
}

export function getEncryptedSetting<T>(key: string): T | null {
  const raw = getSetting(key);
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  try {
    const encKey = deriveEncryptionKey();
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const ciphertext = Buffer.from(parts[2], "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", encKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export function getRecentServedSignatures(days = 7): {
  signatures: Set<string>;
  recentPrompts: string[];
} {
  const db = getVocabDb();
  const cutoffIso = new Date(Date.now() - days * 86_400_000).toISOString();
  const cutoffSqlite = cutoffIso.slice(0, 19).replace("T", " ");
  const rows = db
    .prepare(
      `SELECT sq.prompt_signature, sq.prompt
       FROM session_questions sq
       JOIN quiz_sessions qs ON qs.id = sq.session_id
       WHERE (sq.answered_at IS NOT NULL AND sq.answered_at >= ?)
          OR qs.created_at >= ?
          OR qs.created_at >= ?
       ORDER BY sq.id DESC
       LIMIT 200`
    )
    .all(cutoffIso, cutoffIso, cutoffSqlite) as Array<{
    prompt_signature: string;
    prompt: string;
  }>;

  return {
    signatures: new Set(rows.map((r) => r.prompt_signature)),
    recentPrompts: rows.slice(0, 20).map((r) => r.prompt),
  };
}

export function getRecentWordIds(days = 7): Set<number> {
  const db = getVocabDb();
  const cutoffDate = new Date(Date.now() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const rows = db
    .prepare(
      `SELECT id FROM words
       WHERE last_tested_at IS NOT NULL AND last_tested_at >= ?`
    )
    .all(cutoffDate) as Array<{ id: number }>;
  return new Set(rows.map((r) => r.id));
}

export function recordQuizSession(params: {
  sessionDate: string;
  slot: QuizSlot;
  drillFormat: DrillFormat;
  label: string;
  generationSource: "gemini" | "cache" | "hybrid";
  questions: Array<{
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
  }>;
}): QuizSessionView {
  const db = getVocabDb();
  db.exec("BEGIN");
  try {
    const res = db
      .prepare(
        `INSERT INTO quiz_sessions (
          session_date, slot, drill_format, label, status, total_questions, correct_count, generation_source
        ) VALUES (?, ?, ?, ?, 'in_progress', ?, 0, ?)`
      )
      .run(
        params.sessionDate,
        params.slot,
        params.drillFormat,
        params.label,
        params.questions.length,
        params.generationSource
      );

    const sessionId = Number(res.lastInsertRowid);
    const insertQ = db.prepare(`
      INSERT INTO session_questions (
        session_id, question_index, word_id, sense_id, term, kind, question_format, selection_reason,
        dimension, prompt, prompt_signature, hint, options_json, correct_key, usage_note, definitions_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    params.questions.forEach((q, idx) => {
      const loweredDefs = (q.definitions ?? []).map((d) => ({
        ...d,
        term: formatTermLowercase(d.term),
      }));
      insertQ.run(
        sessionId,
        idx,
        q.wordId,
        q.senseId ?? null,
        formatTermLowercase(q.term),
        q.kind,
        q.questionFormat,
        q.selectionReason,
        q.dimension,
        q.prompt,
        q.promptSignature,
        q.hint,
        JSON.stringify(q.options),
        q.correctKey,
        q.usageNote,
        JSON.stringify(loweredDefs)
      );
    });

    db.exec("COMMIT");
    return getSessionById(sessionId)!;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function submitQuestionAnswer(params: {
  sessionId: number;
  questionId: number;
  selectedKey: AnswerKey;
  usedHint: boolean;
  todayDate: string;
}): {
  session: QuizSessionView;
  question: SessionQuestionView;
  wordBefore: WordPriority;
  wordAfter: WordPriority;
} {
  const db = getVocabDb();

  const qRow = db
    .prepare(
      "SELECT * FROM session_questions WHERE id = ? AND session_id = ?"
    )
    .get(params.questionId, params.sessionId) as unknown as
    | SessionQuestionRow
    | undefined;

  if (!qRow) {
    throw new Error("Question not found in session");
  }

  const wordRow = db
    .prepare("SELECT * FROM words WHERE id = ?")
    .get(qRow.word_id) as unknown as WordRow | undefined;

  if (!wordRow) {
    throw new Error("Word not found");
  }

  const existingSenses = listWordSenses(wordRow.id);
  const wordBefore = mapWordRow(wordRow, existingSenses).priority;

  // Idempotent if already answered
  if (qRow.selected_key !== null) {
    const session = getSessionById(params.sessionId)!;
    const question = session.questions.find((q) => q.id === params.questionId)!;
    return {
      session,
      question,
      wordBefore,
      wordAfter: wordBefore,
    };
  }

  const options = JSON.parse(qRow.options_json) as QuizOption[];
  const isForfeit = params.selectedKey === "IDK";
  const chosenOption = isForfeit
    ? null
    : options.find((o) => o.key === params.selectedKey);
  if (!isForfeit && !chosenOption) {
    throw new Error("Invalid option key");
  }

  const isCorrect = !isForfeit && params.selectedKey === qRow.correct_key;
  const nowIso = new Date().toISOString();

  let testedDims: QuestionDimension[] = [];
  try {
    const parsed = JSON.parse(wordRow.question_types_tested);
    if (Array.isArray(parsed)) testedDims = parsed as QuestionDimension[];
  } catch {
    testedDims = [];
  }
  if (!testedDims.includes(qRow.dimension as QuestionDimension)) {
    testedDims.push(qRow.dimension as QuestionDimension);
  }

  const nextAttempts = wordRow.attempts + 1;
  const nextCorrect = wordRow.correct + (isCorrect ? 1 : 0);
  const nextIncorrect = wordRow.incorrect + (isCorrect ? 0 : 1);
  const nextLastResult: "Correct" | "Incorrect" = isCorrect
    ? "Correct"
    : "Incorrect";
  const nextLastDistractor = isCorrect
    ? wordRow.last_distractor
    : isForfeit
      ? "Don't know"
      : chosenOption!.text.slice(0, 80);

  // Resolve target sense to update (explicit sense_id, or sole enabled sense if monosemous)
  const enabledExistingSenses = existingSenses.filter((s) => s.enabled);
  const targetSenseId =
    qRow.sense_id ??
    (enabledExistingSenses.length === 1 ? enabledExistingSenses[0].id : null);

  const projectedEnabledSenses = enabledExistingSenses.map((s) => {
    if (targetSenseId !== null && s.id === targetSenseId) {
      const sAttempts = s.attempts + 1;
      const sCorrect = s.correct + (isCorrect ? 1 : 0);
      const sIncorrect = s.incorrect + (isCorrect ? 0 : 1);
      return {
        ...s,
        attempts: sAttempts,
        correct: sCorrect,
        incorrect: sIncorrect,
        lastTestedAt: params.todayDate,
        lastResult: nextLastResult,
        recallMastered: sAttempts > 0 && sCorrect > 0 && nextLastResult === "Correct",
        activeMastered: s.productionPassed > 0 && nextLastResult === "Correct",
      };
    }
    return s;
  });

  const { priority: nextPriority } = computePriority(
    nextAttempts,
    nextCorrect,
    nextIncorrect,
    nextLastResult,
    wordRow.production_passed ?? 0,
    projectedEnabledSenses
  );

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE session_questions
       SET selected_key = ?, is_correct = ?, used_hint = ?, answered_at = ?
       WHERE id = ?`
    ).run(
      params.selectedKey,
      isCorrect ? 1 : 0,
      params.usedHint ? 1 : 0,
      nowIso,
      qRow.id
    );

    if (targetSenseId !== null) {
      db.prepare(
        `UPDATE word_senses
         SET attempts = attempts + 1,
             correct = correct + ?,
             incorrect = incorrect + ?,
             last_tested_at = ?,
             last_result = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        isCorrect ? 1 : 0,
        isCorrect ? 0 : 1,
        params.todayDate,
        nextLastResult,
        targetSenseId
      );
    }

    db.prepare(
      `UPDATE words
       SET attempts = ?,
           correct = ?,
           incorrect = ?,
           last_tested_at = ?,
           last_result = ?,
           last_distractor = ?,
           priority = ?,
           question_types_tested = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextAttempts,
      nextCorrect,
      nextIncorrect,
      params.todayDate,
      nextLastResult,
      nextLastDistractor,
      nextPriority,
      JSON.stringify(testedDims),
      wordRow.id
    );

    // Check if all questions in the session are now answered
    const statsRow = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN selected_key IS NOT NULL THEN 1 ELSE 0 END) as answered,
                SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
         FROM session_questions
         WHERE session_id = ?`
      )
      .get(params.sessionId) as {
      total: number;
      answered: number;
      correct: number;
    };

    const allAnswered = statsRow.answered >= statsRow.total;
    if (allAnswered) {
      const allQs = db
        .prepare(
          "SELECT term, is_correct, selected_key, options_json FROM session_questions WHERE session_id = ? ORDER BY question_index ASC"
        )
        .all(params.sessionId) as Array<{
        term: string;
        is_correct: number;
        selected_key: string;
        options_json: string;
      }>;

      const masteredTerms: string[] = [];
      const missedDescriptions: string[] = [];
      for (const item of allQs) {
        if (item.is_correct === 1) {
          masteredTerms.push(item.term);
        } else if (item.selected_key === "IDK") {
          missedDescriptions.push(`${item.term} (Don't know)`);
        } else {
          let chosenText = item.selected_key;
          try {
            const opts = JSON.parse(item.options_json) as QuizOption[];
            const found = opts.find((o) => o.key === item.selected_key);
            if (found) chosenText = found.text.slice(0, 48);
          } catch {
            // keep key
          }
          missedDescriptions.push(`${item.term} (chose "${chosenText}")`);
        }
      }

      const parts: string[] = [];
      if (masteredTerms.length > 0) {
        parts.push(`Correct: ${masteredTerms.join(", ")}`);
      }
      if (missedDescriptions.length > 0) {
        parts.push(`Missed: ${missedDescriptions.join(", ")}`);
      } else {
        parts.push("0 misses");
      }

      db.prepare(
        `UPDATE quiz_sessions
         SET correct_count = ?, status = 'completed', summary_notes = ?, completed_at = ?
         WHERE id = ?`
      ).run(statsRow.correct ?? 0, parts.join("; ") + ".", nowIso, params.sessionId);
    } else {
      db.prepare(
        "UPDATE quiz_sessions SET correct_count = ? WHERE id = ?"
      ).run(statsRow.correct ?? 0, params.sessionId);
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const session = getSessionById(params.sessionId)!;
  const question = session.questions.find((q) => q.id === params.questionId)!;

  return {
    session,
    question,
    wordBefore,
    wordAfter: nextPriority,
  };
}

export function getRawSessionQuestion(
  sessionId: number,
  questionId: number
): {
  id: number;
  sessionId: number;
  wordId: number;
  senseId: number | null;
  term: string;
  kind: VocabKind;
  questionFormat: QuestionFormat;
  prompt: string;
  hint: string;
  usageNote: string;
  selectedKey: string | null;
  revisionCount: number;
  rubricJson: string;
} | null {
  const db = getVocabDb();
  const row = db
    .prepare("SELECT * FROM session_questions WHERE id = ? AND session_id = ?")
    .get(questionId, sessionId) as unknown as SessionQuestionRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    sessionId: row.session_id,
    wordId: row.word_id,
    senseId: row.sense_id ?? null,
    term: formatTermLowercase(row.term),
    kind: row.kind === "idiom" ? "idiom" : "word",
    questionFormat: row.question_format === "production" ? "production" : "mcq",
    prompt: row.prompt,
    hint: row.hint,
    usageNote: row.usage_note || "",
    selectedKey: row.selected_key,
    revisionCount: row.revision_count ?? 0,
    rubricJson: row.rubric_json ?? "",
  };
}

export function submitProductionAnswer(params: {
  sessionId: number;
  questionId: number;
  userResponse: string;
  feedback: ProductionFeedback;
  forfeit: boolean;
  usedHint: boolean;
  isRevision: boolean;
  todayDate: string;
}): {
  session: QuizSessionView;
  question: SessionQuestionView;
  wordBefore: WordPriority;
  wordAfter: WordPriority;
} {
  const db = getVocabDb();

  const qRow = db
    .prepare("SELECT * FROM session_questions WHERE id = ? AND session_id = ?")
    .get(params.questionId, params.sessionId) as unknown as
    | SessionQuestionRow
    | undefined;
  if (!qRow) throw new Error("Question not found in session");

  const wordRow = db
    .prepare("SELECT * FROM words WHERE id = ?")
    .get(qRow.word_id) as unknown as WordRow | undefined;
  if (!wordRow) throw new Error("Word not found");

  const existingSenses = listWordSenses(wordRow.id);
  const wordBefore = mapWordRow(wordRow, existingSenses).priority;
  const alreadyAnswered = qRow.selected_key !== null;

  if (alreadyAnswered && !params.isRevision) {
    const session = getSessionById(params.sessionId)!;
    const question = session.questions.find((q) => q.id === params.questionId)!;
    return { session, question, wordBefore, wordAfter: wordBefore };
  }

  if (params.isRevision) {
    if (!alreadyAnswered || qRow.selected_key !== "BORDERLINE" || (qRow.revision_count ?? 0) >= 1) {
      throw new Error("Revision is only available once after a borderline score.");
    }
  }

  const isPass = !params.forfeit && params.feedback.verdict === "pass";
  const isBorderline =
    !params.forfeit && params.feedback.verdict === "borderline";
  const nextSelectedKey: AnswerKey = params.forfeit
    ? "IDK"
    : isBorderline && !params.isRevision
      ? "BORDERLINE"
      : "PRODUCTION";
  const nextRevisionCount = params.isRevision ? 1 : 0;
  const storedFeedback: ProductionFeedback = {
    ...params.feedback,
    canRevise: isBorderline && nextRevisionCount === 0,
  };
  const nowIso = new Date().toISOString();

  let testedDims: QuestionDimension[] = [];
  try {
    const parsed = JSON.parse(wordRow.question_types_tested);
    if (Array.isArray(parsed)) testedDims = parsed as QuestionDimension[];
  } catch {
    testedDims = [];
  }
  if (!testedDims.includes("active_production")) {
    testedDims.push("active_production");
  }

  let nextAttempts = wordRow.attempts;
  let nextCorrect = wordRow.correct;
  let nextIncorrect = wordRow.incorrect;
  let nextProdAttempts = wordRow.production_attempts ?? 0;
  let nextProdPassed = wordRow.production_passed ?? 0;
  let nextProdSentence = wordRow.last_production_sentence ?? null;
  let nextProdScore = wordRow.last_production_score ?? null;

  if (params.isRevision) {
    // First borderline attempt had incremented attempts, incorrect, production_attempts.
    // If revision now passes, flip that single miss into a pass cleanly!
    if (isPass) {
      nextIncorrect = Math.max(0, nextIncorrect - 1);
      nextCorrect += 1;
      nextProdPassed += 1;
      nextProdSentence = params.userResponse.trim();
      nextProdScore = storedFeedback.score;
    }
  } else {
    nextAttempts += 1;
    nextProdAttempts += 1;
    if (isPass) {
      nextCorrect += 1;
      nextProdPassed += 1;
      nextProdSentence = params.userResponse.trim();
      nextProdScore = storedFeedback.score;
    } else {
      nextIncorrect += 1;
    }
  }

  const nextLastResult: "Correct" | "Incorrect" = isPass
    ? "Correct"
    : "Incorrect";
  const nextLastDistractor = isPass
    ? wordRow.last_distractor
    : params.forfeit
      ? "Don't know"
      : isBorderline
        ? `Production borderline (${storedFeedback.score}/100)`
        : `Production misuse (${storedFeedback.score}/100)`;

  const enabledExistingSenses = existingSenses.filter((s) => s.enabled);
  const targetSenseId =
    qRow.sense_id ??
    (enabledExistingSenses.length === 1 ? enabledExistingSenses[0].id : null);

  let targetSenseNext: {
    attempts: number;
    correct: number;
    incorrect: number;
    productionAttempts: number;
    productionPassed: number;
    lastProductionSentence: string | null;
    lastProductionScore: number | null;
  } | null = null;

  const projectedEnabledSenses = enabledExistingSenses.map((s) => {
    if (targetSenseId !== null && s.id === targetSenseId) {
      let sAttempts = s.attempts;
      let sCorrect = s.correct;
      let sIncorrect = s.incorrect;
      let sProdAttempts = s.productionAttempts;
      let sProdPassed = s.productionPassed;
      let sProdSentence = s.lastProductionSentence;
      let sProdScore = s.lastProductionScore;

      if (params.isRevision) {
        if (isPass) {
          sIncorrect = Math.max(0, sIncorrect - 1);
          sCorrect += 1;
          sProdPassed += 1;
          sProdSentence = params.userResponse.trim();
          sProdScore = storedFeedback.score;
        }
      } else {
        sAttempts += 1;
        sProdAttempts += 1;
        if (isPass) {
          sCorrect += 1;
          sProdPassed += 1;
          sProdSentence = params.userResponse.trim();
          sProdScore = storedFeedback.score;
        } else {
          sIncorrect += 1;
        }
      }

      targetSenseNext = {
        attempts: sAttempts,
        correct: sCorrect,
        incorrect: sIncorrect,
        productionAttempts: sProdAttempts,
        productionPassed: sProdPassed,
        lastProductionSentence: sProdSentence,
        lastProductionScore: sProdScore,
      };

      return {
        ...s,
        attempts: sAttempts,
        correct: sCorrect,
        incorrect: sIncorrect,
        productionAttempts: sProdAttempts,
        productionPassed: sProdPassed,
        lastProductionSentence: sProdSentence,
        lastProductionScore: sProdScore,
        lastTestedAt: params.todayDate,
        lastResult: nextLastResult,
        recallMastered: sAttempts > 0 && sCorrect > 0 && nextLastResult === "Correct",
        activeMastered: sProdPassed > 0 && nextLastResult === "Correct",
      };
    }
    return s;
  });

  const { priority: nextPriority } = computePriority(
    nextAttempts,
    nextCorrect,
    nextIncorrect,
    nextLastResult,
    nextProdPassed,
    projectedEnabledSenses
  );

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE session_questions
       SET selected_key = ?, is_correct = ?, used_hint = ?,
           user_response = ?, rubric_json = ?, revision_count = ?, answered_at = ?
       WHERE id = ?`
    ).run(
      nextSelectedKey,
      isPass ? 1 : 0,
      params.usedHint ? 1 : 0,
      params.forfeit ? "" : params.userResponse.trim(),
      JSON.stringify(storedFeedback),
      nextRevisionCount,
      nowIso,
      qRow.id
    );

    if (targetSenseId !== null && targetSenseNext !== null) {
      const sn = targetSenseNext as {
        attempts: number;
        correct: number;
        incorrect: number;
        productionAttempts: number;
        productionPassed: number;
        lastProductionSentence: string | null;
        lastProductionScore: number | null;
      };
      db.prepare(
        `UPDATE word_senses
         SET attempts = ?,
             correct = ?,
             incorrect = ?,
             production_attempts = ?,
             production_passed = ?,
             last_production_sentence = ?,
             last_production_score = ?,
             last_tested_at = ?,
             last_result = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        sn.attempts,
        sn.correct,
        sn.incorrect,
        sn.productionAttempts,
        sn.productionPassed,
        sn.lastProductionSentence,
        sn.lastProductionScore,
        params.todayDate,
        nextLastResult,
        targetSenseId
      );
    }

    db.prepare(
      `UPDATE words
       SET attempts = ?,
           correct = ?,
           incorrect = ?,
           production_attempts = ?,
           production_passed = ?,
           last_production_sentence = ?,
           last_production_score = ?,
           last_tested_at = ?,
           last_result = ?,
           last_distractor = ?,
           priority = ?,
           question_types_tested = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextAttempts,
      nextCorrect,
      nextIncorrect,
      nextProdAttempts,
      nextProdPassed,
      nextProdSentence,
      nextProdScore,
      params.todayDate,
      nextLastResult,
      nextLastDistractor,
      nextPriority,
      JSON.stringify(testedDims),
      wordRow.id
    );

    const statsRow = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN selected_key IS NOT NULL THEN 1 ELSE 0 END) as answered,
                SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
         FROM session_questions
         WHERE session_id = ?`
      )
      .get(params.sessionId) as {
      total: number;
      answered: number;
      correct: number;
    };

    const allAnswered = statsRow.answered >= statsRow.total;
    if (allAnswered) {
      const allQs = db
        .prepare(
          "SELECT term, question_format, is_correct, selected_key, options_json, rubric_json FROM session_questions WHERE session_id = ? ORDER BY question_index ASC"
        )
        .all(params.sessionId) as Array<{
        term: string;
        question_format: string;
        is_correct: number;
        selected_key: string;
        options_json: string;
        rubric_json: string;
      }>;

      const masteredTerms: string[] = [];
      const missedDescriptions: string[] = [];
      for (const item of allQs) {
        if (item.is_correct === 1) {
          masteredTerms.push(
            item.question_format === "production"
              ? `${item.term} (write)`
              : item.term
          );
        } else if (item.selected_key === "IDK") {
          missedDescriptions.push(`${item.term} (Don't know)`);
        } else if (item.question_format === "production") {
          let scoreLabel = "write miss";
          try {
            const fb = JSON.parse(item.rubric_json) as ProductionFeedback;
            scoreLabel = `${fb.verdict} ${fb.score}/100`;
          } catch {
            // ignore
          }
          missedDescriptions.push(`${item.term} (${scoreLabel})`);
        } else {
          let chosenText = item.selected_key;
          try {
            const opts = JSON.parse(item.options_json) as QuizOption[];
            const found = opts.find((o) => o.key === item.selected_key);
            if (found) chosenText = found.text.slice(0, 48);
          } catch {
            // keep key
          }
          missedDescriptions.push(`${item.term} (chose "${chosenText}")`);
        }
      }

      const parts: string[] = [];
      if (masteredTerms.length > 0) {
        parts.push(`Correct: ${masteredTerms.join(", ")}`);
      }
      if (missedDescriptions.length > 0) {
        parts.push(`Missed: ${missedDescriptions.join(", ")}`);
      } else {
        parts.push("0 misses");
      }

      db.prepare(
        `UPDATE quiz_sessions
         SET correct_count = ?, status = 'completed', summary_notes = ?, completed_at = COALESCE(completed_at, ?)
         WHERE id = ?`
      ).run(
        statsRow.correct ?? 0,
        parts.join("; ") + ".",
        nowIso,
        params.sessionId
      );
    } else {
      db.prepare(
        "UPDATE quiz_sessions SET correct_count = ? WHERE id = ?"
      ).run(statsRow.correct ?? 0, params.sessionId);
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const session = getSessionById(params.sessionId)!;
  const question = session.questions.find((q) => q.id === params.questionId)!;

  return {
    session,
    question,
    wordBefore,
    wordAfter: nextPriority,
  };
}
