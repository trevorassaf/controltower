import {
  DEFAULT_DRIVE_DOC_ID,
  DEFAULT_SHEET_ID,
  DEFAULT_TIMEZONE,
  getEncryptedSetting,
  getSetting,
  getVocabDb,
  listAllWords,
} from "./db";
import {
  SLOT_SCHEDULE,
  type CadenceSlotStatus,
  type QuestionDimension,
  type QuizSlot,
  type SelectionReason,
  type VocabOverview,
  type VocabWord,
} from "./types";

export interface SelectedWordTarget {
  word: VocabWord;
  selectionReason: SelectionReason;
  dimension: QuestionDimension;
}

const ALL_DIMENSIONS: QuestionDimension[] = [
  "nuanced_context",
  "analogies",
  "subtle_distractors",
];

export function getZonedDateAndHour(
  timezone = DEFAULT_TIMEZONE,
  now = new Date()
): { date: string; hour: number } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  const rawHour = Number(parts.find((p) => p.type === "hour")?.value ?? "12");
  const hour = rawHour === 24 ? 0 : rawHour;

  return {
    date: `${year}-${month}-${day}`,
    hour,
  };
}

export function getRecommendedSlot(
  hour: number
): Exclude<QuizSlot, "bonus"> {
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

function daysSince(dateStr: string | null, todayDate: string): number {
  if (!dateStr) return 9999;
  const a = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${todayDate}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 9999;
  return Math.max(0, Math.floor((b - a) / 86_400_000));
}

function pickSpreadSample<T>(pool: T[], count: number): T[] {
  if (pool.length <= count) return [...pool];
  // Stratified random sample across early, middle, and late backlog so we
  // honor the Anti-Repetition & broad backlog coverage rule.
  const chosen: T[] = [];
  const bucketSize = pool.length / count;
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * bucketSize);
    const end = Math.max(start + 1, Math.floor((i + 1) * bucketSize));
    const idx = start + Math.floor(Math.random() * (end - start));
    chosen.push(pool[idx]);
  }
  return chosen;
}

function assignDimensions(
  targets: Array<{ word: VocabWord; selectionReason: SelectionReason }>
): SelectedWordTarget[] {
  // Always ensure all 3 analytical dimensions appear across a 4-question quiz,
  // rotating the 4th dimension and preferring dimensions a word has NOT seen yet.
  const extraDimension =
    ALL_DIMENSIONS[Math.floor(Math.random() * ALL_DIMENSIONS.length)];
  const requiredPool: QuestionDimension[] = [
    ...ALL_DIMENSIONS,
    extraDimension,
  ].slice(0, targets.length);

  // Shuffle requiredPool
  for (let i = requiredPool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [requiredPool[i], requiredPool[j]] = [requiredPool[j], requiredPool[i]];
  }

  const remaining = [...requiredPool];
  return targets.map((t) => {
    // Prefer an available dimension that this word hasn't been tested on yet
    const unseenIdx = remaining.findIndex(
      (dim) => !t.word.questionTypesTested.includes(dim)
    );
    const chosenIdx = unseenIdx >= 0 ? unseenIdx : 0;
    const [dimension] = remaining.splice(chosenIdx, 1);
    return {
      word: t.word,
      selectionReason: t.selectionReason,
      dimension: dimension ?? "nuanced_context",
    };
  });
}

/**
 * Adaptive 4-question selector implementing [Mind] Vocabulary Training Log:
 * - 2 questions: Spaced Error Bias (High priority active misses first, then Medium recovered)
 * - 2 questions: Broad Discovery / Stale Retention (Untested across entire backlog or >= 7d stale)
 * - Optional targetWordId: guarantees that specific word is included (for "Drill This Word")
 * - When Gemini is NOT configured, prefers words with cached curated questions for high quality
 *   while still honoring error bias first.
 */
