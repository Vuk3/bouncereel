-- A notice that must reach an account once whoever writes it (worker/inbox.ts): its `key` names the
-- event, and one account holds one notice per key. The first is a plan's end ("plan-ended:<its end
-- date>"), written by whichever comes first, a superadmin ending the plan or the account's first
-- visit after its end date (there is no cron to see it end). NULL for every other notice, and on
-- every existing row, which is true: none was written this way.
ALTER TABLE notifications ADD COLUMN key TEXT;
CREATE UNIQUE INDEX notifications_key ON notifications (user_id, key) WHERE key IS NOT NULL;
