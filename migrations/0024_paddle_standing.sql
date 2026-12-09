-- Paddle's own word on an account's subscription (docs/accounts-and-billing.md §11), kept apart
-- from the plan the account has.
--
-- `status`, `ends_at` and `source` say what the account may do, and a superadmin edits them by hand
-- (a month more, a plan given). Every check of whether Paddle still charges the account read them
-- too, so a hand edit hid a live subscription: the account could be deleted, or buy a second
-- subscription, while Paddle went on charging the first, and its page lost Manage billing. These
-- columns are written by Paddle's webhook alone; nothing a superadmin does touches them.
--
-- * provider_status: Paddle's status of the subscription (active, trialing, past_due, paused,
--   canceled); NULL without one.
-- * provider_change, provider_change_at: what Paddle will do at the end of the period, `cancel` or
--   `pause` (a scheduled change), and when; NULL for none.
-- * provider_price_id, provider_interval, provider_amount, provider_currency: the price it bills,
--   `month` or `year`, and how much each period (minor units). A switch is refused only to the price
--   it already bills, so the same plan can move from the month to the year; the account page says it.
-- * provider_next_billed_at: Paddle's next charge; NULL when there is none (set to end, paused).
-- * provider_event_at: the time of the last event applied (RFC 3339 with six decimals, so the text
--   sorts as the time does): an older event for the same subscription is skipped. NULL while the
--   row's Paddle side is only this migration's reading of it (below).
--
-- Existing rows with a Paddle subscription are filled from what the row says. A row Paddle last
-- wrote (source 'paddle') says what Paddle said: active, active and set to end (canceled with a
-- future end), or over. A row a superadmin edited since says what he set, which may not be Paddle's
-- word, so it gets no provider_event_at: where it matters (deleting the account, a second checkout,
-- a second subscription arriving) the Worker asks Paddle instead, until the next event fills it.
-- The price, the period and the next charge come with the subscription's next event.
ALTER TABLE subscriptions ADD COLUMN provider_status TEXT;
ALTER TABLE subscriptions ADD COLUMN provider_change TEXT;
ALTER TABLE subscriptions ADD COLUMN provider_change_at TEXT;
ALTER TABLE subscriptions ADD COLUMN provider_price_id TEXT;
ALTER TABLE subscriptions ADD COLUMN provider_interval TEXT;
ALTER TABLE subscriptions ADD COLUMN provider_amount INTEGER;
ALTER TABLE subscriptions ADD COLUMN provider_currency TEXT;
ALTER TABLE subscriptions ADD COLUMN provider_next_billed_at TEXT;
ALTER TABLE subscriptions ADD COLUMN provider_event_at TEXT;

UPDATE subscriptions SET
  provider_status = CASE
    WHEN status = 'active' THEN 'active'
    WHEN status = 'canceled' AND ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') THEN 'active'
    ELSE 'canceled' END,
  provider_change = CASE WHEN status = 'canceled' AND ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') THEN 'cancel' END,
  provider_change_at = CASE WHEN status = 'canceled' AND ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') THEN ends_at END,
  -- SQLite reads any number of decimals and keeps three: padded to six, it sorts with the Worker's.
  provider_event_at = CASE WHEN source = 'paddle' THEN strftime('%Y-%m-%dT%H:%M:%f', updated_at) || '000Z' END
WHERE provider_subscription_id IS NOT NULL;

-- Another subscription is found by its customer (a refund of one no longer on the account).
CREATE INDEX subscriptions_customer ON subscriptions (provider_customer_id) WHERE provider_customer_id IS NOT NULL;
