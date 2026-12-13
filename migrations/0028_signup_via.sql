-- How each account was made, for the admin area's account page: 'email' (the sign-up form, an
-- address and a password), 'google' (Continue with Google) or 'terminal' (a superadmin made by
-- `npm run admin`). Until now nothing kept it: an account linked to Google later, or a Google
-- account that set a password later, looks like the other kind by its sign-in data alone.
--
-- Existing rows are filled from what the three ways leave behind, and only those ways set it:
-- the terminal writes a superadmin whose address is confirmed in the same instant it is made, with
-- a password; Google writes an account confirmed in the same instant, tied to Google; the form
-- leaves the address unconfirmed until its link is opened, always later. A superadmin made in the
-- terminal and tied to Google since keeps 'terminal' (its password tells it from a Google sign-up).
-- New rows say it themselves (worker/auth/store.ts); the default covers the few seconds the old
-- Worker still runs after this migration, which made only form accounts and Google ones.
ALTER TABLE users ADD COLUMN signup_via TEXT NOT NULL DEFAULT 'email';

UPDATE users SET signup_via = CASE
    WHEN role = 'superadmin' AND email_verified_at = created_at AND password_hash <> '' THEN 'terminal'
    WHEN google_sub IS NOT NULL AND email_verified_at = created_at THEN 'google'
    ELSE 'email'
  END;
