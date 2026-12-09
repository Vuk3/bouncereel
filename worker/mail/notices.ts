import type { MailKind, MailResult, Price } from '../../shared/api.ts';
import { mailEnabled } from '../admin.ts';
import { superadminAddresses } from '../auth/store.ts';
import { errorFields, log } from '../lib/log.ts';
import { selectPlans } from '../plans.ts';
import { siteOrigin } from '../site.ts';
import { deliver } from './resend.ts';
import { noticeMail, type NoticeFacts } from './templates.ts';

// The notices the Worker mails every superadmin by itself (docs/accounts-and-billing.md §9, "The
// Emails page"): a new member (routes/auth.ts), and from Paddle's webhook a new subscription, a plan
// changed, a cancellation, a refund or a chargeback, and a billing problem to put right in Paddle
// (routes/billing.ts). Each kind is on or off for every superadmin at once (worker/admin.ts
// mailEnabled), and none carries a name or an address: what happened, the plan, and a link to the
// account in the admin area.

/**
 * What a notice needs of what brings it: the database, where the site is, and the way to work after
 * the answer (a request's context, or the publisher's Durable Object, which has a waitUntil too).
 */
interface Where {
  env: Env;
  url: URL;
  ctx: Pick<ExecutionContext, 'waitUntil'>;
  now: Date;
}

function links(env: Env, url: URL, accountId: number | null): { account: string; settings: string; publishing: string } {
  const origin = siteOrigin(env, url);
  return { account: `${origin}/admin/user?id=${accountId ?? ''}`, settings: `${origin}/admin/emails`, publishing: `${origin}/admin/publishing` };
}

/** An amount in a currency's smallest unit, as Paddle and the plans keep it, in words: 8400 USD → "$84.00". */
export function money(minor: number, currency: string): string {
  const format = new Intl.NumberFormat('en', { style: 'currency', currency });
  return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

/** What a price bills, from Paddle's price on a subscription: "Yearly, $84.00", "Every 3 months, $24.00"; null when it does not say. */
export function billingLine(price: { unit_price?: { amount: string; currency_code: string }; billing_cycle?: { interval: string; frequency: number } | null } | undefined): string | null {
  if (!price?.unit_price) return null;
  const amount = money(Number(price.unit_price.amount), price.unit_price.currency_code);
  const cycle = price.billing_cycle;
  if (!cycle) return amount;
  const once: Record<string, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' };
  const every = cycle.frequency === 1 ? (once[cycle.interval] ?? `Every ${cycle.interval}`) : `Every ${cycle.frequency} ${cycle.interval}s`;
  return `${every}, ${amount}`;
}

/** A plan's own price as the same line, for a test: by the year where it has one. */
function planBilling(price: Price | null): string | null {
  if (!price) return null;
  if (price.yearly !== null) return `Yearly, ${money(price.yearly, price.currency)}`;
  return `${price.interval === 'year' ? 'Yearly' : 'Monthly'}, ${money(price.amount, price.currency)}`;
}

/**
 * Mails a notice to every superadmin, if its kind is on, after the answer (ctx.waitUntil): neither
 * a sign-up nor Paddle's webhook waits on Resend. Never throws; a mail that fails is logged.
 * `ref` keys it at Resend, one per address, so a retried request does not send it twice.
 */
export function notify(where: Where, facts: NoticeFacts, accountId: number | null, ref: string): void {
  const { env, url, ctx, now } = where;
  const sending = (async () => {
    if (!(await mailEnabled(env.DB, facts.kind))) return;
    const to = await superadminAddresses(env.DB);
    const linked = links(env, url, accountId);
    const mail = noticeMail(facts, accountId, linked, now);
    await Promise.all(to.map((address, i) => deliver(env, url, { to: address, ref: `${ref}-${i}`, link: linked.account, ...mail })));
  })().catch((err: unknown) => log('warn', 'Notice not sent', { kind: facts.kind, ...errorFields(err) }));
  ctx.waitUntil(sending);
}

/**
 * The Emails page's "Send me a test": a notice of that kind as it would arrive, about the asking
 * superadmin's own account and the site's real plans, to that superadmin alone, whether the kind is
 * on or not. Waits, so the page can say whether it went.
 */
export async function sendTestNotice(where: Where, kind: MailKind, me: { id: number; email: string }): Promise<MailResult> {
  const { env, url, now } = where;
  const plans = await selectPlans(env.DB);
  const free = plans.find((p) => p.isDefault)?.name ?? 'Free';
  const paid = plans.filter((p) => !p.isDefault && !p.archivedAt);
  const [first, second] = [paid[0], paid[1] ?? paid[0]];
  const name = (p: (typeof paid)[number] | undefined) => p?.name ?? 'Pro';
  const samples: Record<MailKind, NoticeFacts> = {
    new_member: { kind: 'new_member', via: 'google', plan: free },
    new_subscription: { kind: 'new_subscription', plan: name(second), billing: planBilling(second?.price ?? null) },
    plan_switch: { kind: 'plan_switch', from: name(first), to: name(second), billing: planBilling(second?.price ?? null) },
    cancellation: { kind: 'cancellation', plan: name(second), endsAt: new Date(now.getTime() + 20 * 86_400_000).toISOString() },
    refund: { kind: 'refund', what: 'Full refund', amount: second?.price ? money(second.price.yearly ?? second.price.amount, second.price.currency) : null, plan: name(second), ended: true },
    billing_problem: { kind: 'billing_problem', problem: 'duplicate', plan: name(second), billing: planBilling(second?.price ?? null), detail: null },
    publish_failed: { kind: 'publish_failed', title: 'Fibonacci Ball vs Doubling Ball', platform: 'Instagram', reason: 'Instagram did not take it: the file could not be fetched.' },
  };
  const linked = links(env, url, me.id);
  const mail = noticeMail(samples[kind], me.id, linked, now, true);
  return deliver(env, url, { to: me.email, ref: `test-${kind}-${me.id}-${now.getTime()}`, link: linked.account, ...mail });
}
