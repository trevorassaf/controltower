import { NextRequest, NextResponse } from "next/server";
import {
  clearPendingForwardingConfirmation,
  ingestDoorDashEmail,
  parseRawMimeEmail,
  verifyInboundSecret,
} from "@/lib/groceries/doordash-inbound";
import { getServerSession } from "@/lib/session";

interface InboundJsonPayload {
  // Generic / Cloudflare Email Worker
  messageId?: string;
  from?: string;
  subject?: string;
  date?: string;
  text?: string;
  html?: string;
  rawEmail?: string;
  raw?: string;
  // Postmark Inbound format
  MessageID?: string;
  From?: string;
  Subject?: string;
  Date?: string;
  TextBody?: string;
  HtmlBody?: string;
  // Resend Inbound webhook envelope
  type?: string;
  data?: {
    email_id?: string;
    from?: string;
    subject?: string;
    created_at?: string;
    text?: string;
    html?: string;
  };
}

function extractProvidedSecret(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  const headerSecret = request.headers.get("x-inbound-secret")?.trim();
  if (headerSecret) return headerSecret;
  return request.nextUrl.searchParams.get("token")?.trim() || null;
}

/**
 * Webhook endpoint for inbound forwarded DoorDash emails (and Gmail forwarding confirmation).
 * Supports Cloudflare Email Workers, Postmark Inbound, Resend Inbound, Mailgun/SendGrid form posts,
 * and raw RFC-822 MIME bodies — authenticated via DOORDASH_INBOUND_SECRET.
 */
export async function POST(request: NextRequest) {
  if (!process.env.DOORDASH_INBOUND_SECRET?.trim()) {
    return NextResponse.json(
      { error: "DOORDASH_INBOUND_SECRET is not configured on the server." },
      { status: 503 }
    );
  }

  const providedSecret = extractProvidedSecret(request);
  if (!verifyInboundSecret(providedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    let messageId = "";
    let from = "";
    let subject = "";
    let date = "";
    let text = "";
    let html = "";

    if (contentType.includes("application/json")) {
      const body = (await request.json()) as InboundJsonPayload;
      const rawMime = body.rawEmail || body.raw;
      if (typeof rawMime === "string" && rawMime.trim()) {
        const parsed = parseRawMimeEmail(rawMime);
        messageId = body.messageId || parsed.messageId;
        from = body.from || parsed.from;
        subject = body.subject || parsed.subject;
        date = body.date || parsed.date;
        text = body.text || parsed.text;
        html = body.html || parsed.html;
      } else if (body.data && typeof body.data === "object") {
        // Resend webhook envelope
        messageId = body.data.email_id || "";
        from = body.data.from || "";
        subject = body.data.subject || "";
        date = body.data.created_at || "";
        text = body.data.text || "";
        html = body.data.html || "";
        // If Resend webhook only sent email_id metadata, fetch full email content if RESEND_API_KEY is set
        if (!text && !html && body.data.email_id && process.env.RESEND_API_KEY?.trim()) {
          const r = await fetch(
            `https://api.resend.com/emails/receiving/${encodeURIComponent(
              body.data.email_id
            )}`,
            {
              headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
              },
              cache: "no-store",
            }
          );
          if (r.ok) {
            const full = (await r.json()) as { text?: string; html?: string };
            text = full.text || "";
            html = full.html || "";
          }
        }
      } else {
        messageId = body.messageId || body.MessageID || "";
        from = body.from || body.From || "";
        subject = body.subject || body.Subject || "";
        date = body.date || body.Date || "";
        text = body.text || body.TextBody || "";
        html = body.html || body.HtmlBody || "";
      }
    } else if (
      contentType.includes("multipart/form-data") ||
      contentType.includes("application/x-www-form-urlencoded")
    ) {
      const formData = await request.formData();
      const str = (...keys: string[]) => {
        for (const k of keys) {
          const v = formData.get(k);
          if (typeof v === "string" && v.trim()) return v;
        }
        return "";
      };
      const rawMime = str("email", "body-mime", "raw");
      if (rawMime) {
        const parsed = parseRawMimeEmail(rawMime);
        messageId = str("Message-Id", "message-id") || parsed.messageId;
        from = str("from", "sender", "From") || parsed.from;
        subject = str("subject", "Subject") || parsed.subject;
        date = str("Date", "date") || parsed.date;
        text = str("body-plain", "text", "stripped-text") || parsed.text;
        html = str("body-html", "html", "stripped-html") || parsed.html;
      } else {
        messageId = str("Message-Id", "message-id");
        from = str("from", "sender", "From");
        subject = str("subject", "Subject");
        date = str("Date", "date");
        text = str("body-plain", "text", "stripped-text");
        html = str("body-html", "html", "stripped-html");
      }
    } else {
      // Raw RFC-822 / .eml payload
      const rawText = await request.text();
      const parsed = parseRawMimeEmail(rawText);
      messageId = parsed.messageId;
      from = parsed.from;
      subject = parsed.subject;
      date = parsed.date;
      text = parsed.text || rawText;
      html = parsed.html;
    }

    const outcome = await ingestDoorDashEmail({
      messageId,
      from,
      subject,
      date,
      text,
      html,
      prefix: "inbound",
    });

    return NextResponse.json(
      {
        ok: true,
        status: outcome.status,
        receiptId: outcome.receipt?.id ?? null,
        reason: outcome.reason ?? null,
      },
      { status: outcome.status === "imported" ? 201 : 200 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process inbound email";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * Authenticated dismiss endpoint for clearing a completed Gmail forwarding confirmation notice.
 */
export async function DELETE(request: NextRequest) {
  void request.url;
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  clearPendingForwardingConfirmation();
  return NextResponse.json({ cleared: true });
}
