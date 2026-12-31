import { NextRequest, NextResponse } from "next/server";
import { addWordSense, getWordById } from "@/lib/vocab/db";
import { buildVocabOverview } from "@/lib/vocab/selector";
import { detectAndSaveSensesForWord } from "@/lib/vocab/senses";
import type { SenseRegister } from "@/lib/vocab/types";

export async function POST(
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
      action?: "detect";
      replaceExisting?: boolean;
      partOfSpeech?: string;
      label?: string;
      definition?: string;
      registerTag?: SenseRegister;
    };

    if (body.action === "detect") {
      if (!process.env.GEMINI_API_KEY?.trim()) {
        return NextResponse.json(
          { error: "GEMINI_API_KEY is not configured." },
          { status: 503 }
        );
      }
      await detectAndSaveSensesForWord(wordId, {
        replaceExisting: Boolean(body.replaceExisting),
      });
      const word = getWordById(wordId);
      const overview = buildVocabOverview();
      return NextResponse.json({ word, overview });
    }

    const definition = (body.definition ?? "").trim();
    const label = (body.label ?? "").trim();
    if (!definition) {
      return NextResponse.json(
        { error: "Sense definition is required." },
        { status: 400 }
      );
    }

    const sense = addWordSense(wordId, {
      partOfSpeech: body.partOfSpeech ?? "",
      label: label || definition.slice(0, 40),
      definition,
      registerTag: body.registerTag,
    });
    const word = getWordById(wordId);
    const overview = buildVocabOverview();
    return NextResponse.json({ sense, word, overview }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update senses";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
