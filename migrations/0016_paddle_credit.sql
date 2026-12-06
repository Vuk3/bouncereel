-- Paddle's credit on a paying customer (docs/accounts-and-billing.md §11).
--
-- Moving a subscription to a smaller plan leaves the unused part of the bigger one as credit at
-- Paddle, taken off the customer's next payments. The account page says how much is left, so the
-- amount is kept here rather than asked of Paddle on every page load: the webhook refreshes it
-- after each subscription event (a switch, a renewal that spends it), and so does a switch itself.
--
-- * subscriptions.credit_amount: the credit available, in the currency's minor unit (200 is $2.00);
--   0 for none, which is every existing row (nobody had credit before switching existed).
-- * subscriptions.credit_currency: its currency (USD), NULL while there is none.
ALTER TABLE subscriptions ADD COLUMN credit_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscriptions ADD COLUMN credit_currency TEXT;
