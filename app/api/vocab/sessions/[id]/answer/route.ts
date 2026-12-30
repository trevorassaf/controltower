import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_TIMEZONE,
  getSetting,
  submitQuestionAnswer,
} from "@/lib/vocab/db";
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

    const timezone = getSetting("timezone") || DEFAULT_TIMEZONE;
    const { date: todayDate } = getZonedDateAndHour(timezone);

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
