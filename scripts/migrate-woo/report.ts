import type { ImageRunResult, LoadResult } from "./load";
import type { TransformReport } from "./transform";

/** Markdown report for the console and report.md. */
export function formatReport(r: TransformReport, load?: LoadResult, images?: ImageRunResult): string {
  const lines: string[] = [];
  const h = (t: string) => lines.push("", `## ${t}`, "");
  const list = <T>(items: T[], fmt: (i: T) => string, max = 50) => {
    if (items.length === 0) return lines.push("_None._");
    for (const i of items.slice(0, max)) lines.push(`- ${fmt(i)}`);
    if (items.length > max) lines.push(`- … and ${items.length - max} more (see report.json)`);
  };

  lines.push("# WooCommerce migration report");
  h("Summary");
  lines.push(
    "| | |",
    "|---|---|",
    `| Products in | ${r.productsIn} (${r.productsPublished} published) |`,
    `| Designs out | ${r.designsOut} |`,
    `| Listings out | ${r.listingsOut} (${Object.entries(r.listingsByGarment)
      .map(([g, n]) => `${g} ${n}`)
      .join(", ")}) |`,
    `| Themes | ${r.themes.join(", ") || "none"} |`,
    `| Images planned | ${r.imagesPlanned} |`,
    `| Redirects | ${Object.values(r.redirectsBySource).reduce((a, b) => a + b, 0)} (${Object.entries(
      r.redirectsBySource,
    )
      .map(([s, n]) => `${s} ${n}`)
      .join(", ")}) |`,
    `| **Unmapped URLs** | **${r.unmappedUrls.length}** (target 0) |`,
    `| **Unparsed titles** | **${r.unparsedTitles.length}** |`,
    `| Hidden for licensing | ${r.hiddenForLicensing.length} |`,
  );
  if (images)
    lines.push(
      `| Images copied this run | ${images.copied} (${images.failed.length} failed, ${images.remaining} remaining) |`,
    );

  h("Unmapped URLs (fix in mapping.json)");
  list(r.unmappedUrls, (u) => `\`${u.path}\` (${u.kind}): ${u.reason}`);
  h("Unparsed titles (add to mapping.json → products)");
  list(r.unparsedTitles, (u) => `${u.id}: “${u.title}”`);
  h("Hidden for licensing (confirm with OnePac; allow-list in mapping.json)");
  list(r.hiddenForLicensing, (d) => `${d.design} — matched ${d.reason}`);
  h("Duplicates (same design and garment; lowest id kept, all redirected)");
  list(
    r.duplicates,
    (d) => `${d.design} / ${d.garment}: kept ${d.keptWooId}, duplicates ${d.duplicateWooIds.join(", ")}`,
  );
  h("Designs without a theme");
  list(r.designsWithoutTheme, (d) => d);
  h("Designs in more than one theme (most common used)");
  list(r.themeConflicts, (c) => `${c.design}: ${c.themes.join(", ")}`);
  h("Slug collisions (suffix added)");
  list(r.slugCollisions, (c) => `${c.slug}: ${c.designs.join(" / ")}`);
  h("Photos used by more than one product (probably a wrong photo in WooCommerce)");
  list(r.sharedImages, (i) => `${i.sourceUrl.split("/").pop()}: ${i.listings.join(", ")}`);
  h("Attribute values not mapped (add colourAliases / sizeAliases)");
  lines.push(
    `Colours: ${r.unknownColours.join(", ") || "none"}`,
    "",
    `Sizes: ${r.unknownSizes.join(", ") || "none"}`,
  );
  h("Prices seen in WooCommerce (CHF, for the pricing question)");
  list(
    Object.entries(r.observedPricesChf),
    ([g, p]) =>
      `${g}: ${p.min.toFixed(2)}–${p.max.toFixed(2)} over ${p.products} products` +
      (p.oursChf === undefined
        ? ""
        : p.oursChf >= p.min && p.oursChf <= p.max
          ? ` (ours: ${p.oursChf.toFixed(2)})`
          : ` (**ours: ${p.oursChf.toFixed(2)}, differs**: set it in Admin ▸ Garments & prices)`),
  );
  h("Not published in WooCommerce (not imported)");
  list(r.productsNotPublished, (p) => `${p.id}: “${p.title}” (${p.status})`);

  if (load) {
    h("Database");
    lines.push(
      `- Themes: ${load.themes.created} created, ${load.themes.updated} updated`,
      `- Designs: ${load.designs.created} created, ${load.designs.updated} updated${load.designs.newNumbers.length ? ` (new numbers ${load.designs.newNumbers[0]}–${load.designs.newNumbers.at(-1)})` : ""}`,
      `- Listings: ${load.listings.created} created, ${load.listings.updated} updated`,
      `- Images: ${load.images.created} created, ${load.images.updated} updated`,
      `- Redirects: ${load.redirects.created} created, ${load.redirects.updated} updated, ${load.redirects.unchanged} unchanged, ${load.redirects.keptManual.length} manual kept`,
    );
    h("Listings no longer in WooCommerce (kept; review in admin)");
    list(load.staleListings, (s) => `${s.designSlug} / ${s.garment} (Woo ${s.legacyWooId})`);
  }
  if (images?.failed.length) {
    h("Image failures (re-run `images` to retry)");
    list(images.failed, (f) => `${f.sourceUrl}: ${f.error}`);
  }
  return `${lines.join("\n")}\n`;
}
