"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { t } from "@/content/strings";

/** Upload a garment's 3D model straight to storage, then let the server check it. */
export function ModelUpload({
  garmentId,
  garmentName,
  modelUrl,
}: {
  garmentId: string;
  garmentName: string;
  modelUrl: string | null;
}) {
  const router = useRouter();
  const id = useId();
  const headingId = useId();
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const copy = t.admin.garments;
  const base = `/api/admin/garments/${garmentId}/model`;

  async function upload(file: File) {
    setStatus({ text: copy.modelUploading });
    try {
      const start = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ size: file.size }),
      });
      const s = await start.json();
      if (!start.ok) throw new Error(s.error?.message ?? copy.modelFailed);
      const put = await fetch(s.url, { method: "PUT", headers: s.headers, body: file });
      if (!put.ok) throw new Error(copy.modelFailed);
      const done = await fetch(base, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: s.key }),
      });
      const d = await done.json();
      if (!done.ok) throw new Error(d.error?.message ?? copy.modelFailed);
      setStatus({ text: copy.modelUploaded });
      router.refresh();
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : copy.modelFailed, error: true });
    }
  }

  async function remove() {
    const res = await fetch(base, { method: "DELETE" });
    setStatus(res.ok ? { text: copy.modelRemoved } : { text: copy.modelFailed, error: true });
    router.refresh();
  }

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="border-border mt-4 flex flex-col gap-2 border-t pt-4"
    >
      <h3 id={headingId} className="text-base font-semibold">
        {copy.model}
      </h3>
      <p className="text-sm break-all">
        {modelUrl ? (
          <>
            {copy.modelCurrent} <a href={modelUrl}>{modelUrl.split("/").pop()}</a>
          </>
        ) : (
          copy.modelStandIn
        )}
      </p>
      <label htmlFor={id} className="text-sm font-semibold">
        {copy.uploadModel(garmentName)}
      </label>
      <input
        id={id}
        type="file"
        accept=".glb,model/gltf-binary"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
        className="text-sm"
      />
      <p className="text-fg-muted text-xs">{copy.modelHint}</p>
      {modelUrl && (
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => void remove()}>
          {copy.removeModel}
        </Button>
      )}
      <p role="status" className={status?.error ? "text-danger text-sm" : "text-success text-sm"}>
        {status?.text}
      </p>
    </div>
  );
}
