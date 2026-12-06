-- Paddle, the payment provider (docs/accounts-and-billing.md §11).
--
-- * plans.paddle_price_month, plans.paddle_price_year: the plan's prices at Paddle (pri_…), the
--   month's and the year's. Prices live at Paddle; a checkout names the one the visitor picked,
--   and a subscription's events name it back, which is how an event finds its plan. NULL until
--   the owner enters them in the admin area; a plan without the one asked for cannot be bought.
-- * billing_events: every Paddle event applied, by its id. Paddle delivers at least once and may
--   retry; the id is inserted in the same batch as the change the event makes, so an event
--   applied twice changes nothing the second time.
ALTER TABLE plans ADD COLUMN paddle_price_month TEXT;
ALTER TABLE plans ADD COLUMN paddle_price_year TEXT;

CREATE TABLE billing_events (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL,
  received_at TEXT NOT NULL
);
