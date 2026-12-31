import { NextRequest, NextResponse } from "next/server";
import { createWord, formatTermLowercase, listAllWords } from "@/lib/vocab/db";
import { buildVocabOverview } from "@/lib/vocab/selector";
import type { VocabKind, VocabWord, WordPriority } from "@/lib/vocab/types";

function inferKind(term: string, explicit?: VocabKind): VocabKind {
  if (explicit === "idiom" || explicit === "word") return explicit;
  const trimmed = term.trim();
  if (
    trimmed.startsWith('"') ||
    trimmed.startsWith("“") ||
    trimmed.includes("→") ||
    trimmed.split(/\s+/).length >= 2
  ) {
    return "idiom";
  }
  return "word";
}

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
      bulkText?: string;
      entries?: Array<{ term: string; kind?: VocabKind; notes?: string }>;
    };

    // --- Bulk Add Mode ---
    if (typeof body.bulkText === "string" || Array.isArray(body.entries)) {
      const rawItems: Array<{ term: string; kind?: VocabKind; notes?: string }> =
        Array.isArray(body.entries)
          ? body.entries
          : body.bulkText!
              .split(/\r?\n/)
              .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim())
              .filter(Boolean)
              .map((line) => {
                // Allow optional "term — note" or "term: note" splitting only when separated by " — " or " :: "
                const sepMatch = line.match(/^(.+?)\s+(?:—|--|::)\s+(.+)$/);
                if (sepMatch) {
                  return { term: sepMatch[1].trim(), notes: sepMatch[2].trim() };
                }
                return { term: line };
              });

      if (rawItems.length === 0) {
        return NextResponse.json(
          { error: "Paste at least one word or phrase (one per line)." },
          { status: 400 }
        );
      }

      if (rawItems.length > 200) {
        return NextResponse.json(
          { error: "Bulk add is limited to 200 entries per batch." },
          { status: 400 }
        );
      }

      const added: VocabWord[] = [];
      const duplicates: string[] = [];

      for (const item of rawItems) {
        const cleaned = formatTermLowercase(item.term || "");
        if (!cleaned) continue;
        const { word, created } = createWord({
          term: cleaned,
          kind: inferKind(cleaned, item.kind),
          notes: item.notes ?? "",
          source: "manual",
        });
        if (created) {
          added.push(word);
        } else {
          duplicates.push(word.term);
        }
      }

      const overview = buildVocabOverview();
      return NextResponse.json(
        {
          added,
          duplicates,
          addedCount: added.length,
          duplicateCount: duplicates.length,
          overview,
        },
        { status: added.length > 0 ? 201 : 200 }
      );
    }

    // --- Single Add Mode ---
    const term = formatTermLowercase(body.term ?? "");
    if (!term) {
      return NextResponse.json({ error: "Term is required" }, { status: 400 });
    }

    const { word, created } = createWord({
      term,
      kind: inferKind(term, body.kind),
      notes: body.notes ?? "",
      source: "manual",
    });

    const overview = buildVocabOverview();

    return NextResponse.json(
      { word, created, overview },
      { status: created ? 201 : 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to add word";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
