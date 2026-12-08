import { BufferAttribute, BufferGeometry, CapsuleGeometry, IcosahedronGeometry, Vector3 } from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { COMPARTMENT_BY_SLUG, PRIVATE_REGION, type RegionSlug } from "@/lib/compartments";

/**
 * Procedural brain. Each hemisphere starts as a unit sphere and is pushed into
 * a cerebral shape on the CPU: flat medial wall, flattened base, temporal lobe,
 * frontal and occipital taper. Folds (gyri and sulci) are added in the shader.
 *
 * Hemisphere-local axes: +x lateral (away from the midline), +y up, +z front.
 * The left hemisphere is the same geometry mirrored on x, so regions line up.
 */

const A = 0.76; // half width
const B = 0.66; // half height
const C = 1.0; // half length

const ss = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function shapeHemisphere(d: Vector3, out = new Vector3()): Vector3 {
  // A superellipsoid: blunter poles and a fuller profile than a plain ellipsoid.
  const pw = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
  let x = pw(d.x, 0.92) * A;
  let y = pw(d.y, 0.84) * B;
  let z = pw(d.z, 0.8) * C;
  // Medial wall: a smooth max(x, 0) flattens the inner half against the midline.
  x = 0.5 * (x + Math.sqrt(x * x + 0.008)) + 0.012;
  const lateral = ss(0.06, 0.45, x);
  if (y < 0) y *= 0.74;
  const low = ss(0.02, -0.28, y);
  // Temporal lobe hangs below and slightly outside the front-middle.
  const temporal = Math.exp(-(((z - 0.16) / 0.42) ** 2)) * low;
  y -= 0.2 * temporal * (0.3 + 0.7 * lateral);
  x += 0.05 * temporal * lateral;
  // The base lifts at the back to make room for the cerebellum.
  y += 0.15 * ss(-0.28, -0.85, z) * low;
  // Frontal and occipital poles are narrower than the middle.
  x *= 1 - 0.2 * ss(0.2, 1.0, z) - 0.15 * ss(-0.3, -1.0, z);
  if (y > 0) y *= 1 - 0.1 * ss(0.45, 1.0, z) - 0.06 * ss(-0.5, -1.0, z);
  // The crown sits a little behind centre.
  z -= 0.07 * Math.max(y, 0);
  return out.set(x, y, z);
}

/** Cortex regions, in shader order. Health lives on the cerebellum instead. */
export const CORTEX_REGIONS: RegionSlug[] = ["goals", "ideas", "work", "people", "travel", "personal", "memories", "learning", "private"];
export const PRIVATE_INDEX = CORTEX_REGIONS.indexOf("private");

/** Eight wedges around the lateral surface, with the Private Zone at the centre. */
export const REGION_SEEDS: Vector3[] = CORTEX_REGIONS.map((slug, i) => {
  if (slug === "private") return new Vector3(1, 0.06, -0.02).normalize();
  const theta = (i / 8) * Math.PI * 2;
  return new Vector3(0.42, Math.sin(theta) * 0.9, Math.cos(theta) * 0.9).normalize();
});
/** Shrinks a region: its score is reduced before the nearest-seed comparison. */
export const REGION_BIAS: number[] = CORTEX_REGIONS.map((slug) => (slug === "private" ? 0.2 : 0));

export function regionColor(slug: RegionSlug): string {
  return slug === "private" ? PRIVATE_REGION.color : COMPARTMENT_BY_SLUG[slug].color;
}

/** Same nearest-seed rule as the shader, for picking. */
export function regionAt(dir: Vector3): RegionSlug {
  let best = -Infinity;
  let index = 0;
  for (let i = 0; i < REGION_SEEDS.length; i++) {
    const s = dir.dot(REGION_SEEDS[i]) - REGION_BIAS[i];
    if (s > best) {
      best = s;
      index = i;
    }
  }
  return CORTEX_REGIONS[index];
}

export function buildHemisphere(detail: number): BufferGeometry {
  const ico = new IcosahedronGeometry(1, detail);
  ico.deleteAttribute("uv");
  ico.deleteAttribute("normal");
  const g = mergeVertices(ico, 1e-5);
  ico.dispose();
  const pos = g.getAttribute("position") as BufferAttribute;
  const dirs = new Float32Array(pos.count * 3);
  const d = new Vector3();
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    dirs.set([d.x, d.y, d.z], i * 3);
    shapeHemisphere(d, p);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.setAttribute("aDir", new BufferAttribute(dirs, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export const CEREBELLUM_POSITION = new Vector3(0, -0.43, -0.56);

export function buildCerebellum(detail: number): BufferGeometry {
  const ico = new IcosahedronGeometry(1, detail);
  ico.deleteAttribute("uv");
  ico.deleteAttribute("normal");
  const g = mergeVertices(ico, 1e-5);
  ico.dispose();
  const pos = g.getAttribute("position") as BufferAttribute;
  const dirs = new Float32Array(pos.count * 3);
  const d = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    dirs.set([d.x, d.y, d.z], i * 3);
    const x = d.x * 0.54;
    // A shallow groove down the middle separates the two lobes.
    const pinch = 1 - 0.2 * Math.exp(-((x / 0.07) ** 2));
    pos.setXYZ(i, x, d.y * 0.24 * pinch * (d.y > 0 ? 0.85 : 1), d.z * 0.34 * pinch);
  }
  g.setAttribute("aDir", new BufferAttribute(dirs, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function buildStem(): BufferGeometry {
  const g = new CapsuleGeometry(0.115, 0.36, 6, 28);
  const pos = g.getAttribute("position") as BufferAttribute;
  const dirs = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // Taper toward the bottom.
    const k = 0.74 + 0.34 * ss(-0.3, 0.3, y);
    pos.setXYZ(i, pos.getX(i) * k, y, pos.getZ(i) * k);
    dirs.set([pos.getX(i), y, pos.getZ(i)], i * 3);
  }
  g.setAttribute("aDir", new BufferAttribute(dirs, 3));
  g.computeVertexNormals();
  return g;
}

/** Surface point at the middle of a region, in hemisphere-local space. */
export function regionAnchor(slug: RegionSlug): Vector3 {
  if (slug === "health") return new Vector3(0.34, -0.5, -0.8);
  return shapeHemisphere(REGION_SEEDS[CORTEX_REGIONS.indexOf(slug)]);
}

export const ALL_REGIONS: RegionSlug[] = [...CORTEX_REGIONS, "health"];
