import { NextRequest, NextResponse } from "next/server";
import { deleteWordSense, getWordById, updateWordSense } from "@/lib/vocab/db";
import { buildVocabOverview } from "@/lib/vocab/selector";
import type { SenseRegister } from "@/lib/vocab/types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; senseId: string }> }
) {
  const { id, senseId } = await context.params;
  const wordId = Number(id);
  const parsedSenseId = Number(senseId);
  if (
    !Number.isInteger(wordId) ||
    wordId <= 0 ||
    !Number.isInteger(parsedSenseId) ||
    parsedSenseId <= 0
  ) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as {
      partOfSpeech?: string;
      label?: string;
      definition?: string;
      registerTag?: SenseRegister;
      enabled?: boolean;
    };

    const updated = updateWordSense(parsedSenseId, body);
    if (!updated) {
      return NextResponse.json({ error: "Sense not found" }, { status: 404 });
    }
    const word = getWordById(wordId);
    const overview = buildVocabOverview();
    return NextResponse.json({ sense: updated, word, overview });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update sense";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string; senseId: string }> }
) {
  const { id, senseId } = await context.params;
  const wordId = Number(id);
  const parsedSenseId = Number(senseId);
  if (
    !Number.isInteger(wordId) ||
    wordId <= 0 ||
    !Number.isInteger(parsedSenseId) ||
    parsedSenseId <= 0
  ) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const deleted = deleteWordSense(parsedSenseId);
  if (!deleted) {
    return NextResponse.json({ error: "Sense not found" }, { status: 404 });
  }
  const word = getWordById(wordId);
  const overview = buildVocabOverview();
  return NextResponse.json({ ok: true, word, overview });
}
