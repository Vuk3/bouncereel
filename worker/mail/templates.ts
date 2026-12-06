import { CONTACT_EMAIL, SITE_URL } from '../../shared/site.ts';

// The two mails the site sends: confirm your address (after sign-up, or again from the banner)
// and set a new password (forgot password, or the admin's "send a password reset").
//
// Email is HTML from 2005: tables for layout, every style inline. The look is the paper look of
// the videos: a white box in an ink frame on paper, an ink button. Light only, on purpose: Gmail's
// apps invert a light mail into a dark one for readers who want dark, and ignore a dark mail's
// own colours (Hoops learned this; see its worker/mail/invite.ts). Rubik where the client loads
// web fonts, Arial where not. The plain-text part says the same; spam filters weigh a mail
// without one.

const PAPER = '#ece0c7';
const BOX = '#fbf8f0';
const INK = '#1b1b2f';
const MUTED = '#5c5a6e';
const FONT = `Rubik, 'Helvetica Neue', Helvetica, Arial, sans-serif`;

const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface Copy {
  subject: string;
  /** The line an inbox shows after the subject. */
  preview: string;
  heading: string;
  body: string[];
  button: string;
  validity: string;
  footer: string;
}

function render(copy: Copy, link: string): { subject: string; html: string; text: string } {
  const host = SITE_URL.replace('https://', '');
  const paragraphs = copy.body.map((p) => `<p style="margin:0 0 16px;">${esc(p)}</p>`).join('');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(copy.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${PAPER};" bgcolor="${PAPER}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(copy.preview)}${'&#8204;&nbsp;'.repeat(50)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="background:${PAPER};">
  <tr>
    <td align="center" style="padding:36px 12px 56px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        <tr>
          <td style="padding:0 4px 18px;font-family:${FONT};font-weight:900;font-size:26px;line-height:1;color:${INK};">BounceReel</td>
        </tr>
        <tr>
          <td bgcolor="${BOX}" style="background:${BOX};border:4px solid ${INK};border-radius:10px;padding:34px 36px 32px;font-family:${FONT};font-size:16px;line-height:1.6;color:${INK};">
            <h1 style="margin:0 0 18px;font-family:${FONT};font-weight:900;font-size:30px;line-height:1.1;color:${INK};">${esc(copy.heading)}</h1>
            ${paragraphs}
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 14px;">
              <tr>
                <td bgcolor="${INK}" style="background:${INK};border-radius:10px;">
                  <a href="${esc(link)}" style="display:inline-block;padding:15px 26px;font-family:${FONT};font-size:16px;font-weight:700;line-height:1;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(copy.button)}</a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 22px;font-size:14px;color:${MUTED};">${esc(copy.validity)}</p>
            <p style="margin:0 0 6px;font-size:13px;color:${MUTED};">If the button does not work, open this link:</p>
            <p style="margin:0;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${esc(link)}" style="color:${INK};">${esc(link)}</a></p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:22px 20px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED};">
            ${esc(copy.footer)}<br>
            Questions: <a href="mailto:${CONTACT_EMAIL}" style="color:${MUTED};">${CONTACT_EMAIL}</a> · <a href="${SITE_URL}" style="color:${MUTED};text-decoration:none;">${host}</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
  const text = [copy.heading, '', ...copy.body.flatMap((p) => [p, '']), `${copy.button}: ${link}`, copy.validity, '', '--', copy.footer, `Questions: ${CONTACT_EMAIL}`, host].join('\n');
  return { subject: copy.subject, html, text };
}

