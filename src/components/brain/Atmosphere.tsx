"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, Group, MathUtils, ShaderMaterial, Vector3 } from "three";
import { useStore } from "@/store";
import { DUST_FRAGMENT, DUST_VERTEX, NET_FRAGMENT, NET_VERTEX } from "./shaders";
import { regionAt, regionColor, shapeHemisphere } from "./shape";

/** Small deterministic PRNG so the network looks the same on every load. */
function mulberry(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Glowing connections inside the cortex, with signals travelling along them. */
export function NeuralNet() {
  const quality = useStore((s) => s.quality);
  const { lines, signals } = useMemo(() => {
    const rand = mulberry(7);
    const count = quality === "high" ? 300 : 150;
    const nodes: { p: Vector3; c: Color; side: number }[] = [];
    const d = new Vector3();
    for (let i = 0; i < count; i++) {
      d.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
      if (d.lengthSq() > 1 || d.lengthSq() < 0.01) {
        i--;
        continue;
      }
      d.normalize();
      const p = shapeHemisphere(d).multiplyScalar(0.3 + 0.62 * Math.cbrt(rand()));
      const side = i % 2 ? 1 : -1;
      p.x *= side;
      nodes.push({ p, c: new Color(regionColor(regionAt(d))), side });
    }
    const edges: [number, number][] = [];
    for (let i = 0; i < nodes.length; i++) {
      const near = nodes
        .map((n, j) => ({ j, dist: n.p.distanceToSquared(nodes[i].p), cross: n.side !== nodes[i].side }))
        .filter((n) => n.j !== i && (!n.cross || (Math.abs(nodes[i].p.x) < 0.22 && n.dist < 0.12)))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 2);
      for (const n of near) if (n.j > i || !near.some((m) => m.j === i)) edges.push([i, n.j]);
    }
    const pos = new Float32Array(edges.length * 6);
    const col = new Float32Array(edges.length * 6);
    edges.forEach(([a, b], k) => {
      pos.set([...nodes[a].p.toArray(), ...nodes[b].p.toArray()], k * 6);
      col.set([...nodes[a].c.toArray(), ...nodes[b].c.toArray()], k * 6);
    });
    const lines = new BufferGeometry();
    lines.setAttribute("position", new BufferAttribute(pos, 3));
    lines.setAttribute("color", new BufferAttribute(col, 3));

    const n = Math.floor(edges.length * 0.75);
    const start = new Float32Array(n * 3);
    const end = new Float32Array(n * 3);
    const phase = new Float32Array(n * 2);
    const color = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const [a, b] = edges[Math.floor(rand() * edges.length)];
      const flip = rand() > 0.5;
      start.set((flip ? nodes[b] : nodes[a]).p.toArray(), k * 3);
      end.set((flip ? nodes[a] : nodes[b]).p.toArray(), k * 3);
      phase.set([rand(), 0.12 + rand() * 0.3], k * 2);
      color.set(nodes[a].c.toArray(), k * 3);
    }
    const signals = new BufferGeometry();
    signals.setAttribute("position", new BufferAttribute(start, 3));
    signals.setAttribute("aEnd", new BufferAttribute(end, 3));
    signals.setAttribute("aPhase", new BufferAttribute(phase, 2));
    signals.setAttribute("aColor", new BufferAttribute(color, 3));
    return { lines, signals };
  }, [quality]);
  useEffect(
    () => () => {
      lines.dispose();
      signals.dispose();
    },
    [lines, signals],
  );

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: NET_VERTEX,
        fragmentShader: NET_FRAGMENT,
        uniforms: { uTime: { value: 0 }, uSize: { value: 0 }, uSpeed: { value: 1 } },
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  useFrame((state, dt) => {
    const mode = useStore.getState().boot?.preferences.waveMode ?? "focus";
    const speed = { focus: 1, creative: 1.7, relax: 0.55, deep: 0.35 }[mode];
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uSpeed.value = MathUtils.damp(material.uniforms.uSpeed.value, speed, 2, dt);
    material.uniforms.uSize.value = 0.11 * state.size.height * state.viewport.dpr;
  });

  return (
    <group>
      <lineSegments geometry={lines} renderOrder={0}>
        <lineBasicMaterial vertexColors transparent opacity={0.34} blending={AdditiveBlending} depthWrite={false} />
      </lineSegments>
      <points geometry={signals} material={material} renderOrder={0} frustumCulled={false} />
    </group>
  );
}

