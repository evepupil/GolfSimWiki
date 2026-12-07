import {
  CONTACT_TURNSTILE_ACTION,
  contactApiRequestSchema,
  evaluateContactBlackhole,
  formatContactDeliveryEmail,
} from "@golfsim/catalog";
import type { WorkerEnv } from "./env.js";

const TURNSTILE_SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_REQUEST_BYTES = 16_384;
const SITEVERIFY_TIMEOUT_MS = 10_000;

interface TurnstileVerifyPayload {
  readonly success?: boolean;
  readonly action?: string;
  readonly hostname?: string;
}

export interface ContactHandlerDeps {
  readonly fetchFn?: typeof fetch;
  readonly nowIso?: () => string;
}

function jsonNoStore(body: unknown, status: number, extraHeaders?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function parseExpectedHostnames(rawHostnames: string | undefined): Set<string> {
  const result = new Set<string>();
  if (rawHostnames === undefined) {
    return result;
  }
  for (const part of rawHostnames.split(",")) {
    const trimmed = part.trim().toLowerCase();
    if (trimmed !== "") {
      result.add(trimmed);
    }
  }
  return result;
}

function extractClientIp(headers: Headers): string | undefined {
  const cfIp = headers.get("CF-Connecting-IP")?.trim();
  if (cfIp !== undefined && cfIp !== "") {
    return cfIp;
  }
  const forwarded = headers.get("X-Forwarded-For");
  if (forwarded !== null) {
    const first = forwarded.split(",")[0]?.trim();
    if (first !== undefined && first !== "") {
      return first;
    }
  }
  return undefined;
}

async function readBoundedTextBody(
  request: Request,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  const contentLengthHeader = request.headers.get("Content-Length");
  if (contentLengthHeader !== null) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REQUEST_BYTES) {
      return { ok: false, status: 413, error: "Request body is too large." };
    }
  }

  const text = await request.text();
  const actualBytes = new TextEncoder().encode(text).byteLength;
  if (actualBytes > MAX_REQUEST_BYTES) {
    return { ok: false, status: 413, error: "Request body is too large." };
  }

  return { ok: true, text };
}

async function verifyTurnstileToken(params: {
  readonly secret: string;
  readonly token: string;
  readonly remoteIp: string | undefined;
  readonly expectedHostnames: ReadonlySet<string>;
  readonly fetchFn: typeof fetch;
}): Promise<boolean> {
  const body = new URLSearchParams({
    secret: params.secret,
    response: params.token,
    ...(params.remoteIp !== undefined ? { remoteip: params.remoteIp } : {}),
  });

  let verifyPayload: TurnstileVerifyPayload;
  try {
    const res = await params.fetchFn(TURNSTILE_SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
      body,
    });
    if (!res.ok) {
      return false;
    }
    verifyPayload = (await res.json()) as TurnstileVerifyPayload;
  } catch {
    return false;
  }

  if (
    verifyPayload.success !== true ||
    verifyPayload.action !== CONTACT_TURNSTILE_ACTION ||
    typeof verifyPayload.hostname !== "string"
  ) {
    return false;
  }

  return params.expectedHostnames.has(verifyPayload.hostname.toLowerCase());
}

export async function handleContactRequest(
  request: Request,
  env: WorkerEnv,
  deps?: ContactHandlerDeps,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonNoStore({ ok: false, error: "Method not allowed." }, 405, { Allow: "POST" });
  }

  const bodyResult = await readBoundedTextBody(request);
  if (!bodyResult.ok) {
    return jsonNoStore({ ok: false, error: bodyResult.error }, bodyResult.status);
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(bodyResult.text);
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid JSON payload." }, 400);
  }

  const validated = contactApiRequestSchema.safeParse(rawJson);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0]?.message ?? "Invalid submission fields.";
    return jsonNoStore({ ok: false, error: firstIssue }, 400);
  }

  const turnstileSecret = env.TURNSTILE_SECRET?.trim() ?? "";
  const expectedHostnames = parseExpectedHostnames(env.TURNSTILE_HOSTNAMES);
  if (turnstileSecret === "" || expectedHostnames.size === 0) {
    return jsonNoStore({ ok: false, error: "Contact verification is temporarily unavailable." }, 503);
  }

  const fetchFn = deps?.fetchFn ?? fetch;
  const turnstilePassed = await verifyTurnstileToken({
    secret: turnstileSecret,
    token: validated.data.turnstileToken,
    remoteIp: extractClientIp(request.headers),
    expectedHostnames,
    fetchFn,
  });

  if (!turnstilePassed) {
    return jsonNoStore({ ok: false, error: "Human verification failed. Please reload and try again." }, 403);
  }

  const blackholeVerdict = evaluateContactBlackhole(validated.data);
  if (blackholeVerdict.drop) {
    return jsonNoStore({ ok: true, message: "Message Sent!" }, 200);
  }

  const fromEmail = env.CONTACT_FROM_EMAIL?.trim() ?? "";
  const toEmail = env.CONTACT_TO_EMAIL?.trim() ?? "";
  if (env.EMAIL === undefined || fromEmail === "" || toEmail === "") {
    return jsonNoStore({ ok: false, error: "Delivery channel is not configured." }, 503);
  }

  const requestUrl = new URL(request.url);
  const formatted = formatContactDeliveryEmail(validated.data, {
    submittedAtIso: deps?.nowIso?.() ?? new Date().toISOString(),
    sourceOrigin: requestUrl.origin,
  });

  try {
    await env.EMAIL.send({
      from: { email: fromEmail, name: "GolfSimWiki Contact" },
      to: toEmail,
      replyTo: formatted.replyTo,
      subject: formatted.subject,
      text: formatted.text,
      html: formatted.html,
    });
  } catch {
    return jsonNoStore({ ok: false, error: "Unable to send message right now. Please try again later." }, 502);
  }

  return jsonNoStore({ ok: true, message: "Message Sent!" }, 200);
}
