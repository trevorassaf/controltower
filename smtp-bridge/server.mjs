import fs from "node:fs";
import net from "node:net";
import tls from "node:tls";

const SMTP_PORT = Number(process.env.SMTP_PORT || 25);
const SMTP_HOSTNAME = (process.env.SMTP_HOSTNAME || "allicinlabs.com").trim();
const ALLOWED_RECIPIENTS = new Set(
  (process.env.SMTP_ALLOWED_RECIPIENT || "doordash@allicinlabs.com")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);
const WEBHOOK_URL = (
  process.env.DOORDASH_WEBHOOK_URL ||
  "http://web:3000/api/groceries/doordash/inbound"
).trim();
const INBOUND_SECRET = (process.env.DOORDASH_INBOUND_SECRET || "").trim();
const TLS_CERT_PATH =
  process.env.SMTP_TLS_CERT_PATH ||
  `/caddy_data/caddy/certificates/acme-v02.api.letsencrypt.org-directory/${SMTP_HOSTNAME}/${SMTP_HOSTNAME}.crt`;
const TLS_KEY_PATH =
  process.env.SMTP_TLS_KEY_PATH ||
  `/caddy_data/caddy/certificates/acme-v02.api.letsencrypt.org-directory/${SMTP_HOSTNAME}/${SMTP_HOSTNAME}.key`;

const MAX_MESSAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const IDLE_TIMEOUT_MS = 30_000;
const MAX_CONCURRENT_CONNECTIONS = 25;

let activeConnections = 0;

function loadTlsCredentials() {
  try {
    if (fs.existsSync(TLS_CERT_PATH) && fs.existsSync(TLS_KEY_PATH)) {
      return {
        cert: fs.readFileSync(TLS_CERT_PATH),
        key: fs.readFileSync(TLS_KEY_PATH),
      };
    }
  } catch (err) {
    console.warn("[smtp-bridge] Failed reading TLS certs:", err.message);
  }
  return null;
}

function extractAddress(arg) {
  const angle = arg.match(/<([^>]*)>/);
  const raw = angle ? angle[1] : arg.split(/\s+/)[0] || "";
  return raw.trim().toLowerCase();
}

