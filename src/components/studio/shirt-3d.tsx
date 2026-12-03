"use client";

/**
 * Live 3D preview (CLAUDE.md section 6). Each side's editor canvas is the texture of
 * that side's print panel, so edits show on the shirt as they happen.
 *
 * Model: the garment's GLB (`Garment.modelUrl`) when there is one, with meshes named
 * `Body` (coloured with the garment colour), `PrintFront` and `PrintBack` (UV-mapped
 * 0–1 over the 30 × 40 cm print area, facing outwards). Until OnePac's model arrives,
 * a stand-in shirt is extruded from the 2D mock-up's outline.
 *
 * Loaded on /studio only, and only when the browser has WebGL (else the 2D mock-up).
 */
import { OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import {
  Component,
  Suspense,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from "react";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { Button } from "@/components/ui/button";
import { t } from "@/content/strings";
import type { Side } from "@/lib/studio/geometry";
import { PRINT_AREA, SHIRT_PATH } from "./mockup";
import { useInView } from "./use-in-view";

type OrbitControlsImpl = ComponentRef<typeof OrbitControls>;

export type View = "FRONT" | "RIGHT" | "BACK" | "LEFT";
export const VIEWS: View[] = ["FRONT", "RIGHT", "BACK", "LEFT"];
const AZIMUTH: Record<View, number> = { FRONT: 0, RIGHT: Math.PI / 2, BACK: Math.PI, LEFT: -Math.PI / 2 };
const CAMERA_DISTANCE = 9;
const CAMERA_HEIGHT = 0.4;

/**
 * One texture per side, drawn from a clean render of that side's design (no selection
 * handles), refreshed shortly after each edit.
 */
function usePrintTextures(
  renderSide: (s: Side, multiplier?: number) => HTMLCanvasElement | null,
  renderTick: number,
) {
  const [textures, setTextures] = useState<Record<Side, THREE.CanvasTexture | null>>({
    FRONT: null,
    BACK: null,
  });
  const draw = useCallback(
    (prev: Record<Side, THREE.CanvasTexture | null>) => {
      const next = { ...prev };
      for (const s of ["FRONT", "BACK"] as Side[]) {
        const el = renderSide(s, 2);
        if (!el) continue;
        const tex = prev[s] ?? new THREE.CanvasTexture(el);
        tex.image = el;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        next[s] = tex;
      }
      return next;
    },
    [renderSide],
  );
  useEffect(() => {
    const id = window.setTimeout(() => setTextures(draw), 120);
    return () => window.clearTimeout(id);
  }, [draw, renderTick]);
  // The same texture objects are updated in place; free them only when the preview goes away.
  const latest = useRef(textures);
  useEffect(() => {
    latest.current = textures;
  }, [textures]);
  useEffect(() => () => Object.values(latest.current).forEach((tex) => tex?.dispose()), []);
  /** Brings the existing textures up to date right now (before a snapshot). */
  const refresh = useCallback(() => void draw(latest.current), [draw]);
  return { textures, refresh };
}

/** The stand-in: the mock-up outline, extruded and bevelled, with a print panel per side. */
function StandInShirt({
  colour,
  textures,
}: {
  colour: string;
  textures: Record<Side, THREE.Texture | null>;
}) {
  const { body, front, back } = useMemo(() => {
    const scale = 0.01; // SVG units (400 × 440) → about 4 × 4.4 scene units
    const shapes = new SVGLoader()
      .parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${SHIRT_PATH}"/></svg>`)
      .paths.flatMap((p) => SVGLoader.createShapes(p));
    const depth = 40;
    const bevel = 14;
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: 8,
      bevelSegments: 6,
      curveSegments: 24,
    });
    // SVG y runs down: flip, then centre on the origin.
    geo.scale(scale, -scale, scale);
    geo.computeBoundingBox();
    const centre = new THREE.Vector3();
    geo.boundingBox!.getCenter(centre);
    geo.translate(-centre.x, -centre.y, -centre.z);
    geo.computeVertexNormals();

    const w = PRINT_AREA.width * scale;
    const h = PRINT_AREA.height * scale;
    const x = (PRINT_AREA.x + PRINT_AREA.width / 2) * scale - centre.x;
    const y = -(PRINT_AREA.y + PRINT_AREA.height / 2) * scale - centre.y;
    const z = (depth / 2 + bevel) * scale + 0.004;
    return {
      body: geo,
      front: { size: [w, h] as const, position: [x, y, z] as const },
      back: { size: [w, h] as const, position: [x, y, -z] as const },
    };
  }, []);
  useEffect(() => () => body.dispose(), [body]);

  return (
    <group>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial color={colour} roughness={0.85} metalness={0} />
      </mesh>
      {textures.FRONT && (
        <mesh position={front.position}>
          <planeGeometry args={front.size} />
          <meshStandardMaterial
            map={textures.FRONT}
            transparent
            roughness={0.9}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
      )}
      {textures.BACK && (
        <mesh position={back.position} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={back.size} />
          <meshStandardMaterial
            map={textures.BACK}
            transparent
            roughness={0.9}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
      )}
    </group>
  );
}

