import { describe, expect, it, vi } from "vitest";
import { handleContactRequest } from "./contact-handler.js";
import type { SendEmailMessageInput, WorkerEnv } from "./env.js";

function createTestEnv(overrides?: Partial<WorkerEnv>): {
  readonly env: WorkerEnv;
  readonly sentMessages: SendEmailMessageInput[];
} {
  const sentMessages: SendEmailMessageInput[] = [];
  const env: WorkerEnv = {
    TURNSTILE_SECRET: "secret-key-for-test",
    TURNSTILE_HOSTNAMES: "golfsimwiki.com,www.golfsimwiki.com",
    CONTACT_FROM_EMAIL: "noreply@golfsimwiki.com",
    CONTACT_TO_EMAIL: "owner@example.com",
    EMAIL: {
      send: (msg) => {
        sentMessages.push(msg);
        return Promise.resolve({ messageId: "msg-001" });
      },
    },
    ...overrides,
  };
  return { env, sentMessages };
}

function makeContactPostRequest(payload: unknown, extraHeaders?: Record<string, string>): Request {
  return new Request("https://golfsimwiki.com/api/contact", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.10",
      ...extraHeaders,
    },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

describe("Worker /api/contact handler", () => {
  it("rejects non-POST methods with 405", async () => {
    const { env } = createTestEnv();
    const res = await handleContactRequest(new Request("https://golfsimwiki.com/api/contact", { method: "GET" }), env);
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
  });

  it("rejects invalid JSON or oversized request payloads", async () => {
    const { env } = createTestEnv();
    const badJson = await handleContactRequest(makeContactPostRequest("{bad-json"), env);
    expect(badJson.status).toBe(400);

    const oversized = await handleContactRequest(
      makeContactPostRequest({
        reason: "partnership",
        name: "Big",
        email: "big@example.com",
        message: "x".repeat(20_000),
        turnstileToken: "tok",
      }),
      env,
    );
    expect(oversized.status).toBe(413);
  });

  it("fails closed with 403 when Turnstile returns invalid action, bad hostname, or network failure", async () => {
    const { env, sentMessages } = createTestEnv();

    const wrongHostnameFetch = vi.fn(() =>
      Promise.resolve(Response.json({ success: true, action: "contact", hostname: "localhost" })),
    ) as unknown as typeof fetch;

    const wrongHostRes = await handleContactRequest(
      makeContactPostRequest({
        reason: "partnership",
        name: "Brand",
        email: "brand@example.com",
        message: "Interested in official hardware partnership.",
        turnstileToken: "tok-1",
      }),
      env,
      { fetchFn: wrongHostnameFetch },
    );
    expect(wrongHostRes.status).toBe(403);
    expect(sentMessages).toHaveLength(0);

    const wrongActionFetch = vi.fn(() =>
      Promise.resolve(Response.json({ success: true, action: "signup", hostname: "golfsimwiki.com" })),
    ) as unknown as typeof fetch;

    const wrongActionRes = await handleContactRequest(
      makeContactPostRequest({
        reason: "partnership",
        name: "Brand",
        email: "brand@example.com",
        message: "Interested in official hardware partnership.",
        turnstileToken: "tok-2",
      }),
      env,
      { fetchFn: wrongActionFetch },
    );
    expect(wrongActionRes.status).toBe(403);

    const failingFetch = vi.fn(() => Promise.reject(new Error("network down"))) as unknown as typeof fetch;

    const netErrRes = await handleContactRequest(
      makeContactPostRequest({
        reason: "partnership",
        name: "Brand",
        email: "brand@example.com",
        message: "Interested in official hardware partnership.",
        turnstileToken: "tok-3",
      }),
      env,
      { fetchFn: failingFetch },
    );
    expect(netErrRes.status).toBe(403);
  });

  it("silently returns 200 Message Sent! without sending email for trap reason, honeypot, and SEO spam keywords", async () => {
    const { env, sentMessages } = createTestEnv();
    const okTurnstileFetch = vi.fn(() =>
      Promise.resolve(Response.json({ success: true, action: "contact", hostname: "golfsimwiki.com" })),
    ) as unknown as typeof fetch;

    const trapRes = await handleContactRequest(
      makeContactPostRequest({
        reason: "seo-guest-post",
        name: "Link Agency",
        email: "links@agency.example",
        message: "Looking to publish an article on your website.",
        turnstileToken: "tok-trap",
      }),
      env,
      { fetchFn: okTurnstileFetch },
    );
    expect(trapRes.status).toBe(200);
    expect(await trapRes.json()).toEqual({ ok: true, message: "Message Sent!" });

    const honeypotRes = await handleContactRequest(
      makeContactPostRequest({
        reason: "partnership",
        name: "Auto Bot",
        email: "bot@example.com",
        message: "Partnership inquiry for hardware mats.",
        companyWebsite: "https://spam.example",
        turnstileToken: "tok-honeypot",
      }),
      env,
      { fetchFn: okTurnstileFetch },
    );
    expect(honeypotRes.status).toBe(200);

    const keywordRes = await handleContactRequest(
      makeContactPostRequest({
        reason: "partnership",
        name: "Outreach",
        email: "outreach@example.com",
        message: "We offer DA/DR 70 backlinks and guest posts for casino clients.",
        turnstileToken: "tok-kw",
      }),
      env,
      { fetchFn: okTurnstileFetch },
    );
    expect(keywordRes.status).toBe(200);
    expect(sentMessages).toHaveLength(0);
  });

  it("delivers verified non-spam submissions via env.EMAIL.send with Reply-To", async () => {
    const { env, sentMessages } = createTestEnv();
    const okTurnstileFetch = vi.fn(() =>
      Promise.resolve(Response.json({ success: true, action: "contact", hostname: "www.golfsimwiki.com" })),
    ) as unknown as typeof fetch;

    const res = await handleContactRequest(
      makeContactPostRequest({
        reason: "spec-correction",
        name: "Sarah Connor",
        email: "sarah@hardware.example",
        modelContext: "garmin-approach-r50",
        message: "Official manual specifies 10 ft width minimum instead of 9 ft.",
        turnstileToken: "tok-good",
      }),
      env,
      {
        fetchFn: okTurnstileFetch,
        nowIso: () => "2026-12-07T15:05:00Z",
      },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, message: "Message Sent!" });
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]).toMatchObject({
      from: { email: "noreply@golfsimwiki.com", name: "GolfSimWiki Contact" },
      to: "owner@example.com",
      replyTo: { email: "sarah@hardware.example", name: "Sarah Connor" },
    });
    expect(sentMessages[0]?.subject).toContain("[Spec Correction] (garmin-approach-r50)");
    expect(sentMessages[0]?.text).toContain("2026-12-07T15:05:00Z");
  });
});
