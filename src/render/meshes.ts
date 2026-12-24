// 둥근 형태 메시 (충돌 모양과 같은 몸체, 부품·포즈 장식 조회표, 얼굴, 고스트)
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BodyDef, PartKind, PoseKind, ShapeDef, SolidDef } from '../sim/data/parts';
import type { Vec3 } from '../sim/math';
import { bodyPose } from '../sim/run';
import { DEFAULT_FIXTURE, FACE_COLORS, FIXTURE_COLORS, HELMET_COLORS, PART_COLORS, PLAYER_COLORS, PROP_COLORS, SCENE_COLORS, type Tone } from './palette';

export interface BodyStyle {
  kind: string;
  tone: Tone;
  player: number | null;
}

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const geometries = new Map<string, THREE.BufferGeometry>();
const materials = new Map<string, THREE.MeshStandardMaterial>();
let vertexMaterial: THREE.MeshStandardMaterial | null = null;

export function cachedGeometry(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geometry = geometries.get(key);
  if (!geometry) {
    geometry = create();
    geometries.set(key, geometry);
  }
  return geometry;
}

export function solidMaterial(color: string, roughness = 0.45, emissive = 0): THREE.MeshStandardMaterial {
  const key = `${color}:${roughness}:${emissive}`;
  let material = materials.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, emissive: color, emissiveIntensity: emissive });
    materials.set(key, material);
  }
  return material;
}

export function paintedMaterial(): THREE.MeshStandardMaterial {
  if (!vertexMaterial) vertexMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0 });
  return vertexMaterial;
}

export function disposeOwned(root: THREE.Object3D): void {
  const shared = new Set<unknown>([...geometries.values(), ...materials.values(), vertexMaterial]);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const owned of [o.geometry, o.material].flat()) if (!shared.has(owned)) owned.dispose();
  });
}

export function ghostMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, emissive: color, emissiveIntensity: 0.3 });
}

export function roundedBox(w: number, h: number, d: number, radius = 0.05): THREE.BufferGeometry {
  const r = Math.min(radius, Math.min(w, h, d) / 4);
  return new RoundedBoxGeometry(w, h, d, 3, r);
}

export function roundedCylinder(radius: number, height: number, bevel = 0.02, segments = 28): THREE.BufferGeometry {
  const b = Math.min(bevel, radius / 2, height / 2);
  const h = height / 2;
  const points: THREE.Vector2[] = [new THREE.Vector2(0.0001, -h)];
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    points.push(new THREE.Vector2(radius - b + Math.sin(a) * b, -h + b - Math.cos(a) * b));
  }
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    points.push(new THREE.Vector2(radius - b + Math.cos(a) * b, h - b + Math.sin(a) * b));
  }
  points.push(new THREE.Vector2(0.0001, h));
  return new THREE.LatheGeometry(points, segments);
}

export interface HullBall {
  c: THREE.Vector3;
  r: number;
}

export function ballHull(balls: HullBall[], extra: THREE.Vector3[] = []): THREE.BufferGeometry {
  const directions = [...extra, ...[[0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new THREE.Vector3(x, y, z))];
  const ico = new THREE.IcosahedronGeometry(1, 2);
  const seen = new Set<string>();
  const v = new THREE.Vector3();
  for (let i = 0; i < ico.attributes.position.count; i++) {
    v.fromBufferAttribute(ico.attributes.position, i).normalize();
    const key = v.toArray().map((n) => n.toFixed(3)).join();
    if (seen.has(key)) continue;
    seen.add(key);
    directions.push(v.clone());
  }
  const geometry: THREE.BufferGeometry = new ConvexGeometry(balls.flatMap((b) => directions.map((d) => b.c.clone().addScaledVector(d, b.r))));
  const position = geometry.attributes.position;
  const normals = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    let best = balls[0];
    let error = Infinity;
    for (const b of balls) {
      const e = Math.abs(p.distanceTo(b.c) - b.r);
      if (e < error) [best, error] = [b, e];
    }
    p.sub(best.c).normalize().toArray(normals, i * 3);
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geometry;
}

export interface WedgeRounding {
  top: number;
  back: number;
  plan: number;
}

function backCorners(halfLength: number, halfWidth: number, radius: number, plan: number): { x: number; z: number }[] {
  const bend = Math.max(0, plan - radius);
  const steps = bend > 0 ? 5 : 0;
  const corners: { x: number; z: number }[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= steps; i++) {
      const a = steps ? (i / steps) * (Math.PI / 2) : 0;
      corners.push({ x: -halfLength + radius + bend * (1 - Math.cos(a)), z: side * (halfWidth - radius - bend * (1 - Math.sin(a))) });
    }
  }
  return corners;
}

export function roundedWedge(halfLength: number, height: number, halfWidth: number, rounding: WedgeRounding = { top: 0.02, back: 0.03, plan: 0 }): THREE.BufferGeometry {
  const L = halfLength;
  const H = height;
  const f = slopeFrame(L, H);
  const tip = 0.004;
  const tipX = L - (tip * (f.length + 2 * L)) / H;
  const balls: HullBall[] = [-1, 1].map((side) => ({ c: new THREE.Vector3(tipX, tip, side * (halfWidth - tip)), r: tip }));
  for (const c of backCorners(L, halfWidth, rounding.back, rounding.plan)) balls.push({ c: new THREE.Vector3(c.x, rounding.back, c.z), r: rounding.back });
  for (const c of backCorners(L, halfWidth, rounding.top, rounding.plan)) balls.push({ c: new THREE.Vector3(c.x, f.under(c.x, rounding.top), c.z), r: rounding.top });
  return ballHull(balls, [f.normal]);
}

