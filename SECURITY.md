# Security Architecture — JSCTrainer 2.0

## Remediation of v1 Vulnerability

In v1, `api/data.ashx` accepted a `?user=` query string parameter without server-side authentication, and `AuthContext.jsx` decoded the Google JWT on the client via `atob()`.

In **JSCTrainer 2.0**, client-supplied user identifiers are **never** trusted for authentication or authorization.

## Authentication Flow

1. Client obtains a Google ID Token (`credential`) via Google Identity Services.
2. Client sends `POST /api/auth/google` (`.ashx?action=google`) with `{ credential }`.
3. Backend (`JscSecurity.VerifyGoogleIdToken`):
   - Parses JWT header (`alg == "RS256"`, non-empty `kid`).
   - Fetches and caches Google's JWKS public keys from `https://www.googleapis.com/oauth2/v3/certs`.
   - Verifies the RSA-SHA256 signature cryptographically.
   - Validates `iss` (`https://accounts.google.com` or `accounts.google.com`), `aud` against `AllowedGoogleClientIds`, `exp`, `nbf`, `sub`, and `email_verified`.
4. Backend upserts the user by `sub` and issues a signed **HMAC-SHA256 session JWT** (`iss: "jsctrainer"`, `aud: "jsctrainer-api"`, `sub`, `ver`, `jti`, `iat`, `exp`) using a server-only secret (`JSCTRAINER_AUTH_SECRET`, `web.config` `AuthSessionSecret`, or generated `App_Data/.auth_secret`).

## Authorization & Endpoint Hardening

- **Bearer Token Required**: `/api/sync`, `/api/data`, `/api/auth?action=me|refresh|logout|account`, and `/api/share` mutations all require `Authorization: Bearer <token>`.
- **Strict Ownership Isolation**: User identity is derived exclusively from the verified session token. If `?user=` or body `userId` attempts to reference any other user, the server responds with **`403 Forbidden`**.
- **Token Revocation & Account Deletion**: `POST /api/auth?action=logout` adds `jti` to `RevokedTokens`; `DELETE /api/auth?action=account` requires `{ confirm: "DELETE" }`, revokes the token, and erases all user data.
- **Input & Payload Protections**:
  - `MaxPayloadBytes` / `maxRequestLength` capped at 10 MB (`413 Payload Too Large`).
  - Strict JSON schema & collection allowlist validation (`routines`, `config`, `sessions`, `section_templates`) returning `400 Bad Request` on malformed payloads.
  - Sliding-window per-IP rate limiting (`429 Too Many Requests`).
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store` on API responses) and configurable CORS origin allowlist + optional `RequireHttps` enforcement.
- **Zero Secrets in Frontend**: Only the public Google OAuth Client ID and public Ad unit IDs are exposed to the client bundle.

