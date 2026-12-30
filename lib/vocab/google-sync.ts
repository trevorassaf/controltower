import {
  createWord,
  DEFAULT_DRIVE_DOC_ID,
  DEFAULT_SHEET_ID,
  deleteSetting,
  getEncryptedSetting,
  listAllWords,
  listRecentSessions,
  setEncryptedSetting,
  setSetting,
} from "./db";
import { DIMENSION_LABELS, type VocabKind } from "./types";

export interface StoredGoogleDriveTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch seconds
  email: string;
  scope?: string;
}

const DRIVE_TOKEN_SETTING_KEY = "google_drive_tokens";

const KNOWN_SPLITS: Record<string, string[]> = {
  aegisdrolly: ["aegis", "drolly"],
  drollyramify: ["drolly", "ramify"],
  vervemaverick: ["verve", "maverick"],
};

const KNOWN_CORRECTIONS: Record<string, string> = {
  internecene: "internecine",
  acrete: "accrete",
  redowned: "redound",
  albatros: "albatross",
  stychomythia: "stichomythia",
  stycomathia: "stichomythia",
  paroxism: "paroxysm",
  raprocheman: "rapprochement",
  "streissand effect": "Streisand effect",
  "oily (unctious)": "oily (unctuous)",
  canery: "cannery",
  "naval gazing": "navel gazing",
};

export function saveGoogleDriveTokens(tokens: StoredGoogleDriveTokens): void {
  const existing = getEncryptedSetting<StoredGoogleDriveTokens>(
    DRIVE_TOKEN_SETTING_KEY
  );
  setEncryptedSetting(DRIVE_TOKEN_SETTING_KEY, {
    ...tokens,
    refreshToken: tokens.refreshToken || existing?.refreshToken,
  });
}

export function clearGoogleDriveTokens(): void {
  deleteSetting(DRIVE_TOKEN_SETTING_KEY);
}

export async function getValidDriveAccessToken(): Promise<string> {
  const stored = getEncryptedSetting<StoredGoogleDriveTokens>(
    DRIVE_TOKEN_SETTING_KEY
  );
  if (!stored) {
    throw new Error(
      "Google Drive sync is not connected yet. Click 'Connect Google Drive' first."
    );
  }

  const now = Math.floor(Date.now() / 1000);
  if (stored.accessToken && stored.expiresAt > now + 90) {
    return stored.accessToken;
  }

  if (!stored.refreshToken) {
    throw new Error(
      "Google Drive token expired and no refresh token was saved. Please reconnect Google Drive."
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not configured.");
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: stored.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(
      "Failed to refresh Google Drive access token. Please reconnect Google Drive."
    );
  }

  const refreshed = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
  };

  if (!refreshed.access_token) {
    throw new Error("Google OAuth refresh returned no access token.");
  }

  saveGoogleDriveTokens({
    accessToken: refreshed.access_token,
    refreshToken: stored.refreshToken,
    expiresAt: now + (refreshed.expires_in ?? 3500),
    email: stored.email,
    scope: refreshed.scope ?? stored.scope,
  });

  return refreshed.access_token;
}

export function parseVocabularyDocText(
  plainText: string
): Array<{ term: string; kind: VocabKind }> {
  const lines = plainText.replace(/^\uFEFF/, "").split(/\r?\n/);
  const parsed: Array<{ term: string; kind: VocabKind }> = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^backlog$/i.test(trimmed)) continue;
    if (trimmed.startsWith("#") || trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
      continue;
    }
    if (/^philosophical razor/i.test(trimmed)) continue;

    const pieces = KNOWN_SPLITS[trimmed.toLowerCase()] ?? [trimmed];
    for (const piece of pieces) {
      const clean = piece.trim();
      if (!clean) continue;
      const isQuoted = clean.startsWith('"') || clean.startsWith("“");
      const term = (
        isQuoted
          ? clean
          : KNOWN_CORRECTIONS[clean.toLowerCase()] ?? clean
      ).toLowerCase();
      const kind: VocabKind =
        isQuoted || term.includes("→") || term.split(/\s+/).length >= 3
          ? "idiom"
          : "word";
      parsed.push({ term, kind });
    }
  }

  return parsed;
}

