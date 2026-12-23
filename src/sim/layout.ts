// 배치 데이터·발자국·쌓기 높이·배치 검증·정규 순서 (빌드 단계, 물리 없음)
import type { GoalDef } from './data/goals';
import { PARTS, POSES, partOrderIndex, type PartKind, type PoseKind, type SolidDef } from './data/parts';
import { FURNITURE, KEEP_OUT, ROOM } from './data/room';
import { GRID, normRot, rotateYaw, vec, yawCos, yawSin, type Vec3 } from './math';

export interface Placement {
  id: number;
  kind: PartKind;
  gx: number;
  gz: number;
  yMm: number;
  rot: number;
}

export interface FrozenBody {
  player: number;
  pose: PoseKind;
  gx: number;
  gz: number;
  yMm: number;
  rot: number;
}

export interface Layout {
  placements: Placement[];
  bodies: FrozenBody[];
}

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type SolidSource = 'furniture' | 'fixture' | 'keepout' | 'starter' | 'part' | 'body';

export interface Solid {
  source: SolidSource;
  rect: Rect;
  minY: number;
  maxY: number;
  top: number | null;
  partId: number | null;
  player: number | null;
}

export type PlaceProblem = 'bounds' | 'height' | 'blocked' | 'part' | 'body' | 'budget';

export interface PlaceCheck {
  ok: boolean;
  x: number;
  y: number;
  z: number;
  rect: Rect;
  problem: PlaceProblem | null;
  partId: number | null;
}

export const PROBLEM_LABELS: Record<PlaceProblem, string> = {
  bounds: '방 밖',
  height: '너무 높음',
  blocked: '겹침',
  part: '부품과 겹침',
  body: '몸과 겹침',
  budget: '남은 부품 없음',
};

const EPS = 0.005;

export function emptyLayout(): Layout {
  return { placements: [], bodies: [] };
}

export function cloneLayout(layout: Layout): Layout {
  return {
    placements: layout.placements.map((p) => ({ ...p })),
    bodies: layout.bodies.map((b) => ({ ...b })),
  };
}

export function toGrid(value: number): number {
  return Math.round(value / GRID);
}

export function gridPosition(gx: number, gz: number, yMm: number): Vec3 {
  return vec(gx * GRID, yMm / 1000, gz * GRID);
}

export function comparePlacements(a: Placement, b: Placement): number {
  return (
    a.yMm - b.yMm ||
    a.gz - b.gz ||
    a.gx - b.gx ||
    partOrderIndex(a.kind) - partOrderIndex(b.kind) ||
    a.rot - b.rot ||
    a.id - b.id
  );
}

export function canonicalPlacements(layout: Layout): Placement[] {
  return [...layout.placements].sort(comparePlacements);
}

