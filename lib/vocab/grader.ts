import type {
  ProductionFeedback,
  ProductionRubricAxis,
  ProductionVerdict,
  VocabKind,
  WordSense,
} from "./types";

interface GeminiGradeResponse {
  axes: Array<{
    name: string;
    score: number;
    note: string;
  }>;
  feedback: string;
  polishedRewrite: string;
  collocations: string[];
  usedWrongSense?: boolean;
  detectedSenseNote?: string;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function verdictFromScore(score: number): ProductionVerdict {
  if (score >= 75) return "pass";
  if (score >= 55) return "borderline";
  return "miss";
}

function fallbackGrade(params: {
  term: string;
  kind: VocabKind;
  userResponse: string;
  forfeit: boolean;
  isRevision: boolean;
  usageNote: string;
}): ProductionFeedback {
  if (params.forfeit) {
    return {
      verdict: "miss",
      score: 0,
      axes: [
        {
          name: "Semantic Precision",
          score: 0,
          max: 25,
          note: "Marked don't know — no guess recorded.",
        },
        {
          name: "Syntax & Collocation",
          score: 0,
          max: 25,
          note: `Study natural frames for "${params.term}".`,
        },
        {
          name: "Register & Connotation",
          score: 0,
          max: 25,
          note: "Review tone and register before next drill.",
        },
        {
          name: "Contextual Signal",
          score: 0,
          max: 25,
          note: "Queued back into Error-Bias for reinforcement.",
        },
      ],
      feedback: `Marked as "don't know" so "${params.term}" returns in your next Error-Bias cycle rather than risking a guess. Review the distinction note and definition below.`,
      polishedRewrite:
        params.usageNote ||
        `Review how "${params.term}" is anchored in a specific, high-signal context before attempting it again.`,
      collocations: [params.term],
      canRevise: false,
    };
  }

  const trimmed = params.userResponse.trim();
  const cleanTerm = params.term.replace(/^["“”'‘’]+|["“”'‘’]+$/g, "").toLowerCase();
  const stem = cleanTerm.length > 5 ? cleanTerm.slice(0, -1) : cleanTerm;
  const usesTerm = trimmed.toLowerCase().includes(stem);
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;

  const sem = usesTerm ? (wordCount >= 12 ? 20 : 15) : 4;
  const syn = usesTerm ? 19 : 8;
  const reg = usesTerm ? 18 : 8;
  const ctx = usesTerm ? (wordCount >= 14 ? 19 : 13) : 5;
  const score = sem + syn + reg + ctx;
  const verdict = verdictFromScore(score);

  return {
    verdict,
    score,
    axes: [
      {
        name: "Semantic Precision",
        score: sem,
        max: 25,
        note: usesTerm
          ? "Target term is present (offline heuristic check)."
          : `Did not detect "${cleanTerm}" in your sentence.`,
      },
      {
        name: "Syntax & Collocation",
        score: syn,
        max: 25,
        note: "Offline fallback check — connect Gemini for full syntax critique.",
      },
      {
        name: "Register & Connotation",
        score: reg,
        max: 25,
        note: "Check that tone matches the word's register.",
      },
      {
        name: "Contextual Signal",
        score: ctx,
        max: 25,
        note:
          wordCount >= 14
            ? "Good sentence length with surrounding context."
            : "Add more concrete contrast so the meaning is unmistakable.",
      },
    ],
    feedback:
      verdict === "pass"
        ? `Solid usage of "${params.term}" (graded with local fallback because Gemini was unavailable).`
        : `Your sentence needs clearer contextual signal for "${params.term}". Try adding a specific contrast that proves you distinguish it from looser synonyms.`,
    polishedRewrite: trimmed,
    collocations: [cleanTerm],
    canRevise: verdict === "borderline" && !params.isRevision,
  };
}

export async function gradeProductionSentence(params: {
  term: string;
  kind: VocabKind;
  prompt: string;
  userResponse: string;
  usageNote: string;
  forfeit: boolean;
  isRevision: boolean;
  targetSense?: WordSense | null;
  siblingSenses?: WordSense[];
}): Promise<ProductionFeedback> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return fallbackGrade(params);
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  if (params.forfeit) {
    // Fast Gemini call solely to craft a crisp benchmark example sentence + collocations for the forfeit debrief
    const forfeitSchema = {
      type: "OBJECT",
      properties: {
        polishedRewrite: { type: "STRING" },
        collocations: {
          type: "ARRAY",
          items: { type: "STRING" },
        },
      },
      required: ["polishedRewrite", "collocations"],
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.4,
        responseMimeType: "application/json",
        responseSchema: forfeitSchema,
      };
      if (/gemini-3/i.test(model)) {
        generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
      }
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
                text: "The learner chose 'don't know' on an active vocabulary writing prompt. Provide one crisp, high-signal benchmark example sentence answering the scenario naturally using the target term, plus 3-4 common lowercase collocations/phrases.",
              },
            ],
          },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: JSON.stringify({
                    term: params.term,
                    kind: params.kind,
                    scenarioPrompt: params.prompt,
                    targetSense: params.targetSense
                      ? {
                          partOfSpeech: params.targetSense.partOfSpeech,
                          label: params.targetSense.label,
                          definition: params.targetSense.definition,
                        }
                      : undefined,
                  }),
                },
              ],
            },
          ],
          generationConfig,
        }),
        signal: controller.signal,
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const parsed = JSON.parse(raw) as {
            polishedRewrite?: string;
            collocations?: string[];
          };
          const base = fallbackGrade(params);
          return {
            ...base,
            polishedRewrite:
              parsed.polishedRewrite?.trim() || base.polishedRewrite,
            collocations:
              Array.isArray(parsed.collocations) && parsed.collocations.length > 0
                ? parsed.collocations
                    .slice(0, 4)
                    .map((c) => c.trim().toLowerCase())
                : base.collocations,
          };
        }
      }
    } catch {
      // fall through to clean fallback
    } finally {
      clearTimeout(timeout);
    }
    return fallbackGrade(params);
  }

  const systemInstruction = [
    "You are a candid, high-bar lexical sparring partner grading whether a learner can actively use a vocabulary word or idiom/aphorism in real writing.",
    "Grade strictly across EXACTLY 4 axes, each scored 0 to 25 (total 0–100):",
    "1. Semantic Precision (0–25): Does the sentence prove the learner understands the exact meaning (not a synonym confusion like extirpate vs. extricate or anodyne vs. innocuous)? If the target word/idiom is missing or misused, score <= 8.",
    "2. Syntax & Collocation (0–25): Correct part of speech, grammatical inflection, transitivity, and natural pairing (e.g., 'inveigh against', 'in high dudgeon').",
    "3. Register & Connotation (0–25): Does tone and connotation fit the word naturally without feeling forced?",
    "4. Contextual Signal (0–25): Does the surrounding sentence give enough concrete context that a reader could infer why this exact word was chosen over a generic word? Vague sentences like 'We should extirpate the problem' MUST score <= 12 on Contextual Signal (making total score borderline 55–74 rather than a pass!).",
    "Scoring bands: 75–100 = Strong Pass; 55–74 = Borderline (grammatical but too thin/vague — learner gets 1 chance to revise); 0–54 = Miss/Misuse.",
    "MULTI-SENSE RULE: If 'targetSense' and 'siblingSenses' are provided (a polysemous word), check whether the learner's sentence actually demonstrates 'targetSense'. If the sentence is grammatically valid and accurately uses one of the 'siblingSenses' instead of 'targetSense' (for example, using an already-mastered sense instead of the targeted secondary sense), set usedWrongSense = true, write a concise detectedSenseNote explaining which sense they used vs. asking them to demonstrate the other sense (without giving away a full rewrite if isRevisionAttempt is false), and score total between 58 and 68 (Borderline) so they earn 1 free revision rather than a pass or unfair harsh miss.",
    "Also return:",
    "- feedback: 2–3 sharp, constructive sentences critiquing what worked and what specific nuance to sharpen.",
    "- polishedRewrite: A crisp, natural editorial rewrite of the LEARNER'S OWN scenario showing ideal usage of the target sense.",
    "- collocations: 3–4 short lowercase collocations or natural frames for the target term (in the target sense).",
    "- usedWrongSense: boolean (true ONLY when a polysemous word's sibling sense was validly used instead of targetSense).",
    "- detectedSenseNote: optional short string when usedWrongSense is true.",
  ].join("\n");

  const responseSchema = {
    type: "OBJECT",
    properties: {
      axes: {
        type: "ARRAY",
        minItems: 4,
        maxItems: 4,
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            score: { type: "INTEGER" },
            note: { type: "STRING" },
          },
          required: ["name", "score", "note"],
        },
      },
      feedback: { type: "STRING" },
      polishedRewrite: { type: "STRING" },
      collocations: {
        type: "ARRAY",
        items: { type: "STRING" },
      },
      usedWrongSense: { type: "BOOLEAN" },
      detectedSenseNote: { type: "STRING" },
    },
    required: ["axes", "feedback", "polishedRewrite", "collocations"],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  const generationConfig: Record<string, unknown> = {
    temperature: 0.3,
    responseMimeType: "application/json",
    responseSchema,
  };
  if (/gemini-3/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: JSON.stringify({
                  targetTerm: params.term,
                  kind: params.kind,
                  scenarioPrompt: params.prompt,
                  learnerSentence: params.userResponse.trim(),
                  isRevisionAttempt: params.isRevision,
                  targetSense: params.targetSense
                    ? {
                        partOfSpeech: params.targetSense.partOfSpeech,
                        label: params.targetSense.label,
                        definition: params.targetSense.definition,
                      }
                    : undefined,
                  siblingSenses:
                    params.siblingSenses && params.siblingSenses.length > 0
                      ? params.siblingSenses.map((s) => ({
                          partOfSpeech: s.partOfSpeech,
                          label: s.label,
                          definition: s.definition,
                          alreadyMastered:
                            s.recallMastered || s.activeMastered,
                        }))
                      : undefined,
                }),
              },
            ],
          },
        ],
        generationConfig,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.warn(
        `[vocab/grader] Gemini HTTP ${res.status}: ${errBody.slice(0, 200)}`
      );
      return fallbackGrade(params);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return fallbackGrade(params);

    const parsed = JSON.parse(raw) as GeminiGradeResponse;
    if (!Array.isArray(parsed.axes) || parsed.axes.length !== 4) {
      return fallbackGrade(params);
    }

    const canonicalNames = [
      "Semantic Precision",
      "Syntax & Collocation",
      "Register & Connotation",
      "Contextual Signal",
    ];

    const axes: ProductionRubricAxis[] = parsed.axes.map((a, idx) => ({
      name: a.name?.trim() || canonicalNames[idx] || `Axis ${idx + 1}`,
      score: clamp(Number(a.score) || 0, 0, 25),
      max: 25,
      note: (a.note || "").trim(),
    }));

    const totalScore = axes.reduce((sum, a) => sum + a.score, 0);
    const usedWrongSense = Boolean(parsed.usedWrongSense);
    // Guardrail: never allow a Strong Pass if the learner used a sibling sense instead of targetSense
    const effectiveScore =
      usedWrongSense && totalScore >= 75 ? 66 : totalScore;
    const verdict = verdictFromScore(effectiveScore);

    return {
      verdict,
      score: effectiveScore,
      axes,
      feedback: (parsed.feedback || "").trim(),
      polishedRewrite: (parsed.polishedRewrite || "").trim(),
      collocations: Array.isArray(parsed.collocations)
        ? parsed.collocations
            .slice(0, 4)
            .map((c) => c.trim().toLowerCase())
            .filter(Boolean)
        : [params.term],
      canRevise: verdict === "borderline" && !params.isRevision,
      usedWrongSense: usedWrongSense || undefined,
      detectedSenseNote: parsed.detectedSenseNote?.trim() || undefined,
    };
  } catch (err) {
    console.warn(
      "[vocab/grader] Gemini grading failed, using fallback:",
      err instanceof Error ? err.message : String(err)
    );
    return fallbackGrade(params);
  } finally {
    clearTimeout(timeout);
  }
}
