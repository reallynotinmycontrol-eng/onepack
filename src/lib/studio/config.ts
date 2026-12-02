import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CATALOGUE_TAG } from "@/lib/catalogue";
import { visibleDesign, visibleListing } from "@/lib/catalogue/queries";
import { db } from "@/lib/db";
import { priceRange } from "@/lib/pricing";
import { getSetting } from "@/lib/settings-db";
import type { PrintArea, Side } from "./geometry";

export interface StudioConfig {
  garment: { code: string; name: string; modelUrl: string | null };
  areas: Record<Side, PrintArea>;
  colours: { code: string; name: string; hex: string }[];
  sizes: string[];
  price: { fromRappen: number; varies: boolean };
  secondSideSurchargeRappen: number;
  readyDesigns: { id: string; title: string; previewUrl: string }[];
}

/**
 * Everything the studio needs, for the first studio-enabled garment (v1: the T-shirt).
 * Garment-agnostic: enabling another garment with print areas makes it work here.
 */
export async function getStudioConfig(): Promise<StudioConfig | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOGUE_TAG);

  const garment = await db.garment.findFirst({
    where: { studioEnabled: true, active: true },
    orderBy: { sortOrder: "asc" },
    select: {
      code: true,
      name: true,
      modelUrl: true,
      basePriceRappen: true,
      printAreas: { select: { side: true, widthMm: true, heightMm: true } },
      variants: {
        where: { active: true, colour: { active: true } },
        select: {
          priceDeltaRappen: true,
          colour: { select: { code: true, name: true, hex: true, sortOrder: true } },
          size: { select: { code: true, sortOrder: true, active: true } },
        },
      },
    },
  });
  if (!garment) return null;
  const front = garment.printAreas.find((a) => a.side === "FRONT");
  const back = garment.printAreas.find((a) => a.side === "BACK") ?? front;
  if (!front || !back) return null;

  const [surcharge, designs] = await Promise.all([
    getSetting("pricing.secondSideSurchargeRappen"),
    db.design.findMany({
      where: { ...visibleDesign, previewUrl: { not: null }, listings: { some: visibleListing } },
      orderBy: { title: "asc" },
      take: 60,
      select: { id: true, title: true, previewUrl: true },
    }),
  ]);

  const colours = [...new Map(garment.variants.map((v) => [v.colour.code, v.colour])).values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ code, name, hex }) => ({ code, name, hex }));

  const sizes = [
    ...new Map(garment.variants.filter((v) => v.size.active).map((v) => [v.size.code, v.size])).values(),
  ]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((s) => s.code);

  return {
    garment: { code: garment.code, name: garment.name, modelUrl: garment.modelUrl },
    sizes,
    areas: {
      FRONT: { widthMm: front.widthMm, heightMm: front.heightMm },
      BACK: { widthMm: back.widthMm, heightMm: back.heightMm },
    },
    colours,
    price: priceRange(
      garment.basePriceRappen,
      garment.variants.map((v) => v.priceDeltaRappen),
    ),
    secondSideSurchargeRappen: surcharge,
    readyDesigns: designs.map((d) => ({ id: d.id, title: d.title, previewUrl: d.previewUrl! })),
  };
}
