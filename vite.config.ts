import { cloudflare } from '@cloudflare/vite-plugin';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { CONTACT_EMAIL, GOOGLE_LOGIN, INDEXED, OPERATOR_NAME, OPERATOR_PLACE, SIGNUPS_OPEN, SITE_HOST, SITE_URL, SOCIAL } from './shared/site.ts';

// Cross-origin isolation lets the Kokoro voice model run ONNX on all CPU cores
// (it needs SharedArrayBuffer); without it, it runs on one and a 20-second
// opening takes minutes to generate. "credentialless" keeps the CORS fetches
// (the voice model, from Hugging Face) working without them sending CORP headers.
// These cover the Vite servers; in production public/_headers sends the same two
// (and worker/pages.ts on the pages behind the sign-in).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

/**
 * The checkout page goes without the two (public/_headers says why): a plugin drops them from its
 * responses, whichever middleware sets them, the Vite servers' or the Worker's assets.
 */
function checkoutWithoutIsolation(): Plugin {
  const drop = (req: { url?: string }, res: import('node:http').ServerResponse, next: () => void) => {
    if (/^\/checkout(?:\.html)?(?:[?#]|$)/.test(req.url ?? '')) {
      const isolating = (name: string) => name.toLowerCase() in { 'cross-origin-opener-policy': 1, 'cross-origin-embedder-policy': 1 };
      const setHeader = res.setHeader.bind(res);
      res.setHeader = (name, value) => (isolating(name) ? res : setHeader(name, value));
      const writeHead = res.writeHead.bind(res) as (...args: unknown[]) => typeof res;
      res.writeHead = ((...args: unknown[]) => {
        for (const a of args) if (a && typeof a === 'object' && !Array.isArray(a)) for (const k of Object.keys(a)) if (isolating(k)) delete (a as Record<string, unknown>)[k];
        for (const name of ['Cross-Origin-Opener-Policy', 'Cross-Origin-Embedder-Policy']) res.removeHeader(name);
        return writeHead(...args);
      }) as typeof res.writeHead;
    }
    next();
  };
  return {
    name: 'checkout-without-isolation',
    configureServer: (server) => void server.middlewares.use(drop),
    configurePreviewServer: (server) => void server.middlewares.use(drop),
  };
}

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Every page, one HTML file each: the file's path is its URL without `.html` (Workers Assets). */
const PAGES = {
  // The public site (src/site/).
  home: 'index.html',
  pricing: 'pricing.html',
  games: 'games.html',
  gameRace: 'games/ball-race.html',
  gameArena: 'games/arena-clash.html',
  gameRush: 'games/goal-rush.html',
  login: 'login.html',
  signup: 'signup.html',
  forgot: 'forgot.html',
  reset: 'reset.html',
  verify: 'verify.html',
  terms: 'terms.html',
  privacy: 'privacy.html',
  refunds: 'refunds.html',
  contact: 'contact.html',
  checkout: 'checkout.html',
  newsletter: 'newsletter.html',
  notFound: '404.html',
  // Behind the sign-in (worker/pages.ts checks it before serving them).
  studio: 'app.html',
  videos: 'app/videos.html',
  account: 'account.html',
  admin: 'admin.html',
  adminUsers: 'admin/users.html',
  adminUser: 'admin/user.html',
  adminPlans: 'admin/plans.html',
  adminLog: 'admin/log.html',
  adminEmails: 'admin/emails.html',
  adminPublishing: 'admin/publishing.html',
  adminMessages: 'admin/messages.html',
  adminSubscribers: 'admin/subscribers.html',
};

function partial(name: string): string {
  return readFileSync(new URL(`./src/site/partials/${name}.html`, import.meta.url), 'utf8');
}

/**
 * A game's icon (public/games/<id>.svg), written into the page where it says
 * `<!-- game:icon ball-race -->`: drawn with the page, at any size CSS gives `.game-icon`, with no
 * request of its own. The same file is the icon an <img> shows where a page builds its own markup.
 */
const gameIcon = (id: string) =>
  readFileSync(new URL(`./public/games/${id}.svg`, import.meta.url), 'utf8')
    .trim()
    .replace('<svg ', '<svg class="game-icon" aria-hidden="true" focusable="false" ');

const escapeAttr = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** A network's mark, in the text's colour (SOCIAL in shared/site.ts). */
const mark = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" /></svg>`;

/** BounceReel's accounts, opening in a new tab: `rel="me"` says the account is this site's own. */
const socialLink = (s: (typeof SOCIAL)[number], cls: string, inner: string, label = '') =>
  `<a class="${cls}" href="${s.url}" rel="me noopener" target="_blank"${label}>${inner}</a>`;

/** The footer's row of marks, each named for a screen reader. */
const SOCIAL_ROW = `<ul class="social" aria-label="BounceReel on social media">${SOCIAL.map(
  (s) => `<li>${socialLink(s, 'social-link', mark(s.mark), ` aria-label="BounceReel on ${s.name}" title="${s.name}"`)}</li>`,
).join('')}</ul>`;

/** The three networks' marks alone, for the eye: a recording's links in the home page's library scene. */
const MARKS = `<span class="sc-marks">${SOCIAL.map((s) => mark(s.mark)).join('')}</span>`;

/** The home page's follow cards: the mark, the network and the handle, and a Follow pill. */
const FOLLOW = `<ul class="follow-list" aria-label="BounceReel on social media">${SOCIAL.map(
  (s) =>
    `<li>${socialLink(s, 'follow-card', `<span class="follow-mark">${mark(s.mark)}</span><span class="follow-name"><b>${s.name}</b><span>${s.handle}</span></span><span class="follow-go">Follow</span>`)}</li>`,
).join('')}</ul>`;

/**
 * The sides the switches in shared/site.ts keep. Each place that depends on one is written twice,
 * an element marked with the switch's attribute and one side, and one with the other (a side may
 * be left out: nothing shows there then): data-signups="open|closed" (SIGNUPS_OPEN), and
 * data-google="on|off" (GOOGLE_LOGIN). The build keeps the side the switch names, without the
 * attribute, and drops the other. A marked element must not contain an element of its own tag:
 * its end is the first closing tag of that name. A void one (`<meta … />`) has no end to find and
 * is matched on its own.
 */
const KEEP: Record<string, string> = { signups: SIGNUPS_OPEN ? 'open' : 'closed', google: GOOGLE_LOGIN ? 'on' : 'off' };

function pairs(html: string): string {
  // Again until nothing changes: a pair inside a kept one (Google's button inside the open sign-up
  // form) is inside the text the outer match took, so one pass leaves it as it was.
  for (let before = ''; before !== html; ) {
    before = html;
    html = pairsOnce(html);
  }
  return html;
}

function pairsOnce(html: string): string {
  const pick = (flag: string, side: string, element: string, newline: string) => (KEEP[flag] === side ? element + newline : '');
  return html
    .replace(/([ \t]*)<(meta|link)\b([^>]*?) data-(signups|google)="(open|closed|on|off)"([^>]*)>(\n?)/g, (_, indent, tag, before, flag, side, after, newline) =>
      pick(flag, side, `${indent}<${tag}${before}${after}>`, newline),
    )
    .replace(
      /([ \t]*)<(\w+)\b([^>]*?) data-(signups|google)="(open|closed|on|off)"([^>]*)>([\s\S]*?)<\/\2>(\n?)/g,
      (_, indent, tag, before, flag, side, after, inner, newline) => pick(flag, side, `${indent}<${tag}${before}${after}>${inner}</${tag}>`, newline),
    );
}

/**
 * The pages' shared parts, written in at build time (and on every request in dev), so a page
 * is complete HTML for a crawler and the first paint, with no framework:
 *
 *   <!-- site:head /pricing -->   the head every public page shares: canonical URL, Open Graph
 *                                 and Twitter tags built from its own <title> and description,
 *                                 the font, the theme boot, the stylesheet. Add `noindex` after
 *                                 the path for a page search engines should not list; while
 *                                 INDEXED is off, every page is `noindex, nofollow`.
 *   <!-- site:header -->, <!-- site:footer -->   the public site's header and footer
 *   <!-- app:head -->, <!-- app:theme -->, <!-- admin:nav -->   the same for the pages behind
 *                                 the sign-in (account, admin), which use the studio's styles
 *   <!-- app:video-dialogs -->    the video drawer and TikTok's posting window, on the Videos page
 *                                 and on the admin's Publishing page
 *   data-signups="open|closed", data-google="on|off"   one of two versions of a place that
 *                                 depends on a switch (pairs() above)
 *   <!-- site:social -->, <!-- site:follow -->, <!-- site:marks -->, %SAME_AS%   BounceReel's
 *                                 accounts (SOCIAL): the footer's marks, the home page's follow
 *                                 cards, the bare marks of its library scene, and the list of
 *                                 their addresses in its structured data
 *   <!-- game:icon ball-race -->  a game's icon (gameIcon), as many times as a page wants it
 *
 * `order: 'pre'` runs it before Vite reads the HTML, so the stylesheet and scripts the partials
 * name are bundled like any other.
 */
function sitePartials(): Plugin {
  return {
    name: 'bouncereel-site-partials',
    transformIndexHtml: {
      order: 'pre',
      handler(page) {
        // The partials go in first, so the sign-up pairs inside them are picked too, and the
        // page's title and description are read from the side that was kept.
        const html = pairs(
          page
            .replace('<!-- site:header -->', partial('header'))
            .replace('<!-- site:footer -->', partial('footer'))
            .replace('<!-- app:head -->', partial('app-head'))
            .replace('<!-- admin:nav -->', partial('admin-nav'))
            .replace('<!-- app:theme -->', partial('theme-button'))
            .replace('<!-- app:video-dialogs -->', partial('video-dialogs'))
            .replace('<!-- site:social -->', SOCIAL_ROW)
            .replace('<!-- site:follow -->', FOLLOW)
            .replaceAll('<!-- site:marks -->', MARKS)
            .replace(/<!-- game:icon ([a-z-]+) -->/g, (_, id: string) => gameIcon(id)),
        );
        const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? 'BounceReel';
        const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
        return html
          .replace(/<!-- site:head (\/\S*)( noindex)? -->/, (_, path: string, noindex?: string) =>
            partial('head')
              .replaceAll('%URL%', `${SITE_URL}${path === '/' ? '/' : path}`)
              .replaceAll('%TITLE%', escapeAttr(title))
              .replaceAll('%DESCRIPTION%', escapeAttr(description))
              .replace('%ROBOTS%', !INDEXED ? '<meta name="robots" content="noindex, nofollow" />' : noindex ? '<meta name="robots" content="noindex" />' : ''),
          )
          .replaceAll('%SAME_AS%', JSON.stringify(SOCIAL.map((s) => s.url)))
          .replaceAll('%SITE_URL%', SITE_URL)
          .replaceAll('%SITE_HOST%', SITE_HOST)
          .replaceAll('%CONTACT_EMAIL%', CONTACT_EMAIL)
          .replaceAll('%OPERATOR_NAME%', OPERATOR_NAME)
          .replaceAll('%OPERATOR_PLACE%', OPERATOR_PLACE);
      },
    },
  };
}

/**
 * The home page's scripts come after its picture: its still (the LCP), its sheets and its lettering
 * have a slow phone's line to themselves, and the scripts start after the first paint
 * (src/site/home-start.ts). Here their files are named in the page, at low priority, so they are
 * there by then. Nothing above the fold waits for a script (docs/website.md §6).
 */
function homeScriptsLast(): Plugin {
  return {
    name: 'bouncereel-home-scripts-last',
    transformIndexHtml: {
      order: 'post',
      handler(html, { path, bundle }) {
        if (path !== '/index.html' || !bundle) return html;
        const low = html.replace(/<(script type="module"|link rel="modulepreload") crossorigin/g, '<$1 fetchpriority="low" crossorigin');
        const home = Object.values(bundle).find((file) => file.type === 'chunk' && file.facadeModuleId?.endsWith('/src/site/home.ts'));
        if (home?.type !== 'chunk') return low;
        const missing = [home.fileName, ...home.imports].filter((file) => !low.includes(`/${file}"`));
        // ⚠️ A lazy chunk that imports from home.ts's own chunk makes the bundler give home.ts a module
        // namespace, and the helper that builds it can land in the Kokoro chunk (2 MB): it would then be
        // preloaded here. Lazy chunks import from shared modules only (docs/website.md §6).
        if (missing.some((file) => file.includes('kokoro'))) throw new Error(`The home page would preload the Kokoro chunk: ${missing.join(', ')}`);
        // Its own sheet after the site's, as index.html links them: the build orders them by where they are shared.
        const sheets = low.match(/ *<link rel="stylesheet"[^>]*>\n/g) ?? [];
        const own = sheets.filter((sheet) => /\/home-/.test(sheet));
        return own
          .reduce((page, sheet) => page.replace(sheet, ''), low)
          .replace('</head>', [...own, ...missing.map((file) => `    <link rel="modulepreload" fetchpriority="low" crossorigin href="/${file}">\n`)].join('') + '  </head>');
      },
    },
  };
}

export default defineConfig({
  // Many pages and no SPA fallback, as in production: /pricing is pricing.html.
  appType: 'mpa',
  // The Worker (/api, the pages behind the sign-in) and its local D1 run inside the dev and preview servers.
  plugins: [checkoutWithoutIsolation(), sitePartials(), homeScriptsLast(), cloudflare()],
  server: { headers: isolation },
  preview: { headers: isolation },
  // Stored with every recorded video (src/library.ts).
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    // The Kokoro voice chunk (~2 MB, plus its ONNX wasm) is loaded only when
    // Kokoro is picked as the narrator; the app itself is ~70 kB.
    chunkSizeWarningLimit: 2500,
  },
  environments: {
    // The pages only: a top-level `build.rolldownOptions.input` is inherited by the
    // Worker's environment too, which then fails to build the HTML as a module.
    client: {
      // STILLS=1 adds the pages for working on the site, never deployed: the one that draws its images,
      // the one that records its clips (scripts/stills.html, scripts/clips.html, docs/website.md), and
      // the design system's parts in both themes (scripts/system.html, docs/redesign/DIRECTION.md).
      build: {
        rolldownOptions: {
          input: process.env.STILLS ? { ...PAGES, stills: 'scripts/stills.html', clips: 'scripts/clips.html', system: 'scripts/system.html' } : PAGES,
        },
      },
    },
  },
});
