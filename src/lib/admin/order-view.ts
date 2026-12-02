import { catalogueImage } from "@/lib/catalogue/image";
import type { OrderDetail } from "./orders";

export interface ItemView {
  id: string;
  title: string;
  custom: boolean;
  sku: string;
  garmentName: string;
  colourName: string;
  sizeCode: string;
  quantity: number;
  lineTotalRappen: number;
  lowDpi: boolean;
  minDpi: number | null;
  images: { side: "FRONT" | "BACK" | null; src: string }[];
  printFiles: {
    sideId: string;
    side: "FRONT" | "BACK";
    status: string;
    url: string | null;
    error: string | null;
  }[];
  artworkUrl: string | null;
}

/** What staff see for one order line, on the order page and the job sheet. */
export function itemView(item: OrderDetail["items"][number], orderNumber: string): ItemView {
  const c = item.customisation;
  const listingImage = item.listing?.images[0]
    ? catalogueImage({ r2Key: item.listing.images[0].r2Key }, "")
    : null;
  const designImage = item.design?.previewUrl ? catalogueImage({ url: item.design.previewUrl }, "") : null;
  const images = c
    ? c.sides.filter((s) => s.previewUrl).map((s) => ({ side: s.side, src: s.previewUrl! }))
    : [listingImage ?? designImage]
        .filter((i) => i !== null)
        .map((i) => ({ side: null, src: i.thumbSrc ?? i.src }));
  return {
    id: item.id,
    title: item.designTitle ?? "",
    custom: !!item.customisationId,
    sku: item.sku,
    garmentName: item.garmentName,
    colourName: item.colourName,
    sizeCode: item.sizeCode,
    quantity: item.quantity,
    lineTotalRappen: item.lineTotalRappen,
    lowDpi: item.lowDpi,
    minDpi: c?.minDpi ?? null,
    images,
    printFiles: (c?.sides ?? []).map((s) => ({
      sideId: s.id,
      side: s.side,
      status: s.printFileStatus,
      // Downloaded through the admin (staff only), never straight from storage.
      url: s.printFileStatus === "DONE" && s.printFileUrl ? printFileHref(s.id, orderNumber, s.side) : null,
      error: s.printFileError,
    })),
    artworkUrl: c ? null : (item.design?.artworkUrl ?? null),
  };
}

const zurich = new Intl.DateTimeFormat("en-CH", {
  timeZone: "Europe/Zurich",
  dateStyle: "medium",
  timeStyle: "short",
});
export const formatDateTime = (d: Date) => zurich.format(d);

export const countryName = (code: string | null) =>
  code ? (new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code) : "";

export function printFileHref(sideId: string, orderNumber: string, side: string): string {
  return `/api/admin/print-files/${sideId}?name=${encodeURIComponent(`${orderNumber}-${side.toLowerCase()}`)}`;
}
