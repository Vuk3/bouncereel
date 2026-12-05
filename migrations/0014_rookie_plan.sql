-- A fourth plan between Free and Pro (docs/accounts-and-billing.md §6): Rookie, $5 a month or $48 a
-- year ($4 a month, 20 % off), for creators who will not pay $9 at first. The owner's ask: Pro's $9
-- is a lot for small creators, and a price of four or five dollars catches the first payment.
--
-- Four designs were weighed (a first purchase, protecting Pro, how creators post, simplicity); they
-- agreed on the name, the price and on leaving Pro's and Champion's features as the owner set them.
-- What Rookie gives is fenced so it does not take Pro's buyers: no watermark (the reason to pay at
-- all) and Arena Clash (the owner's channel's best game) with Ball Race; two videos a day up to 45 s,
-- the paper and night looks, thirty kept (a month of posting). Goal Rush, powers, the cards look, five
-- a day and a minute stay Pro's; the narrator and the rest stay Champion's. Its card is the new `soft`
-- tone: a violet wash between Free's white and Pro's violet.
--
-- Pro's line said "without the watermark", which Rookie now has too; it says what Pro adds instead.
INSERT INTO plans (name, description, price_amount, price_currency, price_interval, price_year_amount, sort_order, visible, is_default, features, tone, badge, created_at, updated_at)
VALUES ('Rookie', 'Ball Race and Arena Clash, without the watermark.', 500, 'USD', 'month', 4800, 2, 1, 0,
        '{"sounds":["music","silent"],"narrator":false,"maxSeconds":45,"looks":["paper","night"],"powers":false,"perDay":2,"library":30,"watermark":false,"follow":false,"allGames":false,"games":["arena-clash"],"chooseWinner":false,"customText":false}',
        'soft', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- The pricing page's order: Free, Rookie, Pro, Champion, then any other plan as it was.
UPDATE plans SET sort_order = 1 WHERE is_default = 1;
UPDATE plans SET sort_order = 3 WHERE name = 'Pro' AND is_default = 0;
UPDATE plans SET description = 'All three games, five videos a day.', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE name = 'Pro' AND is_default = 0 AND description = 'All three games, without the watermark.';
UPDATE plans SET sort_order = 4 WHERE name = 'Champion' AND is_default = 0;
UPDATE plans SET sort_order = sort_order + 4 WHERE name NOT IN ('Rookie', 'Pro', 'Champion') AND is_default = 0;
