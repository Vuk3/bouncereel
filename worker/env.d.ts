// Secrets are set with `npx wrangler secret put` and never appear in wrangler.jsonc, so
// `wrangler types` (worker-configuration.d.ts) does not know them. They are declared here,
// merged into the generated global Env. Locally they go in `.env`, never `.dev.vars`
// (docs/build-and-deploy.md).
interface Env {
  /**
   * Resend's API key, for the confirmation and password mails (worker/mail/resend.ts). Unset,
   * nothing is sent: on localhost the link goes to the log instead, so dev works without it;
   * in production the forgot form answers that mail is unavailable.
   */
  RESEND_API_KEY?: string;
  /**
   * Google sign-in's client secret (worker/auth/google.ts), with GOOGLE_CLIENT_ID in wrangler.jsonc.
   * Unset, the sign-in answers that it is not configured; it is only asked for while GOOGLE_LOGIN
   * is on (shared/site.ts).
   */
  GOOGLE_CLIENT_SECRET?: string;
  /**
   * Paddle's server API key (pdl_live_apikey_… or, in its test environment, pdl_sdbx_apikey_…), and
   * the secret its notification destination signs the webhook with (pdl_ntfset_…): worker/paddle.ts.
   * With PADDLE_ENVIRONMENT and PADDLE_CLIENT_TOKEN (wrangler.jsonc); billing is off until all four
   * are set.
   */
  PADDLE_API_KEY?: string;
  PADDLE_WEBHOOK_SECRET?: string;
  /**
   * The token a superadmin's videos are published to Instagram with (worker/instagram.ts), with
   * INSTAGRAM_ACCOUNT_ID in wrangler.jsonc: a system user's token from the Meta app's Instagram
   * setup (Unified login), which never expires. Unset, publishing answers that it is not set up.
   */
  INSTAGRAM_TOKEN?: string;
  /**
   * Publishing a superadmin's videos to YouTube (worker/youtube.ts), with YOUTUBE_CLIENT_ID in
   * wrangler.jsonc: the Google client's secret, and the refresh token the channel (@bounce_reel)
   * gave it once, through Google's OAuth Playground. Unset, publishing answers that it is not set up.
   */
  YOUTUBE_CLIENT_SECRET?: string;
  YOUTUBE_REFRESH_TOKEN?: string;
  /**
   * The TikTok app's client key and secret (worker/tiktok.ts): its sandbox's until TikTok approves
   * the app, its live app's after. Both secrets, so the swap needs no deploy; the secret also keys the
   * sealed grant in D1, so a swap reads as not connected until TikTok is connected again. Unset,
   * publishing to TikTok answers that it is not set up.
   */
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
}
