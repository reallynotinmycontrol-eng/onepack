"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { addCustomisationToCart } from "@/lib/cart/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ColourSwatches } from "@/components/ui/colour-swatches";
import { Checkbox, Select } from "@/components/ui/field";
import { t } from "@/content/strings";
import { contrastRatio, mostReadable } from "@/lib/color";
import { cn } from "@/lib/cn";
import { formatChf } from "@/lib/money";
import { canvasSize, layerDpiRating, pxToCm, PRESETS_BY_SIDE, SIDES, type Side } from "@/lib/studio/geometry";
import type { StudioConfig } from "@/lib/studio/config";
import { Mockup } from "./mockup";
import type { CaptureSide } from "./shirt-3d";
import { MiniPreview } from "./mini-preview";
import { useInView } from "./use-in-view";
import { hasWebGL } from "./webgl";

/** Same square as the 3D preview, so nothing below it moves when the preview arrives. */
function Preview3dPlaceholder() {
  return (
    <p
      className="rounded-card bg-surface text-fg-muted flex aspect-square w-full items-center justify-center"
      role="status"
    >
      {t.studio.preview3dLoading}
    </p>
  );
}

import { errorMessage, uploadFile } from "./upload-client";
import { useFabricStudio, type LayerInfo } from "./use-fabric-studio";

// three.js is large: fetched only once the studio knows the browser can show it.
const Shirt3D = dynamic(() => import("./shirt-3d").then((m) => m.Shirt3D), {
  ssr: false,
  loading: () => <Preview3dPlaceholder />,
});

