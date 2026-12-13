import { MAIL_KINDS, MAIL_ON_BY_DEFAULT, type AdminOverview, type AdminUser, type MailKind, type MailSetting, readSignupVia, type Role, type SignupVia, type UserSort, type UserStatus } from '../shared/api.ts';
import { avatarUrl } from './files.ts';
import { IN_FORCE } from './plans.ts';

// The admin area's reads over every account. All counting and filtering happens in SQL: a
// request has 10 ms of CPU, and a loop over every account in JS would not stay inside it for
// long.

interface AdminUserRow {
  id: number;
  email: string;
  role: Role;
  created_at: string;
  last_login_at: string | null;
  email_verified_at: string | null;
  suspended_at: string | null;
  plan_id: number | null;
  plan_name: string | null;
  ends_at: string | null;
  status: UserStatus;
  videos: number;
  first_name: string | null;
  last_name: string | null;
  avatar_key: string | null;
  signup_via: string;
  google: number;
  has_password: number;
}

export type AdminUserDetail = AdminUser & { suspendedAt: string | null };

function toAdminUser(row: AdminUserRow): AdminUserDetail {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    // A value a later way of signing up writes reads as the form until this code knows it.
    signupVia: readSignupVia(row.signup_via),
    google: row.google === 1,
    hasPassword: row.has_password === 1,
    planId: row.plan_id,
    planName: row.plan_name,
    status: row.status,
    endsAt: row.ends_at,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    videos: row.videos,
    verified: row.email_verified_at !== null,
    firstName: row.first_name,
    lastName: row.last_name,
    avatarUrl: avatarUrl(row.avatar_key),
    suspendedAt: row.suspended_at,
  };
}

/**
 * Every account with its subscription and standing at ?1 (the request's time): suspended wins,
 * then a subscription whose end date has passed is `expired`, else its own status. A superadmin
 * has every feature whatever its subscription names, so it is on no plan here and always active:
 * listed as on the default plan, the owner would read as a Rookie and turn up under its filter.
 */
const ACCOUNTS = `SELECT u.id, u.email, u.role, u.created_at, u.last_login_at, u.email_verified_at, u.suspended_at,
    u.first_name, u.last_name, u.avatar_key, u.signup_via, u.google_sub IS NOT NULL AS google, u.password_hash <> '' AS has_password,
    CASE WHEN u.role = 'superadmin' THEN NULL ELSE s.plan_id END AS plan_id,
    CASE WHEN u.role = 'superadmin' THEN NULL ELSE p.name END AS plan_name,
    CASE WHEN u.role = 'superadmin' THEN NULL ELSE s.ends_at END AS ends_at,
    CASE WHEN u.suspended_at IS NOT NULL THEN 'suspended'
         WHEN u.role = 'superadmin' THEN 'active'
         WHEN s.user_id IS NULL OR (s.ends_at IS NOT NULL AND s.ends_at <= ?1) THEN 'expired'
         ELSE s.status END AS status
  FROM users u
  LEFT JOIN subscriptions s ON s.user_id = u.id
  LEFT JOIN plans p ON p.id = s.plan_id`;

const SORTS: Record<UserSort, string> = {
  email: 'email COLLATE NOCASE',
  joined: 'created_at',
  // Never signed in sorts as the oldest.
  lastLogin: "COALESCE(last_login_at, '')",
  videos: 'videos',
  plan: "COALESCE(plan_name, '') COLLATE NOCASE",
  endsAt: "COALESCE(ends_at, '9999')",
};

