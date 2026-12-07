"use client";

import * as React from "react";
import Script from "next/script";
import { useSearchParams } from "next/navigation";
import { AlertTriangleIcon, CheckCircle2Icon, SendIcon, ShieldCheckIcon, XCircleIcon } from "lucide-react";
import {
  CONTACT_DETERRENT_NOTE,
  CONTACT_REASON_OPTIONS,
  CONTACT_TURNSTILE_ACTION,
  contactSubmissionSchema,
  parseContactReasonQuery,
  type ContactReasonId,
} from "@golfsim/catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type TurnstileWidgetId = string;

interface TurnstileRenderOptions {
  readonly sitekey: string;
  readonly action: string;
  readonly theme?: "auto" | "light" | "dark";
  readonly callback: (token: string) => void;
  readonly "expired-callback"?: () => void;
  readonly "error-callback"?: () => void;
}

interface TurnstileApi {
  readonly render: (container: HTMLElement, options: TurnstileRenderOptions) => TurnstileWidgetId;
  readonly reset: (widgetId: TurnstileWidgetId) => void;
  readonly remove?: (widgetId: TurnstileWidgetId) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type ContactFieldKey = "reason" | "name" | "email" | "modelContext" | "message";
type FieldErrorMap = Partial<Record<ContactFieldKey, string>>;

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

export function ContactForm() {
  const searchParams = useSearchParams();
  const queryReason = parseContactReasonQuery(searchParams.get("reason"));
  const queryModel = searchParams.get("model")?.trim() ?? "";

  const [reasonOverride, setReasonOverride] = React.useState<ContactReasonId | null>(null);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [modelOverride, setModelOverride] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState("");
  const [companyWebsite, setCompanyWebsite] = React.useState("");

  const reason = reasonOverride ?? queryReason ?? "spec-correction";
  const modelContext = modelOverride ?? queryModel;

  const [fieldErrors, setFieldErrors] = React.useState<FieldErrorMap>({});
  const [turnstileToken, setTurnstileToken] = React.useState("");
  const [widgetLoadError, setWidgetLoadError] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitStatus, setSubmitStatus] = React.useState<"idle" | "sent" | "error">("idle");
  const [submitErrorText, setSubmitErrorText] = React.useState("");

  const turnstileContainerRef = React.useRef<HTMLDivElement>(null);
  const widgetIdRef = React.useRef<TurnstileWidgetId | null>(null);