export interface StudioFont {
  id: string;
  label: string;
  /** CSS font-family from next/font (hashed name + fallback). */
  family: string;
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const TEXT_SWATCHES = [
  { name: "Black", hex: "#111111" },
  { name: "White", hex: "#ffffff" },
  { name: "Cream", hex: "#f6f1e7" },
  { name: "Dark green", hex: "#1f3d2b" },
  { name: "Red", hex: "#b3261e" },
  { name: "Yellow", hex: "#f5c518" },
];

/** Reads the pixel width of a raster file; SVGs are vectors (null). */
async function measure(file: File, url: string): Promise<number | null> {
  if (file.type === "image/svg+xml") return null;
  const img = new Image();
  img.src = url;
  await img.decode();
  return img.naturalWidth;
}

export function StudioApp({ config, fonts }: { config: StudioConfig; fonts: StudioFont[] }) {
  const [colourCode, setColourCode] = useState(config.colours[0]?.code ?? "");
  const colour = config.colours.find((c) => c.code === colourCode) ?? config.colours[0];
  const garmentHex = colour?.hex ?? "#ffffff";
  const studio = useFabricStudio({ areas: config.areas, garmentHex, fonts });
  const [uploadError, setUploadError] = useState<string | null>(null);
  /** Upload state per image layer; absent = done (or not an upload). */
  const [uploads, setUploads] = useState<Record<string, "uploading" | "failed">>({});
  const [save, setSave] = useState<{ state: "idle" | "saving" | "saved" | "error"; message?: string }>({
    state: "idle",
  });
  const [acceptBlurry, setAcceptBlurry] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const editorHelpId = useId();

  // Load the studio fonts before they are drawn on the canvas.
  useEffect(() => {
    // A rejected load (e.g. no local Arial for the metric fallback face, common on Android and
    // Linux) is harmless: the web font itself still loads. Catch it so it isn't reported as an error.
    for (const f of fonts) document.fonts.load(`72px ${f.family}`).catch(() => {});
  }, [fonts]);

  const allLayers = [...studio.layers.FRONT, ...studio.layers.BACK];
  const blurry = allLayers.filter((l) => layerDpiRating(l.dpi) === "blurry");
  const usedSides = SIDES.filter((s) => studio.layers[s].length > 0);
  const total = config.price.fromRappen + (usedSides.length > 1 ? config.secondSideSurchargeRappen : 0);

  // 3D preview when the browser has WebGL; the 2D mock-up otherwise.
  // (This component only renders in the browser: the loader turns off server rendering.)
  const [webgl] = useState(hasWebGL);
  const capture = useRef<CaptureSide | null>(null);
  // Phones: a live thumbnail of the design while the editor is scrolled away.
  const editorArea = useRef<HTMLDivElement>(null);
  const editorOnScreen = useInView(editorArea);
  // three.js is about 1 MB: load it when the preview comes near the screen (on phones it is
  // below the editor), or when a design is added to the cart, for the 3D cart pictures.
  const previewBox = useRef<HTMLDivElement>(null);
  const previewNear = useInView(previewBox, "400px", true);
  const [want3d, setWant3d] = useState(false);
  const show3d = webgl && (previewNear || want3d);

  // 2D mock-up snapshots (only without WebGL), refreshed shortly after edits.
  const [previews, setPreviews] = useState<Record<Side, string | null>>({ FRONT: null, BACK: null });
  const { snapshot, renderTick } = studio;
  useEffect(() => {
    if (webgl) return;
    const id = window.setTimeout(
      () => setPreviews({ FRONT: snapshot("FRONT", 0.4), BACK: snapshot("BACK", 0.4) }),
      150,
    );
    return () => window.clearTimeout(id);
  }, [renderTick, snapshot, webgl]);

  const onFile = async (file: File | undefined) => {
    setUploadError(null);
    if (!file) return;
    if (!UPLOAD_TYPES.includes(file.type)) return setUploadError(t.studio.fileWrongType);
    if (file.size > MAX_UPLOAD_BYTES) return setUploadError(t.studio.fileTooBig);
    const url = URL.createObjectURL(file);
    let layerId: string;
    try {
      // Show the image straight away from the local file; the upload runs in the background.
      const naturalWidthPx = await measure(file, url);
      layerId = await studio.addImage(url, { kind: "image", label: file.name.slice(0, 40), naturalWidthPx });
    } catch {
      setUploadError(t.studio.fileUnreadable);
      URL.revokeObjectURL(url);
      return;
    }
    setUploads((u) => ({ ...u, [layerId]: "uploading" }));
    try {
      const { uploadId, widthPx } = await uploadFile(file);
      studio.setLayerUpload(layerId, uploadId, widthPx);
      setUploads((u) => Object.fromEntries(Object.entries(u).filter(([id]) => id !== layerId)));
    } catch (err) {
      setUploads((u) => ({ ...u, [layerId]: "failed" }));
      setUploadError((err as Error).message);
    }
  };

  const [size, setSize] = useState<string | null>(null);
  const router = useRouter();
  const pendingUploads = allLayers.filter((l) => uploads[l.layerId] === "uploading").length;
  const failedUploads = allLayers.filter((l) => uploads[l.layerId] === "failed").length;
  const saveBlocker =
    usedSides.length === 0
      ? t.studio.noLayers
      : !size
        ? t.studio.chooseSize
        : pendingUploads > 0
          ? t.studio.waitForUploads
          : failedUploads > 0
            ? t.studio.removeFailedUploads
            : blurry.length > 0 && !acceptBlurry
              ? t.studio.acceptFirst
              : null;

  const onSave = async () => {
    if (saveBlocker || !size) return;
    setSave({ state: "saving" });
    const design = studio.exportDesign(colourCode, config.garment.code, acceptBlurry);
    if (webgl && !capture.current) {
      setWant3d(true);
      // Wait for the preview (and the model) to be ready; give up after a few seconds.
      for (let waited = 0; !capture.current && waited < 6000; waited += 100) {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    // The shirt as seen in 3D when there is a 3D preview; the flat print area otherwise.
    const snapshots = Object.fromEntries(
      usedSides.map((s) => [s, capture.current?.(s) ?? studio.snapshot(s, 1)]),
    );
    try {
      const res = await fetch("/api/customisations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design, snapshots }),
      });
      if (!res.ok) throw new Error(await errorMessage(res));
      const { id } = (await res.json()) as { id: string };
      // Only the design id and the size go to the cart; the server prices it (rule 5.1).
      const form = new FormData();
      form.set("customisationId", id);
      form.set("sizeCode", size);
      const added = await addCustomisationToCart({ ok: false }, form);
      if (!added.ok) throw new Error(added.message);
      setSave({ state: "saved", message: t.studio.saved });
      router.push("/cart");
    } catch (err) {
      setSave({ state: "error", message: (err as Error).message });
    }
  };

  const onEditorKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!studio.selected || (e.target as HTMLElement).tagName === "TEXTAREA") return;
    const step = e.shiftKey ? 20 : 2;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      studio.nudge(...moves[e.key]);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      studio.remove(studio.selected.layerId);
    } else if (e.key === "Escape") {
      studio.select(null);
    }
  };

  const chooseColour = (code: string) => {
    setColourCode(code);
    const hex = config.colours.find((c) => c.code === code)?.hex;
    if (hex) studio.setGarmentHex(hex);
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {/* ── Editor and preview ── */}
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div
            role="tablist"
            aria-label={t.studio.sideTabs}
            className="bg-surface-muted inline-flex rounded-full p-1"
          >
            {SIDES.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={studio.side === s}
                onClick={() => studio.setSide(s)}
                className={cn(
                  "text-primary h-10 rounded-full px-5 font-semibold",
                  studio.side === s && "bg-primary text-primary-fg",
                )}
              >
                {t.studio.sides[s]}
                {studio.layers[s].length > 0 && (
                  <span className="ml-1 text-sm">({studio.layers[s].length})</span>
                )}
              </button>
            ))}
          </div>
          <ColourSwatches
            name="garment-colour"
            legend={`${t.studio.garmentColour}: ${colour?.name ?? ""}`}
            colours={config.colours}
            value={colourCode}
            onValueChange={chooseColour}
            size="sm"
          />
        </div>

        <p id={editorHelpId} className="text-fg-muted text-sm">
          {t.studio.editorHelp}
        </p>
        <div ref={editorArea} className="flex flex-col gap-6">
          {SIDES.map((s) => {
            const { width, height } = canvasSize(config.areas[s]);
            return (
              <div
                key={s}
                role="tabpanel"
                hidden={studio.side !== s}
                aria-label={t.studio.editorLabel(t.studio.sides[s])}
                className="mx-auto w-full max-w-lg"
              >
                <div
                  // "application": the arrow keys move the selected layer instead of scrolling the page.
                  role="application"
                  aria-roledescription="design editor"
                  tabIndex={0}
                  onKeyDown={onEditorKey}
                  aria-describedby={editorHelpId}
                  aria-label={t.studio.editorLabel(t.studio.sides[s])}
                  className="rounded-card outline-border-strong relative w-full outline-2 outline-offset-4 outline-dashed"
                  style={{ aspectRatio: `${width} / ${height}`, backgroundColor: garmentHex }}
                >
                  <canvas ref={studio.bindCanvas(s)} data-side={s} />
                </div>
              </div>
            );
          })}
        </div>
        {!editorOnScreen && studio.layers[studio.side].length > 0 && (
          <MiniPreview
            side={studio.side}
            sideName={t.studio.sides[studio.side]}
            renderSide={studio.renderSide}
            renderTick={studio.renderTick}
            garmentHex={garmentHex}
            aspect={config.areas[studio.side].widthMm / config.areas[studio.side].heightMm}
            onOpen={() =>
              editorArea.current?.scrollIntoView({
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                block: "center",
              })
            }
          />
        )}

        <section aria-labelledby="preview-heading">
          <h2 id="preview-heading" className="text-xl">
            {t.studio.preview}
          </h2>
          {webgl ? (
            <div className="mt-3" ref={previewBox}>
              {show3d ? (
                <Shirt3D
                  modelUrl={config.garment.modelUrl}
                  colour={garmentHex}
                  renderSide={studio.renderSide}
                  renderTick={studio.renderTick}
                  captureRef={capture}
                />
              ) : (
                <Preview3dPlaceholder />
              )}
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-4">
              {SIDES.map((s) => (
                <Mockup
                  key={s}
                  side={s}
                  garmentHex={garmentHex}
                  printSrc={previews[s]}
                  label={t.studio.previewSide(t.studio.sides[s])}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── Tools ── */}
      <aside className="flex flex-col gap-6">
        <section aria-labelledby="add-heading" className="rounded-card bg-surface shadow-card p-4">
          <h2 id="add-heading" className="text-xl">
            {t.studio.add}
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={studio.addText}>
              {t.studio.addText}
            </Button>
            <Button variant="secondary" onClick={() => fileInput.current?.click()}>
              {t.studio.uploadImage}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept={UPLOAD_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <p className="text-fg-muted mt-2 text-sm">{t.studio.uploadHint}</p>
          {uploadError && (
            <Alert tone="danger" className="mt-3">
              {uploadError}
            </Alert>
          )}
          {config.readyDesigns.length > 0 && (
            <>
              <h3 className="mt-4 font-sans text-sm font-semibold">{t.studio.readyDesigns}</h3>
              <ul className="mt-2 grid max-h-48 grid-cols-4 gap-2 overflow-y-auto">
                {config.readyDesigns.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() =>
                        void studio.addImage(d.previewUrl, {
                          kind: "design",
                          label: d.title,
                          designId: d.id,
                          naturalWidthPx: null,
                        })
                      }
                      className="rounded-control border-border bg-surface-muted aspect-square w-full overflow-hidden border"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={d.previewUrl} alt="" className="size-full object-cover" loading="lazy" />
                      <span className="sr-only">{t.studio.addDesign(d.title)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <LayersPanel
          layers={studio.layers[studio.side]}
          selectedId={studio.selected?.layerId ?? null}
          studio={studio}
          uploads={uploads}
        />

        <PropertiesPanel layer={studio.selected} studio={studio} fonts={fonts} garmentHex={garmentHex} />

        <section aria-labelledby="price-heading" className="rounded-card bg-surface shadow-card p-4">
          <h2 id="price-heading" className="text-xl">
            {t.studio.priceTitle}
          </h2>
          {blurry.length > 0 && (
            <div className="mt-3 flex flex-col gap-2">
              <Alert tone="danger" title={t.studio.blurry}>
                {blurry.map((l) => l.label).join(", ")}. {t.studio.blurryHelp}
              </Alert>
              <Checkbox
                label={t.studio.acceptBlurry}
                checked={acceptBlurry}
                onChange={(e) => setAcceptBlurry(e.target.checked)}
              />
            </div>
          )}
          <dl className="mt-3 flex flex-col gap-1 text-sm">
            <div className="flex justify-between">
              <dt>{config.garment.name}</dt>
              <dd className="tabular-nums">{formatChf(config.price.fromRappen)}</dd>
            </div>
            {usedSides.length > 1 && (
              <div className="flex justify-between">
                <dt>{t.studio.secondSideLabel}</dt>
                <dd className="tabular-nums">{formatChf(config.secondSideSurchargeRappen)}</dd>
              </div>
            )}
            <div className="border-border mt-1 flex justify-between border-t pt-2 text-base font-semibold">
              <dt>{t.studio.total}</dt>
              <dd className="text-primary tabular-nums">
                {formatChf(total)}{" "}
                <span className="text-fg-muted text-sm font-normal">{t.price.inclVat}</span>
              </dd>
            </div>
          </dl>
          <fieldset className="mt-4">
            <legend className="mb-2 text-sm font-semibold">{t.studio.size}</legend>
            <div className="flex flex-wrap gap-2">
              {config.sizes.map((code) => (
                <label key={code} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="studio-size"
                    value={code}
                    checked={size === code}
                    onChange={() => setSize(code)}
                    className="peer sr-only"
                  />
                  <span className="rounded-control border-border-strong peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-fg peer-focus-visible:outline-focus flex h-11 min-w-12 items-center justify-center border-2 px-3 font-semibold peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2">
                    {code}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Button
            className="mt-4 w-full"
            size="lg"
            onClick={() => void onSave()}
            disabled={save.state === "saving"}
            aria-disabled={!!saveBlocker}
            aria-describedby="studio-save-note"
          >
            {save.state === "saving" ? t.studio.saving : t.studio.addToCart}
          </Button>
          <p
            id="studio-save-note"
            role="status"
            className={cn(
              "mt-2 text-sm",
              save.state === "error"
                ? "text-danger font-semibold"
                : save.state === "saved"
                  ? "text-success font-semibold"
                  : "text-fg-muted",
            )}
          >
            {save.state === "idle" || save.state === "saving"
              ? (saveBlocker ?? t.studio.cartHint)
              : save.message}
          </p>
        </section>
      </aside>
    </div>
  );
}

function LayersPanel({
  layers,
  selectedId,
  studio,
  uploads,
}: {
  layers: LayerInfo[];
  selectedId: string | null;
  studio: ReturnType<typeof useFabricStudio>;
  uploads: Record<string, "uploading" | "failed">;
}) {
  return (
    <section aria-labelledby="layers-heading" className="rounded-card bg-surface shadow-card p-4">
      <h2 id="layers-heading" className="text-xl">
        {t.studio.layers}
      </h2>
      {layers.length === 0 ? (
        <p className="text-fg-muted mt-2 text-sm">{t.studio.noLayers}</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-2">
          {layers.map((l, i) => {
            const rating = layerDpiRating(l.dpi);
            return (
              <li
                key={l.layerId}
                className={cn(
                  "rounded-control border-border flex items-center gap-2 border p-2",
                  l.layerId === selectedId && "border-primary bg-primary-soft",
                )}
              >
                <button
                  type="button"
                  onClick={() => studio.select(l.layerId)}
                  aria-pressed={l.layerId === selectedId}
                  className="min-w-0 flex-1 truncate rounded text-left text-sm font-semibold"
                >
                  {l.kind === "text" ? `“${l.text ?? ""}”` : l.label}
                </button>
                {uploads[l.layerId] === "uploading" && <Badge tone="neutral">{t.studio.uploading}</Badge>}
                {uploads[l.layerId] === "failed" && <Badge tone="danger">{t.studio.uploadFailed}</Badge>}
                {!uploads[l.layerId] && l.kind !== "text" && l.dpi !== null && (
                  <Badge tone={rating === "good" ? "success" : rating === "warning" ? "warning" : "danger"}>
                    {t.studio.dpi(l.dpi)}
                  </Badge>
                )}
                <IconButton
                  label={t.studio.moveUp}
                  disabled={i === 0}
                  onClick={() => studio.move(l.layerId, "up")}
                >
                  ↑
                </IconButton>
                <IconButton
                  label={t.studio.moveDown}
                  disabled={i === layers.length - 1}
                  onClick={() => studio.move(l.layerId, "down")}
                >
                  ↓
                </IconButton>
                <IconButton label={t.studio.remove} onClick={() => studio.remove(l.layerId)}>
                  ✕
                </IconButton>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function IconButton({
  label,
  children,
  ...props
}: { label: string; children: React.ReactNode } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="rounded-control text-primary hover:bg-primary-soft inline-flex size-9 items-center justify-center disabled:opacity-30"
      {...props}
    >
      <span aria-hidden="true">{children}</span>
      <span className="sr-only">{label}</span>
    </button>
  );
}

function PropertiesPanel({
  layer,
  studio,
  fonts,
  garmentHex,
}: {
  layer: LayerInfo | null;
  studio: ReturnType<typeof useFabricStudio>;
  fonts: StudioFont[];
  garmentHex: string;
}) {
  const ids = { width: useId(), angle: useId(), text: useId(), font: useId() };
  const lowContrast = useMemo(
    () =>
      layer?.kind === "text" &&
      !layer.autoColour &&
      !!layer.fill &&
      contrastRatio(layer.fill, garmentHex) < 3,
    [layer, garmentHex],
  );
  return (
    <section aria-labelledby="props-heading" className="rounded-card bg-surface shadow-card p-4">
      <h2 id="props-heading" className="text-xl">
        {t.studio.properties}
      </h2>
      {!layer ? (
        <p className="text-fg-muted mt-2 text-sm">{t.studio.nothingSelected}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <label htmlFor={ids.width} className="flex flex-col gap-1 text-sm font-semibold">
              {t.studio.width}
              <input
                id={ids.width}
                key={`w-${layer.layerId}-${Math.round(layer.widthPx)}`}
                type="number"
                min={1}
                max={60}
                step={0.5}
                defaultValue={(Math.round(pxToCm(layer.widthPx) * 10) / 10).toString()}
                onChange={(e) => studio.setWidthCm(Number(e.target.value))}
                className="rounded-control border-border-strong bg-bg h-11 border px-3 font-normal"
              />
            </label>
            <label htmlFor={ids.angle} className="flex flex-col gap-1 text-sm font-semibold">
              {t.studio.rotation}
              <input
                id={ids.angle}
                key={`a-${layer.layerId}-${layer.angle}`}
                type="number"
                min={-360}
                max={360}
                step={5}
                defaultValue={layer.angle}
                onChange={(e) => studio.setAngle(Number(e.target.value))}
                className="rounded-control border-border-strong bg-bg h-11 border px-3 font-normal"
              />
            </label>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t.studio.position}</legend>
            <div className="flex flex-wrap gap-2">
              {PRESETS_BY_SIDE[layer.side].map((p) => (
                <Button key={p} size="sm" variant="secondary" onClick={() => studio.applyPreset(p)}>
                  {t.studio.presets[p]}
                </Button>
              ))}
            </div>
          </fieldset>

          {layer.kind === "text" && (
            <>
              <label htmlFor={ids.text} className="flex flex-col gap-1 text-sm font-semibold">
                {t.studio.text}
                <input
                  id={ids.text}
                  key={`t-${layer.layerId}`}
                  type="text"
                  maxLength={200}
                  defaultValue={layer.text}
                  onChange={(e) => studio.setText({ text: e.target.value })}
                  className="rounded-control border-border-strong bg-bg h-11 border px-3 font-normal"
                />
              </label>
              <label htmlFor={ids.font} className="flex flex-col gap-1 text-sm font-semibold">
                {t.studio.font}
                <Select
                  id={ids.font}
                  value={layer.fontId ?? fonts[0]?.id}
                  onChange={(e) => studio.setText({ fontId: e.target.value })}
                >
                  {fonts.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </Select>
              </label>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">{t.studio.textColour}</legend>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={layer.autoColour ? "primary" : "secondary"}
                    aria-pressed={!!layer.autoColour}
                    onClick={() => studio.setText({ fill: "auto" })}
                  >
                    {t.studio.autoColour}
                  </Button>
                  {TEXT_SWATCHES.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      aria-pressed={!layer.autoColour && layer.fill?.toLowerCase() === c.hex}
                      onClick={() => studio.setText({ fill: c.hex })}
                      className="border-border-strong aria-pressed:ring-primary size-9 rounded-full border-2 aria-pressed:ring-2 aria-pressed:ring-offset-2"
                      style={{ backgroundColor: c.hex }}
                    >
                      <span className="sr-only">{c.name}</span>
                    </button>
                  ))}
                </div>
                {lowContrast && (
                  <p className="text-danger mt-2 text-sm font-semibold" role="status">
                    {t.studio.lowContrast}{" "}
                    <span className="font-normal">
                      ({mostReadable(garmentHex, ["#111111", "#ffffff"]) === "#111111" ? "Black" : "White"}{" "}
                      reads best.)
                    </span>
                  </p>
                )}
              </fieldset>
            </>
          )}

          {layer.kind !== "text" && (
            <p className="text-sm">
              <span className="font-semibold">{t.studio.quality}: </span>
              {layer.dpi === null
                ? t.studio.vector
                : `${t.studio.dpi(layer.dpi)} · ${t.studio[layerDpiRating(layer.dpi)]}`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
