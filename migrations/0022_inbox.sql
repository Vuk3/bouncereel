-- The inbox (worker/inbox.ts, src/inbox.ts): what BounceReel Support gives an account and tells it,
-- shown the moment it happens in the middle of the account's open pages and kept under the bell, and
-- the conversations a superadmin starts with an account.
--
-- On `users`, what a superadmin gives an account on top of its plan, 0 on every existing row, which
-- is true: nothing was given. Added to the plan's limit wherever a plan is checked (worker/plans.ts
-- entitlements); a plan with no limit stays without one.
--   `extra_library`  videos kept in the library beyond the plan's.
--   `extra_per_day`  videos a day beyond the plan's.
ALTER TABLE users ADD COLUMN extra_library INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN extra_per_day INTEGER NOT NULL DEFAULT 0;

-- A conversation BounceReel Support starts with an account. The account answers in it while it is
-- open, and cannot start one: only a superadmin does, and closes it.
--   `admin_id`      who started it; NULL once that account is gone, the conversation kept.
--   `last_at`       its last message, either side's, for the order of the lists.
--   `last_user_at`  the account's last answer; NULL until it answers.
--   `admin_seen_at` when a superadmin last read it: an answer after it is unread on the admin's
--                   Messages page. One for every superadmin, as one support desk.
--   `closed_at`     when a superadmin closed it: no answer then until reopened. NULL while open.
CREATE TABLE threads (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  admin_id      INTEGER REFERENCES users (id) ON DELETE SET NULL,
  subject       TEXT    NOT NULL,
  created_at    TEXT    NOT NULL,
  last_at       TEXT    NOT NULL,
  last_user_at  TEXT,
  admin_seen_at TEXT,
  closed_at     TEXT
);
CREATE INDEX threads_user ON threads (user_id, last_at);
CREATE INDEX threads_last ON threads (last_at);

--   `from_support` 1 for a superadmin's message (shown as BounceReel Support), 0 for the account's.
--   `author_id`    who wrote it; NULL once that account is gone, the message kept.
CREATE TABLE thread_messages (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id    INTEGER NOT NULL REFERENCES threads (id) ON DELETE CASCADE,
  author_id    INTEGER REFERENCES users (id) ON DELETE SET NULL,
  from_support INTEGER NOT NULL,
  body         TEXT    NOT NULL,
  created_at   TEXT    NOT NULL
);
CREATE INDEX thread_messages_thread ON thread_messages (thread_id, id);

-- One notice to an account, read or not. The words are stored as they were sent, so they read the
-- same later whatever changed since.
--   `kind`      gift (more than the plan), plan (its plan changed), message (Support wrote).
--   `figure`    the notice's one big word: "+30", the plan's name; NULL for a message.
--   `thread_id` the conversation a message notice opens; NULL otherwise.
--   `read_at`   when the account opened it, or read them all; NULL while unread.
-- `kind` has no CHECK: the Worker writes only NOTICE_KINDS (shared/api.ts).
CREATE TABLE notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind       TEXT    NOT NULL,
  title      TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  figure     TEXT,
  thread_id  INTEGER REFERENCES threads (id) ON DELETE CASCADE,
  actor_id   INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT    NOT NULL,
  read_at    TEXT
);
CREATE INDEX notifications_user ON notifications (user_id, id);
CREATE INDEX notifications_unread ON notifications (user_id, read_at);