export function footprint(def: Pick<SolidDef, 'halfX' | 'halfZ'>, x: number, z: number, rot: number): Rect {
  const c = Math.abs(yawCos(rot));
  const s = Math.abs(yawSin(rot));
  const hx = c * def.halfX + s * def.halfZ;
  const hz = s * def.halfX + c * def.halfZ;
  return { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.minX < b.maxX - EPS && a.maxX > b.minX + EPS && a.minZ < b.maxZ - EPS && a.maxZ > b.minZ + EPS;
}

export function rectContains(r: Rect, x: number, z: number): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

function solidFor(def: SolidDef, pos: Vec3, rot: number, source: SolidSource, partId: number | null, player: number | null): Solid {
  return {
    source,
    rect: footprint(def, pos.x, pos.z, rot),
    minY: pos.y,
    maxY: pos.y + def.height,
    top: def.surface ? pos.y + def.surface.top : null,
    partId,
    player,
  };
}

export interface SolidFilter {
  partId?: number;
  player?: number;
}

export function collectSolids(goal: GoalDef, layout: Layout, ignore: SolidFilter = {}): Solid[] {
  const solids: Solid[] = [];
  for (const f of FURNITURE) {
    solids.push({
      source: 'furniture',
      rect: { minX: f.box.min.x, maxX: f.box.max.x, minZ: f.box.min.z, maxZ: f.box.max.z },
      minY: f.box.min.y,
      maxY: f.box.max.y,
      top: f.surface ? f.box.max.y : null,
      partId: null,
      player: null,
    });
  }
  for (const k of KEEP_OUT) {
    solids.push({
      source: 'keepout',
      rect: { minX: k.min.x, maxX: k.max.x, minZ: k.min.z, maxZ: k.max.z },
      minY: k.min.y,
      maxY: k.max.y,
      top: null,
      partId: null,
      player: null,
    });
  }
  for (const fx of goal.fixtures) {
    solids.push({
      source: 'fixture',
      rect: footprint(fx, fx.position.x, fx.position.z, fx.rot),
      minY: fx.position.y,
      maxY: fx.position.y + fx.height,
      top: null,
      partId: null,
      player: null,
    });
  }
  const starterDef = PARTS[goal.starter.kind];
  const sr = footprint(starterDef, goal.starter.position.x, goal.starter.position.z, goal.starter.rot);
  solids.push({
    source: 'starter',
    rect: { minX: sr.minX - 0.1, maxX: sr.maxX + 0.1, minZ: sr.minZ - 0.1, maxZ: sr.maxZ + 0.1 },
    minY: goal.starter.position.y,
    maxY: goal.starter.position.y + starterDef.height + 0.1,
    top: null,
    partId: null,
    player: null,
  });
  for (const p of layout.placements) {
    if (ignore.partId === p.id) continue;
    solids.push(solidFor(PARTS[p.kind], gridPosition(p.gx, p.gz, p.yMm), p.rot, 'part', p.id, null));
  }
  for (const b of layout.bodies) {
    if (ignore.player === b.player) continue;
    solids.push(solidFor(POSES[b.pose], gridPosition(b.gx, b.gz, b.yMm), b.rot, 'body', null, b.player));
  }
  return solids;
}

export function supportHeight(rect: Rect, solids: Solid[]): number {
  let y = 0;
  for (const s of solids) {
    if (s.top === null) continue;
    if (rectsOverlap(rect, s.rect) && s.top > y) y = s.top;
  }
  return y;
}

export function checkSolid(
  def: SolidDef,
  gx: number,
  gz: number,
  rot: number,
  goal: GoalDef,
  layout: Layout,
  ignore: SolidFilter = {},
  floorOnly = false,
): PlaceCheck {
  const x = gx * GRID;
  const z = gz * GRID;
  const rect = footprint(def, x, z, normRot(rot));
  const base = { x, z, rect, partId: null as number | null };
  if (rect.minX < ROOM.minX - EPS || rect.maxX > ROOM.maxX + EPS || rect.minZ < ROOM.minZ - EPS || rect.maxZ > ROOM.maxZ + EPS) {
    return { ...base, ok: false, y: 0, problem: 'bounds' };
  }
  const solids = collectSolids(goal, layout, ignore);
  const y = floorOnly ? 0 : Math.round(supportHeight(rect, solids) * 1000) / 1000;
  const maxY = y + def.height;
  let blocker: Solid | null = null;
  for (const s of solids) {
    if (!rectsOverlap(rect, s.rect)) continue;
    if (s.maxY <= y + EPS || s.minY >= maxY - EPS) continue;
    if (!blocker || (s.source === 'part' && (blocker.source !== 'part' || s.maxY > blocker.maxY))) blocker = s;
  }
  if (blocker) {
    const problem: PlaceProblem = blocker.source === 'part' ? 'part' : blocker.source === 'body' ? 'body' : 'blocked';
    return { ...base, ok: false, y, problem, partId: blocker.partId };
  }
  if (y > ROOM.maxBase + EPS || maxY > ROOM.maxTop + EPS) return { ...base, ok: false, y, problem: 'height' };
  return { ...base, ok: true, y, problem: null };
}

export function budgetLeft(goal: GoalDef, layout: Layout, kind: PartKind): number {
  const total = goal.budget[kind] ?? 0;
  return total - layout.placements.filter((p) => p.kind === kind).length;
}

export function budgetKinds(goal: GoalDef): PartKind[] {
  return (Object.keys(goal.budget) as PartKind[]).sort((a, b) => partOrderIndex(a) - partOrderIndex(b));
}

export function checkPlacement(kind: PartKind, gx: number, gz: number, rot: number, goal: GoalDef, layout: Layout): PlaceCheck {
  const check = checkSolid(PARTS[kind], gx, gz, rot, goal, layout);
  if (check.ok && budgetLeft(goal, layout, kind) <= 0) return { ...check, ok: false, problem: 'budget' };
  return check;
}

export function checkPose(pose: PoseKind, gx: number, gz: number, rot: number, goal: GoalDef, layout: Layout, player: number): PlaceCheck {
  return checkSolid(POSES[pose], gx, gz, rot, goal, layout, { player }, true);
}

export function nextPlacementId(layout: Layout): number {
  return layout.placements.reduce((max, p) => Math.max(max, p.id), 0) + 1;
}

export function addPlacement(layout: Layout, kind: PartKind, gx: number, gz: number, yMm: number, rot: number): Placement {
  const placement: Placement = { id: nextPlacementId(layout), kind, gx, gz, yMm, rot: normRot(rot) };
  layout.placements.push(placement);
  return placement;
}

export function removePlacement(layout: Layout, id: number): Placement | null {
  const index = layout.placements.findIndex((p) => p.id === id);
  if (index < 0) return null;
  const [removed] = layout.placements.splice(index, 1);
  return removed;
}

export function setFrozenBody(layout: Layout, body: FrozenBody | null, player: number): void {
  layout.bodies = layout.bodies.filter((b) => b.player !== player);
  if (body) layout.bodies.push(body);
  layout.bodies.sort((a, b) => a.player - b.player);
}

export function placementAt(layout: Layout, x: number, z: number): Placement | null {
  let best: Placement | null = null;
  for (const p of layout.placements) {
    const pos = gridPosition(p.gx, p.gz, p.yMm);
    if (!rectContains(footprint(PARTS[p.kind], pos.x, pos.z, p.rot), x, z)) continue;
    if (!best || p.yMm > best.yMm || (p.yMm === best.yMm && p.id > best.id)) best = p;
  }
  return best;
}

export function isInteger(value: number): boolean {
  return Number.isInteger(value);
}

export function validateLayout(goal: GoalDef, layout: Layout, players: number): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const rebuilt = emptyLayout();
  for (const p of canonicalPlacements(layout)) {
    if (![p.gx, p.gz, p.yMm, p.rot, p.id].every(isInteger) || p.rot < 0 || p.rot > 23) {
      errors.push(`placement ${p.id}: 정수가 아니거나 회전 범위 밖`);
      continue;
    }
    if (!(p.kind in PARTS)) {
      errors.push(`placement ${p.id}: 알 수 없는 부품`);
      continue;
    }
    const check = checkPlacement(p.kind, p.gx, p.gz, p.rot, goal, rebuilt);
    if (!check.ok) {
      errors.push(`placement ${p.id} ${p.kind}: ${check.problem}`);
      continue;
    }
    if (Math.round(check.y * 1000) !== p.yMm) {
      errors.push(`placement ${p.id} ${p.kind}: 높이 불일치 ${p.yMm} != ${Math.round(check.y * 1000)}`);
      continue;
    }
    rebuilt.placements.push({ ...p });
  }
  for (const b of layout.bodies) {
    if (b.player < 0 || b.player >= players) {
      errors.push(`body ${b.player}: 이번 모드에 없는 플레이어`);
      continue;
    }
    if (![b.gx, b.gz, b.yMm, b.rot].every(isInteger) || b.rot < 0 || b.rot > 23) {
      errors.push(`body ${b.player}: 정수가 아니거나 회전 범위 밖`);
      continue;
    }
    const check = checkPose(b.pose, b.gx, b.gz, b.rot, goal, rebuilt, b.player);
    if (!check.ok) errors.push(`body ${b.player} ${b.pose}: ${check.problem}`);
    else rebuilt.bodies.push({ ...b });
  }
  return { ok: errors.length === 0, errors };
}

export type BuildAction =
  | { type: 'place'; check: PlaceCheck }
  | { type: 'pick'; placement: Placement }
  | { type: 'reject'; check: PlaceCheck | null };

export function resolveAction(goal: GoalDef, layout: Layout, kind: PartKind | null, gx: number, gz: number, rot: number): BuildAction {
  if (!kind) {
    const p = placementAt(layout, gx * GRID, gz * GRID);
    return p ? { type: 'pick', placement: p } : { type: 'reject', check: null };
  }
  const check = checkPlacement(kind, gx, gz, rot, goal, layout);
  if (check.problem === 'part' && check.partId !== null) {
    const p = layout.placements.find((q) => q.id === check.partId);
    if (p) return { type: 'pick', placement: p };
  }
  if (check.ok) return { type: 'place', check };
  if (check.problem === 'budget') {
    const p = placementAt(layout, check.x, check.z);
    if (p) return { type: 'pick', placement: p };
  }
  return { type: 'reject', check };
}

export function forwardOf(rot: number): Vec3 {
  return rotateYaw(vec(1, 0, 0), rot);
}