export function verifyMail(email: string, link: string) {
  return render(
    {
      subject: 'Confirm your email for BounceReel',
      preview: 'One click and your account is confirmed.',
      heading: 'Confirm your email',
      body: [`You signed up for BounceReel with ${email}. Confirm it's your address, so a password reset can reach you.`],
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
// A plain, modern mail rather than the paper look of the mails people get (the owner's choice):
// white on a light grey, the system's own font, a card with a line along its top in the kind's
// colour (the games' and the site's: a new member in the race's violet, a new subscription in the
// videos' question yellow, a plan changed in the arena's sky, a cancellation in the night, a refund
// in the red of what is live) and the kind's name on a tint of it. Never a name or an address (the
// owner's choice too): what happened, the plan, and a link to the account in the admin area.

/** What a notice says, by its kind. */
export type NoticeFacts =
  | { kind: 'new_member'; via: 'email' | 'google'; plan: string }
  | { kind: 'new_subscription'; plan: string; billing: string | null }
  | { kind: 'plan_switch'; from: string; to: string; billing: string | null }
  | { kind: 'cancellation'; plan: string; endsAt: string | null }
  | { kind: 'refund'; what: 'Full refund' | 'Partial refund' | 'Chargeback'; amount: string | null; plan: string | null };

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
/** The reader's own interface font: a notice is a message, not a page in the brand's look. */
const SYSTEM_FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const N_INK = '#111827';
const N_TEXT = '#374151';
const N_MUTED = '#6b7280';
const N_LINE = '#e5e7eb';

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
    case 'refund':
      return {
        subject: `${f.what}${f.amount ? `: ${f.amount}` : ''}`,
        preview: `${f.what}${f.plan ? ` on ${f.plan}` : ''}.`,
        label: f.what === 'Chargeback' ? 'Chargeback' : 'Refund',
        accent: '#d91f1a',
        tag: ['#fde8e8', '#b42318'],
        heading: f.amount ? `${f.amount} paid back` : f.what,
        lead: f.what === 'Chargeback' ? 'A bank took a payment back.' : `A ${f.what.toLowerCase()} was made in Paddle.`,
        facts: [['Kind', f.what], ['Plan', f.plan ?? 'Not known'], who],
      };
  }
}

/**
 * A notice as a mail: the kind and when, the heading, a line, its facts in a table, and the way
 * to the account in the admin area; under it, where to choose which notices arrive. A test from the
 * Emails page says so in its subject and its first line.
 */
export function noticeMail(f: NoticeFacts, accountId: number | null, links: { account: string; settings: string }, at: Date, test = false) {
  const c = noticeCopy(f, accountId === null ? 'Deleted since' : `#${accountId}`);
  const host = SITE_URL.replace('https://', '');
  const subject = test ? `Test: ${c.subject}` : c.subject;
  const when = `${NOTICE_TIME.format(at)} UTC`;
  const rows = c.facts
    .map(
      ([label, value], i) => `<tr>
                      <td style="padding:12px 0;${i ? `border-top:1px solid ${N_LINE};` : ''}font-size:14px;color:${N_MUTED};width:40%;">${esc(label)}</td>
                      <td style="padding:12px 0;${i ? `border-top:1px solid ${N_LINE};` : ''}font-size:15px;font-weight:600;color:${N_INK};text-align:right;">${esc(value)}</td>
                    </tr>`,
    )
    .join('');
  const button = accountId === null ? links.settings : links.account;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f6;" bgcolor="#f4f4f6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(c.preview)}${'&#8204;&nbsp;'.repeat(50)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4f6" style="background:#f4f4f6;">
  <tr>
    <td align="center" style="padding:32px 12px 48px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td style="padding:0 4px 14px;font-family:${SYSTEM_FONT};font-size:15px;line-height:1;color:${N_INK};"><strong>BounceReel</strong> <span style="color:${N_MUTED};">Admin</span></td>
        </tr>
        <tr>
          <td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${N_LINE};border-radius:12px;font-family:${SYSTEM_FONT};">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td height="5" bgcolor="${c.accent}" style="height:5px;line-height:5px;font-size:0;background:${c.accent};border-radius:12px 12px 0 0;">&nbsp;</td>
              </tr>
              <tr>
                <td style="padding:28px 32px 30px;font-family:${SYSTEM_FONT};font-size:15px;line-height:1.55;color:${N_TEXT};">
                  ${test ? `<p style="margin:0 0 18px;padding:10px 14px;background:#f4f4f6;border-radius:8px;font-size:13px;color:${N_TEXT};">A test from the Emails page: nothing happened. This is how the mail looks.</p>` : ''}
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">
                    <tr>
                      <td bgcolor="${c.tag[0]}" style="background:${c.tag[0]};border-radius:999px;padding:5px 12px;font-family:${SYSTEM_FONT};font-size:13px;font-weight:600;line-height:1;color:${c.tag[1]};">${esc(c.label)}</td>
                      <td style="padding-left:10px;font-family:${SYSTEM_FONT};font-size:13px;color:${N_MUTED};">${esc(when)}</td>
                    </tr>
                  </table>
                  <h1 style="margin:0 0 6px;font-family:${SYSTEM_FONT};font-size:24px;font-weight:700;line-height:1.25;color:${N_INK};">${esc(c.heading)}</h1>
                  <p style="margin:0 0 20px;font-size:15px;color:${N_TEXT};">${esc(c.lead)}</p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-top:1px solid ${N_LINE};border-bottom:1px solid ${N_LINE};font-family:${SYSTEM_FONT};">
                    ${rows}
                  </table>
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td bgcolor="${N_INK}" style="background:${N_INK};border-radius:8px;">
                        <a href="${esc(button)}" style="display:inline-block;padding:12px 20px;font-family:${SYSTEM_FONT};font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:8px;">${accountId === null ? 'Open the admin area' : 'Open the account in admin'}</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:18px 20px 0;font-family:${SYSTEM_FONT};font-size:12px;line-height:1.6;color:${N_MUTED};">
            You get this as a superadmin of BounceReel. Choose which of these reach you on the <a href="${esc(links.settings)}" style="color:${N_MUTED};">Emails page</a>.<br>
            <a href="${SITE_URL}" style="color:${N_MUTED};text-decoration:none;">${host}</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
  const text = [
    ...(test ? ['A test from the Emails page: nothing happened.', ''] : []),
    `${c.label}, ${when}`,
    '',
    c.heading,
    c.lead,
    '',
    ...c.facts.map(([label, value]) => `${label}: ${value}`),
    '',
    `${accountId === null ? 'The admin area' : 'The account in admin'}: ${button}`,
    '',
    '--',
    `You get this as a superadmin of BounceReel. Choose which of these reach you: ${links.settings}`,
  ].join('\n');
  return { subject, html, text };
}
