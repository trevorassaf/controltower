import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleAuthUrl,
  createOAuthTxToken,
  getAuthConfigStatus,
  OAUTH_TX_COOKIE_NAME,
  OAUTH_TX_TTL_SECONDS,
  resolveRequestOrigin,
  sanitizeNextPath,
  shouldUseSecureCookies,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  const origin = resolveRequestOrigin(request.headers, request.nextUrl.origin);
  const config = getAuthConfigStatus();

  if (!config.configured) {
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", "config_missing");
    return NextResponse.redirect(loginUrl);
  }

  const nextPath = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
  const driveSync = request.nextUrl.searchParams.get("drive_sync") === "1";
  const gmailSync = request.nextUrl.searchParams.get("gmail_sync") === "1";
  const { token, payload, codeChallenge } = createOAuthTxToken(nextPath, {
    driveSync,
    gmailSync,
  });
  const googleAuthUrl = buildGoogleAuthUrl({
    origin,
    state: payload.state,
    nonce: payload.nonce,
    codeChallenge,
    driveSync,
    gmailSync,
  });

  const response = NextResponse.redirect(googleAuthUrl);
  response.cookies.set(OAUTH_TX_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookies(origin),
    path: "/",
    maxAge: OAUTH_TX_TTL_SECONDS,
  });

  return response;
}
