import { CONTACT_EMAIL, SITE_URL } from '../../shared/site.ts';

// Every mail the site sends, in one look: the mails people get (one welcome to each new account,
// with the button that confirms the address for one made with a password, Google having confirmed
// it for the rest; confirm your address again, from the banner's "Send it again"; set a new
// password, from the forgot form or the admin's button) and the notices to the superadmins
// (worker/mail/notices.ts).
//
// Email is HTML from 2005: tables for layout, every style inline. The look is a plain, modern mail
// (the owner's choice, no paper look): the logo and the name over a white card on light grey, a
// line along the card's top (the race's violet on people's mails, each notice its own colour), the
// reader's own font, a violet button. Light only, on purpose: Gmail's apps invert a light mail into
// a dark one for readers who want dark, and ignore a dark mail's own colours (Hoops learned this;
// see its worker/mail/invite.ts). The plain-text part says the same; spam filters weigh a mail
// without one.

/** The reader's own interface font: a mail is a message, not a page. */
const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const INK = '#111827';
const TEXT = '#374151';
const MUTED = '#6b7280';
const LINE = '#e5e7eb';
const PAGE = '#f4f4f6';
/** The race's violet: the line on people's mails. */
const ACCENT = '#7c4dff';
/** The site's deep violet, every mail's button: white on it is 5.9:1. */
const BUTTON = '#6a3df0';
/**
 * The logo: the site's touch icon, the mark on its ink tile (public/apple-touch-icon.png, 180 px,
 * shown at 40). From the live site, whichever server sent the mail, since an inbox fetches it
 * long after; a client that blocks pictures shows the name beside it alone.
 */
const LOGO = `${SITE_URL}/apple-touch-icon.png`;

