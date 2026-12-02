import { expect, test } from "@playwright/test";

// Search engines: robots.txt, the sitemap, canonicals and structured data.

test("robots.txt keeps private pages out and points at the sitemap", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /admin");
  expect(robots).toContain("Disallow: /cart");
  expect(robots).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);
});

test("the sitemap lists product pages and drops hidden ones", async ({ request }) => {
  const res = await request.get("/sitemap.xml");
  expect(res.headers()["content-type"]).toContain("xml");
  const xml = await res.text();
  for (const path of ["/shop", "/p/t-shirt/lion-heart", "/themes/animal", "/impressum"]) {
    expect(xml).toMatch(new RegExp(`<loc>[^<]*${path}</loc>`));
  }
  expect(xml).not.toMatch(/<loc>[^<]*\/admin/);
  expect(xml).not.toMatch(/<loc>[^<]*\/cart/);
});

test("a product page carries Product and breadcrumb data and a canonical", async ({ page }) => {
  await page.goto("/p/t-shirt/lion-heart?colour=BLACK");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/p\/t-shirt\/lion-heart$/);
  const blocks = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((s) =>
    JSON.parse(s),
  );
  const product = blocks.find((b) => b["@type"] === "Product");
  expect(product).toMatchObject({
    name: "Lion Heart T-Shirt",
    offers: { price: "49.99", priceCurrency: "CHF" },
  });
  const crumbs = blocks.find((b) => b["@type"] === "BreadcrumbList");
  expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual([
    "Home",
    "Shop",
    "T-Shirt",
    "Lion Heart",
  ]);
});

test("listing pages: page 2 is its own canonical, sort and filters fold into it", async ({ page }) => {
  await page.goto("/shop?sort=name&page=2");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/shop\?page=2$/);
  await page.goto("/shop?sort=price-asc");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/shop$/);
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/?$/);
  const home = (await page.locator('script[type="application/ld+json"]').allTextContents()).join();
  expect(home).toContain('"ClothingStore"');
});

test("cart and order pages are not indexed; unknown products say noindex", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  await page.goto("/p/t-shirt/no-such-design");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn't find that");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
});
