import QRCode from "qrcode";
import { connection } from "next/server";
import { Suspense } from "react";
import { SetupForm } from "@/components/admin/auth-forms";
import { Alert } from "@/components/ui/alert";
import { t } from "@/content/strings";
import { findInvite } from "@/lib/admin/accounts";
import { newTotpSecret, otpauthUrl } from "@/lib/auth/totp";
import { db } from "@/lib/db";

export default function SetupPage({ searchParams }: PageProps<"/admin/setup">) {
  return (
    <Suspense>
      <Setup searchParams={searchParams} />
    </Suspense>
  );
}

async function Setup({ searchParams }: { searchParams: PageProps<"/admin/setup">["searchParams"] }) {
  await connection(); // invite expiry is checked against the clock
  const copy = t.admin.setup;
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const invite = token ? await findInvite(db, token) : null;
  if (!invite) {
    return (
      <>
        <h1 className="text-3xl">{copy.title}</h1>
        <Alert tone="danger">{copy.invalid}</Alert>
      </>
    );
  }
  // A new secret on each visit; it only becomes the account's once a code from it is confirmed.
  const secret = newTotpSecret();
  const qr = await QRCode.toString(otpauthUrl(secret, invite.email), { type: "svg", margin: 1, width: 200 });
  return (
    <>
      <h1 className="text-3xl">{copy.title}</h1>
      <p>{copy.intro(invite.name)}</p>
      <p className="font-semibold">{copy.step1}</p>
      <div
        role="img"
        aria-label="QR code for your authenticator app"
        className="rounded-control size-52 bg-white p-2"
        dangerouslySetInnerHTML={{ __html: qr }}
      />
      <p className="text-sm">
        {copy.manual}{" "}
        <code
          data-testid="totp-secret"
          className="bg-surface-muted rounded px-2 py-1 font-mono tracking-wider break-all"
        >
          {secret}
        </code>
      </p>
      <SetupForm token={token} secret={secret} />
    </>
  );
}