export async function pullVocabularyListFromDrive(): Promise<{
  docId: string;
  totalParsed: number;
  addedCount: number;
  addedTerms: string[];
}> {
  const accessToken = await getValidDriveAccessToken();
  const docId = DEFAULT_DRIVE_DOC_ID;

  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    docId
  )}/export?mimeType=text/plain`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Google Drive export failed (${res.status}). Ensure Google Drive API is enabled on your GCP project. ${detail.slice(0, 160)}`
    );
  }

  const text = await res.text();
  const entries = parseVocabularyDocText(text);
  const addedTerms: string[] = [];

  for (const entry of entries) {
    const { word, created } = createWord({
      term: entry.term,
      kind: entry.kind,
      source: "drive",
    });
    if (created) {
      addedTerms.push(word.term);
    }
  }

  setSetting("last_drive_pull_at", new Date().toISOString());

  return {
    docId,
    totalParsed: entries.length,
    addedCount: addedTerms.length,
    addedTerms,
  };
}

export async function pushMasteryToGoogleSheet(): Promise<{
  sheetId: string;
  trackedWordsExported: number;
  sessionsExported: number;
}> {
  const accessToken = await getValidDriveAccessToken();
  const sheetId = DEFAULT_SHEET_ID;

  const trackedWords = listAllWords()
    .filter((w) => w.attempts > 0)
    .sort((a, b) => a.id - b.id);

  const wordRows: Array<Array<string | number>> = [
    [
      "Word",
      "Attempts",
      "Correct",
      "Incorrect",
      "Accuracy",
      "Last Tested",
      "Last Result",
      "Next Priority",
      "Question Types Tested",
    ],
  ];

  trackedWords.forEach((w, idx) => {
    const rowNum = idx + 2;
    const lastResultDisplay =
      w.lastResult === "Incorrect" && w.lastDistractor
        ? `Incorrect (chose "${w.lastDistractor}")`
        : w.lastResult || "";

    wordRows.push([
      w.term,
      w.attempts,
      w.correct,
      w.incorrect,
      `=C${rowNum}/B${rowNum}`,
      w.lastTestedAt || "",
      lastResultDisplay,
      w.priorityLabel,
      w.questionTypesTested.map((d) => DIMENSION_LABELS[d]).join("; "),
    ]);
  });

  const lastWordRow = trackedWords.length + 1;
  const totalsRowNum = lastWordRow + 1;
  wordRows.push([
    "TOTALS",
    trackedWords.length > 0 ? `=SUM(B2:B${lastWordRow})` : 0,
    trackedWords.length > 0 ? `=SUM(C2:C${lastWordRow})` : 0,
    trackedWords.length > 0 ? `=SUM(D2:D${lastWordRow})` : 0,
    trackedWords.length > 0 ? `=C${totalsRowNum}/B${totalsRowNum}` : 0,
    "",
    "",
    "",
    "",
  ]);

  const sessions = listRecentSessions(200)
    .filter((s) => s.status === "completed")
    .reverse();

  const sessionRows: Array<Array<string | number>> = [
    ["Date", "Session / Quiz #", "Score", "Focus / Missed Patterns to Bias Next"],
  ];

  for (const s of sessions) {
    const pct =
      s.totalQuestions > 0
        ? Math.round((s.correctCount / s.totalQuestions) * 100)
        : 0;
    sessionRows.push([
      s.sessionDate,
      s.label,
      `${s.correctCount}/${s.totalQuestions} (${pct}%)`,
      s.summaryNotes,
    ]);
  }

  // Clear and update both sheets atomically via batchClear + batchUpdate
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      sheetId
    )}/values:batchClear`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ranges: ["'Word Mastery'!A1:I500", "'Quiz Sessions'!A1:D500"],
      }),
      cache: "no-store",
    }
  );

  if (!clearRes.ok) {
    const detail = await clearRes.text().catch(() => "");
    throw new Error(
      `Google Sheets sync failed (${clearRes.status}). Ensure Google Sheets API is enabled on your GCP project. ${detail.slice(0, 160)}`
    );
  }

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      sheetId
    )}/values:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        valueInputOption: "USER_ENTERED",
        data: [
          { range: "'Word Mastery'!A1", values: wordRows },
          { range: "'Quiz Sessions'!A1", values: sessionRows },
        ],
      }),
      cache: "no-store",
    }
  );

  if (!updateRes.ok) {
    const detail = await updateRes.text().catch(() => "");
    throw new Error(
      `Google Sheets write failed (${updateRes.status}): ${detail.slice(0, 160)}`
    );
  }

  setSetting("last_sheet_push_at", new Date().toISOString());

  return {
    sheetId,
    trackedWordsExported: trackedWords.length,
    sessionsExported: sessions.length,
  };
}
