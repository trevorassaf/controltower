import { NextRequest, NextResponse } from "next/server";
import type { MeaningClarity, SenseRegister, VocabKind } from "@/lib/vocab/types";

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
          meaningClarity: {
            type: "STRING",
            enum: ["clear", "ambiguous", "inscrutable"],
          },
          clarityReason: { type: "STRING" },
          senses: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                partOfSpeech: { type: "STRING" },
                label: { type: "STRING" },
                definition: { type: "STRING" },
                registerTag: {
                  type: "STRING",
                  enum: ["primary", "secondary", "literary", "contrasting"],
                },
              },
              required: ["partOfSpeech", "label", "definition", "registerTag"],
            },
          },
        },
        required: [
          "partOfSpeech",
          "definition",
          "suggestedKind",
          "meaningClarity",
          "clarityReason",
          "senses",
        ],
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
                text: "Return a crisp 1-sentence primary dictionary definition (or concise strategic meaning for an idiom/aphorism), its lowercase partOfSpeech, suggestedKind ('word' for single vocabulary words, 'idiom' for multi-word phrases, idioms, or quotes), meaningClarity ('clear' for standard words/idioms or self-evident quotes; 'ambiguous' if a phrase depends heavily on unstated domain/context; 'inscrutable' if a phrase is cryptic shorthand/inside reference whose meaning cannot be reliably inferred), clarityReason (crisp 1-sentence explanation when ambiguous/inscrutable, empty string when clear), AND a 'senses' array listing its genuinely distinct senses (1 sense for single-meaning words/idioms; 2-3 senses ONLY when the core meaning truly changes — NEVER split a word solely for noun vs. verb with the exact same meaning). Keep all partOfSpeech and label values lowercase.",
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
        meaningClarity?: MeaningClarity;
        clarityReason?: string;
        senses?: Array<{
          partOfSpeech?: string;
          label?: string;
          definition?: string;
          registerTag?: SenseRegister;
        }>;
      };

      const meaningClarity: MeaningClarity =
        parsed.meaningClarity === "ambiguous" ||
        parsed.meaningClarity === "inscrutable"
          ? parsed.meaningClarity
          : "clear";
      const clarityReason =
        meaningClarity === "clear" ? "" : (parsed.clarityReason ?? "").trim();

      const cleanedSenses = Array.isArray(parsed.senses)
        ? parsed.senses
            .filter((s) => s?.definition?.trim())
            .slice(0, 4)
            .map((s, idx) => ({
              partOfSpeech: (s.partOfSpeech ?? "").trim().toLowerCase(),
              label: (s.label ?? "").trim().toLowerCase(),
              definition: (s.definition ?? "").trim(),
              registerTag:
                s.registerTag === "secondary" ||
                s.registerTag === "literary" ||
                s.registerTag === "contrasting" ||
                s.registerTag === "primary"
                  ? s.registerTag
                  : idx === 0
                    ? ("primary" as const)
                    : ("secondary" as const),
            }))
        : [];

      return NextResponse.json({
        term,
        partOfSpeech: (parsed.partOfSpeech ?? "").trim().toLowerCase(),
        definition: (parsed.definition ?? "").trim(),
        suggestedKind: parsed.suggestedKind === "idiom" ? "idiom" : "word",
        meaningClarity,
        clarityReason,
        senses: cleanedSenses,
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
