// IV-7 개입 수치 측정 (BALANCE=1일 때만, 끊긴 연쇄를 살리는 비율과 약한 배치로 이기는 비율)
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { obstaclesFor } from '../../src/game/characters';
import { GOALS, type GoalDef } from '../../src/sim/data/goals';
import { LIVING_ROOM as ROOM } from '../../src/sim/data/livingRoom';
import type { Layout } from '../../src/sim/layout';
import type { Vec3 } from '../../src/sim/math';
import { rotToward, type NudgeRecord } from '../../src/sim/nudge';
import type { Rapier } from '../../src/sim/rapier';
import { RunSim, simulate, type RunOutcome } from '../../src/sim/run';
import broken from '../fixtures/broken-chains.json';
import { WEAK_LAYOUTS } from '../fixtures/weak-layouts';
import { goal, rapier } from './helpers';

const TRIES = 24;
const STAND = 0.7;
const JUMP_STAND = 0.5;
const PLAYER_RADIUS = 0.28;
const { props: PROPS } = ROOM;
const TARGETS: Record<string, Vec3> = { candle: PROPS.candle.base, grandpa: PROPS.grandpa.center, tv_button: { x: -4.2, y: 0.2, z: 1.5 } };

interface Tally {
  tries: number;
  extended: number;
  won: number;
  layouts: number;
  savable: number;
  savableByPuff: number;
  savableByStomp: number;
}

let seed = 1;

function rand(): number {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}

function standable(g: GoalDef, x: number, z: number): boolean {
  const r = PLAYER_RADIUS;
  if (x < ROOM.minX + r || x > ROOM.maxX - r || z < ROOM.minZ + r || z > ROOM.maxZ - r) return false;
  return obstaclesFor(g).every((o) => x < o.minX - r || x > o.maxX + r || z < o.minZ - r || z > o.maxZ + r);
}

function record(kind: 'puff' | 'stomp', tick: number, body: Vec3, rot: number): NudgeRecord {
  const a = (rot * Math.PI) / 12;
  const stand = kind === 'puff' ? STAND : JUMP_STAND;
  return { tick, player: 0, kind, xMm: Math.round((body.x - Math.cos(a) * stand) * 1000), zMm: Math.round((body.z + Math.sin(a) * stand) * 1000), rot };
}

function options(g: GoalDef, sim: RunSim): NudgeRecord[] {
  const bodies = sim.entities
    .filter((e) => e.role === 'starter' || e.trackable)
    .flatMap((e) => e.bodies.filter((b) => b.body.isDynamic() || (e.behavior === 'blower' && e.active)).map((b) => ({ ...b.body.translation() })));
  const all: NudgeRecord[] = [];
  for (const b of bodies) {
    for (let rot = 0; rot < 24; rot += 3) {
      all.push(record('puff', sim.tick, b, rot));
      if (rot % 6 === 0) all.push(record('stomp', sim.tick, b, rot));
    }
  }
  return all.filter((n) => standable(g, n.xMm / 1000, n.zMm / 1000) && sim.checkNudge(0, n.kind, n.xMm, n.zMm, n.rot) === 'ok');
}

function pick<T>(items: T[], count: number): T[] {
  const pool = [...items];
  return Array.from({ length: Math.min(count, pool.length) }, () => pool.splice(Math.floor(rand() * pool.length), 1)[0]);
}

function measureRescue(R: Rapier, g: GoalDef, layouts: Layout[]): Tally {
  const t: Tally = { tries: 0, extended: 0, won: 0, layouts: layouts.length, savable: 0, savableByPuff: 0, savableByStomp: 0 };
  for (const layout of layouts) {
    const sim = new RunSim(R, g, layout, { players: 1 });
    while (!sim.finished && sim.lastChance === null) sim.step();
    const stages = sim.stages;
    const tries = pick(options(g, sim), TRIES);
    sim.dispose();
    const won = new Set<string>();
    for (const n of tries) {
      const o = simulate(R, g, layout, { nudges: [n] });
      t.tries++;
      if (o.stages > stages) t.extended++;
      if (!o.success) continue;
      t.won++;
      won.add(n.kind);
    }
    if (won.size > 0) t.savable++;
    if (won.has('puff')) t.savableByPuff++;
    if (won.has('stomp')) t.savableByStomp++;
  }
  return t;
}

function easyTry(R: Rapier, g: GoalDef, layout: Layout, endTick: number): RunOutcome | null {
  const sim = new RunSim(R, g, layout, { players: 1 });
  try {
    const at = Math.floor(rand() * endTick);
    while (sim.tick < at && !sim.finished && sim.lastChance === null) sim.step();
    const near = options(g, sim);
    const target = TARGETS[g.target];
    const toward = near.filter((n) => n.kind === 'puff' && [0, 1, 2, 22, 23].includes((n.rot - rotToward(target.x - n.xMm / 1000, target.z - n.zMm / 1000) + 24) % 24));
    const n = pick(toward.length > 0 ? toward : near, 1)[0];
    if (!n || sim.nudge(0, n.kind, n.xMm, n.zMm, n.rot) !== 'ok') return null;
    return sim.runToEnd();
  } finally {
    sim.dispose();
  }
}

test.runIf(process.env.BALANCE)(
  'IV-7 살리기 비율과 약한 배치의 승률을 잰다',
  async () => {
    const R = await rapier();
    const from = performance.now();
    const rescue = Object.fromEntries(GOALS.map((g) => [g.id, measureRescue(R, g, (broken as { goal: string; layout: Layout }[]).filter((b) => b.goal === g.id).map((b) => b.layout))]));
    const weak = WEAK_LAYOUTS.map((w) => {
      const plain = simulate(R, goal(w.goal), w.layout);
      expect(plain.success, w.name).toBe(false);
      const results = Array.from({ length: 80 }, () => easyTry(R, goal(w.goal), w.layout, plain.endTick)).filter((o) => o !== null);
      const won = results.filter((o) => o.success).length;
      return { name: w.name, goal: w.goal, tries: results.length, won, rate: Math.round((100 * won) / Math.max(1, results.length)) };
    });
    const seconds = Math.round((performance.now() - from) / 1000);
    mkdirSync('artifacts/m2', { recursive: true });
    writeFileSync('artifacts/m2/balance.json', `${JSON.stringify({ rescue, weak, seconds }, null, 2)}\n`);
    for (const t of Object.values(rescue)) expect(t.tries).toBeGreaterThan(0);
  },
  180_000,
);
