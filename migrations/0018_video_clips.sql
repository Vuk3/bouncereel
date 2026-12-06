-- A superadmin's recording kept on the server for a week, so it can be published to Instagram
-- from the Videos page (worker/instagram.ts): the MP4 is in the R2 bucket under
-- clips/<account id>/<video id>.mp4 (worker/files.ts), and these say that it went up and how big
-- it is. Every other video stays as it was, its config alone (docs/video-library.md §1).
--
-- `clip_at` is when the upload finished, ISO UTC; `clip_bytes` its size. NULL for every existing
-- row, which is true: none was uploaded. A file older than a week counts as gone whatever is
-- here (the Worker compares `clip_at` with the request's time), and the next upload sweeps it
-- from the bucket, so nothing has to clear these.
ALTER TABLE videos ADD COLUMN clip_at TEXT;
ALTER TABLE videos ADD COLUMN clip_bytes INTEGER;
