import type { NextConfig } from "next";

/**
 * Multi-zones: the docs site is a separate Next.js app (Fumadocs, built with
 * `basePath: "/docs"`) deployed as its own Vercel project. Unset in any
 * environment where it isn't live yet — the rewrite/redirect entries are
 * then skipped entirely rather than pointing at an empty origin.
 */
const docsOrigin = process.env.DOCS_ORIGIN?.replace(/\/$/, "");

/**
 * The Connect docs are another static Fumadocs app (repo harnix-ai/connect,
 * `docs-site/`, `basePath: "/docs/connect"`), hosted as the Cloudflare Worker
 * `connect-docs`. They own /docs/connect/*, so their rules sit ahead of the
 * Harnix docs' /docs/* rules below. Default: the Worker's workers.dev origin.
 */
const connectDocsOrigin = (
  process.env.CONNECT_DOCS_ORIGIN ?? "https://connect-docs.le-quoc-trung.workers.dev"
).replace(/\/$/, "");

/** Same rule shapes as the Harnix docs (files, slash forms), under /docs/connect. */
const connectDocsRewrites = connectDocsOrigin
  ? [
      { source: "/docs/connect/_next/:path*", destination: `${connectDocsOrigin}/docs/connect/_next/:path*` },
      { source: "/docs/connect/api/:path*", destination: `${connectDocsOrigin}/docs/connect/api/:path*` },
      {
        source: "/docs/connect/:path((?:.*/)?[^/]+\\.[A-Za-z0-9]+)",
        destination: `${connectDocsOrigin}/docs/connect/:path`,
      },
      { source: "/docs/connect/", destination: `${connectDocsOrigin}/docs/connect/` },
      { source: "/docs/connect/:path*/", destination: `${connectDocsOrigin}/docs/connect/:path*/` },
      { source: "/docs/connect", destination: `${connectDocsOrigin}/docs/connect/` },
      { source: "/docs/connect/:path*", destination: `${connectDocsOrigin}/docs/connect/:path*` },
    ]
  : [];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "cms.harnix.vn", pathname: "/media/**" }],
  },
  // The docs are a static export with trailing-slash URLs (/docs/x/), and
  // their host redirects /docs/x → /docs/x/. Next's own trailing-slash
  // redirect goes the other way, so together they loop forever. Turn Next's
  // off globally; `proxy.ts` puts it back for every path outside /docs.
  skipTrailingSlashRedirect: true,
};

/**
 * The docs once answered at the domain root (/build/agents, /quickstart …). Google crawled
 * those on 30 Sep - 1 Oct and still lists about twenty of them as 404 in Search Console; a
 * permanent redirect hands the old URLs (and any link to them) to the pages under /docs.
 * The landing has no route of its own at these first segments, which are the docs' section
 * names. Deliberately not behind `docsOrigin`: the first version, inside that `if`, did not
 * take effect in production (the old URLs kept answering 404 after the deploy), and the
 * destination under /docs is served whatever the variable says.
 */
const legacyDocsSections = ["build", "integrate", "console", "api-reference", "resources", "security"];

