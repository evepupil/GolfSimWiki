import { z } from "zod";

export const CONTACT_REASON_IDS = ["spec-correction", "partnership", "bug-report", "seo-guest-post"] as const;

export type ContactReasonId = (typeof CONTACT_REASON_IDS)[number];

export interface ContactReasonOption {
  readonly id: ContactReasonId;
  readonly label: string;
  readonly subjectTag: string;
  readonly isTrap: boolean;
}

export const CONTACT_REASON_OPTIONS: readonly ContactReasonOption[] = [
  {
    id: "spec-correction",
    label: "Spec Correction / Request a Model",
    subjectTag: "[Spec Correction]",
    isTrap: false,
  },
  {
    id: "partnership",
    label: "Brand Partnership / Affiliate Inquiry",
    subjectTag: "[Brand / Affiliate]",
    isTrap: false,
  },
  {
    id: "bug-report",
    label: "Bug Report (Calculator / Builder)",
    subjectTag: "[Bug Report]",
    isTrap: false,
  },
  {
    id: "seo-guest-post",
    label: "SEO / Guest Post / Link Exchange",
    subjectTag: "[Blackhole SEO]",
    isTrap: true,
  },
];

export const CONTACT_TURNSTILE_ACTION = "contact";

export const CONTACT_DETERRENT_NOTE =
  "Note: We do not accept paid guest posts, link insertions, or biased review sponsorships. Cold SEO outreach is automatically routed to /dev/null. Genuine hardware specs corrections and official brand affiliate inquiries are always welcome.";

export const contactSubmissionSchema = z.object({
  reason: z.enum(CONTACT_REASON_IDS),
  name: z.string().trim().min(1, "Please enter your name or brand.").max(120, "Name must be 120 characters or fewer."),
  email: z
    .email("Please enter a valid email address.")
    .trim()
    .max(200, "Email address must be 200 characters or fewer."),
  modelContext: z.string().trim().max(160, "Model reference must be 160 characters or fewer.").optional().default(""),
  message: z
    .string()
    .trim()
    .min(10, "Please include at least 10 characters so we can review your note.")
    .max(4000, "Message must be 4,000 characters or fewer."),
  companyWebsite: z.string().max(500).optional().default(""),
});

export type ContactSubmission = z.infer<typeof contactSubmissionSchema>;

export const contactApiRequestSchema = contactSubmissionSchema.extend({
  turnstileToken: z
    .string()
    .trim()
    .min(1, "Human verification is required.")
    .max(2048, "Verification token is too long."),
});

export type ContactApiRequest = z.infer<typeof contactApiRequestSchema>;

export type ContactDropCategory = "trap_reason" | "honeypot" | "spam_keyword";

export interface ContactBlackholeVerdict {
  readonly drop: boolean;
  readonly category: ContactDropCategory | null;
  readonly matchedRule: string | null;
}

interface SpamPatternRule {
  readonly ruleName: string;
  readonly pattern: RegExp;
}

const ZERO_WIDTH_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

