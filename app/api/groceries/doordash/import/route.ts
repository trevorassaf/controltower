import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import {
  importDoorDashCsv,
  ingestDoorDashEmail,
  parseRawMimeEmail,
  splitMboxMessages,
} from "@/lib/groceries/doordash-inbound";
import type { GroceryReceipt } from "@/lib/groceries/types";

const MAX_IMPORT_BYTES = 50 * 1024 * 1024; // 50 MB (supports Google Takeout .mbox archives)

export async function POST(request: NextRequest) {
  try {
    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    const imported: GroceryReceipt[] = [];
    let duplicates = 0;
    let skipped = 0;
    let scannedEmails = 0;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const files = [
        ...formData.getAll("files"),
        ...formData.getAll("file"),
      ].filter((f): f is File => f instanceof File && f.size > 0);

      if (files.length === 0) {
        return NextResponse.json(
          { error: "Upload one or more .mbox, .eml, or .csv files to import." },
          { status: 400 }
        );
      }

      for (const file of files) {
        if (file.size > MAX_IMPORT_BYTES) {
          return NextResponse.json(
            { error: `${file.name} exceeds the 50 MB import limit.` },
            { status: 413 }
          );
        }

        const lowerName = file.name.toLowerCase();
        const rawText = await file.text();

        if (lowerName.endsWith(".csv")) {
          const res = importDoorDashCsv(rawText);
          imported.push(...res.imported);
          duplicates += res.duplicates;
          skipped += res.skipped;
          scannedEmails += res.imported.length + res.duplicates + res.skipped;
          continue;
        }

        // .mbox (Google Takeout) or .eml (single downloaded Gmail email)
        const rawMessages = lowerName.endsWith(".mbox")
          ? splitMboxMessages(rawText)
          : [rawText];

        // Cap at 150 emails per upload to keep Gemini parsing responsive
        const capped = rawMessages.slice(0, 150);
        scannedEmails += capped.length;

        let cursor = 0;
        const concurrency = Math.min(3, Math.max(1, capped.length));
        const worker = async () => {
          while (cursor < capped.length) {
            const rawMsg = capped[cursor++];
            const parsed = parseRawMimeEmail(rawMsg);
            const outcome = await ingestDoorDashEmail({
              messageId: parsed.messageId,
              from: parsed.from,
              subject: parsed.subject,
              date: parsed.date,
              text: parsed.text || rawMsg,
              html: parsed.html,
              prefix: "import",
            });
            if (outcome.status === "imported" && outcome.receipt) {
              imported.push(outcome.receipt);
            } else if (outcome.status === "duplicate") {
              duplicates += 1;
            } else {
              skipped += 1;
            }
          }
        };

        await Promise.all(Array.from({ length: concurrency }, () => worker()));
      }
    } else {
      // Plain pasted DoorDash receipt email text
      const body = (await request.json().catch(() => ({}))) as {
        emailText?: string;
        subject?: string;
      };
      const emailText = (body.emailText || "").trim();
      if (!emailText) {
        return NextResponse.json(
          { error: "Paste a DoorDash receipt email or upload .mbox / .eml / .csv files." },
          { status: 400 }
        );
      }
      scannedEmails = 1;
      const outcome = await ingestDoorDashEmail({
        from: "no-reply@doordash.com",
        subject: body.subject || "DoorDash Order Confirmation",
        text: emailText,
        prefix: "import",
      });
      if (outcome.status === "imported" && outcome.receipt) {
        imported.push(outcome.receipt);
      } else if (outcome.status === "duplicate") {
        duplicates += 1;
      } else {
        skipped += 1;
      }
    }

    const overview = buildGroceryAnalyticsOverview();
    const summary =
      imported.length > 0
        ? `Imported ${imported.length} DoorDash ${
            imported.length === 1 ? "order" : "orders"
          } (scanned ${scannedEmails}, ${duplicates} duplicates, ${skipped} non-receipts skipped).`
        : `No new orders imported (scanned ${scannedEmails}, ${duplicates} already in ledger, ${skipped} non-receipts skipped).`;

    return NextResponse.json(
      {
        importedCount: imported.length,
        duplicates,
        skipped,
        scannedEmails,
        summary,
        overview,
      },
      { status: imported.length > 0 ? 201 : 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to import DoorDash orders";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