const legacyDocsRedirects = [
  // Pages that moved section since; ahead of the generic rules, which would send them to a 404.
  { source: "/build/agent-templates", destination: "/docs/console/agent-templates/", permanent: true },
  { source: "/en/build/agent-templates", destination: "/docs/en/console/agent-templates/", permanent: true },
  // The Connect docs' resource pages (security, errors) once answered at the root too; the
  // Harnix docs have no such pages, so the generic /resources rule below would 404 them.
  ...["security", "errors"].flatMap((page) => [
    { source: `/resources/${page}`, destination: `/docs/connect/resources/${page}/`, permanent: true },
    { source: `/en/resources/${page}`, destination: `/docs/connect/en/resources/${page}/`, permanent: true },
  ]),
  // Same for the Connect guides (/guides/sign-in …); only the Connect docs have a guides section.
  { source: "/guides/:path+", destination: "/docs/connect/guides/:path+/", permanent: true },
  { source: "/en/guides/:path+", destination: "/docs/connect/en/guides/:path+/", permanent: true },
  ...legacyDocsSections.map((section) => ({
    source: `/${section}/:path+`,
    destination: `/docs/${section}/:path+/`,
    permanent: true,
  })),
  // The English docs once answered under /en at the root too (/en/build/schedules …);
  // Search Console lists about twenty of those as 404. Their pages now live under /docs/en.
  ...legacyDocsSections.map((section) => ({
    source: `/en/${section}/:path+`,
    destination: `/docs/en/${section}/:path+/`,
    permanent: true,
  })),
  { source: "/concepts", destination: "/docs/concepts/", permanent: true },
  { source: "/quickstart", destination: "/docs/quickstart/", permanent: true },
  { source: "/en/concepts", destination: "/docs/en/concepts/", permanent: true },
  { source: "/en/quickstart", destination: "/docs/en/quickstart/", permanent: true },
  // An old export's index pages.
  { source: "/index", destination: "/", permanent: true },
  { source: "/en/index", destination: "/en", permanent: true },
];

/**
 * Sample posts from the first blog (markdown, before the CMS) that Google still lists as 404.
 * Each goes to the live post on the same subject, or to the blog index when none exists.
 */
const legacyBlogRedirects = [
  { from: "moi-cau-tra-loi-la-mot-run", vi: "/blog/vi-sao-moi-cau-tra-loi-cua-agent-la-mot-run", en: "/en/blog/why-every-agent-answer-is-a-run" },
  {
    from: "tach-du-lieu-tu-ngay-dau",
    vi: "/blog/co-lap-du-lieu-chatbot-ai-giu-tai-lieu-moi-khach-hang-rieng",
    en: "/en/blog/multi-tenant-ai-chatbots-keep-each-customers-data-separate",
  },
  { from: "console-khong-co-top-bar", vi: "/blog", en: "/en/blog" },
].flatMap(({ from, vi, en }) => [
  { source: `/blog/${from}`, destination: vi, permanent: true },
  { source: `/en/blog/${from}`, destination: en, permanent: true },
]);

nextConfig.redirects = async () => [
  ...legacyDocsRedirects,
  ...legacyBlogRedirects,
  // Catches anyone guessing the old locale-prefixed shape of the docs URLs.
  ...(docsOrigin
    ? [
        { source: "/en/docs", destination: "/docs/en/", permanent: false },
        { source: "/en/docs/:path*", destination: "/docs/en/:path*", permanent: false },
      ]
    : []),
];

nextConfig.rewrites = async () => [
  ...connectDocsRewrites,
  ...(docsOrigin ? harnixDocsRewrites(docsOrigin) : []),
];

function harnixDocsRewrites(docsOrigin: string) {
  return [
    // Files first. On Vercel the slash rule below also catches /docs/x and
    // forwards it as /docs/x/ — fine for pages, a 404 for files (CSS, JS,
    // fonts, llms.txt, sitemap.xml, the search index). These never take a
    // trailing slash, so they get their own rules ahead of it.
    { source: "/docs/_next/:path*", destination: `${docsOrigin}/docs/_next/:path*` },
    { source: "/docs/api/:path*", destination: `${docsOrigin}/docs/api/:path*` },
    // Any path whose last segment has an extension (llms.txt, sitemap.xml,
    // llms.mdx/…/content.md, the RSC payloads …/index.txt).
    {
      source: "/docs/:path((?:.*/)?[^/]+\\.[A-Za-z0-9]+)",
      destination: `${docsOrigin}/docs/:path`,
    },
    // Slash forms next, so the trailing slash survives the rewrite — the
    // docs host only serves pages at their slash form.
    { source: "/docs/", destination: `${docsOrigin}/docs/` },
    { source: "/docs/:path*/", destination: `${docsOrigin}/docs/:path*/` },
    { source: "/docs", destination: `${docsOrigin}/docs` },
    { source: "/docs/:path*", destination: `${docsOrigin}/docs/:path*` },
  ];
}

export default nextConfig;