interface SlopeFrame {
  length: number;
  angle: number;
  normal: THREE.Vector3;
  at: (x: number, lift?: number) => { x: number; y: number };
  under: (x: number, radius: number) => number;
}

function slopeFrame(L: number, H: number): SlopeFrame {
  const length = Math.sqrt(H * H + 4 * L * L);
  const normal = new THREE.Vector3(H / length, (2 * L) / length, 0);
  const surface = (x: number) => (H * (L - x)) / (2 * L);
  return {
    length,
    normal,
    angle: -Math.atan2(H, 2 * L),
    at: (x, lift = 0) => ({ x: x + normal.x * lift, y: surface(x) + normal.y * lift }),
    under: (x, radius) => surface(x) - (radius * length) / (2 * L),
  };
}

export function fittedCapsule(hx: number, hy: number, hz: number): THREE.BufferGeometry {
  const r = Math.min(hx, hz);
  const geometry = new THREE.CapsuleGeometry(r, Math.max(0.001, 2 * (hy - r)), 10, 24);
  geometry.scale(hx / r, 1, hz / r);
  return geometry;
}

export type Surface = (y: number, arc: number) => THREE.Vector3;

export function surfacePatch(surface: Surface, y: number, arc: number, halfY: number, halfArc: number, lift = 0.004): THREE.BufferGeometry {
  const rings = 6;
  const segments = 28;
  const step = 0.004;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const add = (py: number, pa: number) => {
    const up = surface(py + step, pa).sub(surface(py - step, pa));
    const side = surface(py, pa + step).sub(surface(py, pa - step));
    const n = up.cross(side).normalize();
    surface(py, pa).addScaledVector(n, lift).toArray(positions, positions.length);
    n.toArray(normals, normals.length);
  };
  add(y, arc);
  for (let r = 1; r <= rings; r++) {
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      add(y + (Math.sin(a) * halfY * r) / rings, arc + (Math.cos(a) * halfArc * r) / rings);
    }
  }
  const at = (r: number, i: number) => (r === 0 ? 0 : 1 + (r - 1) * segments + (i % segments));
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < segments; i++) {
      indices.push(at(r, i), at(r + 1, i + 1), at(r + 1, i));
      if (r > 0) indices.push(at(r, i), at(r, i + 1), at(r + 1, i + 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

export function capsuleSurface(hx: number, hy: number, hz: number): Surface {
  const r = Math.min(hx, hz);
  return (y, arc) => {
    const over = Math.max(0, Math.abs(y) - (hy - r));
    const ring = Math.sqrt(Math.max(0.0001, r * r - over * over));
    const a = arc / r;
    return new THREE.Vector3((Math.cos(a) * ring * hx) / r, y, (Math.sin(a) * ring * hz) / r);
  };
}

const flatSurface: Surface = (y, arc) => new THREE.Vector3(0, y, arc);

function ballSurface(r: number): Surface {
  return (y, arc) => {
    const ring = Math.sqrt(Math.max(0.0001, r * r - y * y));
    return new THREE.Vector3(Math.cos(arc / r) * ring, y, Math.sin(arc / r) * ring);
  };
}

function ribbon(points: THREE.Vector2[], halfWidth: number, thickness: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const quad = (a: THREE.Vector3[], n: THREE.Vector3[]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      a[i].toArray(positions, positions.length);
      n[i].toArray(normals, normals.length);
    }
  };
  const out = points.map((_, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    return new THREE.Vector3(b.y - a.y, a.x - b.x, 0).normalize();
  });
  const outer = points.map((p, i) => new THREE.Vector3(p.x, p.y, 0).addScaledVector(out[i], thickness));
  const inner = points.map((p) => new THREE.Vector3(p.x, p.y, 0));
  const shift = (v: THREE.Vector3, z: number) => new THREE.Vector3(v.x, v.y, z);
  for (let i = 0; i + 1 < points.length; i++) {
    quad([shift(outer[i], halfWidth), shift(outer[i], -halfWidth), shift(outer[i + 1], -halfWidth), shift(outer[i + 1], halfWidth)], [out[i], out[i], out[i + 1], out[i + 1]]);
    for (const side of [-1, 1]) {
      const n = new THREE.Vector3(0, 0, side);
      const edge = [shift(inner[i], side * halfWidth), shift(inner[i + 1], side * halfWidth), shift(outer[i + 1], side * halfWidth), shift(outer[i], side * halfWidth)];
      quad(side > 0 ? edge.reverse() : edge, [n, n, n, n]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

export function helmetGeometry(radius: number, height: number, brim: number): THREE.BufferGeometry {
  const power = 2.3;
  const dome: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    dome.push(new THREE.Vector2(i === steps ? 0.0001 : radius * Math.pow(Math.cos(a), 2 / power), height * Math.pow(Math.sin(a), 2 / power)));
  }
  const t = 0.009;
  const rim = [
    [radius - 0.02, -t],
    [radius + brim - t, -t],
    [radius + brim - 0.002, -t / 2],
    [radius + brim, 0],
    [radius + brim - 0.002, t / 2],
    [radius + brim - t, t],
    [radius + 0.001, t],
    [radius, t + 0.001],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const cap = new THREE.LatheGeometry([...rim, ...dome.filter((p) => p.y > t + 0.002)], 40);
  const front = dome.filter((p) => p.y > t);
  const ridge = ribbon([...front.map((p) => new THREE.Vector2(p.x, p.y)), ...front.slice(0, -1).reverse().map((p) => new THREE.Vector2(-p.x, p.y))], radius * 0.13, 0.012);
  return mergePainted([painted(cap, HELMET_COLORS.main), painted(ridge, HELMET_COLORS.accent)]);
}

function lyingHelmet(L: number, H: number, W: number): THREE.BufferGeometry {
  const f = slopeFrame(L, H);
  const r = 0.034;
  const shell = 0.02;
  const edge = -0.41;
  const corners = [...backCorners(L, W, r, 0.16), { x: edge, z: W - r }, { x: edge, z: r - W }];
  const cap = corners.flatMap((c) => [0, 0.17].map((drop) => ({ c: new THREE.Vector3(c.x, f.under(c.x, r) - drop, c.z), r: r + shell })));
  const thin = 0.011;
  const collar = [-1, 1].flatMap((side) => [
    { c: new THREE.Vector3(f.at(edge, shell + 0.014).x, f.at(edge, shell + 0.014).y, side * (W + 0.012)), r: thin },
    { c: new THREE.Vector3(f.at(edge, -0.2).x, f.at(edge, -0.2).y, side * (W + 0.034)), r: thin },
    { c: new THREE.Vector3(f.at(edge, -0.03).x, f.at(edge, -0.03).y, side * (W + 0.034)), r: thin },
  ]);
  const stripe = [-1, 1].flatMap((side) =>
    [edge, -L + 0.06].map((x) => ({ c: new THREE.Vector3(x, f.under(x, r), side * 0.02), r: r + shell + 0.01 })).concat([{ c: new THREE.Vector3(-L + r, f.under(-L + r, r) - 0.15, side * 0.02), r: r + shell + 0.01 }]),
  );
  return mergePainted([
    painted(ballHull(cap, [f.normal]), HELMET_COLORS.main),
    painted(ballHull(collar, [f.normal]), HELMET_COLORS.main),
    painted(ballHull(stripe, [f.normal]), HELMET_COLORS.accent),
  ]);
}

function drapedHelmet(halfX: number, top: number, halfZ: number): THREE.BufferGeometry {
  const box = (x: number, z: number, heights: number[], r: number) =>
    heights.flatMap((y) => [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ c: new THREE.Vector3(sx * x, y, sz * z), r }))));
  const cap = [...box(halfX - 0.055, halfZ - 0.08, [top - 0.03], 0.07), ...box(halfX - 0.03, halfZ - 0.04, [top - 0.1], 0.05)];
  const brim = box(halfX + 0.032, halfZ + 0.03, [top - 0.13], 0.014);
  const ridge = [...box(halfX - 0.055, 0.012, [top - 0.03], 0.082), ...box(halfX - 0.03, 0.012, [top - 0.1], 0.06)];
  return mergePainted([painted(ballHull(cap), HELMET_COLORS.main), painted(ballHull(brim), HELMET_COLORS.main), painted(ballHull(ridge), HELMET_COLORS.accent)]);
}

export function placed(geometry: THREE.BufferGeometry, p: Place): THREE.BufferGeometry {
  const g = geometry.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0)),
    new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1),
  );
  return g.applyMatrix4(m);
}

