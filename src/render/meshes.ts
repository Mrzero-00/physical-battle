// 부품·포즈·캐릭터 메시 생성 (BodyDef 모양 데이터 → Three.js 그룹)
import * as THREE from 'three';
import type { BodyDef, ShapeDef, SolidDef } from '../sim/data/parts';
import { bodyPose } from '../sim/run';
import type { Vec3 } from '../sim/math';

const geometryCache = new Map<string, THREE.BufferGeometry>();
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

export function wedgeGeometry(halfLength: number, halfWidth: number, height: number): THREE.BufferGeometry {
  const L = halfLength;
  const W = halfWidth;
  const H = height;
  const v = [
    [-L, 0, -W], [L, 0, -W], [L, 0, W], [-L, 0, W],
    [-L, H, -W], [-L, H, W],
  ];
  const faces = [
    [0, 1, 2], [0, 2, 3],
    [0, 3, 5], [0, 5, 4],
    [4, 5, 2], [4, 2, 1],
    [0, 4, 1],
    [3, 2, 5],
  ];
  const positions: number[] = [];
  for (const [a, b, c] of faces) positions.push(...v[a], ...v[c], ...v[b]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function shapeKey(shape: ShapeDef): string {
  if (shape.type === 'box') return `box:${shape.half.x}:${shape.half.y}:${shape.half.z}`;
  if (shape.type === 'ball') return `ball:${shape.radius}`;
  if (shape.type === 'cylinder') return `cyl:${shape.radius}:${shape.halfHeight}`;
  return `wedge:${shape.halfLength}:${shape.halfWidth}:${shape.height}`;
}

export function shapeGeometry(shape: ShapeDef): THREE.BufferGeometry {
  const key = shapeKey(shape);
  let geometry = geometryCache.get(key);
  if (geometry) return geometry;
  if (shape.type === 'box') geometry = new THREE.BoxGeometry(shape.half.x * 2, shape.half.y * 2, shape.half.z * 2);
  else if (shape.type === 'ball') geometry = new THREE.SphereGeometry(shape.radius, 20, 14);
  else if (shape.type === 'cylinder') geometry = new THREE.CylinderGeometry(shape.radius, shape.radius, shape.halfHeight * 2, 16);
  else geometry = wedgeGeometry(shape.halfLength, shape.halfWidth, shape.height);
  geometryCache.set(key, geometry);
  return geometry;
}

export function solidMaterial(color: string, roughness = 0.62): THREE.MeshStandardMaterial {
  const key = `${color}:${roughness}`;
  let material = materialCache.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
    materialCache.set(key, material);
  }
  return material;
}

export function ghostMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false, emissive: color, emissiveIntensity: 0.35 });
}

function decorate(group: THREE.Group, def: BodyDef, color: string): void {
  if (def.role === 'housing') {
    const blades = new THREE.Group();
    blades.name = 'blades';
    const bladeMat = solidMaterial('#e8f6ff', 0.4);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(shapeGeometry({ type: 'box', half: { x: 0.01, y: 0.17, z: 0.05 } }), bladeMat);
      blade.position.y = 0.09;
      const holder = new THREE.Group();
      holder.rotation.x = (i * Math.PI * 2) / 3;
      holder.add(blade);
      blades.add(holder);
    }
    blades.position.set(0.1, 0.78, 0);
    group.add(blades);
    const switchPad = new THREE.Mesh(shapeGeometry({ type: 'box', half: { x: 0.14, y: 0.02, z: 0.18 } }), solidMaterial('#e63946', 0.5));
    switchPad.position.set(-0.38, 0.02, 0);
    group.add(switchPad);
  } else if (def.role === 'car') {
    const wheelMat = solidMaterial('#2b2b33', 0.8);
    const wheel = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12);
    for (const [x, z] of [[-0.16, -0.15], [0.16, -0.15], [-0.16, 0.15], [0.16, 0.15]]) {
      const w = new THREE.Mesh(wheel, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(x, -0.04, z);
      group.add(w);
    }
    const cabin = new THREE.Mesh(shapeGeometry({ type: 'box', half: { x: 0.12, y: 0.06, z: 0.11 } }), solidMaterial('#9ad1ff', 0.3));
    cabin.position.set(-0.04, 0.12, 0);
    group.add(cabin);
  } else if (def.role === 'duck') {
    const beak = new THREE.Mesh(shapeGeometry({ type: 'box', half: { x: 0.06, y: 0.025, z: 0.05 } }), solidMaterial('#ff8c1a', 0.5));
    beak.position.set(0.14, 0.03, 0);
    group.add(beak);
    addEyes(group, 0.1, 0.07, 0.06, 0.025);
  } else if (def.role === 'body') {
    addEyes(group, 0.2, def.shapes[0].type === 'wedge' ? 0.32 : 0.42, 0.09, 0.045);
  } else if (def.role === 'pad') {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 8, 20), solidMaterial('#f6f1e7', 0.4));
    coil.rotation.x = Math.PI / 2;
    coil.position.y = 0.065;
    group.add(coil);
  }
  if (color && def.role === 'domino') {
    const dot = new THREE.Mesh(shapeGeometry({ type: 'box', half: { x: 0.061, y: 0.005, z: 0.12 } }), solidMaterial('#2d2a32', 0.6));
    group.add(dot);
  }
}

export function addEyes(group: THREE.Group, forward: number, height: number, spread: number, size: number): void {
  const white = solidMaterial('#ffffff', 0.3);
  const black = solidMaterial('#1d1b22', 0.3);
  const ball = new THREE.SphereGeometry(size, 12, 8);
  const pupil = new THREE.SphereGeometry(size * 0.5, 10, 6);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(ball, white);
    eye.position.set(forward, height, side * spread);
    const p = new THREE.Mesh(pupil, black);
    p.position.set(forward + size * 0.7, height, side * spread);
    group.add(eye, p);
  }
}

export function bodyGroup(def: BodyDef, color: string, material?: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const mat = material ?? solidMaterial(color);
  for (const shape of def.shapes) {
    const mesh = new THREE.Mesh(shapeGeometry(shape), mat);
    if (shape.offset) mesh.position.set(shape.offset.x, shape.offset.y, shape.offset.z);
    mesh.castShadow = !material;
    mesh.receiveShadow = !material;
    group.add(mesh);
  }
  if (!material) decorate(group, def, color);
  return group;
}

export function placeGroup(group: THREE.Object3D, def: Pick<BodyDef, 'offset' | 'roll'>, origin: Vec3, rot: number): void {
  const pose = bodyPose(def, origin, rot);
  group.position.set(pose.position.x, pose.position.y, pose.position.z);
  group.quaternion.set(pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w);
}

export function solidGroup(def: SolidDef, color: string, origin: Vec3, rot: number, material?: THREE.Material): THREE.Group {
  const root = new THREE.Group();
  for (const b of def.bodies) {
    const bodyColor = b.role === 'ball' && def.bodies.length > 1 ? '#ff9f43' : color;
    const g = bodyGroup(b, bodyColor, material);
    placeGroup(g, b, origin, rot);
    root.add(g);
  }
  return root;
}

export function characterGroup(color: string): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.46, 6, 14), solidMaterial(color, 0.55));
  body.position.y = 0.52;
  body.castShadow = true;
  group.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), solidMaterial('#fff3e3', 0.6));
  belly.scale.set(0.6, 1, 1);
  belly.position.set(0.15, 0.42, 0);
  group.add(belly);
  addEyes(group, 0.22, 0.72, 0.1, 0.06);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  ring.name = 'ring';
  group.add(ring);
  return group;
}
