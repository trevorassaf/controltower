import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "ct_session";
export const OAUTH_TX_COOKIE_NAME = "ct_oauth_tx";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const OAUTH_TX_TTL_SECONDS = 60 * 10; // 10 minutes

export interface SessionUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

interface SessionPayload extends SessionUser {
  iat: number;
  exp: number;
}

export interface OAuthTxPayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  next: string;
  driveSync?: boolean;
  gmailSync?: boolean;
  exp: number;
}

export interface AuthConfigStatus {
  configured: boolean;
  missing: string[];
}

function getEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function getAuthConfigStatus(): AuthConfigStatus {
  const missing: string[] = [];
  if (!getEnv("GOOGLE_CLIENT_ID")) missing.push("GOOGLE_CLIENT_ID");
  if (!getEnv("GOOGLE_CLIENT_SECRET")) missing.push("GOOGLE_CLIENT_SECRET");
  if (!getEnv("AUTH_SECRET")) missing.push("AUTH_SECRET");
  return {
    configured: missing.length === 0,
    missing,
  };
}

function getSigningSecret(): string {
  const secret = getEnv("AUTH_SECRET");
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured");
  }
  return secret;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

function signToken<T extends object>(payload: T): string {
  const secret = getSigningSecret();
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function verifyToken<T extends { exp?: number }>(token: string | undefined): T | null {
  if (!token) return null;
  const secret = getEnv("AUTH_SECRET");
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as T;
    if (typeof parsed.exp !== "number" || parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createSessionToken(user: SessionUser): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: user.sub,
    email: user.email,
    name: user.name,
    picture: user.picture,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  return signToken(payload);
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  const payload = verifyToken<SessionPayload>(token);
  if (!payload || !payload.sub || !payload.email) return null;
  return {
    sub: payload.sub,
    email: payload.email,
    name: payload.name || payload.email,
    picture: payload.picture,
  };
}

export function createOAuthTxToken(
  next: string,
  options?: { driveSync?: boolean; gmailSync?: boolean }
): {
  token: string;
  payload: OAuthTxPayload;
  codeChallenge: string;
} {
  const state = crypto.randomBytes(32).toString("base64url");
  const nonce = crypto.randomBytes(32).toString("base64url");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const payload: OAuthTxPayload = {
    state,
    nonce,
    codeVerifier,
    next: sanitizeNextPath(next),
    driveSync: options?.driveSync ? true : undefined,
    gmailSync: options?.gmailSync ? true : undefined,
    exp: Math.floor(Date.now() / 1000) + OAUTH_TX_TTL_SECONDS,
  };

  return {
    token: signToken(payload),
    payload,
    codeChallenge,
  };
}

export function verifyOAuthTxToken(token: string | undefined): OAuthTxPayload | null {
  const payload = verifyToken<OAuthTxPayload>(token);
  if (!payload || !payload.state || !payload.nonce || !payload.codeVerifier) {
    return null;
  }
  return payload;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sanitizeNextPath(input: string | null | undefined): string {
  if (!input) return "/";
  const trimmed = input.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/";
  }
  if (trimmed === "/login" || trimmed.startsWith("/login?") || trimmed.startsWith("/api/auth")) {
    return "/";
  }
  return trimmed;
}

export function resolveRequestOrigin(headers: Headers, fallbackOrigin?: string): string {
  const configured = getEnv("AUTH_URL").replace(/\/+$/, "");
  if (configured) return configured;

  const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headers.get("host")?.trim();

  if (host) {
    const proto = forwardedProto || (fallbackOrigin?.startsWith("https:") ? "https" : "http");
    return `${proto}://${host}`;
  }

  return (fallbackOrigin || "http://localhost:3000").replace(/\/+$/, "");
}

export function shouldUseSecureCookies(origin: string): boolean {
  const override = getEnv("AUTH_COOKIE_SECURE").toLowerCase();
  if (override === "true" || override === "1") return true;
  if (override === "false" || override === "0") return false;
  return origin.startsWith("https://");
}

export function buildGoogleAuthUrl(params: {
  origin: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  driveSync?: boolean;
  gmailSync?: boolean;
}): string {
  const clientId = getEnv("GOOGLE_CLIENT_ID");
  const redirectUri = `${params.origin}/api/auth/google/callback`;

  const scopeParts = ["openid", "email", "profile"];
  if (params.driveSync) {
    scopeParts.push(
      "https://www.googleapis.com/auth/drive.readonly",
      "https://www.googleapis.com/auth/spreadsheets"
    );
  }
  if (params.gmailSync) {
    scopeParts.push("https://www.googleapis.com/auth/gmail.readonly");
  }
  const scopes = scopeParts.join(" ");
  const needsOfflineSync = Boolean(params.driveSync || params.gmailSync);

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes);
  url.searchParams.set("state", params.state);
  url.searchParams.set("nonce", params.nonce);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (needsOfflineSync) {
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("include_granted_scopes", "true");
    url.searchParams.set("prompt", "consent");
  } else {
    url.searchParams.set("prompt", "select_account");
  }
  return url.toString();
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

export interface GoogleOAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
}

interface GoogleIdTokenClaims {
  iss?: string;
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  nonce?: string;
  exp?: number;
  hd?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  hd?: string;
}

function decodeJwtPayload<T>(jwt: string): T | null {
  const parts = jwt.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    return JSON.parse(base64UrlDecode(parts[1])) as T;
  } catch {
    return null;
  }
}

