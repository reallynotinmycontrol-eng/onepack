import { t } from "@/content/strings";

export default function AdminNotFound() {
  return (
    <>
      <h1 className="text-3xl">404</h1>
      <p className="text-fg-muted mt-2">{t.admin.noAccess}</p>
    </>
  );
}
