import { describe, expect, it } from "vitest";
import {
  CONTACT_DETERRENT_NOTE,
  CONTACT_REASON_IDS,
  contactApiRequestSchema,
  contactSubmissionSchema,
  evaluateContactBlackhole,
  formatContactDeliveryEmail,
  parseContactReasonQuery,
} from "./contact";

describe("contact schema & blackhole filtering", () => {
  it("accepts legitimate brand partnership and spec correction submissions", () => {
    const partnership = contactSubmissionSchema.parse({
      reason: "partnership",
      name: "Acme Golf Mats",
      email: "alex@acmegolfmats.example",
      modelContext: "",
      message: "We are launching a new 1.75 inch modular hitting mat and want to send verified CAD dimensions.",
      companyWebsite: "",
    });
    expect(evaluateContactBlackhole(partnership)).toEqual({
      drop: false,
      category: null,
      matchedRule: null,
    });

    const correction = contactSubmissionSchema.parse({
      reason: "spec-correction",
      name: "Dave Miller",
      email: "dave@example.com",
      modelContext: "garmin-approach-r50",
      message:
        "Garmin updated the Approach R50 firmware for GSPro native bridge support; total ceiling clearance note needs a tweak.",
    });
    expect(evaluateContactBlackhole(correction)).toEqual({
      drop: false,
      category: null,
      matchedRule: null,
    });
  });

  it("does not false-positive on normal golf simulator vocabulary", () => {
    const technicalNote = contactSubmissionSchema.parse({
      reason: "bug-report",
      name: "Jordan",
      email: "jordan@example.com",
      modelContext: "benq-lk936st",
      message:
        "In a 10 ft single garage with a driver swing and 1.5 in mat, the projector draft angle overlaps the back wall buffer.",
    });
    expect(evaluateContactBlackhole(technicalNote).drop).toBe(false);
  });

  it("quietly drops the SEO / Guest Post trap reason", () => {
    const trap = contactSubmissionSchema.parse({
      reason: "seo-guest-post",
      name: "Global Outreach",
      email: "outreach@spam.example",
      message: "We would love to collaborate on content for your golf website.",
    });
    expect(evaluateContactBlackhole(trap)).toEqual({
      drop: true,
      category: "trap_reason",
      matchedRule: "seo-guest-post",
    });
  });

  it("quietly drops submissions when the hidden honeypot field is populated", () => {
    const bot = contactSubmissionSchema.parse({
      reason: "partnership",
      name: "Bot",
      email: "bot@example.com",
      message: "Hello, interested in partnering with your simulator directory.",
      companyWebsite: "https://spamsite.example",
    });
    expect(evaluateContactBlackhole(bot)).toEqual({
      drop: true,
      category: "honeypot",
      matchedRule: "companyWebsite",
    });
  });

  it("quietly drops typical SEO / link-building / casino spam phrases including zero-width obfuscation", () => {
    const spamSamples = [
      "Hi, can we publish a guest post with two dofollow backlinks?",
      "We help sites reach the first page of Google with high DA/DR 65 link insertions.",
      "Interested in a paid placement for an online casino brand on your blog.",
      "Hello from our SEO agency offering domain rating boosts and niche edits.",
      "Can we send a g\u200Buest post about golf betting and sportsbook promos?",
    ];

    for (const message of spamSamples) {
      const parsed = contactSubmissionSchema.parse({
        reason: "partnership",
        name: "Outreach",
        email: "pitch@example.com",
        message,
      });
      const verdict = evaluateContactBlackhole(parsed);
      expect(verdict.drop, `Expected spam drop for: ${message}`).toBe(true);
      expect(verdict.category).toBe("spam_keyword");
    }
  });

  it("validates API request token requirements and query parsing", () => {
    expect(() =>
      contactApiRequestSchema.parse({
        reason: "bug-report",
        name: "Sam",
        email: "sam@example.com",
        message: "Builder page 3-year total cost shows wrong currency formatting.",
        turnstileToken: "",
      }),
    ).toThrow();

    expect(parseContactReasonQuery("spec-correction")).toBe("spec-correction");
    expect(parseContactReasonQuery("unknown")).toBeUndefined();
    expect(CONTACT_REASON_IDS).toContain("seo-guest-post");
    expect(CONTACT_DETERRENT_NOTE).toContain("/dev/null");
  });

  it("formats delivery email with escaped HTML and sanitized headers", () => {
    const parsed = contactSubmissionSchema.parse({
      reason: "spec-correction",
      name: "Chris\r\nBcc:evil@example.com",
      email: "chris@example.com",
      modelContext: "uneekor-eye-xo2",
      message: "Check the <script>alert(1)</script> throw ratio spec & enclosure width.",
    });

    const formatted = formatContactDeliveryEmail(parsed, {
      submittedAtIso: "2026-12-07T15:00:00Z",
      sourceOrigin: "https://golfsimwiki.com",
    });

    expect(formatted.subject).not.toContain("\r");
    expect(formatted.subject).not.toContain("\n");
    expect(formatted.subject).toContain("[Spec Correction] (uneekor-eye-xo2)");
    expect(formatted.replyTo).toEqual({
      email: "chris@example.com",
      name: "Chris Bcc:evil@example.com",
    });
    expect(formatted.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(formatted.html).not.toContain("<script>");
    expect(formatted.text).toContain("Reason: Spec Correction / Request a Model");
  });
});
