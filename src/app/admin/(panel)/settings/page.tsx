import { AdminPlaceholder } from "@/components/admin/placeholder";
import { t } from "@/content/strings";

export default function Page() {
  return <AdminPlaceholder title={t.admin.navItems.settings} roles={["OWNER"]} />;
}
