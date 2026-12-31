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
  type DrillFormat,
  type QuestionDimension,
  type QuestionFormat,
  type QuizSlot,
  type ScheduledQuizSlot,
  type SelectionReason,
  type VocabOverview,
  type VocabQuizNotification,
  type VocabWord,
  type WordSense,
} from "./types";

export interface SelectedWordTarget {
  word: VocabWord;
  targetSense?: WordSense;
  questionFormat: QuestionFormat;
  selectionReason: SelectionReason;
  dimension: QuestionDimension;
}

export function pickTargetSenseForWord(
  word: VocabWord,
  format: QuestionFormat,
  explicitSenseId?: number
): WordSense | undefined {
  const enabled = word.senses.filter((s) => s.enabled);
  if (enabled.length === 0) return undefined;

  if (explicitSenseId !== undefined) {
    const match = enabled.find((s) => s.id === explicitSenseId);
    if (match) return match;
  }

  if (enabled.length === 1) return enabled[0];

  if (format === "production") {
    const gradReady = enabled
      .filter((s) => s.recallMastered && !s.activeMastered)
      .sort(
        (a, b) =>
          a.productionAttempts - b.productionAttempts ||
          a.senseIndex - b.senseIndex
      );
    if (gradReady.length > 0) return gradReady[0];

    const unmastered = enabled
      .filter((s) => !s.activeMastered)
      .sort(
        (a, b) =>
          a.productionAttempts - b.productionAttempts ||
          a.senseIndex - b.senseIndex
      );
    if (unmastered.length > 0) return unmastered[0];

    return [...enabled].sort((a, b) =>
      (a.lastTestedAt ?? "").localeCompare(b.lastTestedAt ?? "")
    )[0];
  }

  const missed = enabled
    .filter((s) => s.attempts > 0 && s.lastResult === "Incorrect")
    .sort((a, b) => b.incorrect - a.incorrect || a.senseIndex - b.senseIndex);
  if (missed.length > 0) return missed[0];

  const untested = enabled
    .filter((s) => s.attempts === 0)
    .sort((a, b) => a.senseIndex - b.senseIndex);
  if (untested.length > 0) return untested[0];

  const notRecall = enabled
    .filter((s) => !s.recallMastered)
    .sort((a, b) => a.attempts - b.attempts || a.senseIndex - b.senseIndex);
  if (notRecall.length > 0) return notRecall[0];

  return [...enabled].sort((a, b) =>
    (a.lastTestedAt ?? "").localeCompare(b.lastTestedAt ?? "")
  )[0];
}

const MCQ_DIMENSIONS: QuestionDimension[] = [
  "nuanced_context",
  "analogies",
  "subtle_distractors",
];

export function getZonedDateAndHour(
  timezone = DEFAULT_TIMEZONE,
  now = new Date()
): { date: string; hour: number; minute: number; totalMinutes: number } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  const rawHour = Number(parts.find((p) => p.type === "hour")?.value ?? "12");
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");

  return {
    date: `${year}-${month}-${day}`,
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
  };
}