const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A button as a table cell, the one way buttons render in every client. */
function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0;">
                    <tr>
                      <td bgcolor="${BUTTON}" style="background:${BUTTON};border-radius:10px;">
                        <a href="${esc(href)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:16px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(label)}</a>
                      </td>
                    </tr>
                  </table>`;
}

/** The page every mail shares: the logo and the name, the card with its coloured line, the words under it. */
function layout(o: { title: string; preview: string; accent: string; admin?: boolean; body: string; footer: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(o.title)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};" bgcolor="${PAGE}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preview)}${'&#8204;&nbsp;'.repeat(50)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="background:${PAGE};">
  <tr>
    <td align="center" style="padding:32px 12px 48px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;">
        <tr>
          <td style="padding:0 4px 18px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right:12px;"><img src="${LOGO}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border:0;border-radius:10px;"></td>
                <td style="font-family:${FONT};font-size:20px;font-weight:800;letter-spacing:-0.01em;color:${INK};">BounceReel${o.admin ? ` <span style="font-weight:500;color:${MUTED};">Admin</span>` : ''}</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${LINE};border-radius:14px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td height="5" bgcolor="${o.accent}" style="height:5px;line-height:5px;font-size:0;background:${o.accent};border-radius:14px 14px 0 0;">&nbsp;</td>
              </tr>
              <tr>
                <td style="padding:32px 36px 34px;font-family:${FONT};font-size:16px;line-height:1.6;color:${TEXT};">
                  ${o.body}
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 24px 0;font-family:${FONT};font-size:12px;line-height:1.7;color:${MUTED};">
            ${o.footer}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

interface Copy {
  subject: string;
  /** The line an inbox shows after the subject. */
  preview: string;
  heading: string;
  body: string[];
  /** A short numbered list after the words (the welcome's: what making a video takes). */
  steps?: [title: string, text: string][];
  button: string;
  /** A line after the button with a second way in (the welcome's studio). */
  also?: { text: string; href: string };
  /** How long the button's link works; none for a link that does not expire. */
  validity?: string;
  footer: string;
}

/** A mail people get: the heading, the words, the steps, the button, then the link spelled out for a client that breaks buttons. */
function render(copy: Copy, link: string): { subject: string; html: string; text: string } {
  const host = SITE_URL.replace('https://', '');
  const paragraphs = copy.body.map((p) => `<p style="margin:0 0 14px;">${esc(p)}</p>`).join('');
  const steps = copy.steps
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 26px;">
                    ${copy.steps
                      .map(
                        ([title, text], i) => `<tr>
                      <td valign="top" width="40" style="padding:8px 0;">
                        <div style="width:28px;height:28px;border-radius:14px;background:#efe9ff;color:${BUTTON};font-family:${FONT};font-size:14px;font-weight:700;line-height:28px;text-align:center;">${i + 1}</div>
                      </td>
                      <td valign="top" style="padding:8px 0;font-family:${FONT};font-size:15px;line-height:1.5;color:${TEXT};"><strong style="color:${INK};">${esc(title)}</strong><br>${esc(text)}</td>
                    </tr>`,
                      )
                      .join('')}
                  </table>`
    : '';
  const body = `<h1 style="margin:0 0 14px;font-family:${FONT};font-size:26px;font-weight:700;line-height:1.25;color:${INK};">${esc(copy.heading)}</h1>
                  ${paragraphs}
                  ${steps}
                  <div style="margin:${copy.steps ? '0' : '22px'} 0 16px;">${button(link, copy.button)}</div>
                  ${copy.also ? `<p style="margin:0 0 12px;font-size:15px;">${esc(copy.also.text)} <a href="${esc(copy.also.href)}" style="color:${BUTTON};font-weight:600;text-decoration:none;">${esc(copy.also.href.replace(/^https?:\/\//, ''))}</a></p>` : ''}
                  ${copy.validity ? `<p style="margin:0 0 20px;font-size:14px;color:${MUTED};">${esc(copy.validity)}</p>` : ''}
                  <p style="margin:18px 0 4px;padding-top:18px;border-top:1px solid ${LINE};font-size:13px;color:${MUTED};">If the button does not work, open this link:</p>
                  <p style="margin:0;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${esc(link)}" style="color:${MUTED};">${esc(link)}</a></p>`;
  const footer = `${esc(copy.footer)}<br>
            Questions: <a href="mailto:${CONTACT_EMAIL}" style="color:${MUTED};">${CONTACT_EMAIL}</a> · <a href="${SITE_URL}" style="color:${MUTED};text-decoration:none;">${host}</a>`;
  const html = layout({ title: copy.subject, preview: copy.preview, accent: ACCENT, body, footer });
  const text = [
    copy.heading,
    '',
    ...copy.body.flatMap((p) => [p, '']),
    ...(copy.steps ? [...copy.steps.map(([title, text], i) => `${i + 1}. ${title}: ${text}`), ''] : []),
    `${copy.button}: ${link}`,
    ...(copy.also ? [`${copy.also.text} ${copy.also.href}`] : []),
    ...(copy.validity ? [copy.validity] : []),
    '',
    '--',
    copy.footer,
    `Questions: ${CONTACT_EMAIL}`,
    host,
  ].join('\n');
  return { subject: copy.subject, html, text };
}

/** What making a video takes, for the welcome: three steps, true on every plan. */
const STEPS: [string, string][] = [
  ['Pick a game', 'Choose a matchup, or roll one with the dice.'],
  ['Press Record', 'It plays out in your browser, balanced to end on time.'],
  ['Post the MP4', '1080×1920 at 60 fps, ready for Shorts, TikTok and Reels.'],
];

/**
 * The one mail a new account gets. Made with a password, it welcomes and carries the button that
 * confirms the address (`confirm`), so nobody gets a welcome and a confirmation at once; made with
 * Google, whose address is confirmed already, its button opens the studio.
 */
export function welcomeMail(email: string, name: string | null, links: { confirm: string | null; studio: string }) {
  const hi = name ? `Hi ${name}, your` : 'Your';
  if (links.confirm) {
    return render(
      {
        subject: 'Welcome to BounceReel: confirm your email',
        preview: 'Your account is ready. One click confirms your address.',
        heading: 'Welcome to BounceReel',
        body: [`${hi} account is ready. Making a video takes three steps:`],
        steps: STEPS,
        button: 'Confirm my email',
        also: { text: 'Your studio, any time:', href: links.studio },
        validity: `Confirming ${email} lets a new password always reach you. The link works for 7 days, and once; everything works before you confirm.`,
        footer: 'Did not sign up? Ignore this mail and nothing happens.',
      },
      links.confirm,
    );
  }
  return render(
    {
      subject: 'Welcome to BounceReel',
      preview: 'Your account is ready.',
      heading: 'Welcome to BounceReel',
      body: [`${hi} account is ready: you signed up with Google as ${email}. Making a video takes three steps:`],
      steps: STEPS,
      button: 'Open the studio',
      footer: 'You get this mail once, when an account is made.',
    },
    links.studio,
  );
}

export function verifyMail(email: string, link: string) {
  return render(
    {
      subject: 'Confirm your email for BounceReel',
      preview: 'One click and your address is confirmed.',
      heading: 'Confirm your email',
      body: [`You signed up for BounceReel with ${email}. Confirm it's your address, so a new password can always reach you.`],
      button: 'Confirm my email',
      validity: 'The link works for 7 days, and once.',
      footer: 'Did not sign up? Ignore this mail and nothing happens.',
    },
    link,
  );
}

