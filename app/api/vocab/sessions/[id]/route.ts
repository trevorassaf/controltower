import { NextRequest, NextResponse } from "next/server";
import { getSessionById, getVocabDb } from "@/lib/vocab/db";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const sessionId = Number(id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
  }

  const session = getSessionById(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json(
    { session },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const sessionId = Number(id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
  }

  const db = getVocabDb();
  const existing = db
    .prepare("SELECT status FROM quiz_sessions WHERE id = ?")
    .get(sessionId) as { status: string } | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  if (existing.status === "completed") {
    return NextResponse.json(
      { error: "Completed sessions cannot be abandoned" },
      { status: 400 }
    );
  }

  db.prepare("DELETE FROM quiz_sessions WHERE id = ?").run(sessionId);
  return NextResponse.json({ ok: true });
}