export function getRecommendedSlot(hour: number): ScheduledQuizSlot {
  if (hour < 18) return "morning";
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

function assignMcqDimensions(
  targets: Array<{
    word: VocabWord;
    selectionReason: SelectionReason;
    targetSense?: WordSense;
  }>
): SelectedWordTarget[] {
  const extraDimension =
    MCQ_DIMENSIONS[Math.floor(Math.random() * MCQ_DIMENSIONS.length)];
  const requiredPool: QuestionDimension[] = [
    ...MCQ_DIMENSIONS,
    extraDimension,
  ].slice(0, targets.length);

  for (let i = requiredPool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [requiredPool[i], requiredPool[j]] = [requiredPool[j], requiredPool[i]];
  }

  const remaining = [...requiredPool];
  return targets.map((t) => {
    const unseenIdx = remaining.findIndex(
      (dim) => !t.word.questionTypesTested.includes(dim)
    );
    const chosenIdx = unseenIdx >= 0 ? unseenIdx : 0;
    const [dimension] = remaining.splice(chosenIdx, 1);
    return {
      word: t.word,
      targetSense: t.targetSense ?? pickTargetSenseForWord(t.word, "mcq"),
      questionFormat: "mcq",
      selectionReason: t.selectionReason,
      dimension: dimension ?? "nuanced_context",
    };
  });
}

function hasSenseReadyForProduction(w: VocabWord): boolean {
  const enabled = w.senses.filter((s) => s.enabled);
  if (enabled.length >= 2) {
    return enabled.some((s) => s.recallMastered && !s.activeMastered);
  }
  return w.priority === "low" && w.productionPassed === 0;
}

function pickProductionCandidates(
  allWords: VocabWord[],
  excludeIds: Set<number>,
  count: number,
  todayDate: string
): Array<{
  word: VocabWord;
  selectionReason: SelectionReason;
  targetSense?: WordSense;
}> {
  const picked: Array<{
    word: VocabWord;
    selectionReason: SelectionReason;
    targetSense?: WordSense;
  }> = [];
  const used = new Set<number>(excludeIds);

  const pushFrom = (
    list: VocabWord[],
    reason: SelectionReason,
    limit: number
  ) => {
    for (const w of list) {
      if (picked.length >= limit) break;
      if (used.has(w.id)) continue;
      used.add(w.id);
      picked.push({
        word: w,
        selectionReason: reason,
        targetSense: pickTargetSenseForWord(w, "production"),
      });
    }
  };

  // Tier 1: Any word with a Recall-Mastered sense ready to graduate to Active Production!
  const recallReady = allWords
    .filter((w) => hasSenseReadyForProduction(w) && !used.has(w.id))
    .sort(
      (a, b) =>
        a.productionAttempts - b.productionAttempts ||
        daysSince(b.lastTestedAt, todayDate) - daysSince(a.lastTestedAt, todayDate)
    );
  pushFrom(recallReady, "production_graduation", count);

  // Tier 2: Recovered / Partial-sense words ready to lock in via Production
  if (picked.length < count) {
    const mediumReady = allWords
      .filter(
        (w) =>
          w.priority === "medium" &&
          (w.productionPassed === 0 ||
            w.activeMasteredSenseCount < w.enabledSenseCount) &&
          !used.has(w.id)
      )
      .sort(
        (a, b) =>
          (b.accuracy ?? 0) - (a.accuracy ?? 0) ||
          daysSince(b.lastTestedAt, todayDate) - daysSince(a.lastTestedAt, todayDate)
      );
    pushFrom(mediumReady, "production_graduation", count);
  }

  // Tier 3: Active Mastered words not tested in >= 7 days (retention check)
  if (picked.length < count) {
    const staleActive = allWords
      .filter(
        (w) =>
          w.priority === "active" &&
          daysSince(w.lastTestedAt, todayDate) >= 7 &&
          !used.has(w.id)
      )
      .sort(
        (a, b) =>
          daysSince(b.lastTestedAt, todayDate) - daysSince(a.lastTestedAt, todayDate)
      );
    pushFrom(staleActive, "production_graduation", count);
  }

  // Tier 4: Any High Priority or Active Mastered words (for 4-write drills when pool is small)
  if (picked.length < count) {
    const remainingTested = allWords
      .filter((w) => w.attempts > 0 && !used.has(w.id))
      .sort(
        (a, b) =>
          a.productionPassed - b.productionPassed ||
          daysSince(b.lastTestedAt, todayDate) - daysSince(a.lastTestedAt, todayDate)
      );
    pushFrom(remainingTested, "production_graduation", count);
  }

  // Tier 5: Broad untested discovery fallback
  if (picked.length < count) {
    const untested = allWords.filter((w) => !used.has(w.id));
    for (const w of pickSpreadSample(untested, count - picked.length)) {
      used.add(w.id);
      picked.push({
        word: w,
        selectionReason: "discovery",
        targetSense: pickTargetSenseForWord(w, "production"),
      });
    }
  }

  return picked;
}

/**
 * Adaptive 4-question selector supporting Option A ("mixed": 3 MCQ + 1 Active Production),
 * "mcq" (4 MCQ), and "write" (4 Active Production), with full multi-sense coverage.
 */
export function selectAdaptiveWords(options: {
  count?: number;
  drillFormat?: DrillFormat;
  targetWordId?: number;
  targetSenseId?: number;
  preferCachedWordIds?: Set<number>;
  todayDate?: string;
}): SelectedWordTarget[] {
  const count = options.count ?? 4;
  const drillFormat: DrillFormat = options.drillFormat ?? "mixed";
  const todayDate = options.todayDate ?? getZonedDateAndHour().date;
  const allWords = listAllWords();
  const chosenIds = new Set<number>();

  // --- Pure Writing Mode (4 WRITE) ---
  if (drillFormat === "write") {
    const writeTargets: SelectedWordTarget[] = [];
    if (options.targetWordId) {
      const target = allWords.find((w) => w.id === options.targetWordId);
      if (target) {
        chosenIds.add(target.id);
        writeTargets.push({
          word: target,
          targetSense: pickTargetSenseForWord(
            target,
            "production",
            options.targetSenseId
          ),
          questionFormat: "production",
          selectionReason: "targeted",
          dimension: "active_production",
        });
      }
    }
    const candidates = pickProductionCandidates(
      allWords,
      chosenIds,
      count - writeTargets.length,
      todayDate
    );
    for (const c of candidates) {
      writeTargets.push({
        word: c.word,
        targetSense: c.targetSense,
        questionFormat: "production",
        selectionReason: c.selectionReason,
        dimension: "active_production",
      });
    }
    return writeTargets;
  }

  // --- Mixed (3 MCQ + 1 WRITE) or Pure MCQ (4 MCQ) ---
  const productionCount = drillFormat === "mixed" ? 1 : 0;
  const mcqCount = Math.max(0, count - productionCount);
  const mcqSelected: Array<{
    word: VocabWord;
    selectionReason: SelectionReason;
    targetSense?: WordSense;
  }> = [];
  let targetedProductionWord: VocabWord | null = null;
  let targetedProductionSense: WordSense | undefined = undefined;

  const addMcq = (
    word: VocabWord,
    reason: SelectionReason,
    explicitSenseId?: number
  ) => {
    if (chosenIds.has(word.id)) return false;
    chosenIds.add(word.id);
    mcqSelected.push({
      word,
      selectionReason: reason,
      targetSense: pickTargetSenseForWord(word, "mcq", explicitSenseId),
    });
    return true;
  };

  if (options.targetWordId) {
    const target = allWords.find((w) => w.id === options.targetWordId);
    if (target) {
      const explicitSense =
        options.targetSenseId !== undefined
          ? target.senses.find(
              (s) => s.id === options.targetSenseId && s.enabled
            )
          : undefined;
      const sendToProduction =
        drillFormat === "mixed" &&
        (explicitSense
          ? explicitSense.recallMastered
          : target.priority === "low" || target.priority === "active");

      if (sendToProduction) {
        targetedProductionWord = target;
        targetedProductionSense = pickTargetSenseForWord(
          target,
          "production",
          options.targetSenseId
        );
        chosenIds.add(target.id);
      } else {
        addMcq(target, "targeted", options.targetSenseId);
      }
    }
  }

  // Reserve Q4 Production word FIRST (in mixed mode) so it isn't consumed by MCQ
  let productionTargets: SelectedWordTarget[] = [];
  if (productionCount > 0) {
    if (targetedProductionWord) {
      productionTargets = [
        {
          word: targetedProductionWord,
          targetSense: targetedProductionSense,
          questionFormat: "production",
          selectionReason: "targeted",
          dimension: "active_production",
        },
      ];
    } else {
      const prodPicks = pickProductionCandidates(
        allWords,
        chosenIds,
        productionCount,
        todayDate
      );
      for (const p of prodPicks) {
        chosenIds.add(p.word.id);
      }
      productionTargets = prodPicks.map((p) => ({
        word: p.word,
        targetSense: p.targetSense,
        questionFormat: "production",
        selectionReason: p.selectionReason,
        dimension: "active_production",
      }));
    }
  }

  // 1. Spaced Error-Bias MCQ slots (up to 2)
  const errorSlotsTarget = Math.min(2, mcqCount - mcqSelected.length);

  const highPriority = allWords
    .filter((w) => w.priority === "high" && !chosenIds.has(w.id))
    .sort((a, b) => {
      if (b.incorrect !== a.incorrect) return b.incorrect - a.incorrect;
      return (
        daysSince(b.lastTestedAt, todayDate) -
        daysSince(a.lastTestedAt, todayDate)
      );
    });

  for (const w of highPriority) {
    if (
      mcqSelected.filter((s) => s.selectionReason === "error_bias").length >=
      errorSlotsTarget
    ) {
      break;
    }
    addMcq(w, "error_bias");
  }

  // 1b. Multi-Sense Coverage lane (up to 1 slot): polysemous words with remaining untested/unmastered sibling senses
  if (mcqSelected.length < mcqCount) {
    const partialPolysemous = allWords
      .filter(
        (w) =>
          !chosenIds.has(w.id) &&
          w.enabledSenseCount >= 2 &&
          w.attempts > 0 &&
          w.recallMasteredSenseCount < w.enabledSenseCount
      )
      .sort(
        (a, b) =>
          daysSince(b.lastTestedAt, todayDate) -
          daysSince(a.lastTestedAt, todayDate)
      );
    if (partialPolysemous.length > 0) {
      addMcq(partialPolysemous[0], "sense_coverage");
    }
  }

  const mediumPriority = allWords
    .filter((w) => w.priority === "medium" && !chosenIds.has(w.id))
    .sort((a, b) => {
      const accA = a.accuracy ?? 1;
      const accB = b.accuracy ?? 1;
      if (accA !== accB) return accA - accB;
      return (
        daysSince(b.lastTestedAt, todayDate) -
        daysSince(a.lastTestedAt, todayDate)
      );
    });

  for (const w of mediumPriority) {
    if (
      mcqSelected.filter(
        (s) =>
          s.selectionReason === "error_bias" ||
          s.selectionReason === "sense_coverage"
      ).length >= errorSlotsTarget
    ) {
      break;
    }
    addMcq(
      w,
      w.enabledSenseCount >= 2 &&
        w.recallMasteredSenseCount < w.enabledSenseCount
        ? "sense_coverage"
        : "error_bias"
    );
  }

  // 2. Discovery & Stale Retention MCQ slots
  const remainingMcqNeeded = mcqCount - mcqSelected.length;
  if (remainingMcqNeeded > 0) {
    const untestedAndStale = allWords.filter(
      (w) =>
        !chosenIds.has(w.id) &&
        (w.priority === "untested" || daysSince(w.lastTestedAt, todayDate) >= 7)
    );

    let discoveryPool = untestedAndStale;
    if (options.preferCachedWordIds && options.preferCachedWordIds.size > 0) {
      const cachedDiscovery = untestedAndStale.filter((w) =>
        options.preferCachedWordIds!.has(w.id)
      );
      if (cachedDiscovery.length >= remainingMcqNeeded) {
        discoveryPool = cachedDiscovery;
      }
    }

    for (const w of pickSpreadSample(discoveryPool, remainingMcqNeeded)) {
      addMcq(w, "discovery");
    }
  }

  // 3. Fallback if lexicon is tiny
  if (mcqSelected.length < mcqCount) {
    const leftovers = allWords.filter((w) => !chosenIds.has(w.id));
    for (const w of pickSpreadSample(leftovers, mcqCount - mcqSelected.length)) {
      addMcq(w, "discovery");
    }
  }

  // Order: Q1–Q3 MCQ (covering all 3 recall dimensions), then Q4 Active Production Capstone!
  return [...assignMcqDimensions(mcqSelected), ...productionTargets];
}

function computeStreakDays(completedDates: string[], todayDate: string): number {
  const uniqueDates = new Set(completedDates);
  let streak = 0;
  const cursor = new Date(`${todayDate}T12:00:00Z`);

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
  const { date: todayDate, hour, totalMinutes } = getZonedDateAndHour(timezone);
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
  const recentlyAddedWords = words
    .filter((w) => w.source === "manual")
    .sort((a, b) => b.id - a.id)
    .slice(0, 12);
  const mediumPriorityCount = words.filter((w) => w.priority === "medium").length;
  const recallMasteredCount = words.filter((w) => w.priority === "low").length;
  const activeMasteredCount = words.filter((w) => w.priority === "active").length;
  const productionReadyCount = words.filter(
    (w) =>
      hasSenseReadyForProduction(w) ||
      (w.priority === "medium" &&
        (w.productionPassed === 0 ||
          w.activeMasteredSenseCount < w.enabledSenseCount))
  ).length;
  const polysemousWordsCount = words.filter(
    (w) => w.enabledSenseCount >= 2
  ).length;
  const totalSensesCount = words.reduce(
    (acc, w) => acc + w.enabledSenseCount,
    0
  );
  const sensesMasteredCount = words.reduce(
    (acc, w) => acc + w.activeMasteredSenseCount,
    0
  );
  const unscannedWordsCount = words.filter((w) => !w.sensesScanned).length;
  const ambiguousPhrases = words
    .filter((w) => w.meaningClarity !== "clear")
    .sort((a, b) => {
      if (a.meaningClarity !== b.meaningClarity) {
        return a.meaningClarity === "inscrutable" ? -1 : 1;
      }
      return b.id - a.id;
    });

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

    const scheduledMinutes = item.scheduledHour * 60;
    const isOverdue = totalMinutes >= scheduledMinutes + 120;
    const isDue = hour >= item.startHour;
    return {
      slot: item.slot,
      label: item.label,
      scheduledTime: item.scheduledTime,
      status: isOverdue ? "overdue" : isDue ? "due" : "upcoming",
      sessionId: null,
      score: null,
      correctCount: null,
      totalQuestions: null,
    };
  });

  // Active dashboard notifications for TODAY only:
  // - Trigger 5 minutes prior to each scheduled slot (07:55, 12:55, 18:55)
  // - Persist until the corresponding quiz for today is completed
  // - Automatically stop once the day rolls over at midnight (00:00)
  const activeNotifications: VocabQuizNotification[] = [];
  for (const item of SLOT_SCHEDULE) {
    const match = todaySessions.find((s) => s.slot === item.slot);
    if (match?.status === "completed") continue;

    const scheduledMinutes = item.scheduledHour * 60;
    const minutesUntilStart = scheduledMinutes - totalMinutes;
    if (minutesUntilStart > 5) continue;

    const notifStatus: VocabQuizNotification["status"] =
      match?.status === "in_progress"
        ? "in_progress"
        : totalMinutes >= scheduledMinutes + 120
          ? "overdue"
          : minutesUntilStart > 0
            ? "starting_soon"
            : "due";

    activeNotifications.push({
      slot: item.slot,
      label: item.label,
      scheduledTime: item.scheduledTime,
      status: notifStatus,
      minutesUntilStart,
      sessionId: match?.id ?? null,
    });
  }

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
    activeNotifications,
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
      recallMasteredCount,
      activeMasteredCount,
      masteredCount: recallMasteredCount + activeMasteredCount,
      productionReadyCount,
      cachedQuestionsCount: cacheRow.cnt,
      polysemousWordsCount,
      totalSensesCount,
      sensesMasteredCount,
      unscannedWordsCount,
      ambiguousPhrasesCount: ambiguousPhrases.length,
    },
    highPriorityWords,
    recentlyAddedWords,
    ambiguousPhrases,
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
