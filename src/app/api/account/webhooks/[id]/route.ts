// ============================================================
// PATCH  /api/account/webhooks/[id] — toggle is_active / update events
// DELETE /api/account/webhooks/[id] — remove an endpoint
//
// Dashboard (cookie-session) counterparts to /api/v1/webhooks/[id].
// Admin+, enforced here and by the `webhook_endpoints_update` /
// `webhook_endpoints_delete` RLS policies. Every mutation is scoped by
// account_id as well as id, so a foreign UUID touches nothing → 404.
//
// Re-enabling a disabled endpoint clears its consecutive-failure streak
// so a single stale failure doesn't instantly re-disable it (matches the
// public-API route's behaviour).
// ============================================================

import { NextResponse } from 'next/server';

import { requireRole, toErrorResponse } from '@/lib/auth/account';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { normalizeEvents } from '@/lib/webhooks/events';
import {
  WEBHOOK_PUBLIC_COLUMNS,
  serializeWebhookEndpoint,
  checkWebhookUrl,
} from '@/lib/webhooks/endpoints';
import { getT } from '@/lib/i18n/translate';

const t = getT('Api');

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireRole('admin');

    const limit = checkRateLimit(
      `admin:webhookUpdate:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { id } = await params;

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

    const updates: Record<string, unknown> = {};

    if ('url' in body) {
      const urlCheck = checkWebhookUrl(body.url);
      if (!urlCheck.ok) {
        return NextResponse.json({ error: urlCheck.message }, { status: 400 });
      }
      updates.url = urlCheck.url;
    }

    if ('events' in body) {
      const events = normalizeEvents(body.events);
      if (!events) {
        return NextResponse.json(
          { error: t('account.webhooks.eventsInvalid') },
          { status: 400 }
        );
      }
      updates.events = events;
    }

    if ('is_active' in body) {
      if (typeof body.is_active !== 'boolean') {
        return NextResponse.json(
          { error: t('account.webhooks.isActiveInvalid') },
          { status: 400 }
        );
      }
      updates.is_active = body.is_active;
      // Re-enabling clears the failure streak so it isn't instantly
      // re-disabled by a single stale failure.
      if (body.is_active === true) updates.failure_count = 0;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: t('account.webhooks.noUpdates') },
        { status: 400 }
      );
    }

    const { data, error } = await ctx.supabase
      .from('webhook_endpoints')
      .update(updates)
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select(WEBHOOK_PUBLIC_COLUMNS)
      .maybeSingle();

    if (error) {
      console.error('[PATCH /api/account/webhooks/[id]] error:', error);
      return NextResponse.json(
        { error: t('account.webhooks.updateFailed') },
        { status: 500 }
      );
    }
    if (!data) {
      return NextResponse.json(
        { error: t('account.webhooks.notFound') },
        { status: 404 }
      );
    }

    return NextResponse.json({
      webhook: serializeWebhookEndpoint(data as Record<string, unknown>),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireRole('admin');

    const limit = checkRateLimit(
      `admin:webhookDelete:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { id } = await params;

    const { data, error } = await ctx.supabase
      .from('webhook_endpoints')
      .delete()
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('[DELETE /api/account/webhooks/[id]] error:', error);
      return NextResponse.json(
        { error: t('account.webhooks.deleteFailed') },
        { status: 500 }
      );
    }
    if (!data) {
      return NextResponse.json(
        { error: t('account.webhooks.notFound') },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
