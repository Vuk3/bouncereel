-- The order automatic publishing takes a superadmin's recordings in, as the owner sets it on the
-- Publishing page (drag a clip in its list). `queue_rank` is a recording's place in that order:
-- the clips he ordered get 0, 1, 2… and go first, in that order; a recording with no rank (every
-- existing row, and each new take) goes after them, oldest take first, as before. So until he moves
-- one nothing changes, a new recording joins the end of the line, and "Back to recording order"
-- is every rank cleared. REAL, not INTEGER, so a place between two can be given later without
-- renumbering. No row needs filling: NULL is the default order.
ALTER TABLE videos ADD COLUMN queue_rank REAL;
