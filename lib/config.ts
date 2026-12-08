/**
 * The knobs the design exposed as editable props. They are configuration, not
 * state — flip them with env vars at build time rather than in the UI.
 */

export type DemoStatus = "coming-soon" | "ready";

/**
 * Reads an env var, treating blank values as unset.
 *
 * Deployment platforms hand back empty strings for variables that exist but
 * were never filled in — Vercel seeds them from `.env.example` on import — and
 * `??` does not catch those, so every default below has to go through here.
 */
function env(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function flag(value: string | undefined): boolean {
  return env(value) === "true";
}

function withScheme(host: string | undefined): string | undefined {
  return host ? `https://${host}` : undefined;
}

/**
 * Falls back to the deployment's own origin, then to the canonical domain.
 * Only read on the server (metadata); the Vercel host vars are not public.
 */
function resolveSiteUrl(): string {
  const candidates = [
    env(process.env.NEXT_PUBLIC_SITE_URL),
    withScheme(env(process.env.VERCEL_PROJECT_PRODUCTION_URL)),
    withScheme(env(process.env.VERCEL_URL)),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return new URL(candidate).toString().replace(/\/$/, "");
    } catch {
      // Malformed value — try the next candidate rather than failing the build.
    }
  }

  return "https://harnix.vn";
}

const demoStatus: DemoStatus =
  env(process.env.NEXT_PUBLIC_DEMO_STATUS) === "coming-soon" ? "coming-soon" : "ready";

/**
 * Publishable key of the "Harnix Labs" organization on app.harnix.vn, which runs the
 * assistant. Public by design (every visitor's browser receives it); the API accepts it
 * only from that organization's allowed origins (https://harnix.vn), so it is the
 * default on production builds only: a preview or local build would only get refusals.
 */
const HARNIX_LABS_PK = "pk_tyvgzcApwx9fKWuKlmJCsP0hspAKPk8O";

/**
 * The publishable key of the Harnix assistant on harnix.vn. Set → the real widget; unset →
 * Harnix Labs' key on production, nothing elsewhere; `off` → no widget (the kill switch).
 */
const chatPkEnv = env(process.env.NEXT_PUBLIC_HARNIX_CHAT_PK);
const harnixChatPk =
  chatPkEnv === "off"
    ? undefined
    : (chatPkEnv ?? (process.env.NEXT_PUBLIC_VERCEL_ENV === "production" ? HARNIX_LABS_PK : undefined));

export const siteConfig = {
  name: "Harnix",
  domain: "harnix.vn",
  url: resolveSiteUrl(),
  email: "hello@harnix.vn",

  /**
   * Availability tags on the three "how it works" cards. The literal
   * `available` / `soon` resolve to translated copy; anything else renders
   * verbatim, which is what milestone codes like "M2" want.
   */
  stepTags: ["available", "available", "soon"] as const,

  /**
   * The pricing section, its header/footer links and the "from 2.9M/month"
   * nav caption. Off until the pricing model is settled — the section and its
   * placeholder numbers stay in `components/sections/pricing.tsx` and
   * `lib/copy.ts`, ready to switch back on with `NEXT_PUBLIC_PRICING_ENABLED=true`.
   */
  pricingEnabled: flag(process.env.NEXT_PUBLIC_PRICING_ENABLED),

  /**
   * The "Hỏi Harnix" launcher and chat panel. The panel is UI only — it does
   * not answer yet — so it stays off until a real chatbot is wired in.
   */
  chatEnabled: Boolean(harnixChatPk) || flag(process.env.NEXT_PUBLIC_CHAT_ENABLED),

  /**
   * The live assistant: `<harnix-chat>` from the Harnix API, in inline mode inside
   * the launcher's panel. `pk` is a publishable (public) key whose organization lists
   * this site's origin in its allowed origins; `agent` picks one when the org has several.
   * The widget script loads only when the panel is first opened.
   */
  liveChat: Boolean(harnixChatPk),
  harnixChat: {
    pk: harnixChatPk ?? "",
    agent: env(process.env.NEXT_PUBLIC_HARNIX_CHAT_AGENT) ?? "",
    apiUrl: (env(process.env.NEXT_PUBLIC_HARNIX_API_URL) ?? "https://api.harnix.vn").replace(/\/$/, ""),
  },

  demo: {
    status: demoStatus,
    /** Only used once `status` is "ready". One film per locale — same cut, different voiceover copy. */
    videoUrl: {
      vi:
        env(process.env.NEXT_PUBLIC_DEMO_VIDEO_URL_VI) ??
        "https://cms.harnix.vn/media/01a0ff69-c516-4771-a738-72161158d4e6/harnix-film-vi-web.mp4",
      en:
        env(process.env.NEXT_PUBLIC_DEMO_VIDEO_URL_EN) ??
        "https://cms.harnix.vn/media/570cbb38-8bdd-4105-81ce-d0b2d72189c2/harnix-film-web.mp4",
    },
    /** The video's end-card frame, shown before playback starts. */
    posterUrl: {
      vi:
        env(process.env.NEXT_PUBLIC_DEMO_POSTER_URL_VI) ??
        "https://cms.harnix.vn/media/e4fa70c0-a4d0-4bed-8262-22fe1e8c9677/harnix-film-vi-poster.png",
      en:
        env(process.env.NEXT_PUBLIC_DEMO_POSTER_URL_EN) ??
        "https://cms.harnix.vn/media/4cdd5930-354c-42fd-a472-f279b9e21ce7/harnix-film-poster.png",
    },
    transcriptUrl: env(process.env.NEXT_PUBLIC_DEMO_TRANSCRIPT_URL) ?? "",
  },

  social: {
    linkedin:
      env(process.env.NEXT_PUBLIC_LINKEDIN_URL) ?? "https://www.linkedin.com/company/harnix-ai",
    facebook: env(process.env.NEXT_PUBLIC_FACEBOOK_URL) ?? "",
    github: env(process.env.NEXT_PUBLIC_GITHUB_URL) ?? "",
  },

  /**
   * The docs site (a separate Vercel project, proxied in through the
   * `/docs` rewrite in next.config.ts). Empty keeps every docs link inert —
   * set once DOCS_ORIGIN is live and confirmed.
   */
  docsUrl: {
    vi: env(process.env.NEXT_PUBLIC_DOCS_URL_VI) ?? "",
    en: env(process.env.NEXT_PUBLIC_DOCS_URL_EN) ?? "",
  },

  /**
   * The Connect docs (harnix-ai/connect), served at /docs/connect by the
   * rewrite in next.config.ts. Shown only where the Harnix docs link is live.
   */
  connectDocsUrl: {
    vi: env(process.env.NEXT_PUBLIC_DOCS_URL_VI) ? "/docs/connect/" : "",
    en: env(process.env.NEXT_PUBLIC_DOCS_URL_EN) ? "/docs/connect/en/" : "",
  },

  /** GA4 measurement ID ("G-XXXXXXXXXX"). Empty skips loading gtag entirely. */
  gaMeasurementId: env(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID) ?? "",
} as const;
