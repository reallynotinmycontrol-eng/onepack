import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { copyImage, imageKey, LocalFolderStore, MemoryStore } from "../images";

async function jpeg(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: "#1f3d2b" } })
    .jpeg()
    .toBuffer();
}

function serve(body: Buffer | null, status = 200) {
  return (async () => new Response(body ? new Uint8Array(body) : "nope", { status })) as typeof fetch;
}

describe("copyImage", () => {
  it("stores WebP sizes under a stable key and reports the size", async () => {
    const store = new MemoryStore();
    const url = "https://onepac.shop/wp-content/uploads/afro.jpg";
    const result = await copyImage(url, store, serve(await jpeg(1000, 1000)));

    expect(result).toEqual({ r2Key: imageKey(url), width: 1000, height: 1000 });
    expect([...store.objects.keys()].sort()).toEqual(
      [`${result.r2Key}/1200.webp`, `${result.r2Key}/400.webp`, `${result.r2Key}/800.webp`].sort(),
    );
    const small = await sharp(store.objects.get(`${result.r2Key}/400.webp`)!.body).metadata();
    expect([small.format, small.width]).toEqual(["webp", 400]);
    // Never enlarged: the 1200 version of a 1000 px image stays 1000 px.
    const large = await sharp(store.objects.get(`${result.r2Key}/1200.webp`)!.body).metadata();
    expect(large.width).toBe(1000);
  });

  it("uses the same key for the same URL and different keys otherwise", () => {
    expect(imageKey("https://a/1.jpg")).toBe(imageKey("https://a/1.jpg"));
    expect(imageKey("https://a/1.jpg")).not.toBe(imageKey("https://a/2.jpg"));
  });

  it("fails clearly on a missing or broken source", async () => {
    const store = new MemoryStore();
    await expect(copyImage("https://x/404.jpg", store, serve(null, 404))).rejects.toThrow("404");
    await expect(copyImage("https://x/bad.jpg", store, serve(Buffer.from("not an image")))).rejects.toThrow();
    expect(store.objects.size).toBe(0);
  });
});

describe("LocalFolderStore", () => {
  it("writes objects under the folder the dev storage driver serves, and nowhere else", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "onepac-local-store-"));
    try {
      const store = new LocalFolderStore(root);
      await store.put("catalogue/abc/400.webp", Buffer.from("webp"));
      expect(await readFile(path.join(root, "catalogue/abc/400.webp"), "utf8")).toBe("webp");
      await expect(store.put("../escape.webp", Buffer.from("x"))).rejects.toThrow(/Bad storage key/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