export function selectAdaptiveWords(options: {
  count?: number;
  targetWordId?: number;
  preferCachedWordIds?: Set<number>;
  todayDate?: string;
}): SelectedWordTarget[] {
  const count = options.count ?? 4;
  const todayDate = options.todayDate ?? getZonedDateAndHour().date;
  const allWords = listAllWords();
  const selected: Array<{ word: VocabWord; selectionReason: SelectionReason }> = [];
  const chosenIds = new Set<number>();

  const addWord = (word: VocabWord, reason: SelectionReason) => {
    if (chosenIds.has(word.id)) return false;
    chosenIds.add(word.id);
    selected.push({ word, selectionReason: reason });
    return true;
  };

  // 0. If user explicitly clicked "Drill This Word", include it first
  if (options.targetWordId) {
    const target = allWords.find((w) => w.id === options.targetWordId);
    if (target) {
      addWord(target, "targeted");
    }
  }

  // 1. Spaced Error Bias slots (target: 2 of 4)
  const errorSlotsTarget = Math.min(2, count - selected.length);

  const highPriority = allWords
    .filter((w) => w.priority === "high" && !chosenIds.has(w.id))
    .sort((a, b) => {
      if (b.incorrect !== a.incorrect) return b.incorrect - a.incorrect;
      return daysSince(b.lastTestedAt, todayDate) - daysSince(a.lastTestedAt, todayDate);
    });

  for (const w of highPriority) {
    if (selected.filter((s) => s.selectionReason === "error_bias").length >= errorSlotsTarget) {
      break;
    }
    addWord(w, "error_bias");
  }

  const mediumPriority = allWords
    .filter((w) => w.priority === "medium" && !chosenIds.has(w.id))
    .sort((a, b) => {
      const accA = a.accuracy ?? 1;
      const accB = b.accuracy ?? 1;
      if (accA !== accB) return accA - accB;
      return daysSince(b.lastTestedAt, todayDate) - daysSince(a.lastTestedAt, todayDate);
    });

  for (const w of mediumPriority) {
    if (selected.filter((s) => s.selectionReason === "error_bias").length >= errorSlotsTarget) {
      break;
    }
    addWord(w, "error_bias");
  }

  // 2. Discovery & Stale Retention slots (remaining slots, typically 2 of 4)
  const remainingNeeded = count - selected.length;
  if (remainingNeeded > 0) {
    const untestedAndStale = allWords.filter(
      (w) =>
        !chosenIds.has(w.id) &&
        (w.priority === "untested" || daysSince(w.lastTestedAt, todayDate) >= 7)
    );

    let discoveryPool = untestedAndStale;
    // If Gemini is offline/unconfigured, bias discovery toward words with unused cached questions
    if (options.preferCachedWordIds && options.preferCachedWordIds.size > 0) {
      const cachedDiscovery = untestedAndStale.filter((w) =>
        options.preferCachedWordIds!.has(w.id)
      );
      if (cachedDiscovery.length >= remainingNeeded) {
        discoveryPool = cachedDiscovery;
      }
    }

    const picked = pickSpreadSample(discoveryPool, remainingNeeded);
    for (const w of picked) {
      addWord(w, "discovery");
    }
  }

  // 3. Fallback if total lexicon is tiny
  if (selected.length < count) {
    const leftovers = allWords.filter((w) => !chosenIds.has(w.id));
    for (const w of pickSpreadSample(leftovers, count - selected.length)) {
      addWord(w, "discovery");
    }
  }

  return assignDimensions(selected);
}

