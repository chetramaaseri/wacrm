'use client';

// ============================================================
// WebhooksSettings — Settings → Webhooks
//
// Register HTTPS endpoints that WAPERO POSTs to when something happens:
// an inbound message arrives (`message.received` — fires on every
// incoming message), a sent message changes delivery status, or a new
// conversation opens. Any member sees the roster (read-only); admin+
// can add, enable/disable, and delete (gated by <RequireRole> here and
// the admin-only routes + RLS on the server).
//
// One-time reveal: a freshly-created endpoint's signing secret
// (`whsec_…`) is shown ONCE in the creation dialog. WAPERO stores only
// an encrypted copy and signs each delivery with it — the receiver
// verifies the `X-Wacrm-Signature` header. If the secret is lost, the
// endpoint is deleted and re-created. Same contract as API keys.
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Copy, Loader2, Plus, Trash2, Webhook } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { RequireRole } from '@/components/auth/require-role';
import { useAuth } from '@/hooks/use-auth';
import {
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_DESCRIPTIONS,
  type WebhookEvent,
} from '@/lib/webhooks/events';
import { useTranslations } from 'next-intl';
import { SettingsPanelHead } from './settings-panel-head';

interface WebhookEndpoint {
  id: string;
  url: string;
  events: string[];
  is_active: boolean;
  last_delivery_at: string | null;
  failure_count: number;
  created_at: string;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function WebhooksSettings() {
  const { canEditSettings } = useAuth();
  const t = useTranslations('Settings.webhooks');

  const [hooks, setHooks] = useState<WebhookEndpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/account/webhooks', { cache: 'no-store' });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        toast.error(payload.error || t('loadFailed'));
        return;
      }
      const data = (await res.json()) as { webhooks: WebhookEndpoint[] };
      setHooks(data.webhooks);
    } catch (err) {
      console.error('[WebhooksSettings] load error:', err);
      toast.error(t('networkError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleToggle(hook: WebhookEndpoint, nextActive: boolean) {
    setBusyId(hook.id);
    try {
      const res = await fetch(`/api/account/webhooks/${hook.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(payload.error || t('updateFailed'));
        return;
      }
      setHooks((prev) =>
        prev.map((h) =>
          h.id === hook.id ? (payload.webhook as WebhookEndpoint) : h
        )
      );
    } catch (err) {
      console.error('[WebhooksSettings] toggle error:', err);
      toast.error(t('networkError'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(hook: WebhookEndpoint) {
    setBusyId(hook.id);
    try {
      const res = await fetch(`/api/account/webhooks/${hook.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        toast.error(payload.error || t('deleteFailed'));
        return;
      }
      toast.success(t('deleteSuccess'));
      setHooks((prev) => prev.filter((h) => h.id !== hook.id));
    } catch (err) {
      console.error('[WebhooksSettings] delete error:', err);
      toast.error(t('networkError'));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  return (
    <section className="animate-in fade-in-50 space-y-6 duration-200">
      <SettingsPanelHead
        title={t('title')}
        description={t.rich('description', {
          code: (chunks: React.ReactNode) => (
            <code className="text-xs">{chunks}</code>
          ),
        })}
        action={
          <RequireRole min="admin">
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              {t('newWebhook')}
            </Button>
          </RequireRole>
        }
      />

      {/* Webhooks created here and via the public REST API share one
          `webhook_endpoints` table, so they're interchangeable. This
          hint points users who want to script it at the API-key flow. */}
      <p className="text-muted-foreground -mt-2 text-xs">
        {t.rich('apiHint', {
          code: (chunks: React.ReactNode) => (
            <code className="text-[11px]">{chunks}</code>
          ),
          link: (chunks: React.ReactNode) => (
            <Link
              href="/settings?tab=api"
              className="text-primary underline underline-offset-2 hover:opacity-80"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>

      {hooks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <Webhook className="text-muted-foreground size-6" />
            <p className="text-muted-foreground mt-2 text-sm">
              {t('noWebhooks')}
            </p>
            {canEditSettings ? (
              <p className="text-muted-foreground mt-1 text-xs">
                {t.rich('createOneHint', {
                  bold: (chunks: React.ReactNode) => (
                    <span className="text-foreground">{chunks}</span>
                  ),
                })}
              </p>
            ) : (
              <p className="text-muted-foreground mt-1 text-xs">
                {t('askAdminHint')}
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-border divide-y">
              {hooks.map((h) => {
                const inactive = !h.is_active;
                return (
                  <li
                    key={h.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`truncate font-mono text-sm ${
                            inactive
                              ? 'text-muted-foreground'
                              : 'text-foreground'
                          }`}
                        >
                          {h.url}
                        </span>
                        {inactive && (
                          <Badge className="border-border bg-muted text-muted-foreground text-[10px] tracking-wide uppercase">
                            {t('disabled')}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {h.events.map((e) => (
                          <Badge
                            key={e}
                            className="border-border bg-muted text-muted-foreground text-[10px]"
                          >
                            {e}
                          </Badge>
                        ))}
                      </div>
                      <p className="text-muted-foreground mt-1.5 text-xs">
                        {t('created', { date: fmtDate(h.created_at) })}
                        {' · '}
                        {h.last_delivery_at
                          ? t('lastDelivery', {
                              date: fmtDate(h.last_delivery_at),
                            })
                          : t('neverDelivered')}
                        {h.failure_count > 0
                          ? ` · ${t('failures', { count: h.failure_count })}`
                          : ''}
                      </p>
                    </div>

                    <RequireRole min="admin">
                      <div className="flex items-center gap-3 self-start sm:self-auto">
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Switch
                            checked={h.is_active}
                            disabled={busyId === h.id}
                            onCheckedChange={(checked) =>
                              handleToggle(h, checked === true)
                            }
                          />
                          {t('enabled')}
                        </label>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(h)}
                          disabled={busyId === h.id}
                          className="border-red-500/40 bg-red-500/10 text-red-300 hover:border-red-500/60 hover:bg-red-500/20 hover:text-red-200"
                        >
                          {busyId === h.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                          {t('delete')}
                        </Button>
                      </div>
                    </RequireRole>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <CreateWebhookDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={load}
      />
    </section>
  );
}

// ------------------------------------------------------------
// Create dialog — form → one-time secret reveal.
// ------------------------------------------------------------

// `message.received` fires on every inbound message — pre-select it so
// the common "call my webhook on every message" case is one click.
const DEFAULT_EVENTS: WebhookEvent[] = ['message.received'];

function CreateWebhookDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const t = useTranslations('Settings.webhooks');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<WebhookEvent[]>(DEFAULT_EVENTS);
  const [submitting, setSubmitting] = useState(false);
  // Once set, we switch from the form to the reveal view.
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  function reset() {
    setUrl('');
    setEvents(DEFAULT_EVENTS);
    setSubmitting(false);
    setCreatedSecret(null);
  }

  function toggleEvent(event: WebhookEvent, checked: boolean) {
    setEvents((prev) =>
      checked ? [...prev, event] : prev.filter((e) => e !== event)
    );
  }

  async function handleCreate() {
    const trimmed = url.trim();
    if (!trimmed) {
      toast.error(t('urlRequired'));
      return;
    }
    if (events.length === 0) {
      toast.error(t('eventsRequired'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/account/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, events }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(payload.error || t('createError'));
        return;
      }
      setCreatedSecret(payload.secret as string);
      onCreated();
    } catch (err) {
      console.error('[CreateWebhookDialog] create error:', err);
      toast.error(t('networkError'));
    } finally {
      setSubmitting(false);
    }
  }

  async function copySecret() {
    if (!createdSecret) return;
    try {
      await navigator.clipboard.writeText(createdSecret);
      toast.success(t('copySuccess'));
    } catch {
      toast.error(t('copyFailed'));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="border-border bg-popover sm:max-w-md">
        {createdSecret ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-popover-foreground">
                {t('copyTitle')}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                {t('copyDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-1.5">
              <Label className="text-muted-foreground">
                {t('secretLabel')}
              </Label>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={createdSecret}
                  className="font-mono text-xs"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button type="button" variant="outline" onClick={copySecret}>
                  <Copy className="size-4" />
                  {t('copy')}
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button
                onClick={() => {
                  reset();
                  onOpenChange(false);
                }}
              >
                {t('done')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-popover-foreground">
                {t('newWebhookTitle')}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                {t('newWebhookDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="webhook-url" className="text-muted-foreground">
                  {t('urlLabel')}
                </Label>
                <Input
                  id="webhook-url"
                  type="url"
                  value={url}
                  placeholder={t('urlPlaceholder')}
                  onChange={(e) => setUrl(e.target.value)}
                />
                <p className="text-muted-foreground text-xs">
                  {t('urlHint')}
                </p>
              </div>

              <div className="space-y-2">
                <Label className="text-muted-foreground">
                  {t('eventsLabel')}
                </Label>
                <div className="border-border space-y-2 rounded-md border p-3">
                  {WEBHOOK_EVENTS.map((event) => (
                    <label
                      key={event}
                      className="flex cursor-pointer items-start gap-2.5"
                    >
                      <Checkbox
                        checked={events.includes(event)}
                        onCheckedChange={(checked) =>
                          toggleEvent(event, checked === true)
                        }
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="text-foreground block font-mono text-xs">
                          {event}
                        </span>
                        <span className="text-muted-foreground block text-xs">
                          {WEBHOOK_EVENT_DESCRIPTIONS[event]}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  reset();
                  onOpenChange(false);
                }}
                className="border-border text-muted-foreground hover:bg-muted"
              >
                {t('cancel')}
              </Button>
              <Button onClick={handleCreate} disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {t('creating')}
                  </>
                ) : (
                  t('createWebhook')
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
