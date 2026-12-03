import { expect, test } from "@playwright/test";
import sharp from "sharp";

// Runs against the seeded catalogue: T-shirt CHF 49.99, second side CHF 12.00.

test.beforeEach(async ({ page }) => {
  await page.goto("/studio");
  await expect(page.locator("canvas[data-side=FRONT]")).toBeAttached();
});

test("adds and edits a text layer", async ({ page }) => {
  await page.getByRole("button", { name: "Add text" }).click();
  const layers = page
    .getByRole("region", { name: "Layers" })
    .or(page.locator("section[aria-labelledby=layers-heading]"));
  await expect(layers.getByRole("button", { name: /Your text/ })).toBeVisible();

  const textInput = page.getByLabel("Text", { exact: true });
  await textInput.fill("Zürich 8005");
  await expect(layers.getByRole("button", { name: /Zürich 8005/ })).toBeVisible();

  await page.getByLabel("Font").selectOption({ label: "Bebas Neue" });
  await expect(page.getByLabel("Font")).toHaveValue("bebas-neue");
  await expect(page.getByRole("button", { name: "Auto (best contrast)" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("long text shrinks to stay inside the print area", async ({ page }) => {
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByLabel("Text", { exact: true }).fill("Wear your story, every single day");
  // The 30 cm wide area: text is kept to 90 % of it (27 cm).
  await expect(page.getByLabel("Width (cm)")).toHaveValue("27");
  await page.getByLabel("Font").selectOption({ label: "Permanent Marker" });
  // A wider font is shrunk again (the field updates once the font is applied).
  await expect(async () => {
    expect(Number(await page.getByLabel("Width (cm)").inputValue())).toBeLessThanOrEqual(27);
  }).toPass();
});

test("printing on both sides adds the second-side surcharge", async ({ page }) => {
  const price = page.locator("section[aria-labelledby=price-heading]");
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(price).toContainText("CHF 49.99");
  await expect(price).not.toContainText("Second print side");

  await page.getByRole("tab", { name: /Back/ }).click();
  await expect(page.locator("canvas[data-side=BACK]")).toBeVisible();
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(price).toContainText("Second print side");
  await expect(price).toContainText("CHF 61.99");
});

test("uploaded images show their DPI and ask for consent when blurry", async ({ page }) => {
  const png = await sharp({ create: { width: 600, height: 600, channels: 4, background: "#d06a34" } })
    .png()
    .toBuffer();
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });

  const layers = page.locator("section[aria-labelledby=layers-heading]");
  await expect(layers.getByRole("button", { name: "logo.png" })).toBeVisible();
  // Placed as large as it stays sharp: ≥ 250 DPI.
  await expect(layers.getByText(/\d+ DPI/)).toHaveText(/^(2[5-9]\d|[3-9]\d\d) DPI$/);

  await expect(layers.getByText("Uploading…")).toBeHidden();
  await page.getByLabel("Width (cm)").fill("25");
  await expect(layers.getByText("60 DPI")).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Too low for a sharp print");
  await expect(page.getByLabel("I accept a blurry print for low-resolution images.")).toBeVisible();
});

test("rejects files that are not images", async ({ page }) => {
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("PNG, JPG, WEBP or SVG");
});

test("layers can be reordered and removed with the keyboard", async ({ page }) => {
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByLabel("Text", { exact: true }).fill("First");
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByLabel("Text", { exact: true }).fill("Second");

  const layers = page.locator("section[aria-labelledby=layers-heading] li");
  await expect(layers).toHaveCount(2);
  await expect(layers.first()).toContainText("Second"); // newest on top
  await layers.first().getByRole("button", { name: "Move down" }).click();
  await expect(layers.first()).toContainText("First");

  // Select a layer, focus the editor and press Delete.
  await layers.first().getByRole("button", { name: /First/ }).click();
  await page
    .getByRole("tabpanel", { name: /Front print area/ })
    .getByRole("application")
    .focus();
  await page.keyboard.press("Delete");
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText("Second");
});

test("changing the shirt colour keeps auto-coloured text readable", async ({ page }) => {
  await page.getByRole("button", { name: "Add text" }).click();
  const colours = page.getByRole("group", { name: /Shirt colour/ });
  await colours.getByText("White").click({ force: true });
  await expect(colours).toHaveAccessibleName(/White/);
  await page.getByRole("button", { name: "Black", exact: true }).first().click();
  // Choosing black text on a black shirt warns about contrast.
  await colours.getByText("Black").click({ force: true });
  await expect(page.getByText("This colour is hard to read on the shirt.")).toBeVisible();
});

test("adds a design to the cart after the upload finishes, asking for consent when blurry", async ({
  page,
}) => {
  const png = await sharp({ create: { width: 600, height: 600, channels: 4, background: "#1f3d2b" } })
    .png()
    .toBuffer();
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "badge.png", mimeType: "image/png", buffer: png });
  const layers = page.locator("section[aria-labelledby=layers-heading]");
  await expect(layers.getByText(/\d+ DPI/)).toBeVisible(); // upload verified by the server
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByRole("group", { name: "Size" }).getByText("L", { exact: true }).click();

  const note = page.locator("#studio-save-note");
  await page.getByLabel("Width (cm)").fill("20"); // the text layer is selected: widen it
  await layers.getByRole("button", { name: "badge.png" }).click();
  await page.getByLabel("Width (cm)").fill("25"); // now the image is blurry
  // Saving is blocked (aria-disabled) and the note under the button says why.
  await expect(page.getByRole("button", { name: "Add to cart" })).toHaveAttribute("aria-disabled", "true");
  await expect(note).toHaveText("Please accept the blurry print first, or make the image smaller.");

  await page.getByLabel("I accept a blurry print for low-resolution images.").check();
  await page.getByRole("button", { name: "Add to cart" }).click();

  // The saved design lands in the cart, priced by the server.
  await expect(page).toHaveURL("/cart");
  const line = page
    .getByRole("list", { name: "Items in your cart" })
    .getByRole("listitem")
    .filter({ hasText: "Your design" });
  await expect(line).toContainText("T-Shirt · Black · L");
  await expect(line).toContainText("Low-resolution image accepted");
  await expect(line).toContainText("CHF 49.99");
  // The cart picture is the 3D shirt seen from the front, not just the flat print area.
  const src = await line.locator("img").first().getAttribute("src");
  const picture = await sharp(await (await page.request.get(src!)).body()).metadata();
  expect([picture.format, picture.width, picture.height]).toEqual(["png", 600, 600]);
});

test("an image that fails to decode is refused in the browser", async ({ page }) => {
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really a png") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("couldn't read that image");
});

test.describe("upload API checks the real file", () => {
  async function upload(
    request: import("@playwright/test").APIRequestContext,
    contentType: string,
    body: Buffer,
  ) {
    const created = await request.post("/api/uploads", {
      data: { filename: "x", contentType, size: body.length },
    });
    expect(created.status()).toBe(201);
    const { uploadId, url, headers } = await created.json();
    expect((await request.put(url, { headers, data: body })).ok()).toBe(true);
    return request.post(`/api/uploads/${uploadId}/complete`);
  }

  test("accepts a real PNG and reports its size", async ({ request }) => {
    const png = await sharp({ create: { width: 321, height: 123, channels: 3, background: "#fff" } })
      .png()
      .toBuffer();
    const res = await upload(request, "image/png", png);
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ widthPx: 321, heightPx: 123, type: "image/png" });
  });

  test("rejects a file whose bytes don't match its type", async ({ request }) => {
    const res = await upload(request, "image/png", Buffer.from("<html>nope</html>"));
    expect(res.status()).toBe(422);
    expect((await res.json()).error.code).toBe("WRONG_TYPE");
  });

  test("rejects an SVG with a script", async ({ request }) => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>',
    );
    const res = await upload(request, "image/svg+xml", svg);
    expect((await res.json()).error.code).toBe("UNSAFE_SVG");
  });

  test("refuses unsupported types and uploads with a forged link", async ({ request }) => {
    const gif = await request.post("/api/uploads", {
      data: { filename: "a.gif", contentType: "image/gif", size: 10 },
    });
    expect(gif.status()).toBe(400);
    const forged = await request.put(
      "/api/storage/local/uploads/2026/12/evil.png?expires=9999999999&signature=00",
      {
        data: Buffer.from("x"),
      },
    );
    expect(forged.status()).toBe(403);
  });
});

