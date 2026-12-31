import { NextRequest, NextResponse } from "next/server";
import { deleteWord, updateWord } from "@/lib/vocab/db";
import { buildVocabOverview } from "@/lib/vocab/selector";
import type { MeaningClarity, VocabKind } from "@/lib/vocab/types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const wordId = Number(id);
  if (!Number.isInteger(wordId) || wordId <= 0) {
    return NextResponse.json({ error: "Invalid word ID" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as {
      term?: string;
      kind?: VocabKind;
      notes?: string;
      meaningClarity?: MeaningClarity;
      clarityReason?: string;
    };
    const updated = updateWord(wordId, body);
    if (!updated) {
      return NextResponse.json({ error: "Word not found" }, { status: 404 });
    }
    const overview = buildVocabOverview();
    return NextResponse.json({ word: updated, overview });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update word";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const wordId = Number(id);
  if (!Number.isInteger(wordId) || wordId <= 0) {
    return NextResponse.json({ error: "Invalid word ID" }, { status: 400 });
  }

  const deleted = deleteWord(wordId);
  if (!deleted) {
    return NextResponse.json({ error: "Word not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