export function resetMail(email: string, link: string) {
  return render(
    {
      subject: 'Set a new password for BounceReel',
      preview: 'The link works for one hour.',
      heading: 'Set a new password',
      body: [`Someone asked for a new password for the BounceReel account ${email}. Your current password works until you set a new one.`],
      button: 'Set a new password',
      validity: 'The link works for one hour, and once. Setting a new password signs you out everywhere else.',
      footer: 'Did not ask for this? Ignore this mail: your password stays as it is.',
    },
    link,
  );
}

// ── Notices to the superadmins (worker/mail/notices.ts) ─────────────────────
//
// The same look, under "BounceReel Admin": the line along the card's top in the kind's colour (the
// games' and the site's: a new member in the race's violet, a new subscription in the videos'
// question yellow, a plan changed in the arena's sky, a cancellation in the night, a refund in the
// red of what is live, a billing problem in magenta) and the kind's name on a tint of it. Never a
// name or an address (the owner's choice): what happened, the plan, and a link to the account in
// the admin area.

/** What a notice says, by its kind. */
export type NoticeFacts =
  | { kind: 'new_member'; via: 'email' | 'google'; plan: string }
  | { kind: 'new_subscription'; plan: string; billing: string | null }
  | { kind: 'plan_switch'; from: string; to: string; billing: string | null }
  | { kind: 'cancellation'; plan: string; endsAt: string | null }
  | { kind: 'refund'; what: 'Full refund' | 'Partial refund' | 'Chargeback' | 'Chargeback reversed'; amount: string | null; plan: string | null; ended: boolean }
  | { kind: 'billing_problem'; problem: BillingProblem; plan: string | null; billing: string | null; detail: string | null }
  | { kind: 'publish_failed'; title: string; platform: string; reason: string };

/**
 * What went wrong with a payment, for a person to put right in Paddle (routes/billing.ts): a second
 * subscription on one account, canceled and to refund; one paid for an account deleted meanwhile,
 * canceled and to refund; one the site cannot tie to an account; one billing a price no plan has;
 * a checkout refused because the price at Paddle is not the site's.
 */
export type BillingProblem = 'duplicate' | 'no_account' | 'unplaced' | 'no_plan' | 'price_mismatch';

const PROBLEMS: Record<BillingProblem, { subject: string; preview: string; heading: string; lead: string }> = {
  duplicate: {
    subject: 'A second subscription was canceled: refund it',
    preview: 'One account paid twice; the second subscription was canceled.',
    heading: 'Refund a second subscription',
    lead: 'An account got a second subscription while its first was still charging (one made in Paddle’s dashboard, say: the site sells one checkout at a time). The site kept the first and canceled the second, so it charges no more, but its payment was taken: refund it in Paddle (Transactions). The account was told.',
  },
  no_account: {
    subject: 'A subscription for a deleted account was canceled: refund it',
    preview: 'A subscription was paid for an account that is gone.',
    heading: 'Refund a subscription with no account',
    lead: 'A subscription was paid for an account deleted before the payment went through. The site canceled it so it charges no more: refund its payment in Paddle (Transactions).',
  },
  unplaced: {
    subject: 'Paddle charges a subscription the site cannot place',
    preview: 'A subscription no account can be found for.',
    heading: 'A subscription with no account',
    lead: 'Paddle charges a subscription the site did not open and cannot tie to an account. Nothing was changed: find it in Paddle, then give its plan by hand in the admin area, or cancel and refund it.',
  },
  no_plan: {
    subject: 'A subscription bills a price no plan has',
    preview: 'A new subscription did not give its account a plan.',
    heading: 'A price no plan has',
    lead: 'A new subscription bills a Paddle price that no plan carries, so the account did not get a plan. Enter the price id on its plan (Plans) and give the plan by hand, or refund it.',
  },
  price_mismatch: {
    subject: 'A plan cannot be bought: its price at Paddle is not the site’s',
    preview: 'A checkout was refused for a price that does not match.',
    heading: 'Checkout refused',
    lead: 'A buyer could not check out, because the price at Paddle does not match the plan on the site. Make the two agree, at Paddle or on the plan (Plans); until then the plan cannot be bought that way.',
  },
};

