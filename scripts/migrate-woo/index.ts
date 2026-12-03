/**
 * WooCommerce → OnePac migration CLI. See scripts/migrate-woo/README.md.
 *
 *   pnpm migrate:woo fetch                 download a snapshot (needs WOO_* keys)
 *   pnpm migrate:woo plan   [--strict]     dry run: transform + report, no writes
 *   pnpm migrate:woo apply  [--strict]     write designs, listings, images rows, redirects
 *   pnpm migrate:woo images [--local]      copy pending images to R2 (needs R2_* keys),
 *                                          or with --local into local dev storage
 *   pnpm migrate:woo orders-csv            archive past orders as CSV
 *
 * Options: --snapshot <dir> (default: newest in data/woo-snapshot), --mapping <file>, --no-orders
 */
import "dotenv/config";
import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { createDb } from "./db";
import { fetchSnapshot, loadSnapshot, saveSnapshot } from "./fetch";
import { LOCAL_ROUTE } from "../../src/lib/storage/constants";
import { LocalFolderStore, R2Store, type ObjectStore } from "./images";
import {
  applyPlan,
  copyPendingImages,
  loadCatalogueRefs,
  type ImageRunResult,
  type LoadResult,
} from "./load";
import { DEFAULT_MAPPING_PATH, loadMapping } from "./mapping";
import { ordersToCsv } from "./orders-csv";
import { formatReport } from "./report";
import { transform } from "./transform";

const SNAPSHOT_ROOT = path.resolve("data/woo-snapshot");
const log = (m: string) => console.log(m);

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    snapshot: { type: "string" },
    mapping: { type: "string", default: DEFAULT_MAPPING_PATH },
    strict: { type: "boolean", default: false },
    local: { type: "boolean", default: false },
    "no-orders": { type: "boolean", default: false },
  },
});
const command = positionals[0];

function requireEnv(...names: string[]): string[] {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) {
    console.error(`Missing environment variables: ${missing.join(", ")} (see .env.example)`);
    process.exit(2);
  }
  return names.map((n) => process.env[n]!);
}

async function snapshotDir(): Promise<string> {
  if (values.snapshot) return path.resolve(values.snapshot);
  const dirs = (await readdir(SNAPSHOT_ROOT).catch(() => [])).sort();
  if (!dirs.length) throw new Error(`No snapshot in ${SNAPSHOT_ROOT}. Run \`pnpm migrate:woo fetch\` first.`);
  return path.join(SNAPSHOT_ROOT, dirs.at(-1)!);
}

async function main() {
  switch (command) {
    case "fetch": {
      const [baseUrl, consumerKey, consumerSecret] = requireEnv(
        "WOO_BASE_URL",
        "WOO_CONSUMER_KEY",
        "WOO_CONSUMER_SECRET",
      );
      const snapshot = await fetchSnapshot({
        baseUrl,
        consumerKey,
        consumerSecret,
        includeOrders: !values["no-orders"],
        log,
      });
      const dir = values.snapshot
        ? path.resolve(values.snapshot)
        : path.join(SNAPSHOT_ROOT, new Date().toISOString().slice(0, 10));
      await saveSnapshot(snapshot, dir);
      log(
        `Saved ${snapshot.products.length} products, ${snapshot.categories.length} categories, ` +
          `${snapshot.pages.length} pages, ${snapshot.orders.length} orders to ${path.relative(process.cwd(), dir)}`,
      );
      return;
    }

    case "plan":
    case "apply": {
      const dir = await snapshotDir();
      const db = createDb();
      try {
        const snapshot = await loadSnapshot(dir);
        const plan = transform(snapshot, loadMapping(values.mapping), await loadCatalogueRefs(db));
        let load: LoadResult | undefined;
        if (command === "apply") {
          log("Writing to the database…");
          load = await applyPlan(db, plan);
        }
        const md = formatReport(plan.report, load);
        await writeFile(path.join(dir, "plan.json"), JSON.stringify(plan, null, 2));
        await writeFile(
          path.join(dir, "report.json"),
          JSON.stringify({ report: plan.report, load }, null, 2),
        );
        await writeFile(path.join(dir, "report.md"), md);
        log(md);
        log(
          `${command === "plan" ? "Dry run: nothing written to the database. " : ""}Report: ${path.relative(process.cwd(), path.join(dir, "report.md"))}`,
        );
        if (values.strict && (plan.report.unmappedUrls.length || plan.report.unparsedTitles.length)) {
          console.error("--strict: unmapped URLs or unparsed titles remain.");
          process.exitCode = 1;
        }
      } finally {
        await db.$disconnect();
      }
      return;
    }

    case "images": {
      let store: ObjectStore;
      let publicUrl: string;
      if (values.local) {
        // Development: copy into the local storage folder the dev server serves.
        if (process.env.NODE_ENV === "production") throw new Error("--local is for development only");
        const root = process.env.LOCAL_STORAGE_DIR ?? ".data/storage";
        store = new LocalFolderStore(root);
        publicUrl = LOCAL_ROUTE;
        log(`Copying images into ${root} (local storage, development only)`);
      } else {
        const [accountId, keyId, secret, bucket, r2PublicUrl] = requireEnv(
          "R2_ACCOUNT_ID",
          "R2_ACCESS_KEY_ID",
          "R2_SECRET_ACCESS_KEY",
          "R2_BUCKET",
          "R2_PUBLIC_URL",
        );
        store = new R2Store(accountId, keyId, secret, bucket);
        publicUrl = r2PublicUrl;
      }
      const db = createDb();
      try {
        const result: ImageRunResult = await copyPendingImages(db, store, { publicUrl, log });
        log(
          `Copied ${result.copied} images, ${result.failed.length} failed, ${result.remaining} remaining; set ${result.previewsSet} design previews.`,
        );
        for (const f of result.failed.slice(0, 20)) log(`  ✗ ${f.sourceUrl}: ${f.error}`);
        if (result.failed.length) process.exitCode = 1;
      } finally {
        await db.$disconnect();
      }
      return;
    }

    case "orders-csv": {
      const dir = await snapshotDir();
      const snapshot = await loadSnapshot(dir);
      const file = path.join(dir, "orders.csv");
      await writeFile(file, ordersToCsv(snapshot.orders), { mode: 0o600 });
      log(
        `Wrote ${snapshot.orders.length} orders to ${path.relative(process.cwd(), file)} (contains personal data; keep private)`,
      );
      return;
    }

    default:
      console.error(
        "Usage: pnpm migrate:woo <fetch|plan|apply|images|orders-csv> [--snapshot dir] [--strict]",
      );
      process.exit(2);
  }
}

main().catch((err: Error) => {
  console.error(`✗ ${err.message}`);
  process.exit(1);
});
