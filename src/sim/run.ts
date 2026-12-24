// 작동 단계 물리 시뮬레이션 (결정론 스텝·장치·원인 기반 연쇄 추적·개입·판정·별·해시)
import type { Collider, ColliderDesc, RigidBody, World } from '@dimforge/rapier3d-deterministic-compat';
import type { GoalDef, GoalId } from './data/goals';
import { DEVICE_BEHAVIORS, LAUNCH, MOTOR, PARTS, POSES, RUNNER, RUN_SECONDS, SQUEAK_COOLDOWN, WIND, type Behavior, type BodyDef, type LaunchDef, type ShapeDef, type SolidDef } from './data/parts';
import { NOISE_RADIUS, type Box3, type ButtonDef, type FlameDef, type RoomDef, type SleeperDef } from './data/room';
import { fnv1a, quantize } from './hash';
import { canonicalPlacements, gridPosition, type Layout } from './layout';
import { add, dot, length, mulQuat, normRot, rollQuat, rotateByQuat, rotateYaw, scale, vec, yawQuat, type Quat, type Vec3 } from './math';
import {
  LAST_CHANCE_TICKS,
  NEAR_CHAIN,
  NUDGE_EXTRA_TICKS,
  NUDGE_KINDS,
  aimPuff,
  carTurn,
  flatDistance,
  inReach,
  kick,
  rotToward,
  type Nudge,
  type NudgeKind,
  type NudgeRecord,
  type NudgeResult,
} from './nudge';
import type { Rapier } from './rapier';

export const TICK_RATE = 60;
export const MAX_TICKS = 40 * TICK_RATE;
export const SUCCESS_TAIL = 90;
export const QUIET_AFTER_ACTIVATION = 180;
export const QUIET_HOLD = 60;
export const SLOW_MO_TICKS = 24;
export const TOUCH_WINDOW = 6;
export const MOVE_SPEED = 0.15;
export const MOVE_SPIN = 1.0;
const IMPACT_MIN_MASS = 0.5;
const IMPACT_FALL_SPEED = 3.0;
const BUTTON_SPEED = 0.15;
const NUDGE_MARK = -2;
const PLAYER_COLORS = ['#ff7a5c', '#3cc6b4'];

export type EntityRole = 'room' | 'prop' | 'fixture' | 'starter' | 'part' | 'body';
export type JudgeReason = 'wind' | 'tilt' | 'flame' | 'squeak' | 'impact' | 'touch' | 'button';
type SensorRole = 'switch' | 'pad' | 'flame' | 'button';

export interface SimBody {
  body: RigidBody;
  def: BodyDef | null;
  shapes: ShapeDef[];
}

export interface SimEntity {
  index: number;
  role: EntityRole;
  key: string;
  kind: string;
  label: string;
  icon: string;
  color: string;
  origin: Vec3;
  rot: number;
  bodies: SimBody[];
  behavior: Behavior | null;
  deviceOn: boolean;
  trackable: boolean;
  hasDynamic: boolean;
  active: boolean;
  startedTick: number;
  touchedTick: number;
  touchedBy: number;
  partId: number | null;
  player: number | null;
  lastSqueak: number;
  launch: LaunchDef | null;
  pushes: number;
  lastPush: number;
}

export interface ChainStep {
  order: number;
  tick: number;
  entity: number;
  key: string;
  label: string;
  icon: string;
  cause: number | null;
}

export type SimEvent =
  | { type: 'activate'; entity: number; cause: number | null }
  | { type: 'device'; entity: number; behavior: Behavior }
  | { type: 'impact'; entity: number; position: Vec3; strength: number }
  | { type: 'squeak'; entity: number; position: Vec3 }
  | { type: 'launch'; entity: number; position: Vec3 }
  | { type: 'meow'; entity: number; position: Vec3 }
  | { type: 'nudge'; nudge: NudgeRecord }
  | { type: 'foul'; position: Vec3 }
  | { type: 'prop'; prop: string; reason: JudgeReason; position: Vec3 }
  | { type: 'goal'; goal: GoalId; reason: JudgeReason; position: Vec3 };

export type PropState = Record<string, boolean>;

export interface RunOutcome {
  goal: GoalId;
  success: boolean;
  reason: JudgeReason | null;
  successTick: number | null;
  endTick: number;
  chain: ChainStep[];
  stages: number;
  partsUsed: number;
  devicesUsed: number;
  frozenUsed: boolean;
  stars: [boolean, boolean, boolean];
  starCount: number;
  breakPoint: { entity: number; key: string; label: string; position: Vec3 } | null;
  nudges: NudgeRecord[];
  hash: string;
}

export interface RunOptions {
  endless?: boolean;
  players?: number;
  nudges?: NudgeRecord[];
}

interface SensorRef {
  entity: number;
  role: SensorRole;
  collider: Collider;
}

interface Noise {
  position: Vec3;
  range: number;
  by: number;
  person: boolean;
}

interface Flame {
  def: FlameDef;
  entity: SimEntity;
  windTicks: number;
  touched: boolean;
}

interface DynamicRef {
  entity: number;
  body: RigidBody;
  mass: number;
  prev: Vec3;
}

export function bodyPose(def: Pick<BodyDef, 'offset' | 'roll'>, origin: Vec3, rot: number): { position: Vec3; rotation: Quat } {
  let rotation = yawQuat(rot);
  if (def.roll) rotation = mulQuat(rotation, rollQuat(def.roll));
  return { position: add(origin, rotateYaw(def.offset, rot)), rotation };
}