export function isAccountAuthorized(email: string, hostedDomain?: string): boolean {
  const allowedEmailsRaw = getEnv("ALLOWED_EMAILS");
  const allowedDomainsRaw = getEnv("ALLOWED_DOMAINS");

  if (!allowedEmailsRaw && !allowedDomainsRaw) {
    return true;
  }

  const normalizedEmail = email.toLowerCase();

  if (allowedEmailsRaw) {
    const allowedEmails = allowedEmailsRaw
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    if (allowedEmails.includes(normalizedEmail)) {
      return true;
    }
  }

  if (allowedDomainsRaw) {
    const allowedDomains = allowedDomainsRaw
      .split(",")
      .map((item) => item.trim().toLowerCase().replace(/^@/, ""))
      .filter(Boolean);
    const emailDomain = normalizedEmail.split("@")[1] ?? "";
    const hd = hostedDomain?.toLowerCase() ?? "";
    if (
      (emailDomain && allowedDomains.includes(emailDomain)) ||
      (hd && allowedDomains.includes(hd))
    ) {
      return true;
    }
  }

  return false;
}

export async function exchangeGoogleCodeForUser(params: {
  code: string;
  codeVerifier: string;
  expectedNonce: string;
  origin: string;
}): Promise<
  | { ok: true; user: SessionUser; tokens: GoogleOAuthTokens }
  | { ok: false; code: "token_exchange_failed" | "invalid_token" | "unverified_email" | "unauthorized_account" }
> {
  const clientId = getEnv("GOOGLE_CLIENT_ID");
  const clientSecret = getEnv("GOOGLE_CLIENT_SECRET");
  const redirectUri = `${params.origin}/api/auth/google/callback`;

  const body = new URLSearchParams({
    code: params.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    return { ok: false, code: "token_exchange_failed" };
  }

  const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenData.id_token || !tokenData.access_token) {
    return { ok: false, code: "invalid_token" };
  }

  const claims = decodeJwtPayload<GoogleIdTokenClaims>(tokenData.id_token);
  const validIssuers = new Set(["https://accounts.google.com", "accounts.google.com"]);
  const now = Math.floor(Date.now() / 1000);

  if (
    !claims ||
    !claims.iss ||
    !validIssuers.has(claims.iss) ||
    claims.aud !== clientId ||
    typeof claims.exp !== "number" ||
    claims.exp <= now ||
    !claims.nonce ||
    !timingSafeStringEqual(claims.nonce, params.expectedNonce)
  ) {
    return { ok: false, code: "invalid_token" };
  }

  // Fetch canonical profile directly from Google's OIDC UserInfo endpoint
  let userInfo: GoogleUserInfo = {};
  try {
    const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
    });
    if (userInfoRes.ok) {
      userInfo = (await userInfoRes.json()) as GoogleUserInfo;
    }
  } catch {
    // Fallback to validated ID token claims received directly over TLS from Google
  }

  const sub = userInfo.sub || claims.sub;
  const email = userInfo.email || claims.email;
  const emailVerified = userInfo.email_verified ?? claims.email_verified;
  const name = userInfo.name || claims.name || email || "Operator";
  const picture = userInfo.picture || claims.picture;
  const hd = userInfo.hd || claims.hd;

  if (!sub || !email) {
    return { ok: false, code: "invalid_token" };
  }

  if (emailVerified !== true) {
    return { ok: false, code: "unverified_email" };
  }

  if (!isAccountAuthorized(email, hd)) {
    return { ok: false, code: "unauthorized_account" };
  }

  return {
    ok: true,
    user: {
      sub,
      email,
      name,
      picture,
    },
    tokens: {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt: Math.floor(Date.now() / 1000) + (tokenData.expires_in ?? 3500),
      scope: tokenData.scope,
    },
  };
}