export function painted(geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  const c = new THREE.Color(color);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.morphAttributes = {};
  return g;
}

export function mergePainted(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('merge failed');
  return merged;
}

function shapeGeometry(shape: ShapeDef): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  if (shape.type === 'box') g = roundedBox(shape.half.x * 2, shape.half.y * 2, shape.half.z * 2);
  else if (shape.type === 'ball') g = new THREE.SphereGeometry(shape.radius, 28, 20);
  else if (shape.type === 'cylinder') g = roundedCylinder(shape.radius, shape.halfHeight * 2);
  else g = roundedWedge(shape.halfLength, shape.height, shape.halfWidth);
  return shape.offset ? placed(g, { x: shape.offset.x, y: shape.offset.y, z: shape.offset.z }) : g;
}

type SolidBuilder = (def: BodyDef, tone: Tone) => THREE.BufferGeometry;

const SOLID_BUILDERS: Record<string, SolidBuilder> = {
  'fan/housing': (_def, tone) =>
    mergePainted([
      painted(placed(roundedBox(0.4, 0.08, 0.4, 0.03), { y: 0.04 }), tone.main),
      painted(placed(roundedCylinder(0.035, 0.6, 0.01, 18), { y: 0.38 }), tone.accent),
      painted(placed(roundedCylinder(0.2, 0.16, 0.05, 36), { y: 0.78, rz: Math.PI / 2 }), tone.main),
    ]),
  'cat/cat': (_def, tone) =>
    mergePainted([
      painted(placed(new THREE.SphereGeometry(1, 28, 20), { x: -0.045, y: -0.045, sx: 0.125, sy: 0.095, sz: 0.118 }), tone.main),
      painted(placed(new THREE.SphereGeometry(1, 28, 20), { x: 0.045, y: 0.035, sx: 0.12, sy: 0.105, sz: 0.165 }), tone.main),
    ]),
  'pillar/body': (_def, tone) => painted(fittedCapsule(0.22, 0.6, 0.18), tone.main),
  'slope/body': (_def, tone) => painted(roundedWedge(0.6, 0.55, 0.23, { top: 0.034, back: 0.05, plan: 0.16 }), tone.main),
  'bumper/body': (_def, tone) => painted(roundedBox(0.28, 1.1, 1.2, 0.07), tone.main),
};

