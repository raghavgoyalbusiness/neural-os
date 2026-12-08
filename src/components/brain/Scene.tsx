"use client";
import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useEffect, useRef, useState } from "react";
import { Group, MathUtils, PerspectiveCamera, Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { RegionSlug } from "@/lib/compartments";
import { focusCentre, isWide, SHEET_HEIGHT } from "@/lib/layout";
import { focusRegion, useStore } from "@/store";
import { Backdrop, Dust, InnerGlow, NeuralNet, Pedestal } from "./Atmosphere";
import { Brain } from "./Brain";
import { frostNode, labelNodes } from "./labels";
import { ALL_REGIONS, regionAnchor } from "./shape";

const HOME_DIR = new Vector3(-0.82, 0.2, 0.54).normalize();
const FOV = 32;
const BRAIN_SCALE = 1.2;
const BRAIN_Y = 0.12;

const ANCHORS = Object.fromEntries(ALL_REGIONS.map((r) => [r, regionAnchor(r)])) as Record<RegionSlug, Vector3>;

const v = { p: new Vector3(), a: new Vector3(), b: new Vector3(), n: new Vector3(), c: new Vector3(), cam: new Vector3(), right: new Vector3(), up: new Vector3(0, 1, 0), goalPos: new Vector3(), goalTarget: new Vector3(), s: new Vector3() };

const bestPos = new Vector3();

/** World position of a region's anchor on the hemisphere that faces the camera. */
function anchorWorld(brain: Group, slug: RegionSlug, camera: PerspectiveCamera, out: Vector3): number {
  const local = ANCHORS[slug];
  let best = -Infinity;
  // `out` may be one of the shared scratch vectors, so work in `v.p`.
  for (const side of [1, -1]) {
    v.p.set(local.x * side, local.y, local.z);
    v.n.copy(v.p).setY(v.p.y * 1.2).normalize();
    brain.localToWorld(v.b.copy(v.p));
    v.n.transformDirection(brain.matrixWorld);
    const facing = v.n.dot(v.c.copy(camera.position).sub(v.b).normalize());
    if (facing > best) {
      best = facing;
      v.p.copy(v.b);
      bestPos.copy(v.b);
    }
  }
  out.copy(bestPos);
  return best;
}

function Rig({ brain }: { brain: React.RefObject<Group | null> }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size, pointer } = useThree();
  const transition = useRef<{ t: number; key: string } | null>(null);
  const lastKey = useRef<string>("home");
  const dragging = useRef(false);
  const home = useRef({ dist: 6 });

  // Fit the brain to the viewport: closer on wide screens, further on narrow ones.
  useEffect(() => {
    const aspect = size.width / size.height;
    home.current.dist = aspect > 1.5 ? 5.9 : aspect > 1 ? 6.6 : MathUtils.clamp(5.4 / aspect, 7.5, 13);
    if (lastKey.current === "home" && !transition.current) {
      camera.position.copy(HOME_DIR).multiplyScalar(home.current.dist);
      camera.lookAt(0, 0, 0);
    }
  }, [size.width, size.height, camera]);

  useFrame((state, dt) => {
    const s = useStore.getState();
    const cam = camera as PerspectiveCamera;
    const group = brain.current;
    const ctl = controls.current;
    if (!group || !ctl) return;
    const focus = focusRegion(s);
    const key = focus ?? "home";

    if (key !== lastKey.current) {
      lastKey.current = key;
      transition.current = { t: 0, key };
      const aspect = size.width / size.height;
      if (focus) {
        // Look straight at the compartment, then slide the view so the brain
        // sits beside the workspace panel (or above it on a phone).
        anchorWorld(group, focus, cam, v.a);
        v.cam.copy(v.a).setY(v.a.y * 0.6 + 0.15).normalize();
        const wide = isWide(size.width);
        const dist = wide ? 5.5 : home.current.dist * 1.12;
        v.goalPos.copy(v.cam).multiplyScalar(dist);
        v.right.crossVectors(v.c.copy(v.cam).negate(), v.up).normalize();
        const viewH = 2 * dist * Math.tan(MathUtils.degToRad(FOV / 2));
        // Moving the look-at point right (or down) slides the brain left (or up)
        // into the space the panel leaves free.
        if (wide) v.s.copy(v.right).multiplyScalar(viewH * aspect * (0.5 - focusCentre(size.width)));
        else v.s.set(0, -viewH * (SHEET_HEIGHT / 2 - 0.03), 0);
        v.goalPos.add(v.s);
        v.goalTarget.copy(v.s);
      } else {
        v.cam.copy(cam.position).sub(ctl.target).setY(0).normalize().multiplyScalar(Math.sqrt(1 - HOME_DIR.y * HOME_DIR.y)).setY(HOME_DIR.y);
        v.goalPos.copy(v.cam).normalize().multiplyScalar(home.current.dist);
        v.goalTarget.set(0, 0, 0);
      }
    }

    if (transition.current) {
      const tr = transition.current;
      tr.t += dt;
      const k = 1 - Math.exp(-dt * 3.6);
      cam.position.lerp(v.goalPos, k);
      ctl.target.lerp(v.goalTarget, k);
      if (tr.t > 2.2 || cam.position.distanceTo(v.goalPos) < 0.01) transition.current = null;
    }

    ctl.enabled = !transition.current;
    ctl.autoRotate = !focus && !s.hover && !dragging.current && !transition.current && s.view === "home";
    ctl.autoRotateSpeed = 0.55;
    ctl.update();

    // The brain leans toward the pointer a little.
    const lean = focus || dragging.current ? 0 : 1;
    group.rotation.y = MathUtils.damp(group.rotation.y, pointer.x * 0.16 * lean, 3, dt);
    group.rotation.x = MathUtils.damp(group.rotation.x, -pointer.y * 0.09 * lean, 3, dt);

    // Callout labels follow their compartments.
    const hw = size.width / 2;
    const hh = size.height / 2;
    group.localToWorld(v.c.set(0, 0, 0)).project(cam);
    const cx = v.c.x * hw + hw;
    const cy = -v.c.y * hh + hh;
    const showLabels = !focus && s.view === "home";
    const compact = size.width < 900;
    for (const slug of ALL_REGIONS) {
      const nodes = labelNodes.get(slug);
      if (!nodes) continue;
      const facing = anchorWorld(group, slug, cam, v.a);
      v.b.copy(v.a).project(cam);
      const ax = v.b.x * hw + hw;
      const ay = -v.b.y * hh + hh;
      let dx = ax - cx;
      let dy = ay - cy;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const reach = slug === "private" ? 0 : compact ? 34 : 58 + Math.abs(dx) * 34;
      // On a phone, labels are centred on their point and kept inside the screen.
      const lx = compact && slug !== "private" ? MathUtils.clamp(ax + dx * reach, 62, size.width - 62) : ax + dx * reach;
      const ly = ay + dy * reach * 0.8;
      const alpha = showLabels ? MathUtils.smoothstep(facing, -0.06, 0.24) : 0;
      nodes.root.style.opacity = alpha.toFixed(3);
      nodes.root.style.pointerEvents = alpha > 0.5 ? "auto" : "none";
      nodes.root.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(${slug === "private" || compact ? "-50%" : dx > 0 ? "0" : "-100%"}, -50%)`;
      if (nodes.line) {
        nodes.line.setAttribute("x1", ax.toFixed(1));
        nodes.line.setAttribute("y1", ay.toFixed(1));
        nodes.line.setAttribute("x2", (ax + dx * (reach - 6)).toFixed(1));
        nodes.line.setAttribute("y2", (ay + dy * (reach - 6) * 0.8).toFixed(1));
        nodes.line.style.opacity = (alpha * 0.55).toFixed(3);
      }
      if (nodes.dot) {
        nodes.dot.setAttribute("cx", ax.toFixed(1));
        nodes.dot.setAttribute("cy", ay.toFixed(1));
        nodes.dot.style.opacity = alpha.toFixed(3);
      }
      if (slug === "private" && frostNode.current) {
        // The frosted disc scales with the brain on screen.
        const px = (size.height / (2 * Math.tan(MathUtils.degToRad(FOV / 2)) * cam.position.distanceTo(v.a))) * 0.52 * BRAIN_SCALE;
        frostNode.current.style.opacity = (alpha * 0.95).toFixed(3);
        frostNode.current.style.width = frostNode.current.style.height = `${px.toFixed(1)}px`;
        frostNode.current.style.transform = `translate3d(${ax.toFixed(1)}px, ${ay.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.7}
      zoomSpeed={0.7}
      minDistance={3.4}
      maxDistance={14}
      minPolarAngle={0.35}
      maxPolarAngle={2.5}
      onStart={() => (dragging.current = true)}
      onEnd={() => (dragging.current = false)}
    />
  );
}

function Effects() {
  // No MSAA: a multisampled half-float target renders black on some GPUs
  // (seen on Apple Metal), and bloom softens edges anyway.
  return (
    <EffectComposer multisampling={0}>
      <Bloom mipmapBlur intensity={0.9} luminanceThreshold={0.3} luminanceSmoothing={0.5} radius={0.7} />
      <Vignette eskil={false} offset={0.22} darkness={0.7} />
    </EffectComposer>
  );
}

export default function Scene() {
  const quality = useStore((s) => s.quality);
  const setQuality = useStore((s) => s.setQuality);
  const brain = useRef<Group>(null);
  // This component only renders in the browser, so the device can be read up front.
  const [lowEnd] = useState(() => window.matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 4) <= 4);
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio, lowEnd ? 1.25 : 1.75));

  useEffect(() => {
    if (lowEnd) useStore.setState({ quality: "low" });
  }, [lowEnd]);

  return (
    <Canvas
      flat
      dpr={dpr}
      camera={{ fov: FOV, near: 0.1, far: 120, position: HOME_DIR.clone().multiplyScalar(6).toArray() }}
      gl={{ antialias: true, powerPreference: "high-performance", alpha: false }}
      onPointerMissed={() => useStore.getState().setHover(null)}
      onCreated={(state) => {
        if (process.env.NODE_ENV !== "production") (window as unknown as { __r3f: unknown }).__r3f = state;
      }}
    >
      <PerformanceMonitor
        onDecline={() => {
          setQuality("low");
          setDpr(1);
        }}
      />
      <Backdrop />
      <Dust />
      <Pedestal />
      <group position={[0, BRAIN_Y, 0]} scale={BRAIN_SCALE}>
        <InnerGlow />
        <NeuralNet />
        <Brain groupRef={brain} />
      </group>
      <Rig brain={brain} />
      {quality === "high" ? <Effects /> : null}
    </Canvas>
  );
}
