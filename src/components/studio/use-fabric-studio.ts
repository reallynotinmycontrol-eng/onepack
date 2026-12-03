"use client";

import { Canvas, FabricImage, FabricObject, IText } from "fabric";
import { useCallback, useEffect, useRef, useState } from "react";
import { mostReadable } from "@/lib/color";
import {
  canvasSize,
  cmToPx,
  layerDpi,
  maxWidthForDpi,
  presetPlacement,
  shrinkToFit,
  SIDES,
  TEXT_MAX_WIDTH_SHARE,
  type PresetId,
  type PrintArea,
  type Side,
} from "@/lib/studio/geometry";
import type { StudioDesign } from "@/lib/studio/schema";

/** Keep text inside the print area as it is typed or its font changes (scales down only). */
function fitTextToArea(o: FabricObject, area: PrintArea) {
  if (!(o instanceof IText) || !area) return;
  const max = canvasSize(area).width * TEXT_MAX_WIDTH_SHARE;
  const scale = shrinkToFit(o.getScaledWidth(), o.scaleX ?? 1, max);
  if (scale !== o.scaleX) {
    o.set({ scaleX: scale, scaleY: scale });
    o.setCoords();
  }
}

/** Layer metadata stored on each Fabric object and kept in its JSON. */
const META_KEYS = [
  "layerId",
  "kind",
  "label",
  "naturalWidthPx",
  "uploadId",
  "designId",
  "autoColour",
  "fontId",
] as const;
FabricObject.customProperties = [...META_KEYS];

export type LayerKind = "image" | "text" | "design";

type Meta = {
  layerId: string;
  kind: LayerKind;
  label: string;
  /** Raster width in px; null for vectors (SVG) and text. */
  naturalWidthPx: number | null;
  uploadId?: string;
  designId?: string;
  /** Text follows the garment colour for contrast. */
  autoColour?: boolean;
  /** Studio font id (see src/lib/studio/fonts.ts); the server only trusts this, not the family. */
  fontId?: string;
};

type StudioObject = FabricObject & Meta;

export interface LayerInfo extends Meta {
  side: Side;
  widthPx: number;
  heightPx: number;
  angle: number;
  dpi: number | null;
  text?: string;
  fontFamily?: string;
  fill?: string;
}

const TEXT_COLOURS = ["#111111", "#ffffff"];
let counter = 0;
const newLayerId = () => `l${Date.now().toString(36)}${(counter++).toString(36)}`;

export interface FabricStudio {
  bindCanvas: (side: Side) => (el: HTMLCanvasElement | null) => void;
  side: Side;
  setSide: (s: Side) => void;
  layers: Record<Side, LayerInfo[]>;
  selected: LayerInfo | null;
  select: (layerId: string | null) => void;
  addText: () => void;
  /** A fresh render of the side's design, without selection handles (the 3D preview's texture). */
  renderSide: (side: Side, multiplier?: number) => HTMLCanvasElement | null;
  addImage: (
    src: string,
    meta: {
      label: string;
      naturalWidthPx: number | null;
      uploadId?: string;
      designId?: string;
      kind: LayerKind;
    },
  ) => Promise<string>;
  /** Attach the verified upload to an image layer; the server-measured width replaces the local one. */
  setLayerUpload: (layerId: string, uploadId: string, widthPx: number | null) => void;
  remove: (layerId: string) => void;
  move: (layerId: string, direction: "up" | "down") => void;
  applyPreset: (preset: PresetId) => void;
  setWidthCm: (cm: number) => void;
  setAngle: (deg: number) => void;
  setText: (props: { text?: string; fontId?: string; fill?: string | "auto" }) => void;
  nudge: (dx: number, dy: number) => void;
  /** Snapshot of one side as a PNG data URL (for previews and add-to-cart). */
  snapshot: (side: Side, multiplier?: number) => string | null;
  exportDesign: (colourCode: string, garmentCode: string, lowDpiAccepted: boolean) => StudioDesign;
  /** Increments on every visual change; previews subscribe to it. */
  renderTick: number;
  /** Change the garment colour: auto-coloured text switches to the most readable colour. */
  setGarmentHex: (hex: string) => void;
}