const BODY_TONES: Record<string, Tone> = {
  'seesaw/ball': PART_COLORS.ping_pong_ball,
};

function solidGeometry(key: string, def: BodyDef, tone: Tone): THREE.BufferGeometry {
  const cacheKey = `solid:${key}:${tone.main}:${tone.accent}`;
  return cachedGeometry(cacheKey, () => {
    const custom = SOLID_BUILDERS[key];
    if (custom) return custom(def, tone);
    return mergePainted(def.shapes.map((s) => painted(shapeGeometry(s), tone.main)));
  });
}

class DecorBuilder {
  private readonly parts: THREE.BufferGeometry[] = [];

  constructor(
    readonly group: THREE.Group,
    readonly tone: Tone,
    private readonly build: boolean,
  ) {}

  add(geometry: THREE.BufferGeometry, color: string, place: Place = {}): void {
    if (this.build) this.parts.push(painted(placed(geometry, place), color));
  }

  addColored(geometry: THREE.BufferGeometry): void {
    if (this.build) this.parts.push(geometry);
  }

  finish(key: string): void {
    const geometry = cachedGeometry(key, () => mergePainted(this.parts));
    const mesh = new THREE.Mesh(geometry, paintedMaterial());
    mesh.name = 'decor';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}

const unitSphere = () => cachedGeometry('unit-sphere', () => new THREE.SphereGeometry(1, 16, 12));

function flatSphere(b: DecorBuilder, color: string, r: number, place: Place): void {
  b.add(unitSphere(), color, { ...place, sx: (place.sx ?? 1) * r, sy: (place.sy ?? 1) * r, sz: (place.sz ?? 1) * r });
}

export interface FaceSpec {
  key: string;
  surface: Surface;
  skin: string;
  y: number;
  spread: number;
  eye: number;
  cheekY: number;
  cheekSpread: number;
  mouthY: number;
  mouthSize: number;
}

const PUPIL_RATIO = 0.58;

function faceMesh(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, place: Place): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(place.x ?? 0, place.y ?? 0, place.z ?? 0);
  mesh.rotation.set(place.rx ?? 0, place.ry ?? 0, place.rz ?? 0);
  mesh.scale.set(place.sx ?? 1, place.sy ?? 1, place.sz ?? 1);
  mesh.castShadow = false;
  return mesh;
}