export function freshProps(room: RoomDef): PropState {
  return Object.fromEntries(Object.keys(room.props).map((key) => [key, false]));
}

function boxCenter(b: Box3): Vec3 {
  return vec((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
}

function boxHalf(b: Box3): Vec3 {
  return vec((b.max.x - b.min.x) / 2, (b.max.y - b.min.y) / 2, (b.max.z - b.min.z) / 2);
}

function toVec(v: { x: number; y: number; z: number }): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function speedSq(v: { x: number; y: number; z: number }): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export class RunSim {
  readonly world: World;
  readonly entities: SimEntity[] = [];
  readonly chain: ChainStep[] = [];
  readonly props: PropState;
  tick = 0;
  successTick: number | null = null;
  reason: JudgeReason | null = null;
  finished = false;
  lastChance: number | null = null;
  outcome: RunOutcome | null = null;
  readonly nudges: NudgeRecord[] = [];

  private readonly owner = new Map<number, number>();
  private readonly sensors: SensorRef[] = [];
  private readonly dynamics: DynamicRef[] = [];
  private readonly launchCooldown = new Map<number, number>();
  private readonly flames = new Map<string, Flame>();
  private readonly sleepers = new Map<string, SleeperDef>();
  private lastActivation = 0;
  private quietTicks = 0;
  private maxTick = MAX_TICKS;
  private pending: NudgeRecord[];
  private noises: Noise[] = [];
  private fouled = false;

  constructor(
    private readonly R: Rapier,
    readonly goal: GoalDef,
    readonly layout: Layout,
    private readonly options: RunOptions = {},
  ) {
    this.props = freshProps(goal.room);
    this.pending = (options.nudges ?? []).map((n) => ({ ...n }));
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / TICK_RATE;
    this.buildRoom();
    this.buildProps();
    this.buildFixtures();
    this.buildStarter();
    this.buildPlacements();
    this.buildFrozenBodies();
    for (const e of this.entities) {
      for (const sb of e.bodies) {
        if (!sb.body.isDynamic()) continue;
        this.dynamics.push({ entity: e.index, body: sb.body, mass: sb.body.mass(), prev: toVec(sb.body.linvel()) });
      }
    }
  }

  get stages(): number {
    return this.chain.filter((c) => this.entities[c.entity].trackable).length;
  }

  step(): SimEvent[] {
    if (this.finished) return [];
    const events: SimEvent[] = [];
    if (this.applyNudges(events)) this.lastChance = null;
    if (this.lastChance !== null) {
      this.lastChance -= 1;
      if (this.lastChance <= 0) this.finish();
      return events;
    }
    this.applyDevices(events);
    this.world.step();
    this.tick += 1;
    this.checkSensors(events);
    this.propagateContacts(events);
    this.activateTouched(events);
    this.detectImpacts(events);
    this.startleRunners(events);
    this.checkTilt(events);
    this.checkEnd();
    return events;
  }

  runToEnd(): RunOutcome {
    while (!this.finished) this.step();
    return this.outcome as RunOutcome;
  }

  hash(): string {
    const values: number[] = [this.tick, this.successTick ?? -1];
    for (const e of this.entities) {
      for (const sb of e.bodies) {
        if (!sb.body.isDynamic()) continue;
        const t = sb.body.translation();
        const r = sb.body.rotation();
        const sign = r.w < 0 ? -1 : 1;
        values.push(quantize(t.x), quantize(t.y), quantize(t.z));
        values.push(quantize(r.x * sign), quantize(r.y * sign), quantize(r.z * sign), quantize(r.w * sign));
      }
    }
    for (const c of this.chain) values.push(c.entity, c.tick);
    if (this.nudges.length > 0) values.push(NUDGE_MARK, this.nudges.length);
    for (const n of this.nudges) values.push(n.tick, n.player, NUDGE_KINDS.indexOf(n.kind), n.xMm, n.zMm, n.rot);
    return fnv1a(values);
  }

  entityPosition(e: SimEntity): Vec3 {
    const dyn = e.bodies.find((b) => b.body.isDynamic()) ?? e.bodies[0];
    return dyn ? toVec(dyn.body.translation()) : e.origin;
  }

  focusPoint(): Vec3 {
    const last = this.chain[this.chain.length - 1];
    return this.entityPosition(this.entities[last.entity]);
  }

  stuckPoint(): Vec3 {
    let step = this.chain[this.chain.length - 1];
    const helpable = (e: SimEntity) => e.hasDynamic || e.behavior === 'blower';
    while (step.cause !== null && !helpable(this.entities[step.entity])) {
      const { cause } = step;
      step = this.chain.find((c) => c.entity === cause) ?? this.chain[0];
    }
    return this.entityPosition(this.entities[step.entity]);
  }

  checkNudge(player: number, kind: NudgeKind, xMm: number, zMm: number, rot: number): NudgeResult {
    if (player >= (this.options.players ?? 0)) return 'closed';
    const result = this.judgeNudge({ player, kind, xMm, zMm, rot });
    const waiting = this.pending.some((n) => n.player === player);
    return waiting && result !== 'closed' ? 'used' : result;
  }

  nudge(player: number, kind: NudgeKind, xMm: number, zMm: number, rot: number): NudgeResult {
    const result = this.checkNudge(player, kind, xMm, zMm, rot);
    if (result === 'ok') this.pending.push({ tick: this.tick, player, kind, xMm, zMm, rot });
    return result;
  }

  aimPuff(xMm: number, zMm: number, facing: number): number {
    const fans = this.entities.filter((e) => e.behavior === 'blower' && e.active).map((e) => e.bodies[0].body);
    return aimPuff([...this.movable().map((d) => d.body), ...fans].map((b) => toVec(b.translation())), xMm, zMm, facing);
  }

  targetInReach(kind: NudgeKind, xMm: number, zMm: number, rot: number): Vec3 | null {
    const e = this.entities.find((x) => x.key === this.goal.target);
    const position = e && this.entityPosition(e);
    return position && inReach({ player: 0, kind, xMm, zMm, rot }, position) ? position : null;
  }

  isRunning(e: SimEntity): boolean {
    const seconds = e.behavior && RUN_SECONDS[e.behavior];
    return Boolean(seconds && e.deviceOn && this.tick - e.startedTick <= seconds * TICK_RATE);
  }

  endLastChance(): void {
    if (this.lastChance !== null && this.pending.length === 0) this.finish();
  }

  dispose(): void {
    this.world.free();
  }

  private movable(): DynamicRef[] {
    return this.dynamics.filter((d) => this.entities[d.entity].role === 'starter' || this.entities[d.entity].trackable);
  }

  private nudgeHits(n: Nudge): DynamicRef[] {
    return this.movable().filter((d) => (n.kind !== 'clap' || this.entities[d.entity].behavior === 'runner') && inReach(n, d.body.translation()));
  }

  private fansHit(n: Nudge): SimEntity[] {
    return n.kind === 'puff' ? this.entities.filter((e) => e.behavior === 'blower' && e.active && inReach(n, e.bodies[0].body.translation())) : [];
  }

  private nearestInChain(n: Nudge): number | null {
    let found: number | null = null;
    let best = NEAR_CHAIN;
    for (const e of this.entities) {
      if (!e.active) continue;
      for (const sb of e.bodies) {
        const d = flatDistance(n, sb.body.translation());
        if (d > best || (found !== null && d === best)) continue;
        found = e.index;
        best = d;
      }
    }
    return found;
  }

  private judgeNudge(n: Nudge): NudgeResult {
    if (this.finished || this.successTick !== null) return 'closed';
    if (this.isFrozen(n.player)) return 'frozen';
    if (this.nudges.some((done) => done.player === n.player)) return 'used';
    if (this.nearestInChain(n) === null) return 'far';
    return this.nudgeHits(n).length + this.fansHit(n).length > 0 ? 'ok' : 'miss';
  }

  private isFrozen(player: number): boolean {
    return this.layout.bodies.some((b) => b.player === player);
  }

  private applyNudges(events: SimEvent[]): boolean {
    const due = this.pending.filter((n) => n.tick === this.tick).sort((a, b) => a.player - b.player);
    if (due.length === 0) return false;
    this.pending = this.pending.filter((n) => n.tick !== this.tick);
    const before = this.nudges.length;
    for (const n of due) if (this.judgeNudge(n) === 'ok') this.applyNudge(n, events);
    return this.nudges.length > before;
  }

  private applyNudge(n: NudgeRecord, events: SimEvent[]): void {
    const cause = this.nearestInChain(n) as number;
    this.nudges.push({ ...n });
    this.quietTicks = 0;
    this.maxTick = Math.max(this.maxTick, this.tick + NUDGE_EXTRA_TICKS);
    events.push({ type: 'nudge', nudge: { ...n } });
    for (const d of this.nudgeHits(n)) {
      const e = this.entities[d.entity];
      if (n.kind === 'puff' && e.behavior === 'motor' && this.isRunning(e)) this.turn(d, n.rot);
      else if (n.kind !== 'clap') this.push(d, kick(n, d.body.translation(), d.mass));
      if (e.behavior === 'runner') this.noises.push({ position: vec(n.xMm / 1000, 0, n.zMm / 1000), range: Infinity, by: cause, person: true });
      if (e.active && e.behavior === 'squeaker' && this.tick - e.lastSqueak > SQUEAK_COOLDOWN) this.squeak(e, events);
      this.touch(d.entity, cause);
    }
    for (const fan of this.fansHit(n)) this.spin(fan, n.rot, events);
  }

  private spin(fan: SimEntity, rot: number, events: SimEvent[]): void {
    fan.rot = normRot(fan.rot + carTurn(rotateYaw(vec(1, 0, 0), fan.rot), rot));
    fan.startedTick = this.tick;
    for (const { body, def } of fan.bodies) {
      if (!def) continue;
      const pose = bodyPose(def, fan.origin, fan.rot);
      body.setTranslation(pose.position, true);
      body.setRotation(pose.rotation, true);
    }
    events.push({ type: 'device', entity: fan.index, behavior: 'blower' });
  }

  private push(d: DynamicRef, dv: Vec3): void {
    d.body.setLinvel(add(toVec(d.body.linvel()), dv), true);
    d.prev = add(d.prev, dv);
  }

  private turn(car: DynamicRef, rot: number): void {
    const q = car.body.rotation();
    const step = carTurn(rotateByQuat(vec(1, 0, 0), q), rot);
    car.body.setRotation(mulQuat(yawQuat(step), q), true);
    car.body.setLinvel(rotateYaw(toVec(car.body.linvel()), step), true);
    car.prev = rotateYaw(car.prev, step);
  }

  private newEntity(fields: Partial<SimEntity> & Pick<SimEntity, 'role' | 'key' | 'kind' | 'label'>): SimEntity {
    const entity: SimEntity = {
      index: this.entities.length,
      icon: '',
      color: '#cccccc',
      origin: vec(0, 0, 0),
      rot: 0,
      bodies: [],
      behavior: null,
      deviceOn: false,
      trackable: false,
      hasDynamic: false,
      active: false,
      startedTick: -1,
      touchedTick: -1,
      touchedBy: -1,
      partId: null,
      player: null,
      lastSqueak: -1000,
      launch: null,
      pushes: 0,
      lastPush: -1000,
      ...fields,
    };
    this.entities.push(entity);
    return entity;
  }

  private colliderDesc(shape: ShapeDef): ColliderDesc {
    const C = this.R.ColliderDesc;
    let desc: ColliderDesc;
    if (shape.type === 'box') desc = C.cuboid(shape.half.x, shape.half.y, shape.half.z);
    else if (shape.type === 'ball') desc = C.ball(shape.radius);
    else if (shape.type === 'cylinder') desc = C.cylinder(shape.halfHeight, shape.radius);
    else {
      const L = shape.halfLength;
      const W = shape.halfWidth;
      const H = shape.height;
      const hull = C.convexHull(new Float32Array([-L, 0, -W, -L, 0, W, L, 0, -W, L, 0, W, -L, H, -W, -L, H, W]));
      if (!hull) throw new Error('wedge hull failed');
      desc = hull;
    }
    if (shape.offset) desc.setTranslation(shape.offset.x, shape.offset.y, shape.offset.z);
    return desc;
  }

  private register(collider: Collider, entity: SimEntity): void {
    this.owner.set(collider.handle, entity.index);
  }

  private addBody(entity: SimEntity, def: BodyDef, origin: Vec3, rot: number): RigidBody {
    const { position: pos, rotation: q } = bodyPose(def, origin, rot);
    const desc = def.motion === 'dynamic' ? this.R.RigidBodyDesc.dynamic() : this.R.RigidBodyDesc.fixed();
    desc.setTranslation(pos.x, pos.y, pos.z).setRotation(q);
    if (def.motion === 'dynamic') desc.setLinearDamping(0.03).setAngularDamping(0.12);
    if (def.ccd) desc.setCcdEnabled(true);
    if (def.upright) desc.lockRotations();
    const body = this.world.createRigidBody(desc);
    for (const shape of def.shapes) {
      const cd = this.colliderDesc(shape).setDensity(def.density).setFriction(def.friction).setRestitution(def.restitution);
      this.register(this.world.createCollider(cd, body), entity);
    }
    entity.bodies.push({ body, def, shapes: def.shapes });
    if (def.motion === 'dynamic') entity.hasDynamic = true;
    return body;
  }

  private addSolid(entity: SimEntity, def: SolidDef, origin: Vec3, rot: number): RigidBody[] {
    const bodies = def.bodies.map((b) => this.addBody(entity, b, origin, rot));
    for (const j of def.joints) {
      const data = this.R.JointData.revolute(j.anchorA, j.anchorB, j.axis);
      const joint = this.world.createImpulseJoint(data, bodies[j.bodyA], bodies[j.bodyB], true);
      joint.setContactsEnabled(false);
    }
    for (const s of def.sensors) {
      const cd = this.colliderDesc(s.shape).setSensor(true).setDensity(0);
      const collider = this.world.createCollider(cd, bodies[s.body]);
      this.register(collider, entity);
      this.sensors.push({ entity: entity.index, role: s.role, collider });
    }
    return bodies;
  }

  private fixedBox(entity: SimEntity, box: Box3, friction = 0.6): void {
    const c = boxCenter(box);
    const h = boxHalf(box);
    const body = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(c.x, c.y, c.z));
    const cd = this.R.ColliderDesc.cuboid(h.x, h.y, h.z).setFriction(friction).setRestitution(0.1);
    this.register(this.world.createCollider(cd, body), entity);
  }

  private buildRoom(): void {
    const room = this.newEntity({ role: 'room', key: 'room', kind: 'room', label: '방' });
    const { minX, maxX, minZ, maxZ, ceiling, furniture } = this.goal.room;
    const t = 0.5;
    this.fixedBox(room, { min: vec(minX - 1, -t, minZ - 1), max: vec(maxX + 1, 0, maxZ + 1) }, 0.6);
    this.fixedBox(room, { min: vec(minX - 1, 0, minZ - t), max: vec(maxX + 1, ceiling, minZ) });
    this.fixedBox(room, { min: vec(minX - 1, 0, maxZ), max: vec(maxX + 1, ceiling, maxZ + t) });
    this.fixedBox(room, { min: vec(minX - t, 0, minZ - 1), max: vec(minX, ceiling, maxZ + 1) });
    this.fixedBox(room, { min: vec(maxX, 0, minZ - 1), max: vec(maxX + t, ceiling, maxZ + 1) });
    this.fixedBox(room, { min: vec(minX - 1, ceiling, minZ - 1), max: vec(maxX + 1, ceiling + t, maxZ + 1) });
    for (const f of furniture) this.fixedBox(room, f.box);
  }

  private buildProps(): void {
    for (const [key, def] of Object.entries(this.goal.room.props)) {
      if (def.kind === 'flame') this.buildFlame(key, def);
      else if (def.kind === 'sleeper') this.buildSleeper(key, def);
      else this.buildButton(key, def);
    }
  }

  private buildFlame(key: string, def: FlameDef): void {
    const { base, radius, halfHeight, label, kind } = def;
    const entity = this.newEntity({ role: 'prop', key, kind, label, origin: base });
    const body = this.addBody(
      entity,
      { role: key, motion: 'dynamic', offset: vec(0, halfHeight, 0), shapes: [{ type: 'cylinder', radius, halfHeight }], density: 90, friction: 0.6, restitution: 0.05 },
      base,
      0,
    );
    const flame = this.world.createCollider(this.R.ColliderDesc.ball(0.1).setTranslation(0, halfHeight + 0.08, 0).setSensor(true).setDensity(0), body);
    this.register(flame, entity);
    this.sensors.push({ entity: entity.index, role: 'flame', collider: flame });
    this.flames.set(key, { def, entity, windTicks: 0, touched: false });
  }

  private buildSleeper(key: string, def: SleeperDef): void {
    const { center, radius, halfHeight, label, kind } = def;
    const entity = this.newEntity({ role: 'prop', key, kind, label, origin: center });
    const body = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z));
    this.register(this.world.createCollider(this.R.ColliderDesc.capsule(halfHeight, radius).setFriction(0.6), body), entity);
    this.sleepers.set(key, def);
  }

  private buildButton(key: string, def: ButtonDef): void {
    const entity = this.newEntity({ role: 'prop', key, kind: def.kind, label: def.label, origin: boxCenter(def.button) });
    this.fixedBox(entity, def.button, 0.5);
    const c = boxCenter(def.sensor);
    const h = boxHalf(def.sensor);
    const body = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(c.x, c.y, c.z));
    const sensor = this.world.createCollider(this.R.ColliderDesc.cuboid(h.x, h.y, h.z).setSensor(true), body);
    this.register(sensor, entity);
    this.sensors.push({ entity: entity.index, role: 'button', collider: sensor });
  }

  private buildFixtures(): void {
    for (const fx of this.goal.fixtures) {
      const e = this.newEntity({ role: 'fixture', key: `fixture:${fx.id}`, kind: fx.id, label: fx.label, color: fx.color, origin: fx.position, rot: fx.rot });
      this.addBody(e, { role: fx.id, motion: 'fixed', offset: vec(0, 0, 0), shapes: [fx.shape], density: 1, friction: 0.3, restitution: 0.05 }, fx.position, fx.rot);
    }
  }

  private buildStarter(): void {
    const s = this.goal.starter;
    const def = PARTS[s.kind];
    const e = this.newEntity({
      role: 'starter',
      key: 'starter',
      kind: s.kind,
      label: `시작: ${def.label}`,
      icon: def.icon,
      color: def.color,
      origin: s.position,
      rot: s.rot,
      behavior: def.behavior,
      launch: def.launch ?? null,
      active: true,
      startedTick: 0,
    });
    const bodies = this.addSolid(e, def, s.position, s.rot);
    if (s.velocity) for (const b of bodies) if (b.isDynamic()) b.setLinvel(s.velocity, true);
    if (def.behavior === 'motor') e.deviceOn = true;
    this.chain.push({ order: 0, tick: 0, entity: e.index, key: e.key, label: e.label, icon: e.icon, cause: null });
  }

  private buildPlacements(): void {
    const counts = new Map<string, number>();
    for (const p of canonicalPlacements(this.layout)) {
      const def = PARTS[p.kind];
      const n = (counts.get(p.kind) ?? 0) + 1;
      counts.set(p.kind, n);
      const origin = gridPosition(p.gx, p.gz, p.yMm);
      const e = this.newEntity({
        role: 'part',
        key: `part:${p.id}`,
        kind: p.kind,
        label: `${def.label} #${n}`,
        icon: def.icon,
        color: def.color,
        origin,
        rot: p.rot,
        behavior: def.behavior,
        launch: def.launch ?? null,
        trackable: true,
        partId: p.id,
      });
      this.addSolid(e, def, origin, p.rot);
    }
  }

  private buildFrozenBodies(): void {
    for (const b of [...this.layout.bodies].sort((x, y) => x.player - y.player)) {
      const def = POSES[b.pose];
      const origin = gridPosition(b.gx, b.gz, b.yMm);
      const e = this.newEntity({
        role: 'body',
        key: `body:${b.player}`,
        kind: b.pose,
        label: `P${b.player + 1} ${def.label}`,
        icon: def.icon,
        color: PLAYER_COLORS[b.player] ?? def.color,
        origin,
        rot: b.rot,
        behavior: def.behavior,
        launch: def.launch ?? null,
        trackable: true,
        player: b.player,
      });
      this.addSolid(e, def, origin, b.rot);
    }
  }

  private applyDevices(events: SimEvent[]): void {
    for (const e of this.entities) {
      if (!this.isRunning(e)) continue;
      if (e.behavior === 'blower') this.blow(e, events);
      else if (e.behavior === 'motor') this.drive(e);
      else this.flee(e);
    }
  }

  private blow(fan: SimEntity, events: SimEvent[]): void {
    const origin = add(fan.origin, rotateYaw(WIND.origin, fan.rot));
    const dir = rotateYaw(vec(1, 0, 0), fan.rot);
    for (const d of this.dynamics) {
      if (d.entity === fan.index) continue;
      const p = d.body.translation();
      const rel = vec(p.x - origin.x, p.y - origin.y, p.z - origin.z);
      const along = dot(rel, dir);
      if (along <= 0 || along >= WIND.range) continue;
      const dist = length(rel);
      if (dist <= 0 || along / dist < WIND.cosHalfAngle) continue;
      d.body.applyImpulse(scale(dir, WIND.impulse * (1 - along / WIND.range)), true);
      this.touch(d.entity, fan.index);
    }
    for (const [key, f] of this.flames) {
      if (this.props[key]) continue;
      const flame = this.flamePosition(f);
      const rel = vec(flame.x - origin.x, flame.y - origin.y, flame.z - origin.z);
      const along = dot(rel, dir);
      const dist = length(rel);
      if (along <= 0 || along >= WIND.range || dist <= 0 || along / dist < WIND.cosHalfAngle) continue;
      f.windTicks += 1;
      if (f.windTicks >= WIND.ticksToBlowOut) this.setProp(key, 'wind', events);
    }
  }

  private drive(car: SimEntity): void {
    const body = car.bodies[0].body;
    const q = body.rotation();
    const up = rotateByQuat(vec(0, 1, 0), q);
    if (up.y < 0.7) return;
    const f = rotateByQuat(vec(1, 0, 0), q);
    const h = Math.sqrt(f.x * f.x + f.z * f.z);
    if (h < 0.3) return;
    const v = body.linvel();
    if (Math.abs(v.y) > 1.0) return;
    body.setLinvel({ x: (f.x / h) * MOTOR.speed, y: v.y, z: (f.z / h) * MOTOR.speed }, true);
  }

  private flee(cat: SimEntity): void {
    const { body } = cat.bodies[0];
    const { y } = body.linvel();
    if (Math.abs(y) > 1.0) return;
    const run = rotateYaw(vec(RUNNER.speed, 0, 0), cat.rot);
    body.setLinvel({ x: run.x, y, z: run.z }, true);
  }

  private startleRunners(events: SimEvent[]): void {
    if (this.noises.length === 0) return;
    const noises = this.noises;
    this.noises = [];
    for (const cat of this.entities) {
      if (cat.behavior !== 'runner') continue;
      const position = this.entityPosition(cat);
      const resting = cat.deviceOn && this.tick - cat.startedTick < RUNNER.restTicks;
      const distance = (n: Noise) => length(add(n.position, scale(position, -1)));
      const heard = noises.filter((n) => (n.person || (n.by !== cat.index && !resting)) && distance(n) <= n.range);
      if (heard.length > 0) this.startle(cat, position, heard.reduce((near, n) => (distance(n) < distance(near) ? n : near)), events);
    }
  }

  private startle(cat: SimEntity, position: Vec3, noise: Noise, events: SimEvent[]): void {
    const dx = position.x - noise.position.x;
    const dz = position.z - noise.position.z;
    if (dx * dx + dz * dz > 1e-6) cat.rot = rotToward(dx, dz);
    if (!cat.active) this.activate(cat, noise.by, events);
    cat.deviceOn = true;
    cat.startedTick = this.tick;
    cat.bodies[0].body.setRotation(yawQuat(cat.rot), true);
    events.push({ type: 'meow', entity: cat.index, position });
  }

  private flamePosition({ def, entity }: Flame): Vec3 {
    const { body } = entity.bodies[0];
    const offset = rotateByQuat(vec(0, def.halfHeight + 0.08, 0), body.rotation());
    return add(toVec(body.translation()), offset);
  }

  private checkSensors(events: SimEvent[]): void {
    for (const s of this.sensors) {
      const hits: { owner: number; collider: Collider }[] = [];
      this.world.intersectionPairsWith(s.collider, (other) => {
        if (other.isSensor()) return;
        const owner = this.owner.get(other.handle);
        if (owner === undefined || owner === s.entity) return;
        hits.push({ owner, collider: other });
      });
      hits.sort((a, b) => a.owner - b.owner || a.collider.handle - b.collider.handle);
      const se = this.entities[s.entity];
      for (const hit of hits) {
        const other = this.entities[hit.owner];
        if (!other.active) continue;
        const body = hit.collider.parent();
        if (!body || !body.isDynamic()) continue;
        if (s.role === 'switch') {
          if (!se.deviceOn && speedSq(body.linvel()) >= MOVE_SPEED * MOVE_SPEED) {
            se.deviceOn = true;
            if (!se.active) this.activate(se, other.index, events);
            events.push({ type: 'device', entity: se.index, behavior: 'blower' });
          }
        } else if (s.role === 'pad') {
          const { launch } = se;
          const last = this.launchCooldown.get(body.handle) ?? -1000;
          const pushing = this.tick - se.lastPush < LAUNCH.pushTicks;
          if (launch && body.linvel().y < 0.5 && this.tick - last > LAUNCH.cooldownTicks && (pushing || se.pushes < launch.times)) {
            const fwd = rotateYaw(vec(1, 0, 0), se.rot);
            body.setLinvel({ x: fwd.x * launch.forward, y: launch.up, z: fwd.z * launch.forward }, true);
            this.launchCooldown.set(body.handle, this.tick);
            if (!pushing) {
              se.pushes += 1;
              se.lastPush = this.tick;
            }
            if (!se.deviceOn) {
              se.deviceOn = true;
              events.push({ type: 'device', entity: se.index, behavior: 'launcher' });
            }
            if (!se.active) this.activate(se, other.index, events);
            events.push({ type: 'launch', entity: se.index, position: toVec(body.translation()) });
            this.touch(hit.owner, se.index);
          }
        } else if (s.role === 'flame') {
          this.setProp(se.key, 'flame', events);
        } else if (s.role === 'button') {
          if (speedSq(body.linvel()) >= BUTTON_SPEED * BUTTON_SPEED) this.setProp(se.key, 'button', events);
        }
      }
    }
  }

  private propagateContacts(events: SimEvent[]): void {
    const pending: { target: number; by: number; moving: boolean; body: RigidBody }[] = [];
    for (const e of this.entities) {
      if (!e.active) continue;
      for (const sb of e.bodies) {
        if (!sb.body.isDynamic()) continue;
        const moving = speedSq(sb.body.linvel()) >= MOVE_SPEED * MOVE_SPEED;
        const n = sb.body.numColliders();
        for (let i = 0; i < n; i++) {
          const c = sb.body.collider(i);
          if (c.isSensor()) continue;
          this.world.contactPairsWith(c, (other) => {
            if (other.isSensor()) return;
            const owner = this.owner.get(other.handle);
            if (owner === undefined || owner === e.index) return;
            let touching = false;
            this.world.contactPair(c, other, (manifold) => {
              if (manifold.numContacts() > 0) touching = true;
            });
            if (touching) pending.push({ target: owner, by: e.index, moving, body: sb.body });
          });
        }
      }
    }
    for (const p of pending) {
      const t = this.entities[p.target];
      if (t.role === 'prop') {
        const flame = this.flames.get(t.key);
        if (flame) flame.touched = true;
        else if (p.moving && this.sleepers.has(t.key)) this.setProp(t.key, 'touch', events);
        continue;
      }
      if (t.behavior === 'runner' && p.moving) this.noises.push({ position: toVec(p.body.translation()), range: Infinity, by: p.by, person: false });
      if (!t.trackable || t.active) continue;
      if (!t.hasDynamic && !t.behavior) {
        if (p.moving) this.activate(t, p.by, events);
        continue;
      }
      this.touch(p.target, p.by);
    }
  }

  private touch(target: number, by: number): void {
    const t = this.entities[target];
    if (t.role === 'prop') {
      const flame = this.flames.get(t.key);
      if (flame) flame.touched = true;
      return;
    }
    if (!t.trackable || t.active) return;
    t.touchedTick = this.tick;
    t.touchedBy = by;
  }

  private isMoving(e: SimEntity): boolean {
    for (const sb of e.bodies) {
      if (!sb.body.isDynamic()) continue;
      if (speedSq(sb.body.linvel()) >= MOVE_SPEED * MOVE_SPEED) return true;
      if (speedSq(sb.body.angvel()) >= MOVE_SPIN * MOVE_SPIN) return true;
    }
    return false;
  }

  private activateTouched(events: SimEvent[]): void {
    for (const e of this.entities) {
      if (!e.trackable || e.active || e.touchedTick < 0) continue;
      if (this.tick - e.touchedTick > TOUCH_WINDOW) continue;
      if (e.hasDynamic && this.isMoving(e)) this.activate(e, e.touchedBy, events);
    }
  }

  private activate(e: SimEntity, cause: number | null, events: SimEvent[]): void {
    e.active = true;
    e.startedTick = this.tick;
    this.lastActivation = this.tick;
    this.chain.push({ order: this.chain.length, tick: this.tick, entity: e.index, key: e.key, label: e.label, icon: e.icon, cause });
    events.push({ type: 'activate', entity: e.index, cause });
    if (e.behavior === 'motor' && !e.deviceOn) {
      e.deviceOn = true;
      events.push({ type: 'device', entity: e.index, behavior: 'motor' });
    }
    if (e.behavior === 'squeaker') {
      e.deviceOn = true;
      this.squeak(e, events);
    }
  }

  private squeak(e: SimEntity, events: SimEvent[]): void {
    e.lastSqueak = this.tick;
    const position = this.entityPosition(e);
    events.push({ type: 'squeak', entity: e.index, position });
    this.noises.push({ position, range: RUNNER.squeakRange, by: e.index, person: false });
    this.wakeNear(position, 'squeak', events);
  }

  private wakeNear(position: Vec3, reason: JudgeReason, events: SimEvent[]): void {
    for (const [key, { head }] of this.sleepers) {
      const dx = position.x - head.x;
      const dy = position.y - head.y;
      const dz = position.z - head.z;
      if (dx * dx + dy * dy + dz * dz <= NOISE_RADIUS * NOISE_RADIUS) this.setProp(key, reason, events);
    }
  }

  private detectImpacts(events: SimEvent[]): void {
    for (const d of this.dynamics) {
      const v = d.body.linvel();
      const prev = d.prev;
      d.prev = toVec(v);
      const dx = v.x - prev.x;
      const dy = v.y - prev.y;
      const dz = v.z - prev.z;
      const dv = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dv < 1.2) continue;
      const e = this.entities[d.entity];
      const position = toVec(d.body.translation());
      events.push({ type: 'impact', entity: d.entity, position, strength: Math.min(1, dv / 6) });
      if (!e.active) continue;
      if (dv >= RUNNER.crashSpeed) this.noises.push({ position, range: RUNNER.crashRange, by: d.entity, person: false });
      if (d.mass >= IMPACT_MIN_MASS && prev.y <= -IMPACT_FALL_SPEED && dy >= 2.0) this.wakeNear(position, 'impact', events);
      if (e.behavior === 'squeaker' && this.tick - e.lastSqueak > SQUEAK_COOLDOWN) this.squeak(e, events);
    }
  }

  private checkTilt(events: SimEvent[]): void {
    for (const [key, { entity, touched }] of this.flames) {
      if (this.props[key] || !touched) continue;
      const up = rotateByQuat(vec(0, 1, 0), entity.bodies[0].body.rotation());
      if (up.y < 0.7071) this.setProp(key, 'tilt', events);
    }
  }

  private propSpot(key: string): Vec3 {
    const def = this.goal.room.props[key];
    if (def.kind === 'sleeper') return def.head;
    if (def.kind === 'button') return boxCenter(def.button);
    const flame = this.flames.get(key);
    return flame ? this.flamePosition(flame) : def.base;
  }

  private setProp(prop: string, reason: JudgeReason, events: SimEvent[]): void {
    if (this.props[prop]) return;
    const position = this.propSpot(prop);
    if (prop === this.goal.target && this.nudges.length > 0 && this.stages === 0) {
      if (!this.fouled) events.push({ type: 'foul', position });
      this.fouled = true;
      return;
    }
    this.props[prop] = true;
    events.push({ type: 'prop', prop, reason, position });
    if (prop === this.goal.target && this.successTick === null) {
      this.successTick = this.tick;
      this.reason = reason;
      events.push({ type: 'goal', goal: this.goal.id, reason, position });
    }
  }

  private allQuiet(): boolean {
    for (const d of this.dynamics) {
      if (d.body.isSleeping()) continue;
      if (speedSq(d.body.linvel()) > 0.05 * 0.05) return false;
      if (speedSq(d.body.angvel()) > 0.2 * 0.2) return false;
    }
    return true;
  }

  private checkEnd(): void {
    if (this.options.endless) return;
    if (this.successTick !== null) {
      if (this.tick >= this.successTick + SUCCESS_TAIL) this.finish();
      return;
    }
    if (this.tick >= this.maxTick) {
      this.failOrWait();
      return;
    }
    this.quietTicks = this.allQuiet() ? this.quietTicks + 1 : 0;
    if (this.tick - this.lastActivation >= QUIET_AFTER_ACTIVATION && this.quietTicks >= QUIET_HOLD) this.failOrWait();
  }

  private failOrWait(): void {
    if (this.pending.some((n) => n.tick === this.tick)) this.lastChance = 1;
    else if (this.someoneCanAct()) this.lastChance = LAST_CHANCE_TICKS;
    else this.finish();
  }

  private someoneCanAct(): boolean {
    if (this.layout.placements.length + this.layout.bodies.length === 0) return false;
    for (let player = 0; player < (this.options.players ?? 0); player++) {
      if (!this.isFrozen(player) && !this.nudges.some((n) => n.player === player)) return true;
    }
    return false;
  }

  private finish(): void {
    this.finished = true;
    this.lastChance = null;
    const success = this.successTick !== null;
    const stages = this.stages;
    const partsUsed = this.layout.placements.length;
    const devicesUsed = this.entities.filter((e) => e.role === 'part' && e.behavior !== null && DEVICE_BEHAVIORS.includes(e.behavior) && e.active).length;
    const frozenUsed = this.entities.some((e) => e.role === 'body' && e.active);
    const bonus = this.goal.bonus;
    const bonusMet =
      bonus.type === 'bodyInChain' ? frozenUsed : bonus.type === 'maxParts' ? partsUsed <= bonus.max : devicesUsed >= bonus.min;
    const stars: [boolean, boolean, boolean] = [success, success && stages >= this.goal.stepTarget, success && bonusMet];
    let breakPoint: RunOutcome['breakPoint'] = null;
    if (!success) {
      const last = this.chain[this.chain.length - 1];
      const e = this.entities[last.entity];
      breakPoint = { entity: e.index, key: e.key, label: e.label, position: this.entityPosition(e) };
    }
    this.outcome = {
      goal: this.goal.id,
      success,
      reason: this.reason,
      successTick: this.successTick,
      endTick: this.tick,
      chain: this.chain.map((c) => ({ ...c })),
      stages,
      partsUsed,
      devicesUsed,
      frozenUsed,
      stars,
      starCount: stars.filter(Boolean).length,
      breakPoint,
      nudges: this.nudges.map((n) => ({ ...n })),
      hash: this.hash(),
    };
  }
}

export function simulate(R: Rapier, goal: GoalDef, layout: Layout, options: Pick<RunOptions, 'nudges'> = {}): RunOutcome {
  const sim = new RunSim(R, goal, layout, options);
  try {
    return sim.runToEnd();
  } finally {
    sim.dispose();
  }
}
