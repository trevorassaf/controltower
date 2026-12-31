import { NextRequest, NextResponse } from "next/server";
import { buildVocabOverview } from "@/lib/vocab/selector";
import { scanLexiconSenses } from "@/lib/vocab/senses";

export async function POST(request: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured for sense scanning." },
        { status: 503 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      onlyUnscanned?: boolean;
      replaceExisting?: boolean;
      wordIds?: number[];
    };

    const result = await scanLexiconSenses({
      onlyUnscanned: body.onlyUnscanned ?? true,
      replaceExisting: Boolean(body.replaceExisting),
      wordIds: Array.isArray(body.wordIds) ? body.wordIds : undefined,
    });

    const overview = buildVocabOverview();
    return NextResponse.json({ ...result, overview });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to scan lexicon senses";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
