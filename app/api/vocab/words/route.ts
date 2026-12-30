import { NextRequest, NextResponse } from "next/server";
import { createWord, listAllWords } from "@/lib/vocab/db";
import type { VocabKind, WordPriority } from "@/lib/vocab/types";

export async function GET(request: NextRequest) {
  const priorityFilter = request.nextUrl.searchParams.get("priority") as
    | WordPriority
    | "all"
    | null;
  const kindFilter = request.nextUrl.searchParams.get("kind") as
    | VocabKind
    | "all"
    | null;
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();

  let words = listAllWords();

  if (priorityFilter && priorityFilter !== "all") {
    words = words.filter((w) => w.priority === priorityFilter);
  }
  if (kindFilter && kindFilter !== "all") {
    words = words.filter((w) => w.kind === kindFilter);
  }
  if (q) {
    words = words.filter(
      (w) =>
        w.term.toLowerCase().includes(q) ||
        w.notes.toLowerCase().includes(q) ||
        (w.lastDistractor ?? "").toLowerCase().includes(q)
    );
  }

  return NextResponse.json(
    { words, total: words.length },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      term?: string;
      kind?: VocabKind;
      notes?: string;
    };

    const term = (body.term ?? "").trim();
    if (!term) {
      return NextResponse.json({ error: "Term is required" }, { status: 400 });
    }

    const inferredKind: VocabKind =
      body.kind === "idiom" || body.kind === "word"
        ? body.kind
        : term.startsWith('"') ||
            term.startsWith("“") ||
            term.split(/\s+/).length >= 3
          ? "idiom"
          : "word";

    const { word, created } = createWord({
      term,
      kind: inferredKind,
      notes: body.notes ?? "",
      source: "manual",
    });

    return NextResponse.json(
      { word, created },
      { status: created ? 201 : 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to add word";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