interface NoticeCopy {
  subject: string;
  preview: string;
  label: string;
  /** The line along the card's top, and the label's tint and text (each label 4.5:1 or more on its tint). */
  accent: string;
  tag: [background: string, text: string];
  heading: string;
  lead: string;
  facts: [string, string][];
}

/** A moment in UTC, as the admin area dates an end: "6 Dec 2026, 18:34 UTC". */
const NOTICE_TIME = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const NOTICE_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function noticeCopy(f: NoticeFacts, account: string): NoticeCopy {
  const who: [string, string] = ['Account', account];
  switch (f.kind) {
    case 'new_member':
      return {
        subject: 'New member on BounceReel',
        preview: `A new account, on ${f.plan}.`,
        label: 'New member',
        accent: '#7c4dff',
        tag: ['#efe9ff', '#5b32e6'],
        heading: 'Someone joined BounceReel',
        lead: `A new account, starting on ${f.plan}.`,
        facts: [['Signed up', f.via === 'google' ? 'With Google' : 'With an email address'], ['Plan', f.plan], who],
      };
    case 'new_subscription':
      return {
        subject: `New subscription: ${f.plan}`,
        preview: f.billing ? `${f.plan}, ${f.billing}.` : `Someone bought ${f.plan}.`,
        label: 'New subscription',
        accent: '#ffd23f',
        tag: ['#fff4c2', '#6b4e00'],
        heading: `Someone bought ${f.plan}`,
        lead: f.billing ? `${f.billing}.` : 'A new subscription.',
        facts: [['Plan', f.plan], ['Billed', f.billing ?? 'As Paddle sells it'], who],
      };
    case 'plan_switch':
      return {
        subject: `Plan changed: ${f.from} to ${f.to}`,
        preview: `A paying account moved from ${f.from} to ${f.to}.`,
        label: 'Plan changed',
        accent: '#0ea5e9',
        tag: ['#e0f2fe', '#0369a1'],
        heading: `${f.from} → ${f.to}`,
        lead: 'A paying account moved to another plan.',
        facts: [['From', f.from], ['To', f.to], ['Billed', f.billing ?? 'As Paddle sells it'], who],
      };
    case 'cancellation': {
      const ends = f.endsAt ? NOTICE_DAY.format(new Date(f.endsAt)) : null;
      return {
        subject: `Subscription cancelled: ${f.plan}`,
        preview: ends ? `${f.plan} ends on ${ends}.` : `${f.plan} has ended.`,
        label: 'Subscription cancelled',
        accent: '#0d0b26',
        tag: ['#eceef2', '#1f2937'],
        heading: `${f.plan} cancelled`,
        lead: ends ? `A paying account cancelled. The plan stays until ${ends}.` : 'A paying account cancelled, and the plan has ended.',
        facts: [['Plan', f.plan], ['Plan ends', ends ?? 'Now'], who],
      };
    }
    case 'refund': {
      const reversed = f.what === 'Chargeback reversed';
      return {
        subject: `${f.what}${f.amount ? `: ${f.amount}` : ''}`,
        preview: `${f.what}${f.plan ? ` on ${f.plan}` : ''}.`,
        label: f.what.startsWith('Chargeback') ? f.what : 'Refund',
        accent: '#d91f1a',
        tag: ['#fde8e8', '#b42318'],
        heading: reversed ? (f.amount ? `${f.amount} back` : f.what) : f.amount ? `${f.amount} paid back` : f.what,
        lead: reversed
          ? 'Paddle won a dispute: the bank gave the payment back. The plan the chargeback ended stays ended: give it back by hand if you want.'
          : f.what === 'Chargeback'
            ? 'A bank took a payment back.'
            : `A ${f.what.toLowerCase()} was made in Paddle.`,
        facts: [['Kind', f.what], ['Plan', f.plan ?? 'Not known'], ['The plan', reversed ? 'Stays ended' : f.ended ? 'Ended now' : 'Stays'], who],
      };
    }
    case 'billing_problem': {
      const copy = PROBLEMS[f.problem];
      const facts: [string, string][] = [];
      if (f.plan) facts.push(['Plan', f.plan]);
      if (f.billing) facts.push(['Billed', f.billing]);
      if (f.detail) facts.push([f.problem === 'price_mismatch' ? 'What differs' : 'At Paddle', f.detail]);
      facts.push(who);
      return {
        subject: copy.subject,
        preview: copy.preview,
        label: 'Billing problem',
        accent: '#db2777',
        tag: ['#fce7f3', '#9d174d'],
        heading: copy.heading,
        lead: copy.lead,
        facts,
      };
    }
    // Automatic publishing (worker/publisher.ts), in orange: nothing about an account, so no Account row.
    case 'publish_failed':
      return {
        subject: `Not published on ${f.platform}: ${f.title}`,
        preview: `${f.title} did not go up on ${f.platform}.`,
        label: 'Not published',
        accent: '#f97316',
        tag: ['#ffedd5', '#9a3412'],
        heading: `${f.title} did not go up`,
        lead: `Automatic publishing could not post it on ${f.platform} at its turn. It is set aside: the next turn takes the next recording, and Try again on the Publishing page puts it back.`,
        facts: [['Recording', f.title], ['Platform', f.platform], ['Why', f.reason]],
      };
  }
}

