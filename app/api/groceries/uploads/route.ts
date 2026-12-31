import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getReceiptsUploadDir } from "@/lib/groceries/db";
import { getServerSession } from "@/lib/session";

const SAFE_FILENAME_RE =
  /^rcpt-\d+-[a-f0-9]{12}\.(?:jpg|png|webp|gif|heic|heif|pdf)$/;

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".pdf": "application/pdf",
};

export async function GET(request: NextRequest) {
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawFile = request.nextUrl.searchParams.get("file") ?? "";
  const cleanName = path.basename(rawFile);
  if (!SAFE_FILENAME_RE.test(cleanName)) {
    return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
  }

  const fullPath = path.join(getReceiptsUploadDir(), cleanName);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "Receipt file not found" }, { status: 404 });
  }

  const buffer = fs.readFileSync(fullPath);
  const ext = path.extname(cleanName).toLowerCase();
  const contentType = EXT_TO_MIME[ext] ?? "application/octet-stream";

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${cleanName}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
