import { NextRequest, NextResponse } from "next/server";
import {
  extractReceiptsFromInput,
  isAllowedReceiptMime,
  MAX_RECEIPT_FILE_BYTES,
} from "@/lib/groceries/extractor";
import type { ExtractedReceiptDraft } from "@/lib/groceries/types";

const MAX_FILES_PER_REQUEST = 12;

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") || "";
    const uploadedFiles: File[] = [];
    let receiptText: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawText = formData.get("receiptText");
      if (typeof rawText === "string" && rawText.trim()) {
        receiptText = rawText.trim();
      }
      // Support both `files` (multi-file) and `file` (single or repeated)
      const candidates = [
        ...formData.getAll("files"),
        ...formData.getAll("file"),
      ];
      for (const entry of candidates) {
        if (entry instanceof File && entry.size > 0) {
          uploadedFiles.push(entry);
        }
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        receiptText?: string;
      };
      if (typeof body.receiptText === "string" && body.receiptText.trim()) {
        receiptText = body.receiptText.trim();
      }
    }

    if (uploadedFiles.length === 0 && !receiptText) {
      return NextResponse.json(
        {
          error:
            "Provide one or more receipt images/PDFs or paste receipt text to extract.",
        },
        { status: 400 }
      );
    }

    if (uploadedFiles.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json(
        {
          error: `Up to ${MAX_FILES_PER_REQUEST} files can be submitted in one request.`,
        },
        { status: 400 }
      );
    }

    const drafts: ExtractedReceiptDraft[] = [];
    const fileErrors: Array<{ fileName: string; error: string }> = [];

    if (uploadedFiles.length > 0) {
      // Validate every file before processing
      for (const file of uploadedFiles) {
        if (file.size > MAX_RECEIPT_FILE_BYTES) {
          fileErrors.push({
            fileName: file.name,
            error: "Exceeds 15 MB size limit.",
          });
          continue;
        }
        const mime = file.type || "image/jpeg";
        if (!isAllowedReceiptMime(mime)) {
          fileErrors.push({
            fileName: file.name,
            error: `Unsupported file format (${mime}). Upload JPG, PNG, WEBP, HEIC, or PDF.`,
          });
        }
      }

      const validFiles = uploadedFiles.filter(
        (f) => !fileErrors.some((e) => e.fileName === f.name)
      );

      // Process up to 3 files concurrently so large multi-file uploads stay fast
      const concurrency = 3;
      const resultsByIndex: Array<ExtractedReceiptDraft[]> = new Array(
        validFiles.length
      );
      let cursor = 0;

      const worker = async () => {
        while (cursor < validFiles.length) {
          const idx = cursor++;
          const file = validFiles[idx];
          try {
            const buffer = Buffer.from(await file.arrayBuffer());
            const mime = file.type || "image/jpeg";
            const extracted = await extractReceiptsFromInput({
              fileBuffer: buffer,
              fileMime: mime,
              sourceFileName: file.name,
            });
            resultsByIndex[idx] = extracted;
          } catch (err) {
            fileErrors.push({
              fileName: file.name,
              error:
                err instanceof Error ? err.message : "Failed to extract file.",
            });
            resultsByIndex[idx] = [];
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, validFiles.length) }, () =>
          worker()
        )
      );

      for (const list of resultsByIndex) {
        if (Array.isArray(list)) drafts.push(...list);
      }
    }

    if (receiptText) {
      const textDrafts = await extractReceiptsFromInput({
        receiptText,
        sourceFileName: "Pasted Receipt Text",
      });
      drafts.push(...textDrafts);
    }

    if (drafts.length === 0 && fileErrors.length > 0) {
      return NextResponse.json(
        {
          error: fileErrors.map((e) => `${e.fileName}: ${e.error}`).join(" "),
          fileErrors,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        drafts,
        draft: drafts[0] ?? null,
        totalDetected: drafts.length,
        fileErrors,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to extract receipt";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
