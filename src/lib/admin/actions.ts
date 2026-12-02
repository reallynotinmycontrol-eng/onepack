"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { t } from "@/content/strings";
import { db } from "@/lib/db";
import { acceptInvite, AccountError } from "./accounts";

export type FormState = { message?: string };

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    await signIn("credentials", {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      code: String(form.get("code") ?? "").replace(/\s/g, ""),
      redirectTo: "/admin",
    });
  } catch (err) {
    // A successful sign-in throws Next's redirect, which must pass through.
    if (err instanceof AuthError) return { message: t.admin.login.failed };
    throw err;
  }
  return {};
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/admin/login" });
}

export async function acceptInviteAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    await acceptInvite(db, {
      token: String(form.get("token") ?? ""),
      password: String(form.get("password") ?? ""),
      totpSecret: String(form.get("secret") ?? ""),
      code: String(form.get("code") ?? "").replace(/\s/g, ""),
    });
  } catch (err) {
    if (err instanceof AccountError) return { message: err.message };
    throw err;
  }
  redirect("/admin/login?enrolled=1");
}
