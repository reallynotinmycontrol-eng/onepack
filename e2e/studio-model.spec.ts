import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { buildGlb, shirtParts } from "./fixtures/glb";
import { signedInStaff, sql } from "./support";

// Changes the T-shirt's model for everyone, so it runs once (desktop) and restores the stand-in.
test.afterEach(async ({}, info) => {
  if (info.project.name === "desktop")
    await sql(`UPDATE "Garment" SET "modelUrl" = NULL WHERE code = 'TSHIRT'`, []);
});

test("the owner uploads the T-shirt's 3D model; wrong files are refused", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "changes shared state");
  await signedInStaff(page, `owner.model.${Date.now()}@onepac.test`, "Model Owner", "OWNER");
  await page.goto("/admin/garments");
  const tee = page
    .getByRole("region", { name: /T-Shirt/ })
    .getByRole("group", { name: "3D model for the studio" });
  await expect(tee).toContainText("None yet: the studio shows a stand-in shirt.");
  const input = tee.getByLabel("Upload a 3D model for T-Shirt (.glb)");
  const status = tee.getByRole("status");

  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } })
    .png()
    .toBuffer();
  await input.setInputFiles({ name: "shirt.glb", mimeType: "model/gltf-binary", buffer: png });
  await expect(status).toHaveText("That file isn't a .glb 3D model.");

  const noBack = buildGlb(shirtParts().filter((p) => p.name !== "PrintBack"));
  await input.setInputFiles({ name: "shirt.glb", mimeType: "model/gltf-binary", buffer: noBack });
  await expect(status).toContainText("Missing: PrintBack");

  await input.setInputFiles({
    name: "shirt.glb",
    mimeType: "model/gltf-binary",
    buffer: buildGlb(shirtParts()),
  });
  await expect(status).toHaveText("Model checked and in use. Open the studio to see it.");
  await expect(tee).toContainText("In use:");

  // The studio now draws the uploaded model, in the chosen colour.
  await page.goto("/studio");
  await page.locator("#preview-heading").scrollIntoViewIfNeeded();
  const preview = page.getByTestId("studio-3d");
  await expect(preview.locator("canvas")).toBeVisible();
  await expect(page.getByText("Stand-in shirt shape")).toHaveCount(0);
  await page
    .getByRole("group", { name: "Show the shirt from" })
    .getByRole("button", { name: "Front" })
    .click();
  await page
    .getByRole("group", { name: /Shirt colour/ })
    .getByText("Red")
    .click({ force: true });
  await expect
    .poll(() =>
      preview.locator("canvas").evaluate((c: HTMLCanvasElement) => {
        const copy = document.createElement("canvas");
        copy.width = c.width;
        copy.height = c.height;
        const ctx = copy.getContext("2d")!;
        ctx.drawImage(c, 0, 0);
        // Below the print area, inside the model's body.
        const [r, g, b] = ctx.getImageData(c.width / 2, Math.round(c.height * 0.72), 1, 1).data;
        return r > g + 60 && r > b + 60;
      }),
    )
    .toBe(true);

  await page.goto("/admin/garments");
  await tee.getByRole("button", { name: "Use the stand-in shirt again" }).click();
  await expect(tee.getByRole("status")).toHaveText("The studio shows the stand-in shirt again.");
  await expect(tee).toContainText("None yet");
});