const SPAM_BLACKHOLE_RULES: readonly SpamPatternRule[] = [
  { ruleName: "guest-post", pattern: /\bguest[\s_-]*posts?\b/i },
  { ruleName: "guest-posting", pattern: /\bguest[\s_-]*posting\b/i },
  { ruleName: "sponsored-placement", pattern: /\bsponsored[\s_-]*(?:post|article|content|link|placement)s?\b/i },
  { ruleName: "paid-placement", pattern: /\bpaid[\s_-]*(?:post|placement|article|link|review)s?\b/i },
  { ruleName: "backlink", pattern: /\bback[\s_-]*links?\b/i },
  { ruleName: "link-exchange", pattern: /\blink[\s_-]*(?:exchange|insertion|building|placement|swap)s?\b/i },
  { ruleName: "niche-edit", pattern: /\bniche[\s_-]*edits?\b/i },
  { ruleName: "dofollow", pattern: /\b(?:do[\s-]*follow|dofollow)\b/i },
  { ruleName: "anchor-text", pattern: /\banchor[\s_-]*text\b/i },
  { ruleName: "first-page-google", pattern: /\b(?:first|1st|page\s*(?:1|one))\s+(?:page\s+)?of\s+google\b/i },
  { ruleName: "rank-google", pattern: /\brank\s+(?:#?1|higher|your\s+(?:site|website))\s+(?:on|in)\s+google\b/i },
  {
    ruleName: "seo-services",
    pattern: /\bseo\s+(?:agency|service|services|package|packages|audit|outreach|expert|specialist|reseller)s?\b/i,
  },
  { ruleName: "domain-authority", pattern: /\b(?:domain\s+authority|domain\s+rating|da\s*\/\s*dr|dr\s*\/\s*da)\b/i },
  { ruleName: "da-dr-score", pattern: /\b(?:da|dr)\s*(?:of\s*)?(?:\d{2,3}\+?|score)\b/i },
  {
    ruleName: "casino-gambling",
    pattern: /\b(?:online\s+)?casinos?\b|\bgambling\b|\bsportsbook\b|\bcrypto[\s_-]*casino\b/i,
  },
  {
    ruleName: "pharma-gray",
    pattern: /\bcbd\s+(?:oil|gummies)\b|\bkratom\b|\bbinary\s+options?\b|\bessay\s+writing\b/i,
  },
];

export function normalizeTextForSpamScan(text: string): string {
  return text.normalize("NFKC").replace(ZERO_WIDTH_CHARS_RE, "").replace(/\s+/g, " ").trim();
}

export function evaluateContactBlackhole(input: ContactSubmission): ContactBlackholeVerdict {
  const option = CONTACT_REASON_OPTIONS.find((item) => item.id === input.reason);
  if (option?.isTrap === true) {
    return {
      drop: true,
      category: "trap_reason",
      matchedRule: input.reason,
    };
  }

  if (input.companyWebsite.trim().length > 0) {
    return {
      drop: true,
      category: "honeypot",
      matchedRule: "companyWebsite",
    };
  }

  const combined = normalizeTextForSpamScan(`${input.name}\n${input.modelContext}\n${input.message}`);
  for (const rule of SPAM_BLACKHOLE_RULES) {
    if (rule.pattern.test(combined)) {
      return {
        drop: true,
        category: "spam_keyword",
        matchedRule: rule.ruleName,
      };
    }
  }

  return {
    drop: false,
    category: null,
    matchedRule: null,
  };
}

const DEFAULT_CONTACT_REASON_OPTION: ContactReasonOption = {
  id: "spec-correction",
  label: "Spec Correction / Request a Model",
  subjectTag: "[Spec Correction]",
  isTrap: false,
};

export function getContactReasonOption(reason: ContactReasonId): ContactReasonOption {
  const found = CONTACT_REASON_OPTIONS.find((item) => item.id === reason);
  if (found !== undefined) {
    return found;
  }
  return DEFAULT_CONTACT_REASON_OPTION;
}

export function parseContactReasonQuery(raw: string | null | undefined): ContactReasonId | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  return CONTACT_REASON_IDS.find((id) => id === trimmed);
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface FormattedContactDeliveryEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  readonly replyTo: {
    readonly email: string;
    readonly name: string;
  };
}

export function formatContactDeliveryEmail(
  input: ContactSubmission,
  metadata?: {
    readonly submittedAtIso?: string;
    readonly sourceOrigin?: string;
  },
): FormattedContactDeliveryEmail {
  const reasonOption = getContactReasonOption(input.reason);
  const safeName = sanitizeHeaderValue(input.name);
  const safeEmail = sanitizeHeaderValue(input.email);
  const safeModelContext = sanitizeHeaderValue(input.modelContext);
  const submittedAt = sanitizeHeaderValue(metadata?.submittedAtIso ?? new Date().toISOString());
  const sourceOrigin = sanitizeHeaderValue(metadata?.sourceOrigin ?? "https://golfsimwiki.com");

  const subjectSuffix = safeModelContext !== "" ? ` (${safeModelContext})` : "";
  const subject = `GolfSimWiki ${reasonOption.subjectTag}${subjectSuffix} — ${safeName}`.slice(0, 180);

  const textLines = [
    `Reason: ${reasonOption.label}`,
    `From: ${safeName} <${safeEmail}>`,
    ...(safeModelContext !== "" ? [`Model / Reference: ${safeModelContext}`] : []),
    `Source: ${sourceOrigin}/contact/`,
    `Submitted At: ${submittedAt}`,
    "",
    "Message:",
    input.message.trim(),
  ];

  const htmlParagraphs = escapeEmailHtml(input.message.trim())
    .split(/\r?\n/)
    .map((line) => (line.length === 0 ? "<br />" : line))
    .join("<br />");

  const modelRowHtml =
    safeModelContext !== ""
      ? `<tr><td style="padding:6px 12px 6px 0;font-weight:600;color:#444;">Model</td><td style="padding:6px 0;color:#111;">${escapeEmailHtml(safeModelContext)}</td></tr>`
      : "";

  const html = [
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:640px;color:#111;line-height:1.5;">`,
    `<h2 style="margin:0 0 12px;font-size:18px;color:#15803D;">GolfSimWiki Contact Submission</h2>`,
    `<table style="border-collapse:collapse;width:100%;margin-bottom:16px;font-size:14px;">`,
    `<tr><td style="padding:6px 12px 6px 0;font-weight:600;color:#444;">Reason</td><td style="padding:6px 0;color:#111;">${escapeEmailHtml(reasonOption.label)}</td></tr>`,
    `<tr><td style="padding:6px 12px 6px 0;font-weight:600;color:#444;">Sender</td><td style="padding:6px 0;color:#111;">${escapeEmailHtml(safeName)} &lt;${escapeEmailHtml(safeEmail)}&gt;</td></tr>`,
    modelRowHtml,
    `<tr><td style="padding:6px 12px 6px 0;font-weight:600;color:#444;">Origin</td><td style="padding:6px 0;color:#111;">${escapeEmailHtml(sourceOrigin)}/contact/</td></tr>`,
    `<tr><td style="padding:6px 12px 6px 0;font-weight:600;color:#444;">Submitted</td><td style="padding:6px 0;color:#111;">${escapeEmailHtml(submittedAt)}</td></tr>`,
    `</table>`,
    `<div style="padding:14px 16px;border:1px solid #e5e7eb;border-radius:8px;background:#f9fafb;font-size:14px;white-space:normal;">${htmlParagraphs}</div>`,
    `</div>`,
  ].join("");

  return {
    subject,
    text: textLines.join("\n"),
    html,
    replyTo: {
      email: safeEmail,
      name: safeName,
    },
  };
}
