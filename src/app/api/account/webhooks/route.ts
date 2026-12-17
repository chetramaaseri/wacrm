// ============================================================
// /api/account/webhooks
//
//   GET  — list this account's webhook endpoints (safe columns only).
//   POST — register a new endpoint.
//
// These are the *dashboard* endpoints for the Settings → Webhooks
// panel, so they authenticate the normal way (cookie session) and go
// through the RLS client. Listing is open to any member (viewer+) —
// the roster is not secret; the signing secret is never in it. Creating
// is admin+ (an endpoint receives event payloads), enforced by both
// `requireRole('admin')` here and the `webhook_endpoints_insert` RLS
// policy.
//
// IMPORTANT: the plaintext signing secret is returned exactly ONCE, in
// the POST response. We persist only an AES-256-GCM-encrypted copy and
// sign deliveries with it server-side — the same one-time-reveal
// contract as the public API (/api/v1/webhooks). If the admin loses it,
// they delete the endpoint and re-create it.
//
// This mirrors /api/account/api-keys and reuses the shared webhook lib
// (@/lib/webhooks/*), which the public-API routes use too.
// ============================================================

import { NextResponse } from 'next/server';

import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { encrypt } from '@/lib/whatsapp/encryption';
import { normalizeEvents } from '@/lib/webhooks/events';
import {
  WEBHOOK_PUBLIC_COLUMNS,
  serializeWebhookEndpoint,
  generateWebhookSecret,
  checkWebhookUrl,
} from '@/lib/webhooks/endpoints';
import { getT } from '@/lib/i18n/translate';

const t = getT('Api');

export async function GET() {
  try {
    // Any member can view the roster (RLS allows it); we just need a
    // resolved account context.
    const ctx = await getCurrentAccount();

    const { data, error } = await ctx.supabase
      .from('webhook_endpoints')
      .select(WEBHOOK_PUBLIC_COLUMNS)
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[GET /api/account/webhooks] fetch error:', error);
      return NextResponse.json(
        { error: t('account.webhooks.loadFailed') },
        { status: 500 }
      );
    }

    return NextResponse.json({
      webhooks: (data ?? []).map((r) =>
        serializeWebhookEndpoint(r as Record<string, unknown>)
      ),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');

    const limit = checkRateLimit(
      `admin:webhookCreate:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: t('account.webhooks.invalidBody') },
        { status: 400 }
      );
    }

    const urlCheck = checkWebhookUrl(body.url);
    if (!urlCheck.ok) {
      return NextResponse.json({ error: urlCheck.message }, { status: 400 });
    }

    const events = normalizeEvents(body.events);
    if (!events) {
      return NextResponse.json(
        { error: t('account.webhooks.eventsInvalid') },
        { status: 400 }
      );
    }

    const secret = generateWebhookSecret();

    const { data, error } = await ctx.supabase
      .from('webhook_endpoints')
      .insert({
        account_id: ctx.accountId,
        created_by: ctx.userId,
        url: urlCheck.url,
        secret: encrypt(secret),
        events,
      })
      .select(WEBHOOK_PUBLIC_COLUMNS)
      .single();

    if (error || !data) {
      console.error('[POST /api/account/webhooks] insert error:', error);
      return NextResponse.json(
        { error: t('account.webhooks.createFailed') },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        webhook: serializeWebhookEndpoint(data as Record<string, unknown>),
        // Plaintext signing secret — shown to the admin exactly once.
        secret,
      },
      { status: 201 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
