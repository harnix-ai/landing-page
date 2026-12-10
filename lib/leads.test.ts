import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverLead, LeadDeliveryError } from "@/lib/leads";

const URL = "https://growth.example/webhooks/landing";
const SECRET = "landing-secret-0123456789abcdef";
const partner = {
  eventType: "partner.submitted" as const,
  page: "/vi",
  locale: "vi" as const,
  payload: {
    name: "Trần Thị Mai",
    phone: "0901 234 567",
    email: "mai@spa-hoasen.vn",
    company: "Spa Hoa Sen",
    size: "11-50",
    want: "Trả lời khách trên Zalo",
  },
};

function mockFetch(response: Response | Error) {
  const fn = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function sentRequest(fn: ReturnType<typeof mockFetch>) {
  const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
  return { url, init, body: JSON.parse(String(init.body)) };
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("LEADS_WEBHOOK_URL", URL);
  vi.stubEnv("LEADS_WEBHOOK_SECRET", SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("deliverLead", () => {
  it("POSTs the envelope with the secret in the Authorization header, not the body", async () => {
    const fn = mockFetch(new Response("{}", { status: 200 }));
    await deliverLead(partner);
    const { url, init, body } = sentRequest(fn);
    expect(url).toBe(URL);
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${SECRET}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(body).not.toHaveProperty("webhookSecret");
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(body).toMatchObject({
      schemaVersion: 1,
      eventType: "partner.submitted",
      source: "harnix-landing",
      page: "/vi",
      locale: "vi",
      payload: partner.payload,
    });
    expect(body.eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number.isNaN(Date.parse(body.occurredAt))).toBe(false);
  });

  it("gives every submission its own eventId", async () => {
    const fn = mockFetch(new Response("{}", { status: 200 }));
    await deliverLead(partner);
    fn.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    await deliverLead(partner);
    const ids = fn.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)).eventId);
    expect(new Set(ids).size).toBe(2);
  });

  it.each([401, 409, 500, 503])("rejects on a non-2xx response (%i)", async (status) => {
    mockFetch(new Response("{}", { status }));
    await expect(deliverLead(partner)).rejects.toThrow(LeadDeliveryError);
  });

  it("rejects on a network error", async () => {
    mockFetch(new TypeError("fetch failed"));
    await expect(deliverLead(partner)).rejects.toThrow("Lead webhook request failed");
  });

  it("rejects on a timeout", async () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    mockFetch(abort);
    await expect(deliverLead(partner)).rejects.toThrow("Lead webhook timed out");
  });

  it("in production, a missing URL is an error, never a silent success", async () => {
    vi.stubEnv("LEADS_WEBHOOK_URL", "");
    const fn = mockFetch(new Response("{}", { status: 200 }));
    await expect(deliverLead(partner)).rejects.toThrow(LeadDeliveryError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("in production, a missing secret is an error", async () => {
    vi.stubEnv("LEADS_WEBHOOK_SECRET", "");
    const fn = mockFetch(new Response("{}", { status: 200 }));
    await expect(deliverLead(partner)).rejects.toThrow(LeadDeliveryError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("outside production, a missing URL logs the event without personal data and succeeds", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LEADS_WEBHOOK_URL", "");
    const fn = mockFetch(new Response("{}", { status: 200 }));
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await expect(deliverLead(partner)).resolves.toBeUndefined();
    expect(fn).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledOnce();
    const logged = JSON.stringify(info.mock.calls);
    for (const value of Object.values(partner.payload)) expect(logged).not.toContain(value);
    expect(logged).toContain("partner.submitted");
  });

  it("outside production, a URL without a secret is sent without an Authorization header", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LEADS_WEBHOOK_SECRET", "");
    const fn = mockFetch(new Response("{}", { status: 200 }));
    await deliverLead(partner);
    expect(new Headers(sentRequest(fn).init.headers).has("authorization")).toBe(false);
  });

  it("error messages never carry the lead's personal data", async () => {
    mockFetch(new Response("{}", { status: 500 }));
    const err = await deliverLead(partner).catch((e: unknown) => e);
    for (const value of Object.values(partner.payload)) expect(String(err)).not.toContain(value);
  });
});
