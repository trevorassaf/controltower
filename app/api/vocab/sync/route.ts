import { NextRequest, NextResponse } from "next/server";
import {
  clearGoogleDriveTokens,
  pullVocabularyListFromDrive,
  pushMasteryToGoogleSheet,
} from "@/lib/vocab/google-sync";
import { buildVocabOverview } from "@/lib/vocab/selector";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      direction?: "pull" | "push" | "both";
    };
    const direction = body.direction ?? "both";

    const pullResult =
      direction === "pull" || direction === "both"
        ? await pullVocabularyListFromDrive()
        : null;

    const pushResult =
      direction === "push" || direction === "both"
        ? await pushMasteryToGoogleSheet()
        : null;

    const overview = buildVocabOverview();

    return NextResponse.json({
      ok: true,
      pull: pullResult,
      push: pushResult,
      overview,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Google Drive sync failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  clearGoogleDriveTokens();
  const overview = buildVocabOverview();
  return NextResponse.json({ ok: true, overview });
}