export function addFace(parent: THREE.Object3D, s: FaceSpec): void {
  const eyeGeometry = cachedGeometry(`eye:${s.eye}`, () => new THREE.SphereGeometry(s.eye, 24, 16));
  const pupilGeometry = cachedGeometry(`pupil:${s.eye}`, () => new THREE.SphereGeometry(s.eye * PUPIL_RATIO, 20, 14));
  const shineGeometry = cachedGeometry(`shine:${s.eye}`, () => new THREE.SphereGeometry(s.eye * 0.2, 12, 8));
  const lidGeometry = cachedGeometry(`lid:${s.eye}`, () => new THREE.SphereGeometry(s.eye * 1.07, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2));
  const arc = cachedGeometry(`arc:${s.eye}`, () => new THREE.TorusGeometry(s.eye * 0.62, s.eye * 0.14, 8, 20, Math.PI));
  const mouthArc = cachedGeometry(`mouth-arc:${s.mouthSize}`, () => new THREE.TorusGeometry(s.mouthSize, s.mouthSize * 0.2, 8, 20, Math.PI));
  const mouthOpen = cachedGeometry(`mouth-open:${s.mouthSize}`, () => new THREE.SphereGeometry(s.mouthSize * 1.35, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2));
  const mouthLine = cachedGeometry(`mouth-line:${s.mouthSize}`, () => roundedBox(s.mouthSize * 0.3, s.mouthSize * 0.36, s.mouthSize * 2.1, 0.01));
  const mouthRound = cachedGeometry(`mouth-round:${s.mouthSize}`, () => new THREE.SphereGeometry(s.mouthSize * 1.25, 20, 14));
  const white = solidMaterial(FACE_COLORS.white, 0.25, 0.12);
  const dark = solidMaterial(FACE_COLORS.pupil, 0.3);
  const eyeAt = s.surface(s.y, s.spread);
  const eyeX = eyeAt.x - s.eye * 0.2;
  const lineX = eyeX + s.eye * 0.35;
  for (const [side, suffix] of [[-1, 'L'], [1, 'R']] as const) {
    const z = side * eyeAt.z;
    parent.add(faceMesh(`eye${suffix}`, eyeGeometry, white, { x: eyeX, y: s.y, z, sx: 0.55 }));
    const pupil = faceMesh(`pupil${suffix}`, pupilGeometry, dark, { x: eyeX + s.eye * 0.4, y: s.y, z, sx: 0.5 });
    pupil.userData.home = pupil.position.clone();
    pupil.add(faceMesh(`shine${suffix}`, shineGeometry, solidMaterial(FACE_COLORS.shine, 0.2, 0.7), { x: s.eye * 0.46, y: s.eye * 0.24, z: s.eye * 0.18 }));
    parent.add(pupil);
    parent.add(faceMesh(`lid${suffix}`, lidGeometry, solidMaterial(s.skin, 0.45), { x: eyeX, y: s.y + s.eye * 0.12, z, rx: side * 0.42, sx: 0.72 }));
    parent.add(faceMesh(`happy${suffix}`, arc, dark, { x: lineX, y: s.y - s.eye * 0.2, z, ry: Math.PI / 2 }));
    parent.add(faceMesh(`shut${suffix}`, arc, dark, { x: lineX, y: s.y + s.eye * 0.2, z, ry: Math.PI / 2, rz: Math.PI }));
    const cheek = cachedGeometry(`cheek:${s.key}:${suffix}`, () => surfacePatch(s.surface, s.cheekY, side * s.cheekSpread, s.eye * 0.4, s.eye * 0.55, 0.003));
    parent.add(faceMesh(`cheek${suffix}`, cheek, solidMaterial(FACE_COLORS.cheek, 0.6), {}));
  }
  const mouthX = s.surface(s.mouthY, 0).x;
  const mouths: [string, THREE.BufferGeometry, THREE.Material, Place][] = [
    ['mouthSmile', mouthArc, dark, { x: mouthX, y: s.mouthY + s.mouthSize * 0.5, ry: Math.PI / 2, rz: Math.PI }],
    ['mouthOpen', mouthOpen, solidMaterial(FACE_COLORS.mouthInside, 0.5), { x: mouthX - s.mouthSize * 0.15, y: s.mouthY + s.mouthSize * 0.65, sx: 0.5 }],
    ['mouthSad', mouthArc, dark, { x: mouthX, y: s.mouthY - s.mouthSize * 0.4, ry: Math.PI / 2 }],
    ['mouthLine', mouthLine, dark, { x: mouthX, y: s.mouthY }],
    ['mouthRound', mouthRound, solidMaterial(FACE_COLORS.mouthInside, 0.5), { x: mouthX, y: s.mouthY, sx: 0.5 }],
  ];
  for (const [name, geometry, material, place] of mouths) parent.add(faceMesh(name, geometry, material, place));
  setFace(parent, { mouth: 'smile', eyes: 'open', look: { y: 0, z: 0 } });
}

export type EyeMode = 'open' | 'sad' | 'happy' | 'shut';

export interface FaceState {
  mouth: 'smile' | 'open' | 'sad' | 'line' | 'round';
  eyes: EyeMode;
  look: { y: number; z: number };
}

const MOUTHS: Record<string, FaceState['mouth']> = { mouthSmile: 'smile', mouthOpen: 'open', mouthSad: 'sad', mouthLine: 'line', mouthRound: 'round' };
const EYE_NODES: Record<string, EyeMode[]> = {
  eye: ['open', 'sad'],
  pupil: ['open', 'sad'],
  lid: ['sad'],
  happy: ['happy'],
  shut: ['shut'],
};

export function setFace(root: THREE.Object3D, state: FaceState): void {
  for (const [name, mouth] of Object.entries(MOUTHS)) {
    const node = root.getObjectByName(name);
    if (node) node.visible = mouth === state.mouth;
  }
  for (const [name, modes] of Object.entries(EYE_NODES)) {
    for (const suffix of ['L', 'R']) {
      const node = root.getObjectByName(name + suffix);
      if (!node) continue;
      node.visible = modes.includes(state.eyes);
      const home = node.userData.home as THREE.Vector3 | undefined;
      if (home) node.position.set(home.x, home.y + state.look.y, home.z + state.look.z);
    }
  }
}

export function shownMouth(root: THREE.Object3D): FaceState['mouth'] | null {
  return Object.entries(MOUTHS).find(([name]) => root.getObjectByName(name)?.visible)?.[1] ?? null;
}

type DecorFn = (b: DecorBuilder) => void;

const BELLY = { x: 0.13, y: -0.24, sx: 0.03, sy: 0.2, sz: 0.28 };

