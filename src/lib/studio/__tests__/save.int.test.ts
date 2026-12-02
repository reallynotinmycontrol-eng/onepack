/**
 * Integration test for saving studio designs. Needs a migrated + seeded database in
 * TEST_DATABASE_URL (it writes uploads and customisations); skipped without it.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { saveCustomisation } from "../save";

const url = process.env.TEST_DATABASE_URL;

class MemoryStorage {
  readonly objects = new Map<string, Uint8Array>();
  async put(key: string, body: Uint8Array) {
    this.objects.set(key, body);
  }
  publicUrl(key: string) {
    return `https://cdn.test/${key}`;
  }
}

describe.skipIf(!url)("saveCustomisation (database)", () => {
  let db: PrismaClient;
  let snapshot: string;
  const storage = new MemoryStorage();

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.customisation.deleteMany();
    await db.upload.deleteMany({ where: { id: { in: ["u-ready", "u-pending"] } } });
    await db.garment.update({ where: { code: "TSHIRT" }, data: { studioEnabled: true } });
    await db.upload.createMany({
      data: [
        {
          id: "u-ready",
          r2Key: "uploads/test/u-ready.png",
          originalName: "logo.png",
          mimeType: "image/png",
          status: "READY",
          widthPx: 3000,
          heightPx: 3000,
        },
        {
          id: "u-pending",
          r2Key: "uploads/test/u-pending.png",
          originalName: "x.png",
          mimeType: "image/png",
          status: "PENDING",
        },
      ],
    });
    const png = await sharp({ create: { width: 60, height: 80, channels: 4, background: "#0000" } })
      .png()
      .toBuffer();
    snapshot = `data:image/png;base64,${png.toString("base64")}`;
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  const text = {
    type: "IText",
    layerId: "t1",
    kind: "text",
    text: "Hi",
    fontId: "bebas-neue",
    fill: "#ffffff",
    width: 100,
    height: 40,
  };
  const image = (scale: number) => ({
    type: "Image",
    layerId: "i1",
    kind: "image",
    uploadId: "u-ready",
    width: 3000,
    height: 3000,
    scaleX: scale,
    scaleY: scale,
  });
  const input = (front: unknown[], back: unknown[] = [], lowDpiAccepted = false) => ({
    design: {
      garmentCode: "TSHIRT",
      colourCode: "BLACK",
      lowDpiAccepted,
      sides: {
        FRONT: {
          fabricJson: { version: "7.4.0", objects: front },
          layers: [{ layerId: "x", kind: "text" as const, dpi: null }],
        },
        ...(back.length
          ? {
              BACK: {
                fabricJson: { version: "7.4.0", objects: back },
                layers: [{ layerId: "y", kind: "text" as const, dpi: null }],
              },
            }
          : {}),
      },
    },
    snapshots: { FRONT: snapshot, BACK: snapshot },
  });

  it("saves a two-sided design with server-computed DPI and stored previews", async () => {
    const saved = await saveCustomisation(db, storage, input([image(0.2), text], [text]));
    expect(saved).toMatchObject({ minDpi: 254, sides: ["FRONT", "BACK"] });

    const c = await db.customisation.findUniqueOrThrow({
      where: { id: saved.id },
      include: { sides: { orderBy: { side: "asc" } }, uploads: true, colour: true },
    });
    expect(c.colour.code).toBe("BLACK");
    expect(c.lowDpiAccepted).toBe(false);
    expect(c.uploads.map((u) => u.id)).toEqual(["u-ready"]);
    expect(c.sides.map((s) => s.side)).toEqual(["FRONT", "BACK"]); // enum order
    const front = c.sides.find((s) => s.side === "FRONT")!;
    expect(front.previewUrl).toBe(`https://cdn.test/previews/${saved.id}/front.png`);
    expect(storage.objects.has(`previews/${saved.id}/front.png`)).toBe(true);
    const objects = (front.fabricJson as { objects: { src?: string }[] }).objects;
    expect(objects[0].src).toBe("https://cdn.test/uploads/test/u-ready.png");
  });

  it("requires consent for prints under 150 DPI, then flags them", async () => {
    await expect(saveCustomisation(db, storage, input([image(0.6)]))).rejects.toMatchObject({
      code: "LOW_DPI_NOT_ACCEPTED",
    });
    const saved = await saveCustomisation(db, storage, input([image(0.6)], [], true));
    expect(saved.minDpi).toBeLessThan(150);
    expect((await db.customisation.findUniqueOrThrow({ where: { id: saved.id } })).lowDpiAccepted).toBe(true);
  });

  it("refuses images that haven't finished uploading, unknown colours and empty designs", async () => {
    const pending = { ...image(0.2), uploadId: "u-pending" };
    await expect(saveCustomisation(db, storage, input([pending]))).rejects.toMatchObject({
      code: "UPLOAD_NOT_READY",
    });
    const purple = input([text]);
    purple.design.colourCode = "PURPLE";
    await expect(saveCustomisation(db, storage, purple)).rejects.toMatchObject({ code: "BAD_COLOUR" });
    await expect(saveCustomisation(db, storage, input([{ ...text, text: " " }]))).rejects.toMatchObject({
      code: "EMPTY",
    });
  });

  it("refuses a fake preview", async () => {
    const bad = input([text]);
    bad.snapshots.FRONT = `data:image/png;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`;
    await expect(saveCustomisation(db, storage, bad)).rejects.toMatchObject({ code: "BAD_SNAPSHOT" });
  });
});
