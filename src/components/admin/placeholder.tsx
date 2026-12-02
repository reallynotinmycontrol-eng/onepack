import { Suspense } from "react";
import { t } from "@/content/strings";
import type { AdminRole } from "@/lib/admin/accounts";
import { requireAdmin } from "@/lib/admin/session";

/** Temporary page for admin sections still being built in module 7. */
export function AdminPlaceholder({ title, roles }: { title: string; roles?: AdminRole[] }) {
  return (
    <Suspense>
      <Body title={title} roles={roles} />
    </Suspense>
  );
}

async function Body({ title, roles }: { title: string; roles?: AdminRole[] }) {
  await requireAdmin(roles);
  return (
    <>
      <h1 className="text-3xl">{title}</h1>
      <p className="text-fg-muted mt-2">{t.admin.placeholder(title)}</p>
      {roles?.length === 1 && roles[0] === "OWNER" && <p className="mt-1 text-sm">{t.admin.ownerOnly}</p>}
    </>
  );
}