const DECOR: Record<string, DecorFn> = {
  'bowling_ball/ball': (b) => {
    for (const [y, z] of [[0.05, -0.04], [0.05, 0.04], [-0.03, 0]]) flatSphere(b, b.tone.accent, 0.022, { x: 0.188, y, z, sx: 0.5 });
  },
  'domino_set/domino': (b) => {
    b.add(roundedBox(0.126, 0.018, 0.2, 0.005), b.tone.accent);
    for (const side of [-1, 1]) {
      for (const [y, z] of [[0.15, 0], [-0.15, -0.07], [-0.15, 0.07]]) flatSphere(b, b.tone.accent, 0.034, { x: side * 0.058, y, z, sx: 0.2 });
    }
  },
  'ramp/ramp': (b) => {
    const f = slopeFrame(0.75, 0.75);
    for (const x of [-0.45, -0.1, 0.25]) {
      const p = f.at(x, 0.002);
      b.add(roundedBox(0.1, 0.012, 0.36, 0.004), b.tone.accent, { x: p.x, y: p.y, rz: f.angle });
    }
  },
  'plank/plank': (b) => {
    b.add(roundedBox(1.504, 0.07, 0.086, 0.02), b.tone.accent, { y: -0.165 });
    for (const x of [-0.55, 0.55]) for (const side of [-1, 1]) flatSphere(b, b.tone.accent, 0.03, { x, y: 0.05, z: side * 0.04, sz: 0.3 });
  },
  'book/book': (b) => {
    b.add(roundedBox(0.352, 0.052, 0.266, 0.01), b.tone.accent, { x: 0.006 });
    b.add(roundedBox(0.16, 0.003, 0.12, 0.001), b.tone.accent, { y: 0.0405 });
  },
  'seesaw/beam': (b) => {
    for (const x of [-0.45, -0.1, 0.25, 0.6]) b.add(roundedBox(0.1, 0.064, 0.304, 0.01), b.tone.accent, { x });
  },
  'spring_pad/pad': (b) => {
    for (const y of [-0.03, 0.005, 0.04]) b.add(roundedBox(0.506, 0.014, 0.506, 0.006), b.tone.accent, { y });
    const tri = new THREE.Shape();
    tri.moveTo(0.14, 0);
    tri.lineTo(-0.06, 0.12);
    tri.lineTo(-0.06, -0.12);
    tri.closePath();
    b.add(new THREE.ExtrudeGeometry(tri, { depth: 0.004, bevelEnabled: false }), b.tone.accent, { y: 0.0605, rx: -Math.PI / 2 });
  },
  'fan/housing': (b) => {
    b.add(new THREE.TorusGeometry(0.17, 0.014, 10, 36), b.tone.accent, { x: 0.085, y: 0.78, ry: Math.PI / 2 });
    b.add(roundedBox(0.3, 0.02, 0.4, 0.008), b.tone.accent, { x: -0.38, y: 0.01 });
    flatSphere(b, PROP_COLORS.candleDish, 0.11, { x: -0.38, y: 0.02, sy: 0.35 });
    const blades = new THREE.Group();
    blades.name = 'blades';
    const bladeGeometry = cachedGeometry('fan-blades', () => {
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        parts.push(painted(placed(unitSphere(), { y: Math.cos(a) * 0.085, z: Math.sin(a) * 0.085, rx: a, sx: 0.014, sy: 0.08, sz: 0.045 }), SCENE_COLORS.rug));
      }
      parts.push(painted(placed(unitSphere(), { x: 0.01, sx: 0.03, sy: 0.04, sz: 0.04 }), PROP_COLORS.candleDish));
      return mergePainted(parts);
    });
    const bladeMesh = new THREE.Mesh(bladeGeometry, paintedMaterial());
    blades.add(bladeMesh);
    blades.position.set(0.1, 0.78, 0);
    b.group.add(blades);
  },
  'toy_car/car': (b) => {
    b.add(roundedBox(0.24, 0.07, 0.22, 0.025), b.tone.accent, { x: -0.03, y: 0.09 });
    b.add(roundedBox(0.012, 0.045, 0.18, 0.005), SCENE_COLORS.windowGlass, { x: 0.092, y: 0.095 });
    for (const x of [-0.15, 0.15]) for (const z of [-0.135, 0.135]) {
      b.add(roundedCylinder(0.05, 0.04, 0.012, 20), PROP_COLORS.tire, { x, y: -0.034, z, rx: Math.PI / 2 });
      b.add(roundedCylinder(0.024, 0.044, 0.005, 14), SCENE_COLORS.rug, { x, y: -0.034, z, rx: Math.PI / 2 });
    }
    for (const side of [-1, 1]) {
      flatSphere(b, FACE_COLORS.white, 0.036, { x: 0.245, y: 0.005, z: side * 0.07, sx: 0.8 });
      flatSphere(b, FACE_COLORS.pupil, 0.018, { x: 0.27, y: 0.005, z: side * 0.068 });
    }
  },
  'squeaky_duck/duck': (b) => {
    flatSphere(b, b.tone.main, 0.08, { x: 0.05, y: 0.1 });
    flatSphere(b, b.tone.accent, 0.045, { x: 0.142, y: 0.095, sx: 1.05, sy: 0.4, sz: 0.85 });
    for (const side of [-1, 1]) {
      flatSphere(b, FACE_COLORS.pupil, 0.014, { x: 0.11, y: 0.13, z: side * 0.045 });
      flatSphere(b, b.tone.main, 0.06, { x: -0.02, y: 0.0, z: side * 0.1, sx: 1.2, sz: 0.55 });
    }
  },
  'cat/cat': (b) => {
    const { main, accent } = b.tone;
    flatSphere(b, accent, 0.07, { x: 0.128, y: -0.002, sx: 0.72, sy: 0.6, sz: 1.15 });
    flatSphere(b, accent, 0.085, { x: 0.05, y: -0.075, sx: 0.85, sy: 0.66 });
    flatSphere(b, PROP_COLORS.nose, 0.017, { x: 0.176, y: 0.018, sx: 0.7, sy: 0.75, sz: 1.25 });
    for (const side of [-1, 1]) {
      b.add(new THREE.ConeGeometry(0.066, 0.13, 20), main, { x: 0.03, y: 0.13, z: side * 0.096, rx: side * 0.3 });
      b.add(new THREE.ConeGeometry(0.04, 0.082, 16), FACE_COLORS.cheek, { x: 0.064, y: 0.119, z: side * 0.096, rx: side * 0.3 });
      flatSphere(b, FACE_COLORS.pupil, 0.031, { x: 0.142, y: 0.054, z: side * 0.071, sx: 0.55, sy: 1.12 });
      flatSphere(b, FACE_COLORS.shine, 0.011, { x: 0.158, y: 0.067, z: side * 0.071 + 0.009 });
      flatSphere(b, FACE_COLORS.cheek, 0.024, { x: 0.122, y: 0.004, z: side * 0.112, sx: 0.5, sy: 0.7 });
      flatSphere(b, accent, 0.046, { x: 0.085, y: -0.115, z: side * 0.06, sx: 1.25, sy: 0.54 });
      flatSphere(b, accent, 0.044, { x: -0.09, y: -0.115, z: side * 0.082, sx: 1.25, sy: 0.54 });
    }
    for (const x of [-0.055, -0.105]) b.add(new THREE.TorusGeometry(0.1, 0.016, 8, 18, Math.PI * 0.7), accent, { x, y: -0.052 - (x + 0.055) * 0.2, ry: Math.PI / 2, rx: 0, rz: 0 });
    b.add(new THREE.TorusGeometry(0.07, 0.024, 10, 18, Math.PI * 0.8), main, { x: -0.128, y: 0.045, rz: Math.PI * 0.62 });
    flatSphere(b, accent, 0.036, { x: -0.152, y: 0.117 });
  },
  'pillar/body': (b) => {
    const surface = capsuleSurface(0.22, 0.6, 0.18);
    b.add(surfacePatch(surface, -0.16, 0, 0.19, 0.115), b.tone.accent);
    b.addColored(placed(helmetGeometry(0.195, 0.16, 0.032), { y: 0.455, sx: 0.22 / 0.18 }));
    for (const side of [-1, 1]) {
      b.add(new THREE.CapsuleGeometry(0.036, 0.3, 6, 14), b.tone.main, { x: 0.03, y: -0.08, z: side * 0.183 });
      flatSphere(b, FACE_COLORS.hand, 0.047, { x: 0.03, y: -0.27, z: side * 0.185 });
      flatSphere(b, FACE_COLORS.shoe, 0.075, { x: 0.06, y: -0.555, z: side * 0.085, sx: 1.25, sy: 0.6 });
    }
    addFace(b.group, { key: 'pillar', surface, skin: b.tone.main, y: 0.27, spread: 0.082, eye: 0.078, cheekY: 0.145, cheekSpread: 0.115, mouthY: 0.13, mouthSize: 0.036 });
  },
  'slope/body': (b) => {
    const f = slopeFrame(0.6, 0.55);
    const lying = (x: number, lift = 0): Place => ({ ...f.at(x, lift), rz: f.angle + Math.PI / 2 });
    b.add(surfacePatch(flatSurface, 0, 0, 0.17, 0.135), b.tone.accent, lying(0.2));
    for (const side of [-1, 1]) {
      b.add(new THREE.CapsuleGeometry(0.036, 0.26, 6, 14), b.tone.main, { ...lying(-0.02, -0.03), z: side * 0.225 });
      flatSphere(b, FACE_COLORS.hand, 0.047, { ...f.at(0.14, -0.03), z: side * 0.228 });
      flatSphere(b, FACE_COLORS.shoe, 0.07, { x: 0.585, y: 0.078, z: side * 0.09, sx: 0.8, sy: 1.1 });
    }
    b.addColored(lyingHelmet(0.6, 0.55, 0.23));
    const face = new THREE.Group();
    const p = lying(-0.24);
    face.position.set(p.x ?? 0, p.y ?? 0, 0);
    face.rotation.z = p.rz ?? 0;
    addFace(face, { key: 'slope', surface: flatSurface, skin: b.tone.main, y: 0.05, spread: 0.088, eye: 0.08, cheekY: -0.06, cheekSpread: 0.15, mouthY: -0.075, mouthSize: 0.038 });
    b.group.add(face);
  },
  'bumper/body': (b) => {
    const front: Surface = (y, arc) => new THREE.Vector3(0.142, y, arc);
    const web = (width: number, depth: number, place: Place) => {
      const half = new THREE.Shape();
      half.absellipse(0, 0, width, depth, 0, Math.PI, false, 0);
      b.add(new THREE.ExtrudeGeometry(half, { depth: 0.288, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -0.144).rotateY(Math.PI / 2), b.tone.accent, place);
    };
    web(0.2, 0.1, { y: -0.552 });
    for (const side of [-1, 1]) {
      web(0.27, 0.2, { y: 0.02, z: side * 0.602, rx: side * -(Math.PI / 2) });
      flatSphere(b, FACE_COLORS.hand, 0.11, { y: 0.49, z: side * 0.54, sx: 1.6 });
      flatSphere(b, FACE_COLORS.shoe, 0.13, { x: 0.008, y: -0.46, z: side * 0.48, sx: 1.2, sy: 0.7 });
    }
    b.addColored(drapedHelmet(0.14, 0.55, 0.2));
    const dome = cachedGeometry('belly', () => new THREE.SphereGeometry(1, 20, 16, Math.PI / 2, Math.PI));
    const belly = faceMesh('belly', dome, solidMaterial(b.tone.accent), BELLY);
    b.group.add(belly);
    addFace(b.group, { key: 'bumper', surface: front, skin: b.tone.main, y: 0.22, spread: 0.12, eye: 0.1, cheekY: 0.08, cheekSpread: 0.21, mouthY: 0.065, mouthSize: 0.046 });
  },
  'curl/body': (b) => {
    const surface = ballSurface(0.34);
    b.add(surfacePatch(surface, -0.17, 0, 0.13, 0.1), b.tone.accent);
    b.addColored(placed(helmetGeometry(0.262, 0.155, 0.03), { y: 0.218 }));
    for (const side of [-1, 1]) {
      const arm = new THREE.CatmullRomCurve3([[-0.06, 0.05, 0.325], [0.1, -0.02, 0.32], [0.23, -0.08, 0.235], [0.305, -0.11, 0.1]].map(([x, y, z]) => new THREE.Vector3(x, y, side * z)));
      b.add(new THREE.TubeGeometry(arm, 20, 0.04, 10), b.tone.main);
      flatSphere(b, FACE_COLORS.hand, 0.05, { x: 0.318, y: -0.115, z: side * 0.06 });
      flatSphere(b, FACE_COLORS.shoe, 0.08, { x: 0.21, y: -0.249, z: side * 0.1, rz: -0.87, sx: 0.62, sy: 1.15 });
    }
    addFace(b.group, { key: 'curl', surface, skin: b.tone.main, y: 0.09, spread: 0.1, eye: 0.085, cheekY: -0.02, cheekSpread: 0.18, mouthY: -0.035, mouthSize: 0.036 });
  },
};

