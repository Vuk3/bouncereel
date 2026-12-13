-- Mega Merge, the fourth game: what one came to goes in `merge_result`, as JSON (shared/api.ts
-- MergeSummary: the set, how many drops it took, whether the final form was made), as a Goal
-- Rush's goes in `match_result`. Additive: the old Worker never reads it, and a merge's race
-- columns, `battle` and `match_result` stay NULL, which their CHECKs allow. Every existing row is
-- another game, so NULL is already right for them.
ALTER TABLE videos ADD COLUMN merge_result TEXT;
