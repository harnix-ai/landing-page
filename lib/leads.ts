import "server-only";
import type { Lang } from "@/lib/copy";

export type LeadEventType = "waitlist.submitted" | "partner.submitted";

export type LeadEnvelope = {
  schemaVersion: 1;
  eventId: string;
  eventType: LeadEventType;
  occurredAt: string;
  source: string;
  page: string;
  locale: Lang;
  payload: Record<string, unknown>;
};

const SOURCE = "harnix-landing";
const WEBHOOK_TIMEOUT_MS = 8000;

/** Thrown for every non-success outcome — a timeout, a network error, or a non-2xx response. */
export class LeadDeliveryError extends Error {}

function buildEnvelope(
  eventType: LeadEventType,
  page: string,
  locale: Lang,
  payload: Record<string, unknown>,
): LeadEnvelope {
  return {
    schemaVersion: 1,
    eventId: crypto.randomUUID(),
    eventType,
    occurredAt: new Date().toISOString(),
    source: SOURCE,
    page,
    locale,
    payload,
  };
}

/**
 * Delivers one lead as a JSON envelope to Harnix Growth (`POST LEADS_WEBHOOK_URL`,
 * normally `https://<growth-domain>/webhooks/landing`), which stores it once per
 * `eventId` and answers 2xx only after it is saved.
 *
 * The shared secret `LEADS_WEBHOOK_SECRET` travels as
 * `Authorization: Bearer <secret>`, never in the body.
 *
 * In production both variables are required: without them this throws, so the
 * form shows an error instead of a success that loses the lead. Outside
 * production a missing URL only logs the event type and id (never the
 * visitor's details) and succeeds, so the forms work in local development.
 *
 * A timeout, a network error or a non-2xx response all throw
 * `LeadDeliveryError`, whose message never carries the visitor's details; the
 * caller must not report success when this rejects.
 */
export async function deliverLead(params: {
  eventType: LeadEventType;
  page: string;
  locale: Lang;
  payload: Record<string, unknown>;
}): Promise<void> {
  const { eventType, page, locale, payload } = params;
  const envelope = buildEnvelope(eventType, page, locale, payload);
  const production = process.env.NODE_ENV === "production";

  const url = process.env.LEADS_WEBHOOK_URL;
  const secret = process.env.LEADS_WEBHOOK_SECRET ?? "";
  if (!url) {
    if (production) {
      throw new LeadDeliveryError("LEADS_WEBHOOK_URL is not set");
    }
    console.info(
      `[harnix] lead not delivered (no LEADS_WEBHOOK_URL set): ${envelope.eventType} ${envelope.eventId}`,
    );
    return;
  }
  if (!secret && production) {
    throw new LeadDeliveryError("LEADS_WEBHOOK_SECRET is not set");
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (secret) headers.Authorization = `Bearer ${secret}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(envelope),
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    throw new LeadDeliveryError(
      timedOut ? "Lead webhook timed out" : "Lead webhook request failed",
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new LeadDeliveryError(`Lead webhook responded ${res.status}`);
  }
}
