"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, Color, DoubleSide, FrontSide, Group, MathUtils, Mesh, ShaderMaterial, Triangle, Vector3 } from "three";
import type { RegionSlug } from "@/lib/compartments";
import { focusRegion, useStore } from "@/store";
import { BRAIN_FRAGMENT, BRAIN_VERTEX } from "./shaders";
import { buildCerebellum, buildHemisphere, buildStem, CEREBELLUM_POSITION, CORTEX_REGIONS, PRIVATE_INDEX, REGION_BIAS, REGION_SEEDS, regionAt, regionColor } from "./shape";

const WAVE = {
  focus: { speed: 2.2, energy: 1.0, breathe: 1.1 },
  creative: { speed: 3.6, energy: 1.25, breathe: 1.6 },
  relax: { speed: 1.1, energy: 0.8, breathe: 0.7 },
  deep: { speed: 0.7, energy: 0.62, breathe: 0.45 },
} as const;

const tri = { a: new Vector3(), b: new Vector3(), c: new Vector3(), bary: new Vector3(), dir: new Vector3(), local: new Vector3() };

/** Which region is under a hit on a proxy hemisphere. */
function regionFromHit(e: ThreeEvent<PointerEvent | MouseEvent>): RegionSlug | null {
  const mesh = e.object as Mesh;
  const kind = mesh.userData.kind as string;
  if (kind === "cerebellum") return "health";
  if (kind !== "cortex" || !e.face) return null;
  const pos = mesh.geometry.getAttribute("position") as BufferAttribute;
  const dirs = mesh.geometry.getAttribute("aDir") as BufferAttribute;
  const { a, b, c } = e.face;
  tri.a.fromBufferAttribute(pos, a);
  tri.b.fromBufferAttribute(pos, b);
  tri.c.fromBufferAttribute(pos, c);
  mesh.worldToLocal(tri.local.copy(e.point));
  Triangle.getBarycoord(tri.local, tri.a, tri.b, tri.c, tri.bary);
  tri.dir
    .set(0, 0, 0)
    .addScaledVector(tri.a.fromBufferAttribute(dirs, a), tri.bary.x)
    .addScaledVector(tri.b.fromBufferAttribute(dirs, b), tri.bary.y)
    .addScaledVector(tri.c.fromBufferAttribute(dirs, c), tri.bary.z)
    .normalize();
  return regionAt(tri.dir);
}