/** OnePac's model: Body takes the garment colour, the print meshes take the editor textures. */
function GlbShirt({
  url,
  colour,
  textures,
}: {
  url: string;
  colour: string;
  textures: Record<Side, THREE.Texture | null>;
}) {
  // No Draco: its decoder would load from another site (admin refuses such models anyway).
  const { scene } = useGLTF(url, false);
  const model = useMemo(() => {
    const root = scene.clone(true);
    // Fit to the same size as the stand-in: 4.4 units tall, centred.
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const s = 4.4 / Math.max(size.y, 1e-6);
    root.scale.setScalar(s);
    const centre = box.getCenter(new THREE.Vector3()).multiplyScalar(s);
    root.position.sub(centre);
    return root;
  }, [scene]);
  useEffect(() => {
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.name === "Body") {
        o.material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85 });
      } else if (o.name === "PrintFront" || o.name === "PrintBack") {
        const tex = textures[o.name === "PrintFront" ? "FRONT" : "BACK"];
        o.material = new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          roughness: 0.9,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        o.visible = Boolean(tex);
      }
    });
  }, [model, colour, textures]);
  return <primitive object={model} />;
}

/** Falls back to the stand-in if the GLB can't be loaded or parsed. */
class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Moves the camera to a named view when asked. */
function CameraRig({
  view,
  controls,
}: {
  view: { name: View; seq: number } | null;
  controls: RefObject<OrbitControlsImpl | null>;
}) {
  const { camera, invalidate } = useThree();
  useEffect(() => {
    if (!view) return;
    const a = AZIMUTH[view.name];
    camera.position.set(Math.sin(a) * CAMERA_DISTANCE, CAMERA_HEIGHT, Math.cos(a) * CAMERA_DISTANCE);
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
    invalidate();
  }, [view, camera, controls, invalidate]);
  return null;
}

/** Renders one side of the shirt to a square PNG (data URL) of this many pixels. */
export type CaptureSide = (side: Side) => string | null;
export const SNAPSHOT_PX = 600;

/**
 * Snapshots for the cart and the order (CLAUDE.md section 6): the shirt seen straight from
 * the front or back, rendered with a separate camera so the visitor's view doesn't move.
 */
