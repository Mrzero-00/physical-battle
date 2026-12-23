// 방 메시 (바닥·벽·창문·러그, 가구 항목별 형태, 할아버지·촛불·TV 소품)
import * as THREE from 'three';
import { FURNITURE, PROPS, ROOM, type Box3, type FurnitureGroup } from '../sim/data/room';
import type { PropState } from '../sim/run';
import { cachedGeometry, mergePainted, painted, placed, roundedBox, roundedCylinder, solidMaterial } from './meshes';
import { BOOK_SPINES, FACE_COLORS, FURNITURE_COLORS, PART_COLORS, PROP_COLORS, SCENE_COLORS } from './palette';

const sphere = (r: number) => cachedGeometry(`room-sphere:${r}`, () => new THREE.SphereGeometry(r, 22, 16));

function size(b: Box3): { w: number; h: number; d: number; x: number; y: number; z: number } {
  return {
    w: b.max.x - b.min.x,
    h: b.max.y - b.min.y,
    d: b.max.z - b.min.z,
    x: (b.min.x + b.max.x) / 2,
    y: (b.min.y + b.max.y) / 2,
    z: (b.min.z + b.max.z) / 2,
  };
}

export function roomShellGeometry(): THREE.BufferGeometry {
  const { minX, maxX, minZ, maxZ, wallHeight } = ROOM;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, extra: object = {}) => parts.push(painted(placed(g, { x, y, z, ...extra }), color));
  add(roundedBox(maxX - minX + 0.2, 0.2, maxZ - minZ + 0.2, 0.05), SCENE_COLORS.floor, (minX + maxX) / 2 - 0.05, -0.1, (minZ + maxZ) / 2 - 0.05);
  add(roundedBox(maxX - minX + 0.15, wallHeight, 0.15, 0.03), SCENE_COLORS.wallBack, (minX + maxX) / 2 - 0.075, wallHeight / 2, minZ - 0.075);
  add(roundedBox(0.15, wallHeight, maxZ - minZ + 0.15, 0.03), SCENE_COLORS.wallLeft, minX - 0.075, wallHeight / 2, (minZ + maxZ) / 2 - 0.075);
  add(roundedBox(maxX - minX, 0.12, 0.04, 0.01), SCENE_COLORS.trim, (minX + maxX) / 2, 0.06, minZ + 0.02);
  add(roundedBox(0.04, 0.12, maxZ - minZ, 0.01), SCENE_COLORS.trim, minX + 0.02, 0.06, (minZ + maxZ) / 2);
  add(new THREE.CylinderGeometry(1, 1, 0.01, 72), SCENE_COLORS.rug, 0, 0.007, 1.35, { sx: 2.3, sz: 1.35 });
  add(new THREE.TorusGeometry(1, 0.018, 6, 72), SCENE_COLORS.rugRing, 0, 0.012, 1.35, { rx: Math.PI / 2, sx: 2.05, sy: 1.18, sz: 0.2 });
  add(roundedBox(1.9, 1.3, 0.06, 0.03), SCENE_COLORS.windowFrame, 0, 1.95, minZ + 0.02);
  add(roundedBox(1.68, 1.08, 0.03, 0.02), SCENE_COLORS.windowGlass, 0, 1.95, minZ + 0.045);
  for (const [cx, cy, s] of [[-0.4, 2.12, 1], [0.38, 1.78, 0.75]]) {
    for (const [dx, dy, r] of [[-0.14, 0, 0.1], [0, 0.05, 0.13], [0.14, 0, 0.1]]) {
      add(sphere(1), SCENE_COLORS.cloud, cx + dx * s, cy + dy * s, minZ + 0.06, { sx: r * s, sy: r * s * 0.8, sz: 0.02 });
    }
  }
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.17 : 0.36;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  star.closePath();
  add(roundedCylinder(0.48, 0.04, 0.015, 40), SCENE_COLORS.starFrame, minX + 0.02, 1.95, 0.1, { rz: Math.PI / 2 });
  add(new THREE.ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 }), SCENE_COLORS.star, minX + 0.05, 1.95, 0.1, { ry: Math.PI / 2 });
  return mergePainted(parts);
}

