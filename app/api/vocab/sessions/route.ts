import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_TIMEZONE,
  getSessionById,
  getSetting,
  getVocabDb,
  listRecentSessions,
  recordQuizSession,
} from "@/lib/vocab/db";
import {
  generateQuestionsForTargets,
  getUnusedCachedWordIds,
} from "@/lib/vocab/generator";
import {
  getRecommendedSlot,
  getZonedDateAndHour,
  selectAdaptiveWords,
} from "@/lib/vocab/selector";
import type { QuizSlot } from "@/lib/vocab/types";

const SLOT_LABELS: Record<QuizSlot, string> = {
  morning: "Morning Quiz",
  afternoon: "Afternoon Quiz",
  evening: "Evening Quiz",
  bonus: "Bonus Drill",
};

export async function GET(request: NextRequest) {
  const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "40");
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(limitParam, 1), 100)
    : 40;
  try {
    const sessions = listRecentSessions(limit);
    return NextResponse.json(
      { sessions },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load sessions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      slot?: QuizSlot;
      targetWordId?: number;
      preferMode?: "hybrid" | "gemini" | "cache";
      resumeExisting?: boolean;
    };

    const timezone = getSetting("timezone") || DEFAULT_TIMEZONE;
    const { date: todayDate, hour } = getZonedDateAndHour(timezone);
    const slot: QuizSlot =
      body.slot === "morning" ||
      body.slot === "afternoon" ||
      body.slot === "evening" ||
      body.slot === "bonus"
        ? body.slot
        : getRecommendedSlot(hour);

    const db = getVocabDb();

    // If an in-progress session already exists for this slot today and no targeted word was requested, resume it
    if (body.resumeExisting !== false && !body.targetWordId && slot !== "bonus") {
      const existing = db
        .prepare(
          `SELECT id FROM quiz_sessions
           WHERE session_date = ? AND slot = ? AND status = 'in_progress'
           ORDER BY id DESC LIMIT 1`
        )
        .get(todayDate, slot) as { id: number } | undefined;

      if (existing) {
        const session = getSessionById(existing.id);
        if (session) {
          return NextResponse.json({ session, resumed: true });
        }
      }
    }

    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
    const preferCachedWordIds =
      !hasGemini || body.preferMode === "cache"
        ? getUnusedCachedWordIds(7)
        : undefined;

    const targets = selectAdaptiveWords({
      count: 4,
      targetWordId: body.targetWordId,
      preferCachedWordIds,
      todayDate,
    });

    const { questions, generationSource } = await generateQuestionsForTargets(
      targets,
      { preferMode: body.preferMode ?? "hybrid" }
    );

    if (questions.length === 0) {
      return NextResponse.json(
        { error: "Unable to generate quiz questions." },
        { status: 500 }
      );
    }

    const slotCountRow = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM quiz_sessions WHERE session_date = ? AND slot = ?"
      )
      .get(todayDate, slot) as { cnt: number };

    const seq = slotCountRow.cnt + 1;
    const baseLabel = SLOT_LABELS[slot];
    const label = body.targetWordId
      ? `Targeted Drill (${targets[0]?.word.term ?? "Custom"})`
      : seq > 1
        ? `${baseLabel} #${seq}`
        : `${baseLabel} #1`;

    const session = recordQuizSession({
      sessionDate: todayDate,
      slot,
      label,
      generationSource,
      questions,
    });

    return NextResponse.json({ session, resumed: false }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create quiz session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
