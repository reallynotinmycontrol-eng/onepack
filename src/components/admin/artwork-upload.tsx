"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { t } from "@/content/strings";

/** Upload print-ready artwork straight to storage, then let the server check it. */
export function ArtworkUpload({ designId }: { designId: string }) {
  const router = useRouter();
  const id = useId();
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const copy = t.admin.designs;

  async function upload(file: File) {
    setStatus({ text: copy.uploading });
    try {
      const base = `/api/admin/designs/${designId}/artwork`;
      const start = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type, size: file.size }),
      });
      const s = await start.json();
      if (!start.ok) throw new Error(s.error?.message ?? copy.uploadFailed);
      const put = await fetch(s.url, { method: "PUT", headers: s.headers, body: file });
      if (!put.ok) throw new Error(copy.uploadFailed);
      const done = await fetch(base, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: s.key }),
      });
      const d = await done.json();
      if (!done.ok) throw new Error(d.error?.message ?? copy.uploadFailed);
      setStatus({ text: copy.uploaded(d.width, d.height) });
      router.refresh();
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : copy.uploadFailed, error: true });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {copy.uploadArtwork}
      </label>
      <input
        id={id}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
        className="text-sm"
      />
      <p className="text-fg-muted text-xs">{copy.artworkHint}</p>
      <p role="status" className={status?.error ? "text-danger text-sm" : "text-success text-sm"}>
        {status?.text}
      </p>
    </div>
  );
}