type FurnitureBuilder = (b: Box3, group: FurnitureGroup, add: (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, extra?: object) => void) => void;

const FOOT = 0.06;

function feet(b: Box3, add: (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => void, inset = 0.12): void {
  const foot = roundedCylinder(0.05, 0.08, 0.015, 16);
  for (const x of [b.min.x + inset, b.max.x - inset]) for (const z of [b.min.z + inset, b.max.z - inset]) add(foot, SCENE_COLORS.trim, x, 0.04, z);
}

const FURNITURE_BUILDERS: Record<string, FurnitureBuilder> = {
  bookshelf: (b, group, add) => {
    const s = size(b);
    const tone = FURNITURE_COLORS[group];
    add(roundedBox(s.w, s.h, s.d, 0.06), tone.main, s.x, s.y, s.z);
    for (let row = 0; row < 3; row++) {
      const y = 0.38 + row * 0.6;
      add(roundedBox(0.02, 0.5, s.d - 0.18, 0.01), tone.accent, b.max.x + 0.002, y, s.z);
      const n = 6;
      for (let i = 0; i < n; i++) {
        const h = 0.3 + ((i * 7 + row * 3) % 5) * 0.03;
        const color = BOOK_SPINES[(i + row * 2) % BOOK_SPINES.length];
        add(roundedBox(0.03, h, 0.1, 0.012), color, b.max.x + 0.012, y - 0.24 + h / 2, b.min.z + 0.14 + i * ((s.d - 0.28) / (n - 1)));
      }
    }
  },
  sideTable: (b, group, add) => tableBox(b, group, add, true),
  coffeeTable: (b, group, add) => tableBox(b, group, add, false),
  tvStand: (b, group, add) => {
    const s = size(b);
    const tone = FURNITURE_COLORS[group];
    add(roundedBox(s.w, s.h - FOOT, s.d, 0.06), tone.main, s.x, s.y + FOOT / 2, s.z);
    feet(b, add, 0.1);
    add(roundedBox(0.012, 0.016, s.d - 0.2, 0.004), tone.accent, b.max.x, 0.28, s.z);
    for (const z of [b.min.z + 0.22, b.max.z - 0.22]) add(sphere(0.035), SCENE_COLORS.trim, b.max.x + 0.012, 0.2, z);
  },
};

function tableBox(b: Box3, group: FurnitureGroup, add: (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => void, knob: boolean): void {
  const s = size(b);
  const tone = FURNITURE_COLORS[group];
  const top = 0.07;
  add(roundedBox(s.w - 0.04, s.h - top - FOOT + 0.02, s.d - 0.04, 0.05), tone.main, s.x, FOOT + (s.h - top - FOOT + 0.02) / 2, s.z);
  add(roundedBox(s.w + 0.02, top, s.d + 0.02, 0.03), tone.accent, s.x, b.max.y - top / 2, s.z);
  feet(b, add);
  if (knob) {
    add(roundedBox(s.w - 0.24, 0.014, 0.012, 0.004), tone.accent, s.x, 0.42, b.max.z - 0.02);
    add(sphere(0.035), tone.accent, s.x, 0.55, b.max.z - 0.01);
  }
}

function softBox(b: Box3, group: FurnitureGroup, add: (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => void, tone: 'main' | 'accent', raised: boolean): void {
  const s = size(b);
  const foot = raised ? FOOT : 0;
  add(roundedBox(s.w, s.h - foot, s.d, 0.08), FURNITURE_COLORS[group][tone], s.x, s.y + foot / 2, s.z);
}

export interface FurniturePiece {
  id: string;
  group: FurnitureGroup;
  geometry: THREE.BufferGeometry;
}

export function furniturePieces(): FurniturePiece[] {
  return FURNITURE.map((f) => {
    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, extra: object = {}) => parts.push(painted(placed(g, { x, y, z, ...extra }), color));
    const custom = FURNITURE_BUILDERS[f.id];
    const s = size(f.box);
    if (custom) custom(f.box, f.group, add);
    else if (f.surface === false) {
      add(roundedBox(s.w, s.h, s.d, 0.05), PROP_COLORS.tvBody, s.x, s.y, s.z);
      for (const side of [-1, 1]) {
        add(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 8), PROP_COLORS.tvBody, s.x, f.box.max.y + 0.14, s.z + side * 0.1, { rx: side * 0.5 });
        add(sphere(0.03), PROP_COLORS.candleDish, s.x, f.box.max.y + 0.3, s.z + side * 0.19);
      }
    } else {
      const isSeat = f.box.max.y < 0.5 && f.box.min.y === 0 && s.w > 0.5 && s.d > 0.5;
      softBox(f.box, f.group, add, isSeat ? 'accent' : 'main', true);
      if (isSeat) {
        const long = s.w > s.d;
        add(roundedBox(long ? 0.012 : s.w - 0.1, 0.008, long ? s.d - 0.1 : 0.012, 0.003), FURNITURE_COLORS[f.group].main, s.x, f.box.max.y + 0.001, s.z);
      } else if (s.h > 0.8 && s.w > s.d) {
        for (const side of [-1, 1]) add(roundedBox(s.w * 0.42, 0.4, 0.06, 0.03), FURNITURE_COLORS[f.group].accent, s.x + side * s.w * 0.235, 0.75, f.box.max.z + 0.005);
      }
      if (f.box.min.y === 0) feet(f.box, add, Math.min(0.12, s.w / 3, s.d / 3));
    }
    return { id: f.id, group: f.group, geometry: mergePainted(parts) };
  });
}

export interface Grandpa {
  root: THREE.Group;
  body: THREE.Group;
  closed: THREE.Group;
  open: THREE.Group;
  bubble: THREE.Mesh;
}

export function buildGrandpa(): Grandpa {
  const g = PROPS.grandpa;
  const root = new THREE.Group();
  root.position.set(g.center.x, 0, g.center.z);
  root.rotation.y = Math.PI + Math.PI / 3;
  const body = new THREE.Group();
  body.name = 'grandpaBody';
  root.add(body);
  const parts: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, color: string, place: object) => parts.push(painted(placed(geo, place), color));
  add(new THREE.CapsuleGeometry(0.29, 0.42, 8, 24), PROP_COLORS.pajama, { y: 0.86 });
  for (let i = 0; i < 3; i++) add(sphere(0.026), PROP_COLORS.pajamaButton, { x: 0.285, y: 0.68 + i * 0.13 });
  for (const side of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.075, 0.2, 6, 14), PROP_COLORS.pajama, { x: 0.13, y: 0.74, z: side * 0.27, rx: side * 0.5, rz: 0.4 });
    add(sphere(0.07), PROP_COLORS.skin, { x: 0.21, y: 0.63, z: side * 0.33 });
  }
  const head = new THREE.Group();
  head.position.set(0.02, 1.38, 0);
  head.rotation.y = 0.35;
  body.add(head);
  const headParts: THREE.BufferGeometry[] = [];
  const addHead = (geo: THREE.BufferGeometry, color: string, place: object) => headParts.push(painted(placed(geo, place), color));
  addHead(sphere(0.24), PROP_COLORS.skin, {});
  addHead(sphere(0.055), PROP_COLORS.nose, { x: 0.245, y: -0.005 });
  for (const side of [-1, 1]) {
    addHead(sphere(1), PROP_COLORS.beard, { x: 0.215, y: -0.085, z: side * 0.085, sx: 0.06, sy: 0.055, sz: 0.1, rx: side * 0.3 });
    addHead(roundedBox(0.03, 0.035, 0.1, 0.012), PROP_COLORS.beard, { x: 0.215, y: 0.125, z: side * 0.095, rx: side * -0.2 });
    addHead(sphere(0.05), PROP_COLORS.skin, { z: side * 0.235, y: 0 });
  }
  addHead(sphere(1), PROP_COLORS.beard, { x: 0.18, y: -0.17, sx: 0.07, sy: 0.08, sz: 0.11 });
  addHead(roundedCylinder(0.23, 0.08, 0.03, 32), PROP_COLORS.capStripe, { y: 0.14, rz: 0.12 });
  addHead(new THREE.SphereGeometry(0.21, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2), PROP_COLORS.cap, { y: 0.15, rz: 0.12, sy: 0.85 });
  addHead(new THREE.ConeGeometry(0.1, 0.22, 20), PROP_COLORS.cap, { x: -0.13, y: 0.3, rz: 0.95 });
  addHead(sphere(0.055), PROP_COLORS.capStripe, { x: -0.24, y: 0.35 });
  const bodyMesh = new THREE.Mesh(mergePainted(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  bodyMesh.castShadow = true;
  const headMesh = new THREE.Mesh(mergePainted(headParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  headMesh.castShadow = true;
  body.add(bodyMesh);
  head.add(headMesh);
  const closed = new THREE.Group();
  closed.name = 'eyesClosed';
  const open = new THREE.Group();
  open.name = 'eyesOpen';
  for (const side of [-1, 1]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.009, 8, 16, Math.PI), solidMaterial(FACE_COLORS.pupil, 0.4));
    arc.rotation.set(0, Math.PI / 2, Math.PI);
    arc.position.set(0.225, 0.055, side * 0.092);
    closed.add(arc);
    const white = new THREE.Mesh(sphere(0.06), solidMaterial(FACE_COLORS.white, 0.2));
    white.scale.set(0.55, 1, 1);
    white.position.set(0.21, 0.055, side * 0.092);
    const pupil = new THREE.Mesh(sphere(0.03), solidMaterial(FACE_COLORS.pupil, 0.25));
    pupil.position.set(0.238, 0.055, side * 0.092);
    open.add(white, pupil);
  }
  open.visible = false;
  head.add(closed, open);
  const bubble = new THREE.Mesh(sphere(0.085), new THREE.MeshStandardMaterial({ color: PROP_COLORS.bubble, transparent: true, opacity: 0.6, roughness: 0.1 }));
  bubble.name = 'bubble';
  bubble.position.set(0.31, -0.04, 0.05);
  head.add(bubble);
  return { root, body, closed, open, bubble };
}

export interface Candle {
  root: THREE.Group;
  flame: THREE.Mesh;
}

export function buildCandle(): Candle {
  const c = PROPS.candle;
  const root = new THREE.Group();
  const wax = new THREE.Mesh(
    mergePainted([
      painted(roundedCylinder(c.radius, c.halfHeight * 2, 0.02, 24), PROP_COLORS.wax),
      painted(placed(sphere(1), { x: 0.05, y: 0.08, sx: 0.025, sy: 0.06, sz: 0.025 }), PROP_COLORS.waxDrip),
      painted(placed(sphere(1), { x: -0.035, y: 0.1, z: 0.045, sx: 0.022, sy: 0.045, sz: 0.022 }), PROP_COLORS.waxDrip),
      painted(placed(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), { y: c.halfHeight + 0.02 }), FACE_COLORS.pupil),
    ]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
  );
  wax.castShadow = true;
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const r = Math.sin(t * Math.PI) * 0.045 * (1 - 0.35 * t);
    profile.push(new THREE.Vector2(Math.max(0.0001, r), -0.05 + t * 0.15));
  }
  const flame = new THREE.Mesh(new THREE.LatheGeometry(profile, 18), new THREE.MeshStandardMaterial({ color: PROP_COLORS.flame, emissive: PROP_COLORS.flameGlow, emissiveIntensity: 2.2, roughness: 0.4 }));
  flame.name = 'flame';
  flame.position.y = c.halfHeight + 0.085;
  root.add(wax, flame);
  root.position.set(c.base.x, c.base.y + c.halfHeight, c.base.z);
  return { root, flame };
}

