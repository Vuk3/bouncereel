-- The newsletter's list (docs/accounts-and-billing.md §13): everyone who asked for BounceReel's news
-- by email, from the footer's form on every public page, the box on the sign-up page (both ways in,
-- Google's too) or the switch on the account page. A row per address, whatever its account: an
-- address may subscribe with no account, and an account's address is matched by `email`.
--
--   status          'subscribed' (gets the news), 'pending' (waits: an account's address not
--                   confirmed yet, or the footer's form while the admin asks for a confirmation by
--                   mail), 'unsubscribed' (asked to stop; the row stays, so the address is never
--                   added back by mistake, and as the record of the opt-out)
--   source          where it asked: 'footer', 'signup' or 'account'
--   token_hash      the hash of the token in the last link mailed to it (unsubscribe, confirm): the
--                   token itself is never kept, as for every other link the site mails
--   synced_at,      the last time Resend (which sends the newsletter, as Broadcasts) was told of its
--   sync_error      status, and what went wrong if it did not take it
--
-- The admin's switches (`newsletter_confirm`: the footer's form asks for a confirmation by mail;
-- `newsletter_segment`: the Resend segment the list goes to) are rows of site_settings.
CREATE TABLE subscribers (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  email           TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  status          TEXT    NOT NULL,
  source          TEXT    NOT NULL,
  created_at      TEXT    NOT NULL,
  confirmed_at    TEXT,
  unsubscribed_at TEXT,
  token_hash      TEXT,
  synced_at       TEXT,
  sync_error      TEXT
);
CREATE INDEX subscribers_status ON subscribers (status, created_at);
CREATE INDEX subscribers_token ON subscribers (token_hash);