export interface UserQuery {
  q: string;
  planId: number | null;
  status: UserStatus | null;
  signupVia: SignupVia | null;
  sort: UserSort;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

/** One page of accounts matching the filters, and how many match in all. Two statements, one round trip. */
export async function selectUsers(db: D1Database, query: UserQuery, now: string): Promise<{ users: AdminUser[]; total: number }> {
  // The search is a substring of the address or of the name; %, _ and \ in it are taken literally.
  const like = `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = `WHERE (?2 = '' OR email LIKE ?3 ESCAPE '\\' OR (COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')) LIKE ?3 ESCAPE '\\')
    AND (?4 IS NULL OR plan_id = ?4) AND (?5 IS NULL OR status = ?5) AND (?6 IS NULL OR signup_via = ?6)`;
  const filters = [now, query.q, like, query.planId, query.status, query.signupVia];
  const order = `${SORTS[query.sort]} ${query.dir === 'asc' ? 'ASC' : 'DESC'}, id DESC`;
  const [rows, count] = await db.batch<AdminUserRow | { n: number }>([
    db
      .prepare(
        `WITH accounts AS (${ACCOUNTS}), listed AS (SELECT * FROM accounts ${where})
         SELECT listed.*, (SELECT COUNT(*) FROM videos v WHERE v.user_id = listed.id) AS videos
           FROM listed ORDER BY ${order} LIMIT ?7 OFFSET ?8`,
      )
      .bind(...filters, query.pageSize, (query.page - 1) * query.pageSize),
    db.prepare(`WITH accounts AS (${ACCOUNTS}) SELECT COUNT(*) AS n FROM accounts ${where}`).bind(...filters),
  ]);
  return { users: (rows.results as AdminUserRow[]).map(toAdminUser), total: (count.results[0] as { n: number }).n };
}

export async function selectAdminUser(db: D1Database, id: number, now: string): Promise<AdminUserDetail | null> {
  const row = await db
    .prepare(`WITH accounts AS (${ACCOUNTS}) SELECT accounts.*, (SELECT COUNT(*) FROM videos v WHERE v.user_id = accounts.id) AS videos FROM accounts WHERE id = ?2`)
    .bind(now, id)
    .first<AdminUserRow>();
  return row ? toAdminUser(row) : null;
}

/** The overview's numbers: accounts (new in 7 and 30 days, superadmins), subscriptions per plan (a superadmin's in none), videos. */
export async function selectOverview(db: D1Database, now: Date): Promise<AdminOverview> {
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
  const [users, plans, videos] = await db.batch<Record<string, number | string | null>>([
    db
      .prepare(
        `SELECT COUNT(*) AS total, COALESCE(SUM(created_at > ?1), 0) AS last7, COALESCE(SUM(created_at > ?2), 0) AS last30,
                COALESCE(SUM(suspended_at IS NOT NULL), 0) AS suspended, COALESCE(SUM(role = 'superadmin'), 0) AS superadmins,
                COALESCE(SUM(signup_via = 'google'), 0) AS google
           FROM users`,
      )
      .bind(days(7), days(30)),
    db
      .prepare(
        `SELECT p.id, p.name, p.archived_at, COUNT(s.user_id) AS subscribers, COALESCE(SUM(${IN_FORCE}), 0) AS in_force
           FROM plans p LEFT JOIN subscriptions s ON s.plan_id = p.id AND s.user_id IN (SELECT id FROM users WHERE role <> 'superadmin')
          GROUP BY p.id ORDER BY p.archived_at IS NOT NULL, p.sort_order, p.id`,
      )
      .bind(now.toISOString()),
    db.prepare('SELECT COUNT(*) AS n FROM videos'),
  ]);
  const u = users.results[0];
  return {
    users: { total: Number(u.total), last7: Number(u.last7), last30: Number(u.last30), suspended: Number(u.suspended), superadmins: Number(u.superadmins), google: Number(u.google) },
    plans: plans.results.map((p) => ({
      id: Number(p.id),
      name: String(p.name),
      archived: p.archived_at !== null,
      subscribers: Number(p.subscribers),
      inForce: Number(p.in_force),
    })),
    videos: Number(videos.results[0].n),
  };
}

// ── The notices to superadmins (migrations/0017_mail_settings.sql) ─────────

interface MailSettingRow {
  kind: string;
  enabled: number;
  updated_at: string;
  updated_by: string | null;
}

/**
 * Every notice with its switch, in MAIL_KINDS' order; one nobody has turned yet is off (the owner
 * turns on what he wants), except the few that are on until turned off (MAIL_ON_BY_DEFAULT).
 */
export async function listMailSettings(db: D1Database): Promise<MailSetting[]> {
  const { results } = await db
    .prepare(
      `SELECT m.kind, m.enabled, m.updated_at,
              COALESCE(NULLIF(TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), ''), u.email) AS updated_by
         FROM mail_settings m LEFT JOIN users u ON u.id = m.user_id`,
    )
    .all<MailSettingRow>();
  const rows = new Map(results.map((r) => [r.kind, r]));
  return MAIL_KINDS.map((kind) => {
    const row = rows.get(kind);
    return { kind, enabled: row ? row.enabled === 1 : MAIL_ON_BY_DEFAULT.includes(kind), updatedAt: row?.updated_at ?? null, updatedBy: row?.updated_by ?? null };
  });
}

/** Whether a notice goes out now: read just before it would, so a switch turned a moment ago counts. */
export async function mailEnabled(db: D1Database, kind: MailKind): Promise<boolean> {
  const enabled = await db.prepare('SELECT enabled FROM mail_settings WHERE kind = ?1').bind(kind).first<number>('enabled');
  return enabled === null ? MAIL_ON_BY_DEFAULT.includes(kind) : enabled === 1;
}

/** Turns one notice on or off, for every superadmin, and says who did. */
export function setMailEnabled(db: D1Database, kind: MailKind, enabled: boolean, userId: number, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO mail_settings (kind, enabled, updated_at, user_id) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (kind) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at, user_id = excluded.user_id`,
    )
    .bind(kind, enabled ? 1 : 0, now, userId);
}