export function candleDishGeometry(): THREE.BufferGeometry {
  const c = PROPS.candle;
  return mergePainted([
    painted(placed(roundedCylinder(0.16, 0.02, 0.008, 32), { x: c.base.x, y: c.base.y + 0.01, z: c.base.z }), PROP_COLORS.candleDish),
    painted(placed(new THREE.TorusGeometry(0.15, 0.015, 8, 32), { x: c.base.x, y: c.base.y + 0.025, z: c.base.z, rx: Math.PI / 2 }), PART_COLORS.ping_pong_ball.accent),
  ]);
}

export interface Tv {
  root: THREE.Group;
  off: THREE.Mesh;
  on: THREE.Group;
}

export function buildTv(): Tv {
  const def = FURNITURE.find((f) => f.surface === false);
  if (!def) throw new Error('tv');
  const s = size(def.box);
  const root = new THREE.Group();
  const w = s.d - 0.18;
  const h = s.h - 0.18;
  const screenGeometry = roundedBox(0.02, h, w, 0.005);
  const off = new THREE.Mesh(screenGeometry, solidMaterial(PROP_COLORS.tvScreenOff, 0.3));
  off.name = 'screenOff';
  const on = new THREE.Group();
  on.name = 'screenOn';
  const bright = new THREE.Mesh(screenGeometry, new THREE.MeshStandardMaterial({ color: PROP_COLORS.tvScreenOn, emissive: PROP_COLORS.tvScreenOn, emissiveIntensity: 0.55, roughness: 0.3 }));
  on.add(bright);
  const face = solidMaterial(PROP_COLORS.tvFace, 0.4);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphere(0.05), face);
    eye.scale.set(0.15, 1, 0.85);
    eye.position.set(0.012, 0.1, side * 0.16);
    on.add(eye);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.022, 8, 24, Math.PI), face);
  smile.rotation.set(0, Math.PI / 2, Math.PI);
  smile.scale.z = 0.3;
  smile.position.set(0.012, -0.04, 0);
  on.add(smile);
  for (const node of [off, on]) node.position.set(def.box.max.x + 0.006, s.y, s.z);
  on.visible = false;
  root.add(off, on);
  const b = PROPS.tvButton.button;
  const bs = size(b);
  const button = new THREE.Mesh(
    mergePainted([
      painted(placed(roundedBox(0.04, bs.h + 0.12, bs.d + 0.12, 0.02), { x: b.min.x + 0.01, y: bs.y, z: bs.z }), PROP_COLORS.tvButtonBase),
      painted(placed(roundedBox(bs.w + 0.02, bs.h, bs.d, 0.05), { x: b.min.x + bs.w / 2 + 0.01, y: bs.y, z: bs.z }), PROP_COLORS.tvButton),
    ]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }),
  );
  button.castShadow = true;
  root.add(button);
  return { root, off, on };
}

export interface PropNodes {
  grandpa: Grandpa;
  candle: Candle;
  tv: Tv;
}

export function buildPropNodes(): PropNodes {
  return { grandpa: buildGrandpa(), candle: buildCandle(), tv: buildTv() };
}

export function showProps(nodes: PropNodes, state: PropState): void {
  nodes.grandpa.closed.visible = !state.grandpa;
  nodes.grandpa.open.visible = state.grandpa;
  nodes.grandpa.bubble.visible = !state.grandpa;
  nodes.candle.flame.visible = !state.candle;
  nodes.tv.off.visible = !state.tv_button;
  nodes.tv.on.visible = state.tv_button;
}
