import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_TIMEZONE,
  getRawSessionQuestion,
  getSetting,
  listWordSenses,
  submitProductionAnswer,
  submitQuestionAnswer,
} from "@/lib/vocab/db";
import { gradeProductionSentence } from "@/lib/vocab/grader";
import { buildVocabOverview, getZonedDateAndHour } from "@/lib/vocab/selector";
import type { AnswerKey } from "@/lib/vocab/types";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const sessionId = Number(id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as {
      questionId?: number;
      selectedKey?: AnswerKey;
      userResponse?: string;
      forfeit?: boolean;
      isRevision?: boolean;
      usedHint?: boolean;
    };

    if (
      typeof body.questionId !== "number" ||
      !Number.isInteger(body.questionId)
    ) {
      return NextResponse.json(
        { error: "questionId is required" },
        { status: 400 }
      );
    }

    const rawQuestion = getRawSessionQuestion(sessionId, body.questionId);
    if (!rawQuestion) {
      return NextResponse.json(
        { error: "Question not found in session" },
        { status: 404 }
      );
    }

    const timezone = getSetting("timezone") || DEFAULT_TIMEZONE;
    const { date: todayDate } = getZonedDateAndHour(timezone);

    // --- Active Production (Free-Response Sentence Grading) ---
    if (rawQuestion.questionFormat === "production") {
      const forfeit = Boolean(body.forfeit || body.selectedKey === "IDK");
      const userResponse = (body.userResponse ?? "").trim();
      const isRevision = Boolean(body.isRevision);

      if (!forfeit && userResponse.length < 3) {
        return NextResponse.json(
          { error: "Please write a sentence before submitting, or click Don't know." },
          { status: 400 }
        );
      }

      const allWordSenses = listWordSenses(rawQuestion.wordId).filter(
        (s) => s.enabled
      );
      const targetSense =
        rawQuestion.senseId != null
          ? allWordSenses.find((s) => s.id === rawQuestion.senseId) ?? null
          : allWordSenses.length === 1
            ? allWordSenses[0]
            : null;
      const siblingSenses =
        targetSense && allWordSenses.length >= 2
          ? allWordSenses.filter((s) => s.id !== targetSense.id)
          : [];

      const feedback = await gradeProductionSentence({
        term: rawQuestion.term,
        kind: rawQuestion.kind,
        prompt: rawQuestion.prompt,
        userResponse,
        usageNote: rawQuestion.usageNote,
        forfeit,
        isRevision,
        targetSense,
        siblingSenses,
      });

      const result = submitProductionAnswer({
        sessionId,
        questionId: body.questionId,
        userResponse,
        feedback,
        forfeit,
        usedHint: Boolean(body.usedHint),
        isRevision,
        todayDate,
      });

      const overview = buildVocabOverview();

      return NextResponse.json({
        session: result.session,
        question: result.question,
        wordBefore: result.wordBefore,
        wordAfter: result.wordAfter,
        overview,
      });
    }

    // --- Multiple Choice Recall ---
    if (
      body.selectedKey !== "A" &&
      body.selectedKey !== "B" &&
      body.selectedKey !== "C" &&
      body.selectedKey !== "D" &&
      body.selectedKey !== "IDK"
    ) {
      return NextResponse.json(
        { error: "selectedKey must be A, B, C, D, or IDK" },
        { status: 400 }
      );
    }

    const result = submitQuestionAnswer({
      sessionId,
      questionId: body.questionId,
      selectedKey: body.selectedKey,
      usedHint: Boolean(body.usedHint),
      todayDate,
    });

    const overview = buildVocabOverview();

    return NextResponse.json({
      session: result.session,
      question: result.question,
      wordBefore: result.wordBefore,
      wordAfter: result.wordAfter,
      overview,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to submit answer";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