/**
 * A notice as a mail: the kind and when, the heading, a line, its facts in a table, and the way
 * to the account in the admin area; under it, where to choose which notices arrive. A test from the
 * Emails page says so in its subject and its first line.
 */
export function noticeMail(f: NoticeFacts, accountId: number | null, links: { account: string; settings: string; publishing: string }, at: Date, test = false) {
  const c = noticeCopy(f, accountId === null ? 'Deleted since' : `#${accountId}`);
  const host = SITE_URL.replace('https://', '');
  const subject = test ? `Test: ${c.subject}` : c.subject;
  const when = `${NOTICE_TIME.format(at)} UTC`;
  const rows = c.facts
    .map(
      ([label, value], i) => `<tr>
                      <td style="padding:12px 0;${i ? `border-top:1px solid ${LINE};` : ''}font-family:${FONT};font-size:14px;color:${MUTED};width:40%;">${esc(label)}</td>
                      <td style="padding:12px 0;${i ? `border-top:1px solid ${LINE};` : ''}font-family:${FONT};font-size:15px;font-weight:600;color:${INK};text-align:right;">${esc(value)}</td>
                    </tr>`,
    )
    .join('');
  // A failed publish leads to the Publishing page, where Try again is; an account's notice to the account.
  const [target, where] =
    f.kind === 'publish_failed' ? [links.publishing, 'The Publishing page'] : accountId === null ? [links.settings, 'The admin area'] : [links.account, 'The account in admin'];
  const body = `${test ? `<p style="margin:0 0 18px;padding:10px 14px;background:${PAGE};border-radius:8px;font-size:13px;color:${TEXT};">A test from the Emails page: nothing happened. This is how the mail looks.</p>` : ''}
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">
                    <tr>
                      <td bgcolor="${c.tag[0]}" style="background:${c.tag[0]};border-radius:999px;padding:5px 12px;font-family:${FONT};font-size:13px;font-weight:600;line-height:1;color:${c.tag[1]};">${esc(c.label)}</td>
                      <td style="padding-left:10px;font-family:${FONT};font-size:13px;color:${MUTED};">${esc(when)}</td>
                    </tr>
                  </table>
                  <h1 style="margin:0 0 6px;font-family:${FONT};font-size:24px;font-weight:700;line-height:1.25;color:${INK};">${esc(c.heading)}</h1>
                  <p style="margin:0 0 20px;font-size:15px;color:${TEXT};">${esc(c.lead)}</p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-top:1px solid ${LINE};border-bottom:1px solid ${LINE};">
                    ${rows}
                  </table>
                  ${button(target, `Open ${where.charAt(0).toLowerCase()}${where.slice(1)}`)}`;
  const footer = `You get this as a superadmin of BounceReel. Choose which of these reach you on the <a href="${esc(links.settings)}" style="color:${MUTED};">Emails page</a>.<br>
            <a href="${SITE_URL}" style="color:${MUTED};text-decoration:none;">${host}</a>`;
  const html = layout({ title: subject, preview: c.preview, accent: c.accent, admin: true, body, footer });
  const text = [
    ...(test ? ['A test from the Emails page: nothing happened.', ''] : []),
    `${c.label}, ${when}`,
    '',
    c.heading,
    c.lead,
    '',
    ...c.facts.map(([label, value]) => `${label}: ${value}`),
    '',
    `${where}: ${target}`,
    '',
    '--',
    `You get this as a superadmin of BounceReel. Choose which of these reach you: ${links.settings}`,
  ].join('\n');
  return { subject, html, text };
}

