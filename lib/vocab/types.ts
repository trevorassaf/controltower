export type VocabKind = "word" | "idiom";

export type WordPriority = "high" | "medium" | "low" | "active" | "untested";

export type ScheduledQuizSlot = "morning" | "evening";

export type QuizSlot = ScheduledQuizSlot | "afternoon" | "bonus";

export type DrillFormat = "mixed" | "mcq" | "write";

export type QuestionFormat = "mcq" | "production";

export type QuestionDimension =
  | "nuanced_context"
  | "analogies"
  | "subtle_distractors"
  | "active_production";

export type SelectionReason =
  | "error_bias"
  | "sense_coverage"
  | "discovery"
  | "production_graduation"
  | "targeted";

export type SenseRegister =
  | "primary"
  | "secondary"
  | "literary"
  | "contrasting";

export type MeaningClarity = "clear" | "ambiguous" | "inscrutable";

export interface WordSense {
  id: number;
  wordId: number;
  senseIndex: number;
  partOfSpeech: string;
  label: string;
  definition: string;
  registerTag: SenseRegister;
  enabled: boolean;
  attempts: number;
  correct: number;
  incorrect: number;
  productionAttempts: number;
  productionPassed: number;
  lastProductionSentence: string | null;
  lastProductionScore: number | null;
  lastTestedAt: string | null;
  lastResult: "Correct" | "Incorrect" | null;
  recallMastered: boolean;
  activeMastered: boolean;
}

export interface SessionSenseSummary {
  id: number;
  senseIndex: number;
  partOfSpeech: string;
  label: string;
  definition: string;
  registerTag: SenseRegister;
  recallMastered: boolean;
  activeMastered: boolean;
  isTarget: boolean;
}

export type OptionKey = "A" | "B" | "C" | "D";

export type AnswerKey = OptionKey | "IDK" | "PRODUCTION" | "BORDERLINE";

export interface QuizOption {
  key: OptionKey;
  text: string;
  isCorrect: boolean;
  explanation: string;
}

export interface ClientQuizOption {
  key: OptionKey;
  text: string;
  isCorrect?: boolean;
  explanation?: string;
}

export interface VocabDefinitionEntry {
  term: string;
  partOfSpeech?: string;
  definition: string;
}

export type ProductionVerdict = "pass" | "borderline" | "miss";

export interface ProductionRubricAxis {
  name: string;
  score: number;
  max: number;
  note: string;
}

export interface ProductionFeedback {
  verdict: ProductionVerdict;
  score: number;
  axes: ProductionRubricAxis[];
  feedback: string;
  polishedRewrite: string;
  collocations: string[];
  canRevise: boolean;
  usedWrongSense?: boolean;
  detectedSenseNote?: string;
}

export interface VocabWord {
  id: number;
  term: string;
  normalizedTerm: string;
  kind: VocabKind;
  source: "drive" | "manual";
  notes: string;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracy: number | null;
  productionAttempts: number;
  productionPassed: number;
  lastProductionSentence: string | null;
  lastProductionScore: number | null;
  lastTestedAt: string | null;
  lastResult: "Correct" | "Incorrect" | null;
  lastDistractor: string | null;
  priority: WordPriority;
  priorityLabel: string;
  questionTypesTested: QuestionDimension[];
  senses: WordSense[];
  enabledSenseCount: number;
  recallMasteredSenseCount: number;
  activeMasteredSenseCount: number;
  sensesScanned: boolean;
  meaningClarity: MeaningClarity;
  clarityReason: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionQuestionView {
  id: number;
  questionIndex: number;
  wordId: number;
  term: string;
  kind: VocabKind;
  questionFormat: QuestionFormat;
  selectionReason: SelectionReason;
  dimension: QuestionDimension;
  senseId: number | null;
  senseIndex: number | null;
  senseTotal: number | null;
  sensePartOfSpeech: string | null;
  senseLabel?: string;
  senseDefinition?: string;
  allSenses?: SessionSenseSummary[];
  prompt: string;
  hint: string;
  options: ClientQuizOption[];
  answered: boolean;
  selectedKey: AnswerKey | null;
  correctKey?: OptionKey;
  isCorrect: boolean | null;
  usedHint: boolean;
  userResponse: string | null;
  revisionCount: number;
  productionFeedback?: ProductionFeedback;
  usageNote?: string;
  definitions?: VocabDefinitionEntry[];
  answeredAt: string | null;
}

export interface QuizSessionView {
  id: number;
  sessionDate: string;
  slot: QuizSlot;
  drillFormat: DrillFormat;
  label: string;
  status: "in_progress" | "completed";
  totalQuestions: number;
  correctCount: number;
  generationSource: "gemini" | "cache" | "hybrid" | "imported";
  summaryNotes: string;
  createdAt: string;
  completedAt: string | null;
  questions: SessionQuestionView[];
}

export interface CadenceSlotStatus {
  slot: ScheduledQuizSlot;
  label: string;
  scheduledTime: string;
  status: "completed" | "in_progress" | "overdue" | "due" | "upcoming";
  sessionId: number | null;
  score: string | null;
  correctCount: number | null;
  totalQuestions: number | null;
}

export interface VocabQuizNotification {
  slot: ScheduledQuizSlot;
  label: string;
  scheduledTime: string;
  status: "starting_soon" | "due" | "overdue" | "in_progress";
  minutesUntilStart: number;
  sessionId: number | null;
}

export interface VocabOverview {
  todayDate: string;
  timezone: string;
  recommendedSlot: ScheduledQuizSlot;
  cadence: CadenceSlotStatus[];
  activeNotifications: VocabQuizNotification[];
  bonusSessionsToday: number;
  streakDays: number;
  stats: {
    totalWords: number;
    vocabWordsCount: number;
    idiomsCount: number;
    testedWords: number;
    untestedWords: number;
    totalAttempts: number;
    totalCorrect: number;
    totalIncorrect: number;
    overallAccuracy: number;
    highPriorityCount: number;
    mediumPriorityCount: number;
    recallMasteredCount: number;
    activeMasteredCount: number;
    masteredCount: number;
    productionReadyCount: number;
    cachedQuestionsCount: number;
    polysemousWordsCount: number;
    totalSensesCount: number;
    sensesMasteredCount: number;
    unscannedWordsCount: number;
    ambiguousPhrasesCount: number;
  };
  highPriorityWords: VocabWord[];
  recentlyAddedWords: VocabWord[];
  ambiguousPhrases: VocabWord[];
  activeSessionId: number | null;
  engine: {
    geminiConfigured: boolean;
    geminiModel: string;
    driveConnected: boolean;
    driveAccountEmail: string | null;
    lastDrivePullAt: string | null;
    lastSheetPushAt: string | null;
    driveDocId: string;
    sheetId: string;
  };
}

export const DIMENSION_LABELS: Record<QuestionDimension, string> = {
  nuanced_context: "Nuanced Context",
  analogies: "Analogies",
  subtle_distractors: "Subtle Distractor Distinctions",
  active_production: "Active Production",
};

export const SLOT_SCHEDULE: Array<{
  slot: ScheduledQuizSlot;
  label: string;
  scheduledTime: string;
  startHour: number;
  scheduledHour: number;
}> = [
  { slot: "morning", label: "Morning Drill", scheduledTime: "08:00", startHour: 0, scheduledHour: 8 },
  { slot: "evening", label: "Evening Drill", scheduledTime: "19:00", startHour: 18, scheduledHour: 19 },
];
