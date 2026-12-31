import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  exchangeGoogleCodeForUser,
  getAuthConfigStatus,
  OAUTH_TX_COOKIE_NAME,
  resolveRequestOrigin,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  shouldUseSecureCookies,
  timingSafeStringEqual,
  verifyOAuthTxToken,
} from "@/lib/auth";
import { saveGmailTokens } from "@/lib/groceries/doordash-gmail";
import { saveGoogleDriveTokens } from "@/lib/vocab/google-sync";

function redirectWithError(origin: string, errorCode: string, clearTxCookie = true) {
  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("error", errorCode);
  const response = NextResponse.redirect(loginUrl);
  if (clearTxCookie) {
    response.cookies.set(OAUTH_TX_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: shouldUseSecureCookies(origin),
      path: "/",
      maxAge: 0,
    });
  }
  return response;
}

export async function GET(request: NextRequest) {
  const origin = resolveRequestOrigin(request.headers, request.nextUrl.origin);

  if (!getAuthConfigStatus().configured) {
    return redirectWithError(origin, "config_missing");
  }

  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError) {
    return redirectWithError(
      origin,
      providerError === "access_denied" ? "access_denied" : "oauth_error"
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const txToken = request.cookies.get(OAUTH_TX_COOKIE_NAME)?.value;
  const tx = verifyOAuthTxToken(txToken);

  if (!code || !state || !tx || !timingSafeStringEqual(state, tx.state)) {
    return redirectWithError(origin, "invalid_state");
  }

  const result = await exchangeGoogleCodeForUser({
    code,
    codeVerifier: tx.codeVerifier,
    expectedNonce: tx.nonce,
    origin,
  });

  if (!result.ok) {
    return redirectWithError(origin, result.code);
  }

  if (tx.driveSync) {
    saveGoogleDriveTokens({
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken,
      expiresAt: result.tokens.expiresAt,
      email: result.user.email,
      scope: result.tokens.scope,
    });
  }

  if (tx.gmailSync) {
    saveGmailTokens({
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken,
      expiresAt: result.tokens.expiresAt,
      email: result.user.email,
      scope: result.tokens.scope,
    });
  }

  const sessionToken = createSessionToken(result.user);
  const destination = new URL(tx.next || "/", origin);
  if (tx.driveSync) {
    destination.searchParams.set("drive_connected", "1");
  }
  if (tx.gmailSync) {
    destination.searchParams.set("gmail_connected", "1");
  }
  const secure = shouldUseSecureCookies(origin);

  const response = NextResponse.redirect(destination);
  response.cookies.set(OAUTH_TX_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  return response;
}
