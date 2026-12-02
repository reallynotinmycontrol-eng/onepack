import { Suspense } from "react";
import { t } from "@/content/strings";
import { requireAdmin } from "@/lib/admin/session";

export default function AdminHome() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const admin = await requireAdmin();
  return (
    <>
      <h1 className="text-3xl">{t.admin.welcome(admin.name)}</h1>
      <p className="text-fg-muted mt-2">{t.admin.comingNext}</p>
    </>
  );
}
