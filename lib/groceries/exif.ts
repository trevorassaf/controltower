export type ExifDateTagName =
  | "DateTimeOriginal"
  | "DateTimeDigitized"
  | "DateTime";

export interface ExtractedExifDate {
  date: string; // YYYY-MM-DD
  rawValue: string;
  tag: ExifDateTagName;
}

const TAG_DATETIME = 0x0132;
const TAG_EXIF_IFD_POINTER = 0x8769;
const TAG_DATETIME_ORIGINAL = 0x9003;
const TAG_DATETIME_DIGITIZED = 0x9004;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Parses standard EXIF date strings such as "2026:12:28 17:42:10" or "2026-12-28T17:42:10".
 */
export function parseExifDateString(raw: string): string | null {
  const cleaned = raw.replace(/\0/g, "").trim();
  const match = cleaned.match(
    /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})(?:[\sT]\d{2}:\d{2}(?::\d{2})?)?/
  );
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function readUInt16(buf: Buffer, offset: number, littleEndian: boolean): number {
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset);
}

function readUInt32(buf: Buffer, offset: number, littleEndian: boolean): number {
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

interface ParsedIfdTags {
  exifIfdOffset?: number;
  dateTime?: string;
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
}

function readAsciiValue(
  buf: Buffer,
  tiffStart: number,
  tiffEnd: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): string | null {
  if (count <= 0 || count > 256) return null;
  let dataStart: number;
  if (count <= 4) {
    dataStart = entryOffset + 8;
  } else {
    const relOffset = readUInt32(buf, entryOffset + 8, littleEndian);
    dataStart = tiffStart + relOffset;
  }
  if (dataStart < tiffStart || dataStart + count > tiffEnd) return null;
  return buf.toString("ascii", dataStart, dataStart + count).replace(/\0+$/, "").trim();
}

function parseIfd(
  buf: Buffer,
  tiffStart: number,
  tiffEnd: number,
  ifdRelOffset: number,
  littleEndian: boolean
): ParsedIfdTags {
  const result: ParsedIfdTags = {};
  const ifdOffset = tiffStart + ifdRelOffset;
  if (ifdOffset < tiffStart || ifdOffset + 2 > tiffEnd) return result;

  const entryCount = readUInt16(buf, ifdOffset, littleEndian);
  if (entryCount > 256) return result;

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifdOffset + 2 + i * 12;
    if (entryOffset + 12 > tiffEnd) break;

    const tag = readUInt16(buf, entryOffset, littleEndian);
    const type = readUInt16(buf, entryOffset + 2, littleEndian);
    const count = readUInt32(buf, entryOffset + 4, littleEndian);

    if (tag === TAG_EXIF_IFD_POINTER && (type === 4 || type === 13) && count === 1) {
      result.exifIfdOffset = readUInt32(buf, entryOffset + 8, littleEndian);
    } else if (type === 2) {
      // ASCII
      if (tag === TAG_DATETIME) {
        result.dateTime =
          readAsciiValue(buf, tiffStart, tiffEnd, entryOffset, count, littleEndian) ??
          undefined;
      } else if (tag === TAG_DATETIME_ORIGINAL) {
        result.dateTimeOriginal =
          readAsciiValue(buf, tiffStart, tiffEnd, entryOffset, count, littleEndian) ??
          undefined;
      } else if (tag === TAG_DATETIME_DIGITIZED) {
        result.dateTimeDigitized =
          readAsciiValue(buf, tiffStart, tiffEnd, entryOffset, count, littleEndian) ??
          undefined;
      }
    }
  }

  return result;
}

function extractDateFromTiffBlock(
  buf: Buffer,
  tiffStart: number,
  tiffLength: number
): ExtractedExifDate | null {
  const tiffEnd = Math.min(buf.length, tiffStart + tiffLength);
  if (tiffStart < 0 || tiffStart + 8 > tiffEnd) return null;

  const b0 = buf[tiffStart];
  const b1 = buf[tiffStart + 1];
  let littleEndian: boolean;
  if (b0 === 0x49 && b1 === 0x49) {
    littleEndian = true; // "II"
  } else if (b0 === 0x4d && b1 === 0x4d) {
    littleEndian = false; // "MM"
  } else {
    return null;
  }

  const magic = readUInt16(buf, tiffStart + 2, littleEndian);
  if (magic !== 42) return null;

  const ifd0Offset = readUInt32(buf, tiffStart + 4, littleEndian);
  const ifd0 = parseIfd(buf, tiffStart, tiffEnd, ifd0Offset, littleEndian);

  let exifSub: ParsedIfdTags = {};
  if (ifd0.exifIfdOffset !== undefined) {
    exifSub = parseIfd(buf, tiffStart, tiffEnd, ifd0.exifIfdOffset, littleEndian);
  }

  // Prefer photo capture timestamp (DateTimeOriginal) -> Digitized -> Modify DateTime
  const candidates: Array<{ tag: ExifDateTagName; raw?: string }> = [
    { tag: "DateTimeOriginal", raw: exifSub.dateTimeOriginal ?? ifd0.dateTimeOriginal },
    { tag: "DateTimeDigitized", raw: exifSub.dateTimeDigitized ?? ifd0.dateTimeDigitized },
    { tag: "DateTime", raw: ifd0.dateTime ?? exifSub.dateTime },
  ];

  for (const candidate of candidates) {
    if (!candidate.raw) continue;
    const parsed = parseExifDateString(candidate.raw);
    if (parsed) {
      return {
        date: parsed,
        rawValue: candidate.raw,
        tag: candidate.tag,
      };
    }
  }

  return null;
}

