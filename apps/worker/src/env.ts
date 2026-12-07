export interface WorkersAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface EmailAddressInput {
  readonly email: string;
  readonly name: string;
}

export interface SendEmailMessageInput {
  readonly from: string | EmailAddressInput;
  readonly to: string | EmailAddressInput | readonly (string | EmailAddressInput)[];
  readonly replyTo?: string | EmailAddressInput;
  readonly subject: string;
  readonly text?: string;
  readonly html?: string;
}

export interface WorkersSendEmailBinding {
  send(message: SendEmailMessageInput): Promise<{ readonly messageId?: string } | undefined>;
}

export interface WorkerEnv {
  readonly ASSETS?: WorkersAssetsBinding;
  readonly EMAIL?: WorkersSendEmailBinding;
  readonly TURNSTILE_SECRET?: string;
  readonly TURNSTILE_HOSTNAMES?: string;
  readonly CONTACT_FROM_EMAIL?: string;
  readonly CONTACT_TO_EMAIL?: string;
}
