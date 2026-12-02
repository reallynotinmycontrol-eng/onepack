"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { t } from "@/content/strings";
import { acceptInviteAction, loginAction, type FormState } from "@/lib/admin/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  const copy = t.admin.login;
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <Field id="email" label={copy.email} required>
        {(a) => <Input {...a} name="email" type="email" autoComplete="username" />}
      </Field>
      <Field id="password" label={copy.password} required>
        {(a) => <Input {...a} name="password" type="password" autoComplete="current-password" />}
      </Field>
      <Field id="code" label={copy.code} required>
        {(a) => (
          <Input
            {...a}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
          />
        )}
      </Field>
      <Button type="submit" disabled={pending}>
        {copy.submit}
      </Button>
    </form>
  );
}

export function SetupForm({ token, secret }: { token: string; secret: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptInviteAction, {});
  const copy = t.admin.setup;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="secret" value={secret} />
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <p className="font-semibold">{copy.step2}</p>
      <Field id="password" label={copy.password} required>
        {(a) => <Input {...a} name="password" type="password" autoComplete="new-password" minLength={12} />}
      </Field>
      <p className="font-semibold">{copy.step3}</p>
      <Field id="code" label={copy.code} required>
        {(a) => (
          <Input
            {...a}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
          />
        )}
      </Field>
      <Button type="submit" disabled={pending}>
        {copy.submit}
      </Button>
    </form>
  );
}
