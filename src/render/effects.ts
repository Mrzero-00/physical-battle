// 연출 입자 (성공 색종이·충돌 먼지·입김, InstancedMesh 풀)
import * as THREE from 'three';
import type { RoomDef } from '../sim/data/room';
import type { Vec3 } from '../sim/math';
import { createSeededRandom } from '../utils/random';
import { FX_COLORS, PROP_COLORS } from './palette';

export const CONFETTI_CAPACITY = 160;
export const DUST_CAPACITY = 64;
const PAPER_GAP = 0.02;
const FALL_SPEED = 0.95;
const DROP_OUT_Y = -5;
const LAUNCH_HEIGHT = 1.4;

interface Particle {
  alive: boolean;
  landed: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  spin: number;
  size: number;
  flutter: number;
}

function emptyParticle(): Particle {
  return { alive: false, landed: false, age: 0, life: 1, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, spin: 0, size: 0, flutter: 0 };
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export function landingHeight(x: number, z: number, from: number, room: RoomDef): number | null {
  if (x > room.maxX || z > room.maxZ) return null;
  let top = 0;
  for (const f of room.furniture) {
    const { min, max } = f.box;
    if (x >= min.x && x <= max.x && z >= min.z && z <= max.z && max.y <= from && max.y > top) top = max.y;
  }
  return top;
}

class Pool {
  readonly mesh: THREE.InstancedMesh;
  readonly particles: Particle[];
  private next = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.particles = Array.from({ length: capacity }, emptyParticle);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, HIDDEN);
      this.mesh.setColorAt(i, new THREE.Color());
    }
    this.mesh.count = capacity;
    this.mesh.visible = false;
  }

  spawn(setup: (p: Particle) => void, color: string): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    const p = this.particles[i];
    Object.assign(p, emptyParticle(), { alive: true });
    setup(p);
    this.mesh.setColorAt(i, new THREE.Color(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = true;
  }

  get active(): number {
    let n = 0;
    for (const p of this.particles) if (p.alive) n += 1;
    return n;
  }

  write(i: number, visible: boolean, size = this.particles[i].size): void {
    const p = this.particles[i];
    if (!visible || !p.alive) {
      this.mesh.setMatrixAt(i, HIDDEN);
      return;
    }
    this.position.set(p.x, p.y, p.z);
    this.quaternion.setFromEuler(this.euler.set(p.rx, p.ry, p.rz));
    this.scale.setScalar(size);
    this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));
  }

  flush(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.active > 0;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.particles[i].alive = false;
      this.mesh.setMatrixAt(i, HIDDEN);
    }
    this.next = 0;
    this.flush();
  }
}

export class Effects {
  readonly group = new THREE.Group();
  readonly confetti: Pool;
  readonly dust: Pool;
  confettiBursts = 0;
  dustPuffs = 0;
  enabled = true;
  private readonly random = createSeededRandom(20261223);

