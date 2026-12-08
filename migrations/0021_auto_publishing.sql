-- Automatic publishing (worker/publisher.ts, the admin area's Publishing page): a Durable Object's
-- alarm wakes the Worker at each turn of the schedule and posts the next recording to Instagram and
-- YouTube, and to TikTok with the choices its creator confirmed beforehand.
--
-- On `videos`, three marks a superadmin sets per recording, all unset on every existing row, which is
-- true: none was set.
--   `auto_off`       1 keeps the recording out of automatic publishing (the Publishing page's switch).
--   `auto_failed_at` when its last automatic publish failed: it is set aside, so the next turn takes
--                    the next recording, until "Try again" clears it. ISO UTC; NULL otherwise.
--   `tiktok_choices` the TikTok posting window's choices (caption, who can see it, comments, Duet,
--                    Stitch, the disclosure), made and confirmed by the creator in that window ahead
--                    of the turn ("Schedule"), as JSON; NULL until then. TikTok's content sharing
--                    guidelines want each choice made by the creator and the file sent only after
--                    their consent: this is both, given earlier.
ALTER TABLE videos ADD COLUMN auto_off INTEGER NOT NULL DEFAULT 0;
ALTER TABLE videos ADD COLUMN auto_failed_at TEXT;
ALTER TABLE videos ADD COLUMN tiktok_choices TEXT;

-- What the publisher did, a row per recording and platform at a turn (or per turn with nothing to
-- post, or one missed), which is also where a publish that takes several steps keeps its place
-- between two wakes: Instagram prepares a Reel for a minute before it can be published, YouTube
-- takes the thumbnail only once it has processed the Short, TikTok publishes in its own time.
--   `state`  running (more steps to come at `next_at`), done, failed, empty (a turn with no
--            recording ready), missed (a turn the Worker woke too late for).
--   `step`   start, check (Instagram's and TikTok's), thumbnail (YouTube's).
--   `external` Instagram's container, YouTube's video id or TikTok's publish id, once there is one.
--   `title`  copied, so the history still reads once the video is deleted. `video_id` and `user_id`
--            have no REFERENCES for the same reason, like change_log.actor_id.
--   `turn_at` the turn it went out at; NULL for "Publish the next one now".
-- `platform` has no CHECK: NULL for a turn's own row (empty, missed), else one of PLATFORMS, which
-- the Worker checks.
CREATE TABLE publish_jobs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id    INTEGER,
  user_id     INTEGER,
  title       TEXT    NOT NULL,
  platform    TEXT,
  turn_at     TEXT,
  state       TEXT    NOT NULL,
  step        TEXT    NOT NULL,
  external    TEXT,
  attempts    INTEGER NOT NULL DEFAULT 0,
  next_at     TEXT    NOT NULL,
  started_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  url         TEXT,
  message     TEXT
);
-- The publisher's one question each wake: which running steps are due.
CREATE INDEX publish_jobs_due ON publish_jobs (state, next_at);
