-- The notices the Worker mails every superadmin by itself (worker/mail/notices.ts): a new member,
-- a new subscription, a plan changed, a subscription cancelled, a refund or a chargeback. Each is
-- turned on or off on the admin area's Emails page, for every superadmin at once.
--
-- A row once a superadmin has turned a notice; a notice without one is off: every notice starts
-- off, and the owner turns on the ones he wants. So nothing is seeded here, and a notice added
-- later needs no migration of its own. `kind` has no CHECK: the kinds grow with the Worker, which
-- checks them (MAIL_KINDS).
-- `user_id` is who turned it last, for the page's "Turned on by"; like change_log.actor_id it has
-- no REFERENCES, so deleting that account leaves the switch as it is.
CREATE TABLE mail_settings (
  kind       TEXT    PRIMARY KEY,
  enabled    INTEGER NOT NULL,
  updated_at TEXT    NOT NULL,
  user_id    INTEGER
);
