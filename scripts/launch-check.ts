/**
 * Launch readiness report (docs/launch.md):
 *   pnpm launch:check                       # production target, database + config checks
 *   pnpm launch:check --target staging      # what staging should look like (Stripe test key)
 *   pnpm launch:check --online              # also asks Stripe, Resend and the live site
 * On the server: docker compose run --rm migrate tsx scripts/launch-check.ts --online
 * Exits 1 when anything blocks the launch. Prints variable names, never values.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  checkContent,
  checkDatabase,
  checkEnv,
  checkOnline,
  summarise,
  type Finding,
  type Target,
} from "../src/lib/launch/checks";

const args = process.argv.slice(2);
const target: Target = args[args.indexOf("--target") + 1] === "staging" ? "staging" : "production";
const online = args.includes("--online");
const ICON = { ok: "✓", warn: "!", block: "✗" } as const;

async function main() {
  const findings: Finding[] = [...checkEnv(process.env, target), ...checkContent()];
  if (process.env.DATABASE_URL) {
    const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
    try {
      findings.push(...(await checkDatabase(db)));
    } catch (err) {
      findings.push({
        level: "block",
        area: "Database",
        message: `Can't read the database: ${(err as Error).message}`,
      });
    } finally {
      await db.$disconnect();
    }
  }
  if (online) findings.push(...(await checkOnline(process.env)));

  console.log(`Launch check for ${target}${online ? " (online)" : ""}`);
  let area = "";
  for (const f of findings) {
    if (f.area !== area) console.log(`\n${(area = f.area)}`);
    console.log(`  ${ICON[f.level]} ${f.message}`);
  }
  const { blockers, warnings } = summarise(findings);
  console.log(`\n${blockers} blocking, ${warnings} to check by hand.`);
  process.exit(blockers ? 1 : 0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(2);
});