/** A soft core of light that swells with the breathing rhythm. */
export function InnerGlow() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uPulse: { value: 0 }, uA: { value: new Color("#7c4dff") }, uB: { value: new Color("#2f7bff") } },
        vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `uniform float uPulse; uniform vec3 uA; uniform vec3 uB; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){ float f=pow(max(dot(normalize(vN),normalize(vV)),0.0),2.6);
            vec3 c=mix(uB,uA,smoothstep(-0.5,0.5,vP.y+vP.z*0.4));
            gl_FragColor=vec4(c*f*(0.42+0.2*uPulse),1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment> }`,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  useFrame((state) => {
    material.uniforms.uPulse.value = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 1.5);
  });
  return (
    <mesh material={material} scale={[0.95, 0.62, 1.15]} position={[0, 0.02, -0.02]} renderOrder={0}>
      <sphereGeometry args={[0.8, 48, 32]} />
    </mesh>
  );
}

/** Drifting motes in the room around the brain. */
export function Dust() {
  const quality = useStore((s) => s.quality);
  const geometry = useMemo(() => {
    const rand = mulberry(42);
    const n = quality === "high" ? 900 : 380;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const r = 1.9 + rand() * 6.5;
      const a = rand() * Math.PI * 2;
      pos.set([Math.cos(a) * r, (rand() * 2 - 1) * 3.5, Math.sin(a) * r], i * 3);
      seed.set([rand(), rand(), rand(), rand()], i * 4);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new BufferAttribute(seed, 4));
    return g;
  }, [quality]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: DUST_VERTEX,
        fragmentShader: DUST_FRAGMENT,
        uniforms: { uTime: { value: 0 }, uSize: { value: 0 } },
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uSize.value = 0.022 * state.size.height * state.viewport.dpr;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-1} />;
}

/** Holographic rings under the brain, and a faint column of light. */
export function Pedestal() {
  const rings = useRef<Group>(null);
  const beam = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main(){ float edge=pow(abs(dot(normalize(vN),normalize(vV))),1.6);
            float fall=pow(1.0-vUv.y,2.2);
            float bands=0.75+0.25*sin(vUv.y*60.0-uTime*1.2);
            gl_FragColor=vec4(vec3(0.32,0.42,1.0)*edge*fall*bands*0.035,1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment> }`,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: BackSide,
      }),
    [],
  );
  const disc = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform float uTime; varying vec2 vUv;
          void main(){ vec2 p=vUv-0.5; float r=length(p)*2.0; float a=atan(p.y,p.x);
            float glow=pow(max(1.0-r,0.0),2.6)*0.12;
            float ring=smoothstep(0.012,0.0,abs(r-0.62))*0.9+smoothstep(0.006,0.0,abs(r-0.8))*0.6+smoothstep(0.005,0.0,abs(r-0.42))*0.45;
            float ticks=smoothstep(0.02,0.0,abs(r-0.71))*step(0.55,fract(a*14.0/6.2831853+uTime*0.03));
            float sweep=pow(max(0.0,sin(a-uTime*0.5)),24.0)*smoothstep(0.82,0.3,r)*step(r,0.82)*0.35;
            vec3 c=mix(vec3(0.55,0.35,1.0),vec3(0.25,0.6,1.0),r);
            gl_FragColor=vec4(c*(glow+ring*0.35+ticks*0.25+sweep*0.5),1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment> }`,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  useFrame((state) => {
    beam.uniforms.uTime.value = state.clock.elapsedTime;
    disc.uniforms.uTime.value = state.clock.elapsedTime;
  });
  return (
    <group position={[0, -1.62, 0]} ref={rings}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={disc} renderOrder={-2}>
        <planeGeometry args={[5.2, 5.2]} />
      </mesh>
      <mesh position={[0, 1.25, 0]} material={beam} renderOrder={-2}>
        <cylinderGeometry args={[1.5, 1.05, 2.5, 48, 1, true]} />
      </mesh>
    </group>
  );
}

/** Dark room with a little colour in it, so the canvas is never flat black. */
export function Backdrop() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: `varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `varying vec3 vP;
          void main(){ vec3 base=vec3(0.0010,0.0011,0.0030);
            float up=smoothstep(-0.9,0.7,vP.y);
            vec3 c=base+vec3(0.0050,0.0022,0.0125)*pow(1.0-abs(vP.y),3.0)+vec3(0.0004,0.0012,0.0035)*up;
            gl_FragColor=vec4(c,1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment> }`,
        side: BackSide,
        depthWrite: false,
      }),
    [],
  );
  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[40, 32, 16]} />
    </mesh>
  );
}
