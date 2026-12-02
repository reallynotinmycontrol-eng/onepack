import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Object storage for uploads and previews. Cloudflare R2 in staging/production;
 * a local folder in development and tests when R2 isn't configured.
 * Browsers upload straight to storage through short-lived signed URLs.
 */
export interface ObjectStorage {
  readonly driver: "r2" | "local";
  /** Signed URL the browser PUTs the file to (expires after `expiresIn` seconds). */
  presignPut(
    key: string,
    contentType: string,
    expiresIn?: number,
  ): Promise<{ url: string; headers: Record<string, string> }>;
  head(key: string): Promise<{ size: number } | null>;
  /** First `bytes` bytes of an object. */
  readStart(key: string, bytes: number): Promise<Uint8Array>;
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** The whole object (print jobs only; never in a web request for large files). */
  get(key: string): Promise<Uint8Array>;
  /** Remove an object; missing objects are fine (cleanup job). */
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

const KEY = /^[a-z0-9][a-z0-9/_.-]{0,200}$/;
export function assertKey(key: string): void {
  if (!KEY.test(key) || key.includes("..")) throw new Error(`Invalid storage key: ${key}`);
}

// ── R2 ───────────────────────────────────────────────────────────────────────

class R2Storage implements ObjectStorage {
  readonly driver = "r2" as const;
  private readonly client: S3Client;

  constructor(
    accountId: string,
    accessKeyId: string,
    secretAccessKey: string,
    private readonly bucket: string,
    private readonly base: string,
  ) {
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  async presignPut(key: string, contentType: string, expiresIn = 600) {
    assertKey(key);
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn },
    );
    return { url, headers: { "Content-Type": contentType } };
  }

  async head(key: string) {
    assertKey(key);
    try {
      const r = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: r.ContentLength ?? 0 };
    } catch (err) {
      if ((err as { name?: string }).name === "NotFound") return null;
      throw err;
    }
  }

  async readStart(key: string, bytes: number) {
    assertKey(key);
    const r = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${bytes - 1}` }),
    );
    return new Uint8Array(await r.Body!.transformToByteArray());
  }

  async put(key: string, body: Uint8Array, contentType: string) {
    assertKey(key);
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async get(key: string) {
    assertKey(key);
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return new Uint8Array(await r.Body!.transformToByteArray());
  }

  async delete(key: string) {
    assertKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  publicUrl(key: string) {
    return `${this.base.replace(/\/+$/, "")}/${key}`;
  }
}

// ── Local (development and tests) ────────────────────────────────────────────

import { LOCAL_ROUTE } from "./constants";

export { LOCAL_ROUTE };

class LocalStorage implements ObjectStorage {
  readonly driver = "local" as const;

  constructor(
    private readonly root: string,
    private readonly secret: string,
  ) {}

  private file(key: string) {
    assertKey(key);
    return path.join(this.root, key);
  }

  sign(key: string, expires: number): string {
    return createHmac("sha256", this.secret).update(`${key}:${expires}`).digest("hex");
  }

  verify(key: string, expires: number, signature: string): boolean {
    if (!Number.isFinite(expires) || expires < Date.now() / 1000) return false;
    const expected = Buffer.from(this.sign(key, expires), "hex");
    const given = Buffer.from(signature, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  async presignPut(key: string, contentType: string, expiresIn = 600) {
    const expires = Math.floor(Date.now() / 1000) + expiresIn;
    const url = `${LOCAL_ROUTE}/${key}?expires=${expires}&signature=${this.sign(key, expires)}`;
    return { url, headers: { "Content-Type": contentType } };
  }

  async head(key: string) {
    try {
      return { size: (await stat(this.file(key))).size };
    } catch {
      return null;
    }
  }

  async readStart(key: string, bytes: number) {
    const handle = await open(this.file(key), "r");
    try {
      const buf = Buffer.alloc(bytes);
      const { bytesRead } = await handle.read(buf, 0, bytes, 0);
      return new Uint8Array(buf.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
  }

  async put(key: string, body: Uint8Array) {
    const file = this.file(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }

  async read(key: string) {
    return readFile(this.file(key));
  }

  async get(key: string) {
    return new Uint8Array(await readFile(this.file(key)));
  }

  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }

  publicUrl(key: string) {
    return `${LOCAL_ROUTE}/${key}`;
  }
}

// ── Factory ──────────────────────────────────────────────────────────────────

let instance: ObjectStorage | undefined;

export function getStorage(): ObjectStorage {
  if (instance) return instance;
  const e = process.env;
  if (e.R2_ACCOUNT_ID && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET && e.R2_PUBLIC_URL) {
    instance = new R2Storage(
      e.R2_ACCOUNT_ID,
      e.R2_ACCESS_KEY_ID,
      e.R2_SECRET_ACCESS_KEY,
      e.R2_BUCKET,
      e.R2_PUBLIC_URL,
    );
  } else if (e.NODE_ENV !== "production" || e.STORAGE_DRIVER === "local") {
    instance = new LocalStorage(
      // Dev/test only: tell the file tracer not to pull this dynamic path (and the whole project) into the build.
      path.resolve(/*turbopackIgnore: true*/ e.LOCAL_STORAGE_DIR ?? ".data/storage"),
      e.AUTH_SECRET ?? "dev-only-local-storage-secret",
    );
  } else {
    throw new Error("R2 is not configured (R2_* variables) and local storage is disabled in production");
  }
  return instance;
}

export function getLocalStorage(): LocalStorage | null {
  const s = getStorage();
  return s instanceof LocalStorage ? s : null;
}