function extractFromJpeg(buf: Buffer): ExtractedExifDate | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;

  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.length) break;

    const marker = buf[offset];
    offset += 1;

    // SOS (Start of Scan) or EOI — no metadata segments follow
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > buf.length) break;
    const segLen = buf.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buf.length) break;

    if (marker === 0xe1 && segLen >= 14) {
      // APP1: check for "Exif\0\0"
      const payloadStart = offset + 2;
      if (buf.toString("ascii", payloadStart, payloadStart + 6) === "Exif\0\0") {
        const result = extractDateFromTiffBlock(
          buf,
          payloadStart + 6,
          segLen - 8
        );
        if (result) return result;
      }
    }

    offset += segLen;
  }

  return null;
}

function extractFromPng(buf: Buffer): ExtractedExifDate | null {
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 16 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;

  let offset = 8;
  while (offset + 12 <= buf.length) {
    const chunkLen = buf.readUInt32BE(offset);
    const chunkType = buf.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    if (dataStart + chunkLen + 4 > buf.length) break;

    if (chunkType === "eXIf" && chunkLen >= 8) {
      // PNG eXIf contains raw TIFF bytes (or occasionally prefixed with Exif\0\0)
      const hasPrefix =
        chunkLen >= 14 &&
        buf.toString("ascii", dataStart, dataStart + 6) === "Exif\0\0";
      const result = extractDateFromTiffBlock(
        buf,
        hasPrefix ? dataStart + 6 : dataStart,
        hasPrefix ? chunkLen - 6 : chunkLen
      );
      if (result) return result;
    }

    offset = dataStart + chunkLen + 4;
  }

  return null;
}

function extractFromWebp(buf: Buffer): ExtractedExifDate | null {
  if (
    buf.length < 16 ||
    buf.toString("ascii", 0, 4) !== "RIFF" ||
    buf.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const fourCC = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (dataStart + chunkSize > buf.length) break;

    if (fourCC === "EXIF" && chunkSize >= 8) {
      const hasPrefix =
        chunkSize >= 14 &&
        buf.toString("ascii", dataStart, dataStart + 6) === "Exif\0\0";
      const result = extractDateFromTiffBlock(
        buf,
        hasPrefix ? dataStart + 6 : dataStart,
        hasPrefix ? chunkSize - 6 : chunkSize
      );
      if (result) return result;
    }

    // RIFF chunks are padded to even byte boundaries
    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  return null;
}

/**
 * Fallback scanner for HEIC/HEIF ISO BMFF boxes or other containers embedding an "Exif\0\0" + TIFF block.
 */
function scanEmbeddedExifHeader(buf: Buffer): ExtractedExifDate | null {
  const marker = Buffer.from("Exif\0\0", "ascii");
  let searchFrom = 0;

  while (searchFrom < buf.length - 14) {
    const idx = buf.indexOf(marker, searchFrom);
    if (idx === -1) break;
    const tiffStart = idx + 6;
    const result = extractDateFromTiffBlock(
      buf,
      tiffStart,
      Math.min(buf.length - tiffStart, 256 * 1024)
    );
    if (result) return result;
    searchFrom = idx + 6;
  }

  return null;
}

/**
 * Extracts a capture/creation date (YYYY-MM-DD) from an image buffer's EXIF metadata.
 * Supports JPEG, PNG, WebP, and HEIC/HEIF without external native dependencies.
 */
export function extractExifDateFromBuffer(
  buffer?: Buffer,
  mimeType?: string
): ExtractedExifDate | null {
  if (!buffer || buffer.length < 12) return null;
  const mime = (mimeType ?? "").toLowerCase();
  if (mime === "application/pdf") return null;

  try {
    if (mime === "image/jpeg" || mime === "image/jpg" || (buffer[0] === 0xff && buffer[1] === 0xd8)) {
      const jpg = extractFromJpeg(buffer);
      if (jpg) return jpg;
    }
    if (mime === "image/png" || buffer[0] === 0x89) {
      const png = extractFromPng(buffer);
      if (png) return png;
    }
    if (mime === "image/webp" || buffer.toString("ascii", 0, 4) === "RIFF") {
      const webp = extractFromWebp(buffer);
      if (webp) return webp;
    }
    return scanEmbeddedExifHeader(buffer);
  } catch {
    return null;
  }
}