/**
 * The newsletter's own mails, from the footer's form (worker/newsletter.ts): the welcome, on the list
 * at once, with "Not you? Unsubscribe" for an address someone else typed in; or, while the admin
 * asks for it, the confirmation, which puts it on the list. Each says how to leave, in words and in
 * its one-click unsubscribe headers.
 */
export function newsletterMail(kind: 'welcome' | 'confirm', links: { confirm: string; unsubscribe: string; games: string }) {
  const host = SITE_URL.replace('https://', '');
  const copy =
    kind === 'welcome'
      ? {
          subject: 'You are on the BounceReel list',
          preview: 'News of new games and features, about once a month.',
          heading: 'You are on the list',
          body: ['We will email you when there is something new in BounceReel: a new game, a new look, a feature worth trying. About once a month, never more.'],
          button: 'See the games',
          link: links.games,
          after: 'Not you, or changed your mind?',
        }
      : {
          subject: 'Confirm your BounceReel subscription',
          preview: 'One click and you get the news.',
          heading: 'Confirm your subscription',
          body: ['Someone, we hope you, asked for BounceReel’s news at this address: new games and features, about once a month. Press the button to start getting it.'],
          button: 'Confirm my subscription',
          link: links.confirm,
          after: 'Did not ask for it? Ignore this mail and nothing more comes, or',
        };
  const body = `<h1 style="margin:0 0 14px;font-family:${FONT};font-size:26px;font-weight:700;line-height:1.25;color:${INK};">${esc(copy.heading)}</h1>
                  ${copy.body.map((p) => `<p style="margin:0 0 14px;">${esc(p)}</p>`).join('')}
                  <div style="margin:22px 0 22px;">${button(copy.link, copy.button)}</div>
                  <p style="margin:18px 0 0;padding-top:18px;border-top:1px solid ${LINE};font-size:14px;color:${MUTED};">${esc(copy.after)} <a href="${esc(links.unsubscribe)}" style="color:${MUTED};">unsubscribe</a>.</p>`;
  const footer = `You get this because this address asked for BounceReel’s news. <a href="${esc(links.unsubscribe)}" style="color:${MUTED};">Unsubscribe</a><br>
            Questions: <a href="mailto:${CONTACT_EMAIL}" style="color:${MUTED};">${CONTACT_EMAIL}</a> · <a href="${SITE_URL}" style="color:${MUTED};text-decoration:none;">${host}</a>`;
  const html = layout({ title: copy.subject, preview: copy.preview, accent: ACCENT, body, footer });
  const text = [
    copy.heading,
    '',
    ...copy.body.flatMap((p) => [p, '']),
    `${copy.button}: ${copy.link}`,
    '',
    `${copy.after} unsubscribe: ${links.unsubscribe}`,
    '',
    '--',
    `Questions: ${CONTACT_EMAIL}`,
    host,
  ].join('\n');
  return { subject: copy.subject, html, text };
}