export function setBelly(root: THREE.Object3D, out: number, side: number): void {
  const belly = root.getObjectByName('belly');
  if (!belly) return;
  belly.scale.set(BELLY.sx + out, BELLY.sy + out * 0.25, BELLY.sz + out * 0.5);
  belly.position.z = side;
}

export function bodyGroup(def: BodyDef, style: BodyStyle, ghost?: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const key = `${style.kind}/${def.role}`;
  const tone = BODY_TONES[key] ?? style.tone;
  const solid = new THREE.Mesh(solidGeometry(key, def, tone), ghost ?? paintedMaterial());
  solid.userData.solid = true;
  solid.castShadow = !ghost;
  solid.receiveShadow = !ghost;
  group.add(solid);
  if (ghost) return group;
  const decor = DECOR[key];
  if (decor) {
    const cacheKey = `decor:${key}:${tone.main}:${tone.accent}`;
    const builder = new DecorBuilder(group, tone, !geometries.has(cacheKey));
    decor(builder);
    builder.finish(cacheKey);
  }
  if (style.player !== null) setFace(group, { mouth: 'line', eyes: 'open', look: { y: 0, z: 0 } });
  return group;
}

export function partStyle(kind: PartKind): BodyStyle {
  return { kind, tone: PART_COLORS[kind], player: null };
}

