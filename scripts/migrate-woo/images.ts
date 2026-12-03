/**
 * Step 3: copy product images to R2 and make WebP sizes, once.
 * sharp runs here (and in the upload job), never per request (CLAUDE.md section 2).
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";

/** WebP widths stored per image: <r2Key>/<width>.webp */
export const IMAGE_WIDTHS = [400, 800, 1200] as const;
const MAX_SOURCE_BYTES = 30 * 1024 * 1024;

export interface ObjectStore {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
}

export interface StoredImage {
  r2Key: string;
  width: number;
  height: number;
}

/** Stable key per source URL, so re-runs find the same objects. */
export function imageKey(sourceUrl: string): string {
  return `catalogue/${createHash("sha256").update(sourceUrl).digest("hex").slice(0, 24)}`;
}

export async function copyImage(
  sourceUrl: string,
  store: ObjectStore,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredImage> {
  const key = imageKey(sourceUrl);
  const res = await fetchImpl(sourceUrl);
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${sourceUrl}`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_SOURCE_BYTES) throw new Error(`Image too large (${declared} bytes): ${sourceUrl}`);
  const input = Buffer.from(await res.arrayBuffer());

  // .rotate() applies EXIF orientation; metadata after rotation gives the displayed size.
  const base = sharp(input, { failOn: "error" }).rotate();
  const { width, height } = await base
    .clone()
    .toBuffer({ resolveWithObject: true })
    .then((r) => r.info);

  // The largest size is written last: its presence marks the image as complete.
  for (const w of IMAGE_WIDTHS) {
    const webp = await base
      .clone()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    await store.put(`${key}/${w}.webp`, webp, "image/webp");
  }
  return { r2Key: key, width, height };
}

/** Cloudflare R2 through its S3 API. */
export class R2Store implements ObjectStore {
  private readonly client: S3Client;

  constructor(
    accountId: string,
    accessKeyId: string,
    secretAccessKey: string,
    private readonly bucket: string,
  ) {
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        // Keys are content-addressed by source URL, so they never change: cache for a year.
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  }
}

/**
 * Development only: the folder the app's local storage driver serves (LOCAL_STORAGE_DIR),
 * so catalogue images show without an R2 bucket.
 */
export class LocalFolderStore implements ObjectStore {
  private readonly root: string;
  constructor(root: string) {
    this.root = path.resolve(root);
  }
  async put(key: string, body: Buffer) {
    const file = path.resolve(this.root, key);
    if (!file.startsWith(this.root + path.sep)) throw new Error(`Bad storage key: ${key}`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
}

/** In-memory store for tests and dry runs. */
export class MemoryStore implements ObjectStore {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  async put(key: string, body: Buffer, contentType: string) {
    this.objects.set(key, { body, contentType });
  }
}
