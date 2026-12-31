import { NextRequest, NextResponse } from "next/server";
import type { VocabKind } from "@/lib/vocab/types";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { term?: string };
    const term = (body.term ?? "").trim().toLowerCase();
    if (!term) {
      return NextResponse.json({ error: "Term is required" }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured for auto-define." },
        { status: 503 }
      );
    }

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const generationConfig: Record<string, unknown> = {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          partOfSpeech: { type: "STRING" },
          definition: { type: "STRING" },
          suggestedKind: { type: "STRING", enum: ["word", "idiom"] },
        },
        required: ["partOfSpeech", "definition", "suggestedKind"],
      },
    };
    if (/gemini-3/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: "Return a crisp 1-sentence dictionary definition (or concise strategic meaning for an idiom/aphorism), its partOfSpeech (e.g. 'noun', 'verb', 'adj.', 'idiom', 'aphorism'), and suggestedKind ('word' for single vocabulary words, 'idiom' for multi-word phrases, idioms, or quotes).",
              },
            ],
          },
          contents: [{ role: "user", parts: [{ text: term }] }],
          generationConfig,
        }),
        signal: controller.signal,
        cache: "no-store",
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: `Gemini auto-define failed (${res.status}).` },
          { status: 502 }
        );
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) {
        return NextResponse.json(
          { error: "Empty response from Gemini." },
          { status: 502 }
        );
      }

      const parsed = JSON.parse(raw) as {
        partOfSpeech?: string;
        definition?: string;
        suggestedKind?: VocabKind;
      };

      return NextResponse.json({
        term,
        partOfSpeech: (parsed.partOfSpeech ?? "").trim(),
        definition: (parsed.definition ?? "").trim(),
        suggestedKind: parsed.suggestedKind === "idiom" ? "idiom" : "word",
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to auto-define term";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
