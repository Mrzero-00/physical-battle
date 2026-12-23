// 렌더 단위 테스트 도우미 (보이는 경계·법선 수·충돌 경계·광선)
import * as THREE from 'three';
import type { BodyDef, SensorDef, ShapeDef } from '../../src/sim/data/parts';

export function visibleBounds(root: THREE.Object3D, skip: (o: THREE.Object3D) => boolean = () => false): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const visit = (o: THREE.Object3D) => {
    if (!o.visible || skip(o)) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      mesh.geometry.computeBoundingBox();
      box.union((mesh.geometry.boundingBox as THREE.Box3).clone().applyMatrix4(mesh.matrixWorld));
    }
    o.children.forEach(visit);
  };
  visit(root);
  return box;
}

export function distinctNormals(geometry: THREE.BufferGeometry): number {
  const normal = geometry.attributes.normal;
  const seen = new Set<string>();
  for (let i = 0; i < normal.count; i++) seen.add([normal.getX(i), normal.getY(i), normal.getZ(i)].map((v) => (Math.round(v * 10) / 10 + 0).toFixed(1)).join());
  return seen.size;
}

export function shapeBounds(shape: ShapeDef): THREE.Box3 {
  const o = shape.offset ?? { x: 0, y: 0, z: 0 };
  const box = new THREE.Box3();
  if (shape.type === 'box') box.set(new THREE.Vector3(-shape.half.x, -shape.half.y, -shape.half.z), new THREE.Vector3(shape.half.x, shape.half.y, shape.half.z));
  else if (shape.type === 'ball') box.set(new THREE.Vector3(-shape.radius, -shape.radius, -shape.radius), new THREE.Vector3(shape.radius, shape.radius, shape.radius));
  else if (shape.type === 'cylinder') box.set(new THREE.Vector3(-shape.radius, -shape.halfHeight, -shape.radius), new THREE.Vector3(shape.radius, shape.halfHeight, shape.radius));
  else box.set(new THREE.Vector3(-shape.halfLength, 0, -shape.halfWidth), new THREE.Vector3(shape.halfLength, shape.height, shape.halfWidth));
  return box.translate(new THREE.Vector3(o.x, o.y, o.z));
}

export function colliderBounds(def: BodyDef, sensors: SensorDef[] = []): THREE.Box3 {
  const box = new THREE.Box3();
  for (const s of def.shapes) box.union(shapeBounds(s));
  for (const s of sensors) box.union(shapeBounds(s.shape));
  return box;
}

export function firstHitY(root: THREE.Object3D, x: number, z: number): number | null {
  root.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0));
  const visible: THREE.Object3D[] = [];
  root.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) visible.push(o);
  });
  const hits = ray.intersectObjects(visible, false);
  return hits.length ? hits[0].point.y : null;
}