  constructor(public room: RoomDef) {
    this.confetti = new Pool(new THREE.PlaneGeometry(0.075, 0.05), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONFETTI_CAPACITY);
    this.dust = new Pool(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }), DUST_CAPACITY);
    this.group.add(this.confetti.mesh, this.dust.mesh);
  }

  get active(): number {
    return this.confetti.active + this.dust.active;
  }

  get capacity(): number {
    return this.confetti.capacity + this.dust.capacity;
  }

  burst(position: Vec3, count = 110): void {
    if (!this.enabled) return;
    this.confettiBursts += 1;
    const n = Math.max(80, Math.min(150, count));
    const boost = Math.max(0, LAUNCH_HEIGHT - position.y) * 1.3;
    for (let i = 0; i < n; i++) {
      const color = FX_COLORS.confetti[Math.floor(this.random() * FX_COLORS.confetti.length)];
      this.confetti.spawn((p) => {
        const angle = this.random() * Math.PI * 2;
        const speed = 1.2 + this.random() * 3.2;
        const out = Math.sqrt(this.random());
        p.x = position.x;
        p.y = position.y + 0.1;
        p.z = position.z;
        p.vx = Math.cos(angle) * out * speed;
        p.vz = Math.sin(angle) * out * speed;
        p.vy = 2.4 + boost + this.random() * 2.8;
        p.rx = this.random() * Math.PI;
        p.ry = this.random() * Math.PI;
        p.rz = this.random() * Math.PI;
        p.spin = (this.random() - 0.5) * 14;
        p.size = 0.8 + this.random() * 0.5;
        p.flutter = this.random() * Math.PI * 2;
      }, color);
    }
  }

  smoke(position: Vec3): void {
    if (!this.enabled) return;
    for (let i = 0; i < 7; i++) {
      this.dust.spawn((p) => {
        p.x = position.x + (this.random() - 0.5) * 0.06;
        p.y = position.y + i * 0.05;
        p.z = position.z + (this.random() - 0.5) * 0.06;
        p.vx = (this.random() - 0.5) * 0.25;
        p.vz = (this.random() - 0.5) * 0.25;
        p.vy = 0.5 + this.random() * 0.5;
        p.size = 0.035 + this.random() * 0.025;
        p.life = 0.9 + i * 0.12;
      }, PROP_COLORS.smoke);
    }
  }

  puff(position: Vec3, strength: number): void {
    if (!this.enabled) return;
    this.dustPuffs += 1;
    const n = Math.max(3, Math.min(6, Math.round(3 + strength * 3)));
    for (let i = 0; i < n; i++) {
      this.dust.spawn((p) => {
        const angle = this.random() * Math.PI * 2;
        const speed = 0.4 + this.random() * 0.6 * (0.5 + strength);
        p.x = position.x + Math.cos(angle) * 0.05;
        p.y = Math.max(0.05, position.y - 0.05);
        p.z = position.z + Math.sin(angle) * 0.05;
        p.vx = Math.cos(angle) * speed;
        p.vz = Math.sin(angle) * speed;
        p.vy = 0.3 + this.random() * 0.4;
        p.size = 0.03 + this.random() * 0.03;
        p.life = 0.4 + this.random() * 0.3;
      }, FX_COLORS.dust);
    }
  }

  breath(position: Vec3, yaw: number): void {
    if (!this.enabled) return;
    this.dustPuffs += 1;
    for (let i = 0; i < 10; i++) {
      this.dust.spawn((p) => {
        const angle = yaw + (this.random() - 0.5) * 0.7;
        const speed = 2.4 + this.random() * 2.2;
        p.x = position.x + Math.cos(yaw) * 0.32;
        p.y = position.y + (this.random() - 0.5) * 0.08;
        p.z = position.z - Math.sin(yaw) * 0.32;
        p.vx = Math.cos(angle) * speed;
        p.vz = -Math.sin(angle) * speed;
        p.vy = (this.random() - 0.4) * 0.6;
        p.size = 0.03 + this.random() * 0.03;
        p.life = 0.4 + this.random() * 0.3;
      }, FX_COLORS.breath);
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.confetti.particles.forEach((p, i) => {
      if (!p.alive) return;
      p.age += dt;
      if (!p.landed) {
        const drag = Math.exp(-dt * 1.4);
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * Math.exp(-dt * 0.6) - 4.2 * dt;
        const from = p.y;
        p.x = Math.max(this.room.minX + 0.05, p.x + (p.vx + Math.sin(p.age * 5 + p.flutter) * 0.25) * dt);
        p.y += Math.max(p.vy, -FALL_SPEED) * dt;
        p.z = Math.max(this.room.minZ + 0.05, p.z + (p.vz + Math.cos(p.age * 4 + p.flutter) * 0.25) * dt);
        p.rx += p.spin * dt;
        p.ry += p.spin * 0.6 * dt;
        const ground = landingHeight(p.x, p.z, from, this.room);
        if (ground !== null && p.y <= ground + PAPER_GAP) {
          p.y = ground + PAPER_GAP + (i % 7) * 0.0008;
          p.landed = true;
          p.rx = -Math.PI / 2;
          p.ry = 0;
          p.rz = p.flutter;
        } else if (p.y < DROP_OUT_Y) p.alive = false;
      }
      this.confetti.write(i, true);
    });
    this.dust.particles.forEach((p, i) => {
      if (!p.alive) return;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        this.dust.write(i, false);
        return;
      }
      const t = p.age / p.life;
      p.x += p.vx * dt * (1 - t);
      p.y += p.vy * dt * (1 - t);
      p.z += p.vz * dt * (1 - t);
      const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      this.dust.write(i, true, p.size * (1 + 2.2 * t) * Math.max(0.01, fade));
    });
    this.confetti.flush();
    this.dust.flush();
  }

  clear(): void {
    this.confetti.clear();
    this.dust.clear();
  }
}