export function Brain({ groupRef }: { groupRef: React.RefObject<Group | null> }) {
  const quality = useStore((s) => s.quality);
  const detail = quality === "high" ? 96 : 56;

  const geo = useMemo(
    () => ({
      hemisphere: buildHemisphere(detail),
      proxy: buildHemisphere(14),
      cerebellum: buildCerebellum(quality === "high" ? 56 : 32),
      cerebellumProxy: buildCerebellum(8),
      stem: buildStem(),
    }),
    [detail, quality],
  );
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);

  const shared = useMemo(
    () => ({
      uTime: { value: 0 },
      uGlow: { value: new Array(CORTEX_REGIONS.length).fill(0) as number[] },
      uDim: { value: 0 },
      uPulse: { value: 0 },
      uSpeed: { value: 2.2 },
      uEnergy: { value: 1 },
      uSeeds: { value: REGION_SEEDS },
      uBias: { value: REGION_BIAS },
      uColors: { value: CORTEX_REGIONS.map((s) => new Color(regionColor(s))) },
      uPrivate: { value: 1 },
    }),
    [],
  );

  const materials = useMemo(() => {
    const make = (kind: 0 | 1 | 2, seed: [number, number, number], color: string, extra: Record<string, { value: unknown }>) =>
      new ShaderMaterial({
        vertexShader: BRAIN_VERTEX,
        fragmentShader: BRAIN_FRAGMENT,
        defines: { KIND: kind, PRIVATE_INDEX, ...(quality === "high" ? { HQ: "" } : {}) },
        uniforms: {
          ...shared,
          uSeed: { value: new Vector3(...seed) },
          uFreq: { value: 2.55 },
          uBands: { value: 2.2 },
          uDepth: { value: quality === "high" ? 0.04 : 0.028 },
          uBump: { value: 0.085 },
          uOpacity: { value: 1 },
          uColor: { value: new Color(color) },
          uGlowOne: { value: 0 },
          ...extra,
        },
        transparent: true,
        side: kind === 2 ? DoubleSide : FrontSide,
      });
    return {
      right: make(0, [3.1, 7.7, 1.3], "#ffffff", {}),
      left: make(0, [19.4, 2.2, 11.8], "#ffffff", {}),
      cerebellum: make(1, [5.5, 1.1, 9.2], regionColor("health"), { uDepth: { value: 0.014 }, uBump: { value: 0.03 } }),
      stem: make(2, [0, 0, 0], "#7f8cff", { uDepth: { value: 0.006 }, uBump: { value: 0.02 }, uOpacity: { value: 0.5 } }),
    };
  }, [shared, quality]);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  const breathe = useRef<Group>(null);

  useFrame((state, dt) => {
    const s = useStore.getState();
    const focus = focusRegion(s);
    const prefs = s.boot?.preferences;
    const wave = WAVE[prefs?.waveMode ?? "focus"];
    const t = state.clock.elapsedTime;
    shared.uTime.value = t;
    shared.uSpeed.value = MathUtils.damp(shared.uSpeed.value, wave.speed, 2, dt);
    shared.uEnergy.value = MathUtils.damp(shared.uEnergy.value, wave.energy * (prefs?.focusMode ? 0.8 : 1), 2, dt);
    const beat = 0.5 + 0.5 * Math.sin(t * wave.breathe * 1.6);
    shared.uPulse.value = beat;
    shared.uDim.value = MathUtils.damp(shared.uDim.value, focus ? 1 : prefs?.focusMode && prefs.activeWorkspace ? 0.45 : 0, 4, dt);

    const target = (slug: RegionSlug) => {
      if (focus === slug) return 1;
      let g = 0;
      if (s.hover === slug) g = 0.6;
      if (!focus && prefs?.focusMode && prefs.activeWorkspace === slug) g = Math.max(g, 0.55);
      return g;
    };
    const glow = shared.uGlow.value;
    for (let i = 0; i < CORTEX_REGIONS.length; i++) glow[i] = MathUtils.damp(glow[i], target(CORTEX_REGIONS[i]), 7, dt);
    const health = materials.cerebellum.uniforms.uGlowOne;
    health.value = MathUtils.damp(health.value as number, target("health"), 7, dt);

    if (breathe.current) breathe.current.scale.setScalar(1 + 0.011 * Math.sin(t * wave.breathe));
  });

  const setHover = useStore((s) => s.setHover);
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHover(regionFromHit(e));
  };
  const onOut = () => setHover(null);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return; // a drag, not a click
    const region = regionFromHit(e);
    if (!region) return;
    const s = useStore.getState();
    if (region === "private") s.openView("private");
    else s.select(region);
  };

  const proxy = <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} side={DoubleSide} />;

  return (
    <group ref={groupRef}>
      <group ref={breathe}>
        <mesh geometry={geo.hemisphere} material={materials.right} renderOrder={3} />
        <mesh geometry={geo.hemisphere} material={materials.left} scale={[-1, 1, 1]} renderOrder={3} />
        <mesh geometry={geo.cerebellum} material={materials.cerebellum} position={CEREBELLUM_POSITION} renderOrder={2} />
        <mesh geometry={geo.stem} material={materials.stem} position={[0, -0.64, -0.24]} rotation={[-0.32, 0, 0]} renderOrder={1} />

        {/* Low-poly stand-ins that take pointer events; they draw nothing. */}
        <mesh geometry={geo.proxy} userData={{ kind: "cortex" }} onPointerMove={onMove} onPointerOut={onOut} onClick={onClick}>
          {proxy}
        </mesh>
        <mesh geometry={geo.proxy} scale={[-1, 1, 1]} userData={{ kind: "cortex" }} onPointerMove={onMove} onPointerOut={onOut} onClick={onClick}>
          {proxy}
        </mesh>
        <mesh geometry={geo.cerebellumProxy} position={CEREBELLUM_POSITION} userData={{ kind: "cerebellum" }} onPointerMove={onMove} onPointerOut={onOut} onClick={onClick}>
          {proxy}
        </mesh>
      </group>
    </group>
  );
}