async function deliverToWebhook(rawEmailBuffer, envelope) {
  if (!INBOUND_SECRET) {
    console.error("[smtp-bridge] DOORDASH_INBOUND_SECRET is not set!");
    return { ok: false, temporary: true, detail: "Server secret not configured" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${INBOUND_SECRET}`,
        "Content-Type": "message/rfc822",
        "X-SMTP-Mail-From": envelope.mailFrom || "",
        "X-SMTP-Rcpt-To": envelope.rcptTo.join(","),
      },
      body: rawEmailBuffer,
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    if (res.ok) {
      console.log(
        `[smtp-bridge] Delivered (${rawEmailBuffer.byteLength}B) from=${envelope.mailFrom} to=${envelope.rcptTo.join(",")} -> HTTP ${res.status} ${text.slice(0, 160)}`
      );
      return { ok: true, temporary: false, detail: text };
    }
    const temporary = res.status >= 500 || res.status === 429;
    console.warn(
      `[smtp-bridge] Webhook rejected HTTP ${res.status}: ${text.slice(0, 200)}`
    );
    return { ok: false, temporary, detail: `HTTP ${res.status}` };
  } catch (err) {
    console.warn(
      "[smtp-bridge] Webhook unreachable (temporary):",
      err instanceof Error ? err.message : String(err)
    );
    return { ok: false, temporary: true, detail: "Upstream unreachable" };
  } finally {
    clearTimeout(timeout);
  }
}

function attachSmtpSession(rawSocket) {
  activeConnections += 1;
  let socket = rawSocket;
  let isTls = false;
  let inDataMode = false;
  let closed = false;
  let lineBuffer = Buffer.alloc(0);
  let dataChunks = [];
  let dataBytes = 0;
  let dataTooLarge = false;
  let envelope = { mailFrom: null, rcptTo: [] };

  const writeLine = (line) => {
    if (closed || socket.destroyed) return;
    socket.write(`${line}\r\n`);
  };

  const resetEnvelope = () => {
    envelope = { mailFrom: null, rcptTo: [] };
    dataChunks = [];
    dataBytes = 0;
    dataTooLarge = false;
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    activeConnections = Math.max(0, activeConnections - 1);
  };

  const bindSocketEvents = (sock) => {
    sock.setTimeout(IDLE_TIMEOUT_MS);
    sock.on("timeout", () => {
      writeLine("421 4.4.2 Idle timeout");
      sock.end();
    });
    sock.on("error", () => {
      sock.destroy();
    });
    sock.on("close", () => {
      if (sock === socket) cleanup();
    });
    sock.on("data", (chunk) => {
      if (sock !== socket || closed) return;
      lineBuffer = Buffer.concat([lineBuffer, chunk]);
      void processBuffer();
    });
  };

  let processing = false;
  const processBuffer = async () => {
    if (processing) return;
    processing = true;
    try {
      while (!closed && !socket.destroyed) {
        const nlIdx = lineBuffer.indexOf("\n");
        if (nlIdx === -1) {
          if (lineBuffer.byteLength > 64 * 1024 && !inDataMode) {
            writeLine("500 5.5.2 Command line too long");
            socket.end();
            return;
          }
          break;
        }

        const rawLineBuf = lineBuffer.subarray(0, nlIdx + 1);
        lineBuffer = lineBuffer.subarray(nlIdx + 1);

        // Strip trailing \r\n or \n
        const lineStr = rawLineBuf
          .toString("utf8")
          .replace(/\r?\n$/, "");

        if (inDataMode) {
          if (lineStr === ".") {
            inDataMode = false;
            if (dataTooLarge) {
              writeLine("552 5.3.4 Message size exceeds fixed maximum (5MB)");
              resetEnvelope();
              continue;
            }
            const rawEmail = Buffer.concat(dataChunks);
            const currentEnvelope = {
              mailFrom: envelope.mailFrom,
              rcptTo: [...envelope.rcptTo],
            };
            resetEnvelope();

            const result = await deliverToWebhook(rawEmail, currentEnvelope);
            if (result.ok) {
              writeLine("250 2.0.0 OK message accepted");
            } else if (result.temporary) {
              writeLine("451 4.3.0 Temporary local error - please try again");
            } else {
              writeLine("550 5.7.1 Message rejected by receiver");
            }
            continue;
          }

          if (!dataTooLarge) {
            // RFC 5321 dot-unstuffing
            const unstuffed = lineStr.startsWith("..")
              ? lineStr.slice(1)
              : lineStr;
            const outBuf = Buffer.from(`${unstuffed}\r\n`, "utf8");
            dataBytes += outBuf.byteLength;
            if (dataBytes > MAX_MESSAGE_BYTES) {
              dataTooLarge = true;
              dataChunks = [];
            } else {
              dataChunks.push(outBuf);
            }
          }
          continue;
        }

        const trimmed = lineStr.trim();
        if (!trimmed) continue;
        const spaceIdx = trimmed.indexOf(" ");
        const cmd = (
          spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)
        ).toUpperCase();
        const arg = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();

        if (cmd === "EHLO") {
          const canTls = !isTls && Boolean(loadTlsCredentials());
          writeLine(`250-${SMTP_HOSTNAME} Hello`);
          writeLine(`250-SIZE ${MAX_MESSAGE_BYTES}`);
          writeLine("250-8BITMIME");
          if (canTls) {
            writeLine("250-STARTTLS");
          }
          writeLine("250 SMTPUTF8");
        } else if (cmd === "HELO") {
          writeLine(`250 ${SMTP_HOSTNAME}`);
        } else if (cmd === "STARTTLS") {
          if (isTls) {
            writeLine("503 5.5.1 TLS already active");
            continue;
          }
          const creds = loadTlsCredentials();
          if (!creds) {
            writeLine("454 4.7.0 TLS not currently available");
            continue;
          }
          writeLine("220 2.0.0 Ready to start TLS");
          lineBuffer = Buffer.alloc(0);
          resetEnvelope();

          const oldSocket = socket;
          oldSocket.removeAllListeners("data");
          oldSocket.removeAllListeners("timeout");

          const tlsSocket = new tls.TLSSocket(oldSocket, {
            isServer: true,
            cert: creds.cert,
            key: creds.key,
            minVersion: "TLSv1.2",
          });
          isTls = true;
          socket = tlsSocket;
          bindSocketEvents(tlsSocket);
          break;
        } else if (cmd === "MAIL") {
          const match = arg.match(/^FROM:\s*(.+)$/i);
          if (!match) {
            writeLine("501 5.5.4 Syntax: MAIL FROM:<address>");
            continue;
          }
          resetEnvelope();
          envelope.mailFrom = extractAddress(match[1]);
          writeLine("250 2.1.0 OK");
        } else if (cmd === "RCPT") {
          if (envelope.mailFrom === null) {
            writeLine("503 5.5.1 Need MAIL command first");
            continue;
          }
          const match = arg.match(/^TO:\s*(.+)$/i);
          if (!match) {
            writeLine("501 5.5.4 Syntax: RCPT TO:<address>");
            continue;
          }
          const rcpt = extractAddress(match[1]);
          if (!ALLOWED_RECIPIENTS.has(rcpt)) {
            console.log(`[smtp-bridge] Rejected disallowed recipient: ${rcpt}`);
            writeLine("550 5.1.1 Mailbox does not exist");
            continue;
          }
          if (!envelope.rcptTo.includes(rcpt)) {
            envelope.rcptTo.push(rcpt);
          }
          writeLine("250 2.1.5 OK");
        } else if (cmd === "DATA") {
          if (envelope.rcptTo.length === 0) {
            writeLine("503 5.5.1 Need valid RCPT TO first");
            continue;
          }
          inDataMode = true;
          dataChunks = [];
          dataBytes = 0;
          dataTooLarge = false;
          writeLine("354 End data with <CR><LF>.<CR><LF>");
        } else if (cmd === "RSET") {
          resetEnvelope();
          writeLine("250 2.0.0 OK");
        } else if (cmd === "NOOP") {
          writeLine("250 2.0.0 OK");
        } else if (cmd === "QUIT") {
          writeLine("221 2.0.0 Bye");
          socket.end();
          return;
        } else {
          writeLine("502 5.5.1 Command not implemented");
        }
      }
    } finally {
      processing = false;
    }
  };

  bindSocketEvents(rawSocket);
  writeLine(`220 ${SMTP_HOSTNAME} ESMTP ControlTower Inbound`);
}

const server = net.createServer((socket) => {
  if (activeConnections >= MAX_CONCURRENT_CONNECTIONS) {
    socket.end("421 4.7.0 Too many connections, try again later\r\n");
    return;
  }
  attachSmtpSession(socket);
});

server.listen(SMTP_PORT, "0.0.0.0", () => {
  const hasTls = Boolean(loadTlsCredentials());
  console.log(
    `[smtp-bridge] Listening on 0.0.0.0:${SMTP_PORT} for [${Array.from(
      ALLOWED_RECIPIENTS
    ).join(", ")}] -> ${WEBHOOK_URL} (STARTTLS=${hasTls ? "enabled" : "pending cert"})`
  );
});