function Capturer({
  captureRef,
  refresh,
}: {
  captureRef: RefObject<CaptureSide | null>;
  refresh: () => void;
}) {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    captureRef.current = (side) => {
      try {
        refresh();
        const cam = (camera as THREE.PerspectiveCamera).clone();
        const a = AZIMUTH[side];
        cam.position.set(Math.sin(a) * CAMERA_DISTANCE, CAMERA_HEIGHT, Math.cos(a) * CAMERA_DISTANCE);
        cam.lookAt(0, 0, 0);
        cam.updateMatrixWorld();
        gl.render(scene, cam);
        const out = document.createElement("canvas");
        out.width = out.height = SNAPSHOT_PX;
        out.getContext("2d")!.drawImage(gl.domElement, 0, 0, SNAPSHOT_PX, SNAPSHOT_PX);
        return out.toDataURL("image/png");
      } catch {
        return null;
      } finally {
        invalidate(); // back to the visitor's view
      }
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, refresh, gl, scene, camera, invalidate]);
  return null;
}

/** Redraws (frameloop "demand") whenever the print textures change. */
function Redraw({ tick }: { tick: number }) {
  const { invalidate } = useThree();
  useEffect(() => invalidate(), [tick, invalidate]);
  return null;
}

export function Shirt3D({
  modelUrl,
  colour,
  renderSide,
  renderTick,
  captureRef,
}: {
  modelUrl: string | null;
  colour: string;
  renderSide: (s: Side, multiplier?: number) => HTMLCanvasElement | null;
  renderTick: number;
  /** Filled with a snapshot function while the preview is on screen. */
  captureRef?: RefObject<CaptureSide | null>;
}) {
  const { textures, refresh } = usePrintTextures(renderSide, renderTick);
  const controls = useRef<OrbitControlsImpl | null>(null);
  const [view, setView] = useState<{ name: View; seq: number } | null>(null);
  // Spin by default, unless the visitor asked for less motion.
  const [spin, setSpin] = useState(
    () => typeof window !== "undefined" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  const standIn = <StandInShirt colour={colour} textures={textures} />;
  // Spinning redraws every frame: only while the preview is on screen.
  const box = useRef<HTMLDivElement>(null);
  const onScreen = useInView(box);

  return (
    <div className="flex flex-col gap-3">
      <div
        className="rounded-card bg-surface relative aspect-square w-full overflow-hidden"
        role="img"
        aria-label={t.studio.preview3d}
        data-testid="studio-3d"
        ref={box}
      >
        <Canvas
          frameloop={spin && onScreen ? "always" : "demand"}
          camera={{ position: [0, CAMERA_HEIGHT, CAMERA_DISTANCE], fov: 35 }}
          dpr={[1, 2]}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          // The canvas is decorative for assistive tech: the buttons below are the controls.
          aria-hidden
        >
          <ambientLight intensity={1.1} />
          <directionalLight position={[4, 6, 8]} intensity={1.6} />
          <directionalLight position={[-5, 3, -6]} intensity={0.9} />
          <Suspense fallback={null}>
            {modelUrl ? (
              <ModelBoundary fallback={standIn}>
                <GlbShirt url={modelUrl} colour={colour} textures={textures} />
              </ModelBoundary>
            ) : (
              standIn
            )}
            {/* Inside the Suspense: snapshots become possible only once the model is shown. */}
            {captureRef && <Capturer captureRef={captureRef} refresh={refresh} />}
          </Suspense>
          <OrbitControls
            ref={controls}
            enablePan={false}
            minDistance={6}
            maxDistance={14}
            autoRotate={spin}
            autoRotateSpeed={2}
            onStart={() => setSpin(false)}
          />
          <CameraRig view={view} controls={controls} />
          <Redraw tick={renderTick} />
        </Canvas>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t.studio.viewGroup} className="flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <Button
              key={v}
              variant="secondary"
              size="sm"
              onClick={() => {
                setSpin(false);
                setView((cur) => ({ name: v, seq: (cur?.seq ?? 0) + 1 }));
              }}
            >
              {t.studio.views[v]}
            </Button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={spin}
          className="aria-pressed:bg-primary-soft ml-auto"
          onClick={() => setSpin((s) => !s)}
        >
          {t.studio.spin}
        </Button>
      </div>
      {!modelUrl && <p className="text-fg-muted text-xs">{t.studio.standInModel}</p>}
    </div>
  );
}
