import { Suspense } from "react";
import { LoginForm } from "@/components/admin/auth-forms";
import { Alert } from "@/components/ui/alert";
import { t } from "@/content/strings";

export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <>
      <h1 className="text-3xl">{t.admin.login.title}</h1>
      <Suspense>
        <Enrolled searchParams={searchParams} />
      </Suspense>
      <LoginForm />
    </>
  );
}

async function Enrolled({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  return (await searchParams).enrolled ? <Alert tone="success">{t.admin.login.enrolled}</Alert> : null;
}