function computeStreakDays(completedDates: string[], todayDate: string): number {
  const uniqueDates = new Set(completedDates);
  let streak = 0;
  const cursor = new Date(`${todayDate}T12:00:00Z`);

  // Allow streak to start from today OR yesterday (if today's first quiz isn't done yet)
  const todayStr = cursor.toISOString().slice(0, 10);
  if (!uniqueDates.has(todayStr)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  while (true) {
    const d = cursor.toISOString().slice(0, 10);
    if (!uniqueDates.has(d)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return streak;
}

export function buildVocabOverview(): VocabOverview {
  const db = getVocabDb();
  const timezone = getSetting("timezone") || DEFAULT_TIMEZONE;
  const { date: todayDate, hour } = getZonedDateAndHour(timezone);
  const recommendedSlot = getRecommendedSlot(hour);

  const words = listAllWords();
  const vocabWordsCount = words.filter((w) => w.kind === "word").length;
  const idiomsCount = words.filter((w) => w.kind === "idiom").length;
  const testedWords = words.filter((w) => w.attempts > 0);
  const totalAttempts = words.reduce((acc, w) => acc + w.attempts, 0);
  const totalCorrect = words.reduce((acc, w) => acc + w.correct, 0);
  const totalIncorrect = words.reduce((acc, w) => acc + w.incorrect, 0);
  const highPriorityWords = words
    .filter((w) => w.priority === "high")
    .sort((a, b) => b.incorrect - a.incorrect);
  const mediumPriorityCount = words.filter((w) => w.priority === "medium").length;
  const masteredCount = words.filter((w) => w.priority === "low").length;

  const cacheRow = db
    .prepare("SELECT COUNT(*) as cnt FROM question_cache")
    .get() as { cnt: number };

  const todaySessions = db
    .prepare(
      `SELECT id, slot, status, correct_count, total_questions
       FROM quiz_sessions
       WHERE session_date = ?
       ORDER BY id DESC`
    )
    .all(todayDate) as Array<{
    id: number;
    slot: QuizSlot;
    status: "in_progress" | "completed";
    correct_count: number;
    total_questions: number;
  }>;

  const cadence: CadenceSlotStatus[] = SLOT_SCHEDULE.map((item) => {
    const match = todaySessions.find((s) => s.slot === item.slot);
    if (match) {
      return {
        slot: item.slot,
        label: item.label,
        scheduledTime: item.scheduledTime,
        status: match.status === "completed" ? "completed" : "in_progress",
        sessionId: match.id,
        score:
          match.status === "completed"
            ? `${match.correct_count}/${match.total_questions}`
            : null,
        correctCount: match.correct_count,
        totalQuestions: match.total_questions,
      };
    }

    const isDue = hour >= item.startHour;
    return {
      slot: item.slot,
      label: item.label,
      scheduledTime: item.scheduledTime,
      status: isDue ? "due" : "upcoming",
      sessionId: null,
      score: null,
      correctCount: null,
      totalQuestions: null,
    };
  });

  const bonusSessionsToday = todaySessions.filter(
    (s) => s.slot === "bonus" && s.status === "completed"
  ).length;

  const activeSessionRow = db
    .prepare(
      "SELECT id FROM quiz_sessions WHERE status = 'in_progress' ORDER BY id DESC LIMIT 1"
    )
    .get() as { id: number } | undefined;

  const completedDateRows = db
    .prepare(
      "SELECT DISTINCT session_date FROM quiz_sessions WHERE status = 'completed' ORDER BY session_date DESC"
    )
    .all() as Array<{ session_date: string }>;

  const driveTokens = getEncryptedSetting<{
    accessToken?: string;
    refreshToken?: string;
    email?: string;
  }>("google_drive_tokens");

  return {
    todayDate,
    timezone,
    recommendedSlot,
    cadence,
    bonusSessionsToday,
    streakDays: computeStreakDays(
      completedDateRows.map((r) => r.session_date),
      todayDate
    ),
    stats: {
      totalWords: words.length,
      vocabWordsCount,
      idiomsCount,
      testedWords: testedWords.length,
      untestedWords: words.length - testedWords.length,
      totalAttempts,
      totalCorrect,
      totalIncorrect,
      overallAccuracy:
        totalAttempts > 0
          ? Math.round((totalCorrect / totalAttempts) * 1000) / 10
          : 0,
      highPriorityCount: highPriorityWords.length,
      mediumPriorityCount,
      masteredCount,
      cachedQuestionsCount: cacheRow.cnt,
    },
    highPriorityWords,
    activeSessionId: activeSessionRow?.id ?? null,
    engine: {
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash",
      driveConnected: Boolean(
        driveTokens?.refreshToken || driveTokens?.accessToken
      ),
      driveAccountEmail: driveTokens?.email ?? null,
      lastDrivePullAt: getSetting("last_drive_pull_at"),
      lastSheetPushAt: getSetting("last_sheet_push_at"),
      driveDocId: DEFAULT_DRIVE_DOC_ID,
      sheetId: DEFAULT_SHEET_ID,
    },
  };
}
