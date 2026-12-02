import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { signedInStaff, sql } from "./support";

// Old WooCommerce addresses reach their new page in one hop; unknown ones are listed for staff.

test("old shop links redirect in one hop, keeping campaign tags", async ({ request }) => {
  const tag = randomBytes(4).toString("hex");
  await sql(
    `INSERT INTO "Redirect" (id, "fromPath", "toPath", "statusCode", source, "updatedAt")
     VALUES ($1, $2, '/p/t-shirt/lion-heart', 301, 'WOO_PRODUCT', now()),
            ($3, $4, $2, 301, 'MANUAL', now())`,
    [`r1${tag}`, `/product/lion-${tag}`, `r2${tag}`, `/very-old-${tag}`],
  );
  // The proxy reloads its table in the background, so the first request may still miss it.
  await expect
    .poll(async () => {
      const r = await request.get(`/Product/Lion-${tag}/?utm_source=newsletter&add-to-cart=7`, {
        maxRedirects: 0,
      });
      return `${r.status()} ${r.headers().location}`;
    })
    .toMatch(/^301 .*\/p\/t-shirt\/lion-heart\?utm_source=newsletter$/);
  // A chain (very-old → product → new page) is still one hop.
  const chain = await request.get(`/very-old-${tag}`, { maxRedirects: 0 });
  expect(chain.status()).toBe(301);
  expect(chain.headers().location).toMatch(/\/p\/t-shirt\/lion-heart$/);
  // Old sitemaps point at the new one; trailing slashes go in one 308.
  const sitemap = await request.get("/product-sitemap.xml", { maxRedirects: 0 });
  expect(sitemap.headers().location).toMatch(/\/sitemap\.xml$/);
  const slash = await request.get("/shop/?sort=name", { maxRedirects: 0 });
  expect([slash.status(), slash.headers().location]).toEqual([
    308,
    expect.stringMatching(/\/shop\?sort=name$/),
  ]);

  // Hits are counted for the admin list.
  await expect
    .poll(
      async () =>
        (await sql(`SELECT hits FROM "Redirect" WHERE "fromPath" = $1`, [`/product/lion-${tag}`]))[0].hits,
      {
        timeout: 15_000,
      },
    )
    .toBeGreaterThan(0);
  await sql(`DELETE FROM "Redirect" WHERE id = ANY($1)`, [[`r1${tag}`, `r2${tag}`]]);
});

test("a missing page shows a 404 and appears in the admin's not-found list", async ({
  page,
  request,
}, info) => {
  const missing = `/product/never-existed-${info.project.name}-${randomBytes(4).toString("hex")}`;
  const res = await request.get(missing);
  expect(res.status()).toBe(404);
  // Scanner noise isn't recorded.
  expect((await request.get("/wp-login.php")).status()).toBe(404);

  await expect
    .poll(async () => (await sql(`SELECT hits FROM "RedirectMiss" WHERE path = $1`, [missing])).length, {
      timeout: 15_000,
    })
    .toBe(1);
  expect(await sql(`SELECT 1 FROM "RedirectMiss" WHERE path = '/wp-login.php'`, [])).toEqual([]);

  await signedInStaff(page, `owner-misses-${info.project.name}@onepac.test`, "Otto Owner", "OWNER");
  await page.goto("/admin/redirects");
  const misses = page.getByRole("region", { name: /^Not found/ });
  const row = misses.locator("li").filter({ hasText: missing });
  await row.getByLabel("Redirect to").fill("/shop");
  await row.getByRole("button", { name: `Redirect ${missing}` }).click();
  await expect(misses.getByText(missing, { exact: true })).toHaveCount(0);

  // From now on the old address goes to the shop.
  await expect
    .poll(async () => {
      const r = await request.get(missing, { maxRedirects: 0 });
      return `${r.status()} ${r.headers().location}`;
    })
    .toMatch(/^301 .*\/shop$/);
  await sql(`DELETE FROM "Redirect" WHERE "fromPath" = $1`, [missing]);
});
