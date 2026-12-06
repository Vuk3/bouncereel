-- A platform account the Worker posts to on a superadmin's behalf, when its grant cannot be a
-- Worker secret set once: TikTok gives a new refresh token every time one is used (its token
-- management guide), so the Worker must write the new one back itself (worker/tiktok.ts).
-- Instagram's and YouTube's grants never change and stay Worker secrets.
--
-- One row per platform: the site posts to one account there, whoever connected it last.
-- `sealed` is the grant as JSON (access and refresh tokens, when each ends, the account's name),
-- encrypted with a key drawn from that platform's client secret (worker/auth/crypto.ts seal): the
-- database alone does not give it away, and a client secret replaced (TikTok's sandbox for its live
-- app) simply reads as not connected. `user_id` is who connected it; like change_log.actor_id it has
-- no REFERENCES, so deleting that account leaves the connection as it is. No row: not connected.
CREATE TABLE channel_tokens (
  platform   TEXT    PRIMARY KEY,
  sealed     TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  user_id    INTEGER
);
