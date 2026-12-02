/**
 * Print-file job against a real database (TEST_DATABASE_URL, migrated + seeded) and real resvg.
 */
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { enqueuePrintFiles } from "@/lib/jobs/enqueue";
import { getBoss, QUEUES, stopBoss } from "@/lib/jobs/queue";
import { handlePrintJob, type PrintDeps } from "../job";

const url = process.env.TEST_DATABASE_URL;

class MemoryStorage {
  files = new Map<string, Uint8Array>();
  async get(key: string) {
    const f = this.files.get(key);
    if (!f) throw new Error(`No object ${key}`);
    return f;
  }
  async put(key: string, body: Uint8Array) {
    this.files.set(key, body);
  }
}

describe.skipIf(!url)("print-file job (database + resvg)", () => {
  let db: PrismaClient;
  const storage = new MemoryStorage();
  const deps: PrintDeps = {
    storage,
    webpToPng: async (webp) => new Uint8Array(await sharp(webp).png().toBuffer()),
  };
  const id = () => randomBytes(6).toString("hex");

  async function customisation(objects: Record<string, unknown>[], uploadIds: string[] = []) {
    const tee = await db.garment.findUniqueOrThrow({ where: { code: "TSHIRT" } });
    const colour = await db.colour.findFirstOrThrow({ where: { code: "BLACK" } });
    return db.customisation.create({
      data: {
        id: `ctest${id()}`,
        garmentId: tee.id,
        colourId: colour.id,
        uploads: { connect: uploadIds.map((u) => ({ id: u })) },
        sides: { create: [{ side: "FRONT", fabricJson: { version: "7", objects } as object, layers: [] }] },
      },
      include: { sides: true },
    });
  }

  beforeAll(async () => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });

  afterAll(async () => {
    await stopBoss();
    await db?.$disconnect();
  });

  it("renders a 3543 × 4724 transparent PNG with the image, a WebP design and text where the editor had them", async () => {
    // A 100 × 100 orange upload, placed at 200,100 and doubled to 200 × 200 editor px (10 × 10 cm).
    const uploadKey = `uploads/test/${id()}.png`;
    storage.files.set(
      uploadKey,
      new Uint8Array(
        await sharp({ create: { width: 100, height: 100, channels: 4, background: "#ff8800" } })
          .png()
          .toBuffer(),
      ),
    );
    const upload = await db.upload.create({
      data: {
        r2Key: uploadKey,
        originalName: "logo.png",
        mimeType: "image/png",
        widthPx: 100,
        heightPx: 100,
        status: "READY",
      },
    });
    // A catalogue design whose preview is a WebP on our storage.
    const designKey = `designs/test/${id()}.webp`;
    storage.files.set(
      designKey,
      new Uint8Array(
        await sharp({ create: { width: 50, height: 50, channels: 4, background: "#0000ff" } })
          .webp()
          .toBuffer(),
      ),
    );
    const design = await db.design.create({
      data: {
        number: 90000 + Math.floor(Math.random() * 9999),
        slug: `print-test-${id()}`,
        title: "Print test",
        previewUrl: `/api/storage/local/${designKey}`,
      },
    });
    const c = await customisation(
      [
        {
          type: "Image",
          kind: "image",
          layerId: "img",
          uploadId: upload.id,
          left: 200,
          top: 100,
          width: 100,
          height: 100,
          scaleX: 2,
          scaleY: 2,
          originX: "left",
          originY: "top",
        },
        {
          type: "Image",
          kind: "design",
          layerId: "des",
          designId: design.id,
          left: 450,
          top: 650,
          width: 50,
          height: 50,
          originX: "center",
          originY: "center",
        },
        {
          type: "IText",
          kind: "text",
          layerId: "txt",
          text: "ONE PAC",
          fontId: "archivo-black",
          fontSize: 60,
          width: 300,
          fill: "#ffffff",
          left: 300,
          top: 400,
          originX: "center",
          originY: "top",
          textAlign: "center",
        },
      ],
      [upload.id],
    );
    const side = c.sides[0];

    expect(await handlePrintJob(db, deps, { sideId: side.id })).toBe("rendered");
    const after = await db.customisationSide.findUniqueOrThrow({ where: { id: side.id } });
    expect(after).toMatchObject({ printFileStatus: "DONE", printFileError: null });
    expect(after.printFileUrl).toMatch(new RegExp(`^print-files/${c.id}/front-[0-9a-f]{12}\\.png$`));

    const png = Buffer.from(storage.files.get(after.printFileUrl!)!);
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([3543, 4724, 4]);
    const px = (editorX: number, editorY: number) => {
      const x = Math.round((editorX * 3543) / 600);
      const y = Math.round((editorY * 4724) / 800);
      return [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
    };
    expect(px(10, 10)[3]).toBe(0); // transparent outside the artwork
    expect(px(300, 200)).toEqual([255, 136, 0, 255]); // inside the upload (200–400, 100–300)
    expect(px(450, 650).slice(0, 3)).toEqual([0, 0, 255]); // the design
    expect(px(399, 200)[3]).toBe(255);
    expect(px(402, 200)[3]).toBe(0); // the upload ends at 400 editor px
    // Text: white ink somewhere in its band (top 400, about 68 px tall).
    let inked = 0;
    for (let x = 100; x < 500; x += 2) if (px(x, 430)[3] > 200 && px(x, 430)[0] === 255) inked++;
    expect(inked).toBeGreaterThan(20);

    // Running again changes nothing.
    expect(await handlePrintJob(db, deps, { sideId: side.id })).toBe("skipped");
  });

  it("marks the side as failed, with the reason, when an image is missing", async () => {
    const c = await customisation([
      { type: "Image", kind: "image", layerId: "img", uploadId: "nope", width: 10, height: 10 },
    ]);
    await expect(handlePrintJob(db, deps, { sideId: c.sides[0].id })).rejects.toThrow(/missing/);
    expect(await db.customisationSide.findUniqueOrThrow({ where: { id: c.sides[0].id } })).toMatchObject({
      printFileStatus: "FAILED",
      printFileError: "An uploaded image of this design is missing",
    });
  });

  it("queues each printed side of a paid order once, inside the order's transaction", async () => {
    const c = await customisation([
      {
        type: "IText",
        kind: "text",
        layerId: "t",
        text: "Hi",
        fontId: "bebas-neue",
        fontSize: 40,
        width: 40,
      },
    ]);
    const variant = await db.garmentVariant.findFirstOrThrow({ where: { garment: { code: "TSHIRT" } } });
    const order = await db.order.create({
      data: {
        number: `OP-2099-${id()}`,
        viewToken: randomBytes(24).toString("hex"),
        email: "print@example.com",
        name: "Print Test",
        fulfilment: "PICKUP",
        subtotalRappen: 4999,
        shippingRappen: 0,
        vatRappen: 0,
        totalRappen: 4999,
        vatRateBasisPoints: 810,
        vatRegistered: false,
        shippingRateName: "Pickup",
        paidAt: new Date(),
        items: {
          create: {
            sku: "OP-TSHIRT-CUSTOM-BLACK-L",
            garmentName: "T-Shirt",
            colourName: "Black",
            sizeCode: "L",
            quantity: 1,
            unitPriceRappen: 4999,
            lineTotalRappen: 4999,
            variantId: variant.id,
            customisationId: c.id,
          },
        },
      },
    });
    const boss = await getBoss(url);
    const queued = await db.$transaction((tx) => enqueuePrintFiles(boss, order.id, tx));
    expect(queued).toBe(1);
    expect(
      (await db.customisationSide.findUniqueOrThrow({ where: { id: c.sides[0].id } })).printFileStatus,
    ).toBe("QUEUED");
    const jobs = await boss.fetch(QUEUES.print, { batchSize: 50 });
    const mine = jobs.filter((j) => (j.data as { sideId: string }).sideId === c.sides[0].id);
    expect(mine).toHaveLength(1);
    for (const j of jobs) await boss.complete(QUEUES.print, j.id);
  });
});
