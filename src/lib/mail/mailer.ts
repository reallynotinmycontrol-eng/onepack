import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Resend } from "resend";

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Same key = same email: the provider drops repeats (Resend keeps keys for 24 h). */
  idempotencyKey: string;
  replyTo?: string;
}

export interface Mailer {
  readonly provider: "resend" | "file";
  send(email: OutgoingEmail): Promise<{ id: string | null }>;
}

class ResendMailer implements Mailer {
  readonly provider = "resend" as const;
  private readonly client: Resend;
  constructor(
    apiKey: string,
    private readonly from: string,
  ) {
    this.client = new Resend(apiKey);
  }
  async send(email: OutgoingEmail) {
    const { data, error } = await this.client.emails.send(
      {
        from: this.from,
        to: email.to,
        subject: email.subject,
        html: email.html,
        text: email.text,
        replyTo: email.replyTo,
      },
      { idempotencyKey: email.idempotencyKey },
    );
    // Throwing makes the job retry (with backoff); the idempotency key prevents doubles.
    if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
    return { id: data?.id ?? null };
  }
}

/** Development/test mailbox: each email is a JSON file (subject, to, html, text). */
export class FileMailer implements Mailer {
  readonly provider = "file" as const;
  constructor(private readonly dir: string) {}
  async send(email: OutgoingEmail) {
    await mkdir(this.dir, { recursive: true });
    const id = `${Date.now()}-${email.idempotencyKey.replace(/[^a-z0-9-]/gi, "_")}`;
    await writeFile(path.join(this.dir, `${id}.json`), JSON.stringify(email, null, 2));
    return { id };
  }
}

let instance: Mailer | undefined;

export function getMailer(): Mailer {
  if (instance) return instance;
  const e = process.env;
  if (e.RESEND_API_KEY && e.EMAIL_FROM) {
    instance = new ResendMailer(e.RESEND_API_KEY, e.EMAIL_FROM);
  } else if (e.NODE_ENV !== "production" || e.MAIL_DRIVER === "file") {
    // Dev/test only: tell the file tracer not to pull this dynamic path into the build.
    instance = new FileMailer(path.resolve(/*turbopackIgnore: true*/ e.MAIL_DIR ?? ".data/mail"));
  } else {
    throw new Error("Email is not configured (RESEND_API_KEY and EMAIL_FROM)");
  }
  return instance;
}
