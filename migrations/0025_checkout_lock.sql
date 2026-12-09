-- One payable checkout per account (docs/accounts-and-billing.md §11), so no account pays twice.
--
-- Two checkouts opened before either was paid (two tabs, a double click, an old checkout link)
-- could both be paid: two subscriptions, the second canceled by the webhook and its payment to
-- refund by hand. Now the account holds one open checkout at a time:
--
-- * checkout_txn: the Paddle transaction POST /api/billing/checkout made for the account, or
--   'opening' while one is being made (taken in one statement before Paddle is called, so two
--   requests at once cannot both make one).
-- * checkout_price_id: the price it is for: the same plan and period again within 30 minutes gets
--   the same transaction, which Paddle takes payment for once; another closes it at Paddle first.
-- * checkout_at: when it was made (or began being made).
--
-- Cleared when a subscription in force lands on the account. NULL on every existing row, which is
-- true: none has a checkout open through this.
ALTER TABLE subscriptions ADD COLUMN checkout_txn TEXT;
ALTER TABLE subscriptions ADD COLUMN checkout_price_id TEXT;
ALTER TABLE subscriptions ADD COLUMN checkout_at TEXT;
