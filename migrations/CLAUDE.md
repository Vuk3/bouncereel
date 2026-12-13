# migrations

D1 schema, applied in order by `wrangler d1 migrations apply` (locally by `npm run dev`'s
`predev` or `npm run db:migrate:local`, in production by `npm run deploy` before the new
code goes live). What each table holds: the video library in
[docs/video-library.md](../docs/video-library.md#2-the-schema); accounts, sessions, links,
throttling, plans, subscriptions and the change log in
[docs/accounts-and-billing.md](../docs/accounts-and-billing.md).

| File | Adds |
| --- | --- |
| [0001_initial.sql](./0001_initial.sql) | `videos`, `posts` |
| [0002_accounts.sql](./0002_accounts.sql) | `users`, `sessions`, `tokens`, `throttle`; an owner (`user_id`) on `videos` and `posts`; one post per account instead of one overall |
| [0003_plans.sql](./0003_plans.sql) | `plans` (Free and Pro seeded), `subscriptions`, `change_log` |
| [0004_daily_videos.sql](./0004_daily_videos.sql) | the day of a plan's daily allowance on `users` (`day_started_at`, `day_videos`); `perDay` on every plan, Free at one a day in the paper look |
| [0005_three_plans.sql](./0005_three_plans.sql) | `tone` and `badge` on `plans` (the card on the pricing page); `watermark` and `allGames` on every plan's features; Free renamed Rookie, with the watermark; Champion seeded |
| [0006_pro_five_a_day.sql](./0006_pro_five_a_day.sql) | Pro at five videos a day; each plan's seeded description replaced by one line on who it is for |
| [0007_video_texts.sql](./0007_video_texts.sql) | `texts` on `videos`: a superadmin's texts for posting a video, as JSON |
| [0008_posts_without_link.sql](./0008_posts_without_link.sql) | `posts.url` may be NULL: a platform ticked without a link (`posts` rebuilt; nothing references it) |
| [0009_follow_button.sql](./0009_follow_button.sql) | `follow` on every plan's features: off on the default plan (Rookie), on on the others |
| [0010_profiles.sql](./0010_profiles.sql) | `first_name`, `last_name`, `avatar_key` (a key in the R2 bucket) and `google_sub` (unique where set) on `users`; an account made with Google has `password_hash` '' |
| [0011_flag_battle.sql](./0011_flag_battle.sql) | `battle` on `videos`: what an Arena Clash came to, as JSON; NULL for a race |
| [0012_goal_rush.sql](./0012_goal_rush.sql) | `match_result` on `videos`: what a Goal Rush came to, as JSON; NULL for the other games |
| [0013_plan_prices.sql](./0013_plan_prices.sql) | `price_year_amount` on `plans` (a monthly plan's price for a year); `games`, `chooseWinner` and `customText` on every plan's features; the plans set as the owner decided: Free (Rookie renamed), Pro at $9 or $84 a year, Champion at $19 or $180 a year |
| [0014_rookie_plan.sql](./0014_rookie_plan.sql) | Rookie between Free and Pro ($5, or $48 a year): Ball Race and Arena Clash without the watermark; the plans' order; Pro's line |
| [0015_paddle.sql](./0015_paddle.sql) | `paddle_price_month` and `paddle_price_year` on `plans` (the plan's prices at Paddle, entered in the admin area); `billing_events`, the Paddle events applied, by id |
| [0016_paddle_credit.sql](./0016_paddle_credit.sql) | `credit_amount` and `credit_currency` on `subscriptions`: Paddle's credit on the customer (from switching to a smaller plan), refreshed by the webhook |
| [0017_mail_settings.sql](./0017_mail_settings.sql) | `mail_settings`: which notices to the superadmins go out (a new member, a new subscription, a plan changed, a cancellation, a refund), one row per kind once turned on the admin area's Emails page |
| [0018_video_clips.sql](./0018_video_clips.sql) | `clip_at` and `clip_bytes` on `videos`: a superadmin's MP4 kept in R2, to publish to Instagram from the Videos page |
| [0019_channel_tokens.sql](./0019_channel_tokens.sql) | `channel_tokens`: a platform's grant the Worker must write back as it changes (TikTok's rotating refresh token), sealed with a key from its client secret, one row per platform |
| [0020_site_settings.sql](./0020_site_settings.sql) | `site_settings`: a setting a superadmin changes on the admin area's Publishing page, one row per key (`clip_days`: how many days a recording stays in R2; `schedule`: the clips a day and their windows, as JSON); no row is the default |
| [0021_auto_publishing.sql](./0021_auto_publishing.sql) | `auto_off`, `auto_failed_at` and `tiktok_choices` on `videos` (a clip skipped by automatic publishing, a failure that set it aside, a TikTok post confirmed ahead); `publish_jobs`, what the publisher did and where a publish under way stands |
| [0022_inbox.sql](./0022_inbox.sql) | `extra_library` and `extra_per_day` on `users` (what Support gives beyond the plan); `threads` and `thread_messages` (conversations Support starts, the account answers while open); `notifications` (what Support gives and tells an account, read or not) |
| [0023_notice_keys.sql](./0023_notice_keys.sql) | `key` on `notifications`, unique per account where set: a notice written once whoever writes it first (a plan's end) |
| [0024_paddle_standing.sql](./0024_paddle_standing.sql) | the provider side of `subscriptions` (`provider_status`, `provider_change`, `provider_change_at`, `provider_price_id`, `provider_interval`, `provider_amount`, `provider_currency`, `provider_next_billed_at`, `provider_event_at`): Paddle's own word, written by its webhook alone, apart from the plan a superadmin edits; existing Paddle rows filled from what they say; an index on `provider_customer_id` |
| [0025_checkout_lock.sql](./0025_checkout_lock.sql) | `checkout_txn`, `checkout_price_id`, `checkout_at` on `subscriptions`: the account's one open checkout (or `opening`), so it cannot pay twice |
| [0026_checkout_paid.sql](./0026_checkout_paid.sql) | `checkout_paid_at` on `subscriptions`: when the open checkout was seen paid, for the payment dock until Paddle confirms it |
| [0027_queue_order.sql](./0027_queue_order.sql) | `queue_rank` on `videos`: a recording's place in the order automatic publishing takes them in, as the owner drags it on the Publishing page; NULL (every row until then) goes after the placed ones, oldest take first |
| [0028_signup_via.sql](./0028_signup_via.sql) | `signup_via` on `users`: how the account was made (`email`, `google`, `terminal`), for its admin page; existing rows filled from what each way leaves behind (confirmed in the instant it was made, tied to Google, a password) |
| [0029_newsletter.sql](./0029_newsletter.sql) | `subscribers`: the newsletter's list, a row per address (status, where it asked, when, confirmed, left, the hash of its last link's token, Resend's word on it); its switches are rows of `site_settings` |
| [0030_mega_merge.sql](./0030_mega_merge.sql) | `merge_result` on `videos`: what a Mega Merge came to, as JSON; NULL for the other games |

## Rules

- **Never edit a migration that has been applied anywhere.** Add the next number:
  `npx wrangler d1 migrations create bouncereel <snake_name>`.
- **Open every file with a comment block** saying what it changes and why: the reasoning
  is what a later reader cannot recover from the SQL.
- **Fill existing rows in the same migration** that adds a column they need, so no code
  has to cope with a half-migrated table. When they cannot be filled there, say so and say
  who fills them: `videos.user_id` is NULL for the rows from before accounts until the first
  superadmin is made, which claims them (`claimOrphans`); queries scoped to an account never
  see a NULL row meanwhile.
- **The old code runs for a few seconds after the migration**, while the deploy finishes.
  Prefer additive changes; a rename or a dropped column breaks the old Worker's queries
  until the new one is live.
- **Keep a CHECK only where the values are truly closed.** SQLite widens a CHECK only by
  rebuilding the table (and in D1 a rebuild cascades, below): `subscriptions.status` has none,
  since a payment provider brings statuses of its own, nor `plans.tone`, which grows with the
  stylesheet (the Worker checks it against `PLAN_TONES`).
- **Ids that outlive their rows** (`change_log.actor_id`, `user_id`, `plan_id`) have no
  `REFERENCES`, and the tables they point at use AUTOINCREMENT, so an id is never reused.
- After a schema change, update the row types and queries in the Worker
  ([worker/videos.ts](../worker/videos.ts), [worker/plans.ts](../worker/plans.ts),
  [worker/admin.ts](../worker/admin.ts), [worker/auth/store.ts](../worker/auth/store.ts)), the API
  types in [shared/api.ts](../shared/api.ts), and the doc that owns the table.

## ⚠️ D1 is not the `sqlite3` you test with

- **D1 always enforces foreign keys**, in queries and in migrations, and a script cannot
  turn them off (`PRAGMA defer_foreign_keys = on` only postpones the check to the end of
  the transaction). `ON DELETE CASCADE` on `posts`, and from `users` to everything an account
  owns, relies on it.
- So `ALTER TABLE a RENAME TO b` **rewrites the `REFERENCES a` of other tables** in D1,
  while the `sqlite3` CLI (foreign keys off by default) leaves them pointing at a table
  that no longer exists. And `DROP TABLE` deletes its rows first, **cascading**: rebuilding
  `videos` the textbook way would delete every post. Test a migration with
  `npx wrangler d1 migrations apply bouncereel --local`, which behaves like production.
- `ALTER TABLE … ADD COLUMN` with `REFERENCES` must allow NULL (no default): that is why the
  owner columns are nullable.
- Back up `.wrangler/state/v3/d1` before trying a risky migration on the local database. It
  holds the owner's real videos: delete only rows you made.
