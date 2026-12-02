"use client";

/** Browser side of a studio upload: register → PUT straight to storage → let the server verify. */
export async function uploadFile(file: File): Promise<{ uploadId: string; widthPx: number | null }> {
  const created = await fetch("/api/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
  });
  if (!created.ok) throw new Error(await errorMessage(created));
  const { uploadId, url, headers } = (await created.json()) as {
    uploadId: string;
    url: string;
    headers: Record<string, string>;
  };

  const put = await fetch(url, { method: "PUT", headers, body: file });
  if (!put.ok) throw new Error("The upload didn't go through. Please try again.");

  const done = await fetch(`/api/uploads/${uploadId}/complete`, { method: "POST" });
  if (!done.ok) throw new Error(await errorMessage(done));
  const info = (await done.json()) as { widthPx: number | null; type: string };
  return { uploadId, widthPx: info.type === "image/svg+xml" ? null : info.widthPx };
}

export async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? `Something went wrong (${res.status})`;
  } catch {
    return `Something went wrong (${res.status})`;
  }
}