export function poseStyle(pose: PoseKind, player: number): BodyStyle {
  return { kind: pose, tone: { main: PLAYER_COLORS[player], accent: FACE_COLORS.belly }, player };
}

export function fixtureStyle(id: string): BodyStyle {
  return { kind: id, tone: FIXTURE_COLORS[id] ?? DEFAULT_FIXTURE, player: null };
}

export function placeGroup(group: THREE.Object3D, def: Pick<BodyDef, 'offset' | 'roll'>, origin: Vec3, rot: number): void {
  const pose = bodyPose(def, origin, rot);
  group.position.set(pose.position.x, pose.position.y, pose.position.z);
  group.quaternion.set(pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w);
}

export function solidGroup(def: SolidDef, style: BodyStyle, origin: Vec3, rot: number, ghost?: THREE.Material): THREE.Group {
  const root = new THREE.Group();
  for (const b of def.bodies) {
    const g = bodyGroup(b, style, ghost);
    placeGroup(g, b, origin, rot);
    root.add(g);
  }
  return root;
}

export function fixtureGroup(id: string, shape: ShapeDef): THREE.Group {
  const def: BodyDef = { role: id, motion: 'fixed', offset: { x: 0, y: 0, z: 0 }, shapes: [shape], density: 1, friction: 0.3, restitution: 0.05 };
  return bodyGroup(def, fixtureStyle(id));
}