  const renderTurnstileWidget = React.useCallback(() => {
    if (SITE_KEY === "" || !turnstileContainerRef.current || widgetIdRef.current !== null) {
      return;
    }
    if (typeof window === "undefined" || window.turnstile === undefined) {
      return;
    }

    widgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: SITE_KEY,
      action: CONTACT_TURNSTILE_ACTION,
      theme: "auto",
      callback: (token) => {
        setTurnstileToken(token);
        setWidgetLoadError(false);
      },
      "expired-callback": () => {
        setTurnstileToken("");
      },
      "error-callback": () => {
        setTurnstileToken("");
        setWidgetLoadError(true);
      },
    });
  }, []);

  React.useEffect(() => {
    renderTurnstileWidget();
    return () => {
      if (widgetIdRef.current !== null && typeof window !== "undefined") {
        window.turnstile?.remove?.(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [renderTurnstileWidget]);

  const clearFieldError = (field: ContactFieldKey) => {
    setFieldErrors((prev) => {
      if (prev[field] === undefined) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const resetTurnstileWidget = () => {
    if (widgetIdRef.current !== null && typeof window !== "undefined") {
      window.turnstile?.reset(widgetIdRef.current);
    }
    setTurnstileToken("");
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitStatus("idle");
    setSubmitErrorText("");

    const validation = contactSubmissionSchema.safeParse({
      reason,
      name,
      email,
      modelContext,
      message,
      companyWebsite,
    });

    if (!validation.success) {
      const nextErrors: FieldErrorMap = {};
      for (const issue of validation.error.issues) {
        const key = issue.path[0];
        if (
          (key === "reason" || key === "name" || key === "email" || key === "modelContext" || key === "message") &&
          nextErrors[key] === undefined
        ) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});

    if (turnstileToken === "") {
      setSubmitStatus("error");
      setSubmitErrorText("Please complete the human verification check before sending.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...validation.data,
          turnstileToken,
        }),
      });

      let responseData: { readonly ok?: boolean; readonly error?: string } | null = null;
      try {
        responseData = (await response.json()) as { readonly ok?: boolean; readonly error?: string };
      } catch {
        responseData = null;
      }

      if (!response.ok || responseData?.ok !== true) {
        throw new Error(responseData?.error ?? "Unable to deliver your message right now. Please try again.");
      }

      setSubmitStatus("sent");
      setName("");
      setEmail("");
      setMessage("");
      setCompanyWebsite("");
    } catch (error) {
      setSubmitStatus("error");
      setSubmitErrorText(error instanceof Error ? error.message : "Message could not be sent. Please try again.");
    } finally {
      setSubmitting(false);
      resetTurnstileWidget();
    }
  }

  return (
    <>
      {SITE_KEY !== "" && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onReady={renderTurnstileWidget}
          onError={() => setWidgetLoadError(true)}
        />
      )}

      {submitStatus === "sent" ? (
        <div
          role="status"
          className="flex flex-col gap-4 rounded-xl border border-status-safe-stroke/50 bg-status-safe-bg p-6 text-status-safe-fg"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <h2 className="font-heading text-lg font-semibold">Message Sent!</h2>
              <p className="text-sm leading-6">Thank you. Your inquiry has been received for review.</p>
            </div>
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSubmitStatus("idle");
                setSubmitErrorText("");
              }}
            >
              Send another note
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          {submitStatus === "error" && submitErrorText !== "" && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-status-danger-stroke/50 bg-status-danger-bg p-3.5 text-sm text-status-danger-fg"
            >
              <XCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{submitErrorText}</span>
            </div>
          )}

          {/* Hidden Honeypot Input */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
          >
            <label htmlFor="contact-company-website">Company Website</label>
            <input
              id="contact-company-website"
              name="companyWebsite"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={companyWebsite}
              onChange={(e) => setCompanyWebsite(e.target.value)}
            />
          </div>

          {/* 1. Required Reason Dropdown */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="contact-reason">Reason for Contact</Label>
            <Select
              value={reason}
              onValueChange={(next) => {
                const parsed = parseContactReasonQuery(next);
                if (parsed !== undefined) {
                  setReasonOverride(parsed);
                  clearFieldError("reason");
                }
              }}
            >
              <SelectTrigger id="contact-reason" className="w-full" aria-invalid={Boolean(fieldErrors.reason)}>
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {CONTACT_REASON_OPTIONS.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.reason !== undefined && <p className="text-xs text-status-danger-fg">{fieldErrors.reason}</p>}
          </div>

          {/* 2. Name & Reply Email */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="contact-name">Name or Brand</Label>
              <Input
                id="contact-name"
                name="name"
                type="text"
                required
                maxLength={120}
                autoComplete="name"
                placeholder="Alex Chen / Brand Team"
                value={name}
                aria-invalid={Boolean(fieldErrors.name)}
                onChange={(e) => {
                  setName(e.target.value);
                  clearFieldError("name");
                }}
              />
              {fieldErrors.name !== undefined && <p className="text-xs text-status-danger-fg">{fieldErrors.name}</p>}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="contact-email">Reply Email</Label>
              <Input
                id="contact-email"
                name="email"
                type="email"
                required
                maxLength={200}
                autoComplete="email"
                placeholder="Work or personal email"
                value={email}
                aria-invalid={Boolean(fieldErrors.email)}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError("email");
                }}
              />
              {fieldErrors.email !== undefined && <p className="text-xs text-status-danger-fg">{fieldErrors.email}</p>}
            </div>
          </div>

          {/* 3. Optional Hardware / Model Reference */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="contact-model">Model or Page Reference (Optional)</Label>
            <Input
              id="contact-model"
              name="modelContext"
              type="text"
              maxLength={160}
              placeholder="e.g. Garmin Approach R50 or /calculator/"
              value={modelContext}
              aria-invalid={Boolean(fieldErrors.modelContext)}
              onChange={(e) => {
                setModelOverride(e.target.value);
                clearFieldError("modelContext");
              }}
            />
            {fieldErrors.modelContext !== undefined && (
              <p className="text-xs text-status-danger-fg">{fieldErrors.modelContext}</p>
            )}
          </div>

          {/* 4. Message */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="contact-message">Details</Label>
            <textarea
              id="contact-message"
              name="message"
              required
              rows={5}
              maxLength={4000}
              placeholder="Include official spec sheet URLs for corrections, or brand/affiliate details for partnership inquiries."
              value={message}
              aria-invalid={Boolean(fieldErrors.message)}
              onChange={(e) => {
                setMessage(e.target.value);
                clearFieldError("message");
              }}
              className={cn(
                "w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground transition-colors outline-none placeholder:text-muted-foreground not-disabled:hover:border-[color-mix(in_oklch,var(--input),var(--foreground)_32%)] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-40 aria-invalid:border-status-danger-stroke aria-invalid:ring-2 aria-invalid:ring-status-danger-stroke/25 md:text-sm",
              )}
            />
            {fieldErrors.message !== undefined && (
              <p className="text-xs text-status-danger-fg">{fieldErrors.message}</p>
            )}
          </div>

          {/* 5. Cloudflare Turnstile Verification */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ShieldCheckIcon className="size-3.5 text-brand" aria-hidden="true" />
              <span>Automated Spam Protection</span>
            </div>
            <div ref={turnstileContainerRef} className="min-h-[65px]" />
            {widgetLoadError && (
              <p className="flex items-center gap-1.5 text-xs text-status-warn-fg">
                <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Verification widget failed to load. Please disable strict script blockers and reload.</span>
              </p>
            )}
          </div>

          {/* 6. Submit Action & Cold Deterrent Note */}
          <div className="flex flex-col gap-3 pt-1">
            <div>
              <Button
                type="submit"
                variant="brand"
                size="lg"
                loading={submitting}
                disabled={submitting || turnstileToken === ""}
                className="min-w-[180px]"
              >
                {!submitting && <SendIcon className="size-4" aria-hidden="true" />}
                <span>{submitting ? "Sending..." : "Send Message"}</span>
              </Button>
            </div>

            <p className="text-xs leading-5 text-muted-foreground">{CONTACT_DETERRENT_NOTE}</p>
          </div>
        </form>
      )}
    </>
  );
}