export function useFabricStudio(opts: {
  areas: Record<Side, PrintArea>;
  garmentHex: string;
  fonts: { id: string; family: string }[];
}): FabricStudio {
  const canvases = useRef<Partial<Record<Side, Canvas>>>({});
  const [side, setSide] = useState<Side>("FRONT");
  const [layers, setLayers] = useState<Record<Side, LayerInfo[]>>({ FRONT: [], BACK: [] });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renderTick, setRenderTick] = useState(0);
  const garmentHexRef = useRef(opts.garmentHex);
  const areasRef = useRef(opts.areas);
  const fontsRef = useRef(opts.fonts);

  const autoTextColour = useCallback(() => mostReadable(garmentHexRef.current, TEXT_COLOURS), []);

  const sync = useCallback(() => {
    const next: Record<Side, LayerInfo[]> = { FRONT: [], BACK: [] };
    for (const s of SIDES) {
      const c = canvases.current[s];
      if (!c) continue;
      // Top-most first, like every layers panel.
      next[s] = (c.getObjects() as StudioObject[])
        .slice()
        .reverse()
        .map((o) => ({
          side: s,
          layerId: o.layerId,
          kind: o.kind,
          label: o.label,
          naturalWidthPx: o.naturalWidthPx ?? null,
          uploadId: o.uploadId,
          designId: o.designId,
          autoColour: o.autoColour,
          widthPx: o.getScaledWidth(),
          heightPx: o.getScaledHeight(),
          angle: Math.round(o.angle ?? 0),
          dpi: o.kind === "text" ? null : layerDpi(o.naturalWidthPx ?? null, o.getScaledWidth()),
          ...(o instanceof IText
            ? { text: o.text, fontFamily: o.fontFamily, fontId: o.fontId, fill: String(o.fill) }
            : {}),
        }));
    }
    setLayers(next);
    setRenderTick((t) => t + 1);
  }, []);

  const bindCanvas = useCallback(
    (s: Side) => (el: HTMLCanvasElement | null) => {
      if (!el || canvases.current[s]) return;
      const { width, height } = canvasSize(areasRef.current[s]);
      const canvas = new Canvas(el, {
        width,
        height,
        preserveObjectStacking: true,
        controlsAboveOverlay: true,
        selectionColor: "rgba(208, 106, 52, 0.15)",
      });
      // Fill the container; Fabric maps pointer coordinates through the CSS scale.
      canvas.setDimensions({ width: "100%", height: "100%" }, { cssOnly: true });
      const onChange = () => sync();
      canvas.on("object:added", onChange);
      canvas.on("object:removed", onChange);
      canvas.on("object:modified", onChange);
      canvas.on("object:scaling", onChange);
      canvas.on("object:rotating", onChange);
      canvas.on("text:changed", (e) => {
        fitTextToArea(e.target as unknown as StudioObject, areasRef.current[s]);
        sync();
      });
      canvas.on("selection:created", (e) =>
        setSelectedId((e.selected?.[0] as StudioObject)?.layerId ?? null),
      );
      canvas.on("selection:updated", (e) =>
        setSelectedId((e.selected?.[0] as StudioObject)?.layerId ?? null),
      );
      canvas.on("selection:cleared", () => setSelectedId(null));
      canvases.current[s] = canvas;
    },
    [sync],
  );

  useEffect(() => {
    const all = canvases.current;
    return () => {
      for (const s of SIDES) {
        void all[s]?.dispose();
        delete all[s];
      }
    };
  }, []);

  // Keep text readable when the garment colour changes (the demo's "invisible text" bug).
  const setGarmentHex = useCallback(
    (hex: string) => {
      garmentHexRef.current = hex;
      const colour = autoTextColour();
      for (const s of SIDES) {
        const c = canvases.current[s];
        if (!c) continue;
        for (const o of c.getObjects() as StudioObject[]) if (o.autoColour) o.set({ fill: colour });
        c.requestRenderAll();
      }
      sync();
    },
    [autoTextColour, sync],
  );

  const find = useCallback((layerId: string) => {
    for (const s of SIDES) {
      const o = (canvases.current[s]?.getObjects() as StudioObject[] | undefined)?.find(
        (x) => x.layerId === layerId,
      );
      if (o) return { obj: o, side: s, canvas: canvases.current[s]! };
    }
    return null;
  }, []);

  const current = useCallback(() => (selectedId ? find(selectedId) : null), [selectedId, find]);

  const select = useCallback(
    (layerId: string | null) => {
      for (const s of SIDES) canvases.current[s]?.discardActiveObject();
      if (layerId) {
        const hit = find(layerId);
        if (hit) {
          setSide(hit.side);
          hit.canvas.setActiveObject(hit.obj);
          hit.canvas.requestRenderAll();
        }
      }
      setSelectedId(layerId);
      for (const s of SIDES) canvases.current[s]?.requestRenderAll();
    },
    [find],
  );

  const place = useCallback((obj: FabricObject, preset: PresetId, s: Side, maxWidth?: number) => {
    const p = presetPlacement(preset, areasRef.current[s]);
    const width = maxWidth ? Math.min(p.width, maxWidth) : p.width;
    obj.set({ originX: "center", originY: "top" });
    obj.scaleToWidth(width);
    obj.set({ left: p.centerX, top: p.top });
    obj.setCoords();
  }, []);

  const addObject = useCallback(
    (obj: StudioObject) => {
      const c = canvases.current[side];
      if (!c) return;
      c.add(obj);
      c.setActiveObject(obj);
      c.requestRenderAll();
      setSelectedId(obj.layerId);
    },
    [side],
  );

  const addText = useCallback(() => {
    const text = new IText("Your text", {
      fontFamily: fontsRef.current[0]?.family,
      fontSize: 72,
      fill: autoTextColour(),
      textAlign: "center",
    }) as IText & Meta;
    Object.assign(text, {
      layerId: newLayerId(),
      kind: "text",
      label: "Text",
      naturalWidthPx: null,
      autoColour: true,
      fontId: fontsRef.current[0]?.id,
    });
    const p = presetPlacement("centre", areasRef.current[side]);
    text.set({ originX: "center", originY: "top", left: p.centerX, top: p.top });
    addObject(text as unknown as StudioObject);
  }, [addObject, autoTextColour, side]);

  const addImage: FabricStudio["addImage"] = useCallback(
    async (src, meta) => {
      const img = (await FabricImage.fromURL(src, { crossOrigin: "anonymous" })) as FabricImage & Meta;
      const layerId = newLayerId();
      Object.assign(img, { layerId, ...meta });
      // Start as large as the preset allows while staying sharp (≥ 250 DPI).
      const sharpMax = meta.naturalWidthPx ? maxWidthForDpi(meta.naturalWidthPx, 250) : undefined;
      place(img, side === "BACK" ? "full-back" : "centre", side, sharpMax);
      addObject(img as unknown as StudioObject);
      return layerId;
    },
    [addObject, place, side],
  );

  const setLayerUpload = useCallback(
    (layerId: string, uploadId: string, widthPx: number | null) => {
      const hit = find(layerId);
      if (hit) {
        Object.assign(hit.obj, { uploadId, naturalWidthPx: widthPx });
        sync();
      }
    },
    [find, sync],
  );

  const remove = useCallback(
    (layerId: string) => {
      const hit = find(layerId);
      if (!hit) return;
      hit.canvas.remove(hit.obj);
      hit.canvas.discardActiveObject();
      hit.canvas.requestRenderAll();
      setSelectedId(null);
    },
    [find],
  );

  const move = useCallback(
    (layerId: string, direction: "up" | "down") => {
      const hit = find(layerId);
      if (!hit) return;
      if (direction === "up") hit.canvas.bringObjectForward(hit.obj);
      else hit.canvas.sendObjectBackwards(hit.obj);
      hit.canvas.requestRenderAll();
      sync();
    },
    [find, sync],
  );

  const mutate = useCallback(
    (fn: (o: StudioObject, s: Side) => void) => {
      const hit = current();
      if (!hit) return;
      fn(hit.obj, hit.side);
      hit.obj.setCoords();
      hit.canvas.requestRenderAll();
      sync();
    },
    [current, sync],
  );

  const applyPreset = useCallback(
    (preset: PresetId) =>
      mutate((o, s) => {
        const sharpMax = o.naturalWidthPx ? maxWidthForDpi(o.naturalWidthPx, 250) : undefined;
        place(o, preset, s, o.kind === "text" ? undefined : sharpMax);
      }),
    [mutate, place],
  );

  const setWidthCm = useCallback(
    (cm: number) => mutate((o) => (Number.isFinite(cm) && cm > 0 ? o.scaleToWidth(cmToPx(cm)) : undefined)),
    [mutate],
  );

  const setAngle = useCallback(
    (deg: number) => mutate((o) => (Number.isFinite(deg) ? o.rotate(deg % 360) : undefined)),
    [mutate],
  );

  const setText: FabricStudio["setText"] = useCallback(
    (props) =>
      mutate((o, s) => {
        if (!(o instanceof IText)) return;
        if (props.text !== undefined) o.set({ text: props.text.slice(0, 200) });
        const font = props.fontId ? fontsRef.current.find((f) => f.id === props.fontId) : undefined;
        if (font) Object.assign(o, { fontId: font.id }).set({ fontFamily: font.family });
        if (props.fill === "auto") Object.assign(o, { autoColour: true }).set({ fill: autoTextColour() });
        else if (props.fill) Object.assign(o, { autoColour: false }).set({ fill: props.fill });
        if (props.text !== undefined || font) fitTextToArea(o, areasRef.current[s]);
      }),
    [mutate, autoTextColour],
  );

  const nudge = useCallback(
    (dx: number, dy: number) => mutate((o) => o.set({ left: (o.left ?? 0) + dx, top: (o.top ?? 0) + dy })),
    [mutate],
  );

  const renderSide = useCallback((s: Side, multiplier = 1) => {
    const c = canvases.current[s];
    return c ? c.toCanvasElement(multiplier) : null;
  }, []);

  const snapshot = useCallback((s: Side, multiplier = 0.5) => {
    const c = canvases.current[s];
    if (!c) return null;
    const active = c.getActiveObject();
    // Hide selection handles in snapshots.
    if (active) c.discardActiveObject();
    const url = c.toDataURL({ format: "png", multiplier });
    if (active) c.setActiveObject(active);
    return url;
  }, []);

  const exportDesign = useCallback(
    (colourCode: string, garmentCode: string, lowDpiAccepted: boolean): StudioDesign => {
      const sides: StudioDesign["sides"] = {};
      for (const s of SIDES) {
        const c = canvases.current[s];
        if (!c || c.getObjects().length === 0) continue;
        sides[s] = {
          fabricJson: c.toObject([...META_KEYS]) as Record<string, unknown>,
          layers: layers[s].map((l) => ({
            layerId: l.layerId,
            kind: l.kind,
            uploadId: l.uploadId,
            designId: l.designId,
            dpi: l.dpi,
            text: l.text,
          })),
        };
      }
      return { garmentCode, colourCode, sides, lowDpiAccepted };
    },
    [layers],
  );

  const selected = selectedId
    ? (layers.FRONT.concat(layers.BACK).find((l) => l.layerId === selectedId) ?? null)
    : null;

  return {
    bindCanvas,
    side,
    setSide,
    layers,
    selected,
    select,
    addText,
    renderSide,
    addImage,
    setLayerUpload,
    remove,
    move,
    applyPreset,
    setWidthCm,
    setAngle,
    setText,
    nudge,
    snapshot,
    exportDesign,
    renderTick,
    setGarmentHex,
  };
}
