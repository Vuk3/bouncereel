-- Settings a superadmin changes on the admin area's Publishing page, kept as one row each: for now
-- `clip_days`, how many days a superadmin's recording stays on the server to be published
-- (worker/videos.ts selectClipDays; before this it was a constant, 7).
--
-- A row once a superadmin has set a value; a setting without one has its default (CLIP_DAYS_DEFAULT
-- in shared/api.ts), so nothing is seeded here and a setting added later needs no migration of its
-- own. `key` has no CHECK: the keys grow with the Worker, which names them. `value` is text, read
-- back by the code that owns the key, and anything it cannot read counts as no row.
-- `user_id` is who set it last, for the page's "Set by"; like mail_settings.user_id it has no
-- REFERENCES, so deleting that account leaves the setting as it is.
CREATE TABLE site_settings (
  key        TEXT    PRIMARY KEY,
  value      TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  user_id    INTEGER
);
