// ============================================================
// Deployment branding — product name + per-client white-label.
//
// All values come from build-time `NEXT_PUBLIC_*` env (inlined by
// Next, same contract as NEXT_PUBLIC_APP_LOCALE — change them and
// rebuild). Safe to import from both server and client code.
//
//   NEXT_PUBLIC_BRAND_NAME      Product wordmark. Default "WAPERO".
//   NEXT_PUBLIC_BRAND_LOGO_URL  Product logo. Default "/wapero-logo.svg"
//                               (drop the file in /public).
//   NEXT_PUBLIC_CLIENT_NAME     The client/operator this deployment is
//                               for. Shown in the tab title and sidebar.
//   NEXT_PUBLIC_CLIENT_LOGO_URL Optional client logo shown in the
//                               sidebar next to the product mark.
//   NEXT_PUBLIC_DISABLE_SIGNUP  "true" hides the "create account" link
//                               and blocks the public /signup route
//                               (invited teammates via ?invite= still
//                               work). See middleware.ts + the auth pages.
// ============================================================

export const BRAND_NAME = process.env.NEXT_PUBLIC_BRAND_NAME || 'WAPERO';

export const BRAND_LOGO_SRC =
  process.env.NEXT_PUBLIC_BRAND_LOGO_URL || '/wapero-logo.svg';

export const CLIENT_NAME = process.env.NEXT_PUBLIC_CLIENT_NAME || '';

export const CLIENT_LOGO_URL = process.env.NEXT_PUBLIC_CLIENT_LOGO_URL || '';

/**
 * The browser tab / document title. Client name first so a multi-client
 * operator can tell deployments apart at a glance, product brand as the
 * suffix — e.g. "Acme Corp — WAPERO". Falls back to the brand alone when
 * no client is configured.
 */
export function appTitle(): string {
  return CLIENT_NAME ? `${CLIENT_NAME} — ${BRAND_NAME}` : BRAND_NAME;
}

/**
 * The logo used for the favicon and the auth-page (login/signup) mark:
 * the client's own logo when white-labelled, otherwise the product logo.
 */
export function brandIconUrl(): string {
  return CLIENT_LOGO_URL || BRAND_LOGO_SRC;
}

/**
 * When true, public self-registration is turned off: the "create
 * account" link is hidden and the /signup route is blocked for anyone
 * without an invite token. Invited teammates (/signup?invite=…) are
 * unaffected, so team onboarding still works on a locked-down deploy.
 */
export const SIGNUP_DISABLED =
  process.env.NEXT_PUBLIC_DISABLE_SIGNUP === 'true';