test.describe("3D preview", () => {
  /** The colour of the 3D canvas at a point (fractions of its width and height). */
  async function pixel(page: import("@playwright/test").Page, fx: number, fy: number) {
    return page
      .getByTestId("studio-3d")
      .locator("canvas")
      .evaluate(
        (c: HTMLCanvasElement, [x, y]) => {
          const copy = document.createElement("canvas");
          copy.width = c.width;
          copy.height = c.height;
          const ctx = copy.getContext("2d")!;
          ctx.drawImage(c, 0, 0);
          const [r, g, b] = ctx.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data;
          return { r, g, b };
        },
        [fx, fy],
      );
  }

  test("shows the shirt in 3D, in the chosen colour, from every side", async ({ page }, info) => {
    if (info.project.name === "mobile") {
      // On a phone the preview is below the editor: three.js isn't loaded until it's near.
      await expect(page.getByTestId("studio-3d")).toHaveCount(0);
    }
    // The 3D preview loads when it comes near the screen (below the editor on phones).
    await page.locator("#preview-heading").scrollIntoViewIfNeeded();
    const preview = page.getByTestId("studio-3d");
    await expect(preview).toHaveAccessibleName(/3D preview of your T-shirt/);
    await expect(preview.locator("canvas")).toBeVisible();
    const spin = page.getByRole("button", { name: "Spin" });
    const views = page.getByRole("group", { name: "Show the shirt from" });
    await views.getByRole("button", { name: "Front" }).click();
    await expect(spin).toHaveAttribute("aria-pressed", "false"); // choosing a view stops the spin

    await page
      .getByRole("group", { name: /Shirt colour/ })
      .getByText("Red")
      .click({ force: true });
    await expect
      .poll(async () => {
        const { r, g, b } = await pixel(page, 0.5, 0.7);
        return r > g + 60 && r > b + 60;
      })
      .toBe(true);

    for (const v of ["Right", "Back", "Left"]) await views.getByRole("button", { name: v }).click();
    await spin.click();
    await expect(spin).toHaveAttribute("aria-pressed", "true");
    // The 2D mock-up is not shown alongside.
    await expect(page.getByRole("img", { name: "Front of the shirt" })).toHaveCount(0);
  });

  test("falls back to the 2D mock-up without WebGL", async ({ page }) => {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      // @ts-expect-error: narrowing the overloads is not needed for a test stub
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        return type.startsWith("webgl") || type === "experimental-webgl"
          ? null
          : get.call(this, type, ...rest);
      };
    });
    await page.goto("/studio");
    await expect(page.getByRole("img", { name: "Front of the shirt" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Back of the shirt" })).toBeVisible();
    await expect(page.getByTestId("studio-3d")).toHaveCount(0);
  });
});

test("on phones, a live thumbnail shows the design while the controls are in view", async ({
  page,
}, info) => {
  const mini = page.getByTestId("studio-mini-preview");
  await page.getByRole("button", { name: "Add text" }).click();
  const text = page.getByLabel("Text", { exact: true });
  await text.scrollIntoViewIfNeeded();
  if (info.project.name !== "mobile") {
    // Desktop: the tools sit beside the editor, so no thumbnail.
    await expect(mini).toBeHidden();
    return;
  }
  await expect(mini).toBeVisible();
  await expect(mini).toHaveAccessibleName(/Back to the editor \(Front\)/);
  // It draws the design (not just the shirt colour).
  await text.fill("WWWWWW");
  await expect
    .poll(() =>
      mini.locator("canvas").evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let ink = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink++;
        return ink > 50;
      }),
    )
    .toBe(true);
  // Tapping it goes back to the editor, and it disappears.
  await mini.click();
  await expect(page.locator("canvas[data-side=FRONT]").first()).toBeInViewport();
  await expect(mini).toBeHidden();
});
