// 게임 본체 (참가·단계 흐름·빌드·작동·개입·첫 판 안내·리플레이·클립·세션·진단·테스트 훅)
import { Sfx } from '../audio/Sfx';
import { Loop } from '../core/Loop';
import { DEVICES, DEVICE_ORDER, keyNames, type DeviceId } from '../input/devices';
import { Input } from '../input/Input';
import { ACT_SECONDS, type Mood } from '../render/character';
import type { ClipView } from '../render/clipOverlay';
import { PLAYER_COLORS } from '../render/palette';
import { Stage, type CameraMode, type CharacterView } from '../render/Stage';
import { GOALS, type GoalDef } from '../sim/data/goals';
import { PARTS, POSES, type PartKind } from '../sim/data/parts';
import { budgetKinds, cloneLayout, gridPosition, validateLayout, type Layout, type Rect } from '../sim/layout';
import { add, vec, yawCos, yawSin } from '../sim/math';
import type { NudgeKind, NudgeRecord, NudgeResult } from '../sim/nudge';
import { loadRapier, type Rapier } from '../sim/rapier';
import { RunSim, SLOW_MO_TICKS, TICK_RATE, freshProps, type PropState, type RunOutcome, type SimEvent } from '../sim/run';
import { NUDGES, Screens, helpLine, reasonLine, type HeadTag, type HelperView, type PlayerPanel, type ScreenName } from '../ui/Screens';
import { BuildState } from './build';
import { faceRot, faceToward, facingRot, facingYaw, moveCharacter, obstaclesFor, spawnCharacter, type Character } from './characters';
import { CARD_SECONDS, SLOW_MO_RATE, paceAt, planClip } from './clipPlan';
import { ClipStudio, type ClipProblem } from './clipStudio';
import { Guide, type GuideScene, type Hint } from './guide';
import { MAX_PLAYERS, keepLastUsed, lastUsed, quickRoster, rosterDevices, slotConnected, takeOver, updateLobby, type Slot } from './party';
import { ResultKeys } from './resultKeys';
import { Session } from './session';
import { spectatorSpots } from './spectators';
import { ghostStep, traceStarter, type StarterPath } from './starterPath';

export type Phase = 'title' | 'goal' | 'build' | 'repair' | 'action' | 'result' | 'replay' | 'clip' | 'summary';

const GOAL_CARD_SECONDS = 5;
const HOLD_TO_RUN = 0.6;
const MAX_TICKS_PER_FRAME = 16;
const REAL_PACE = { rate: 1, until: Infinity };
const DT = 1 / TICK_RATE;
const DUST_STRENGTH = 0.3;
const JOIN_HOP_SECONDS = 1;
const BASELINE_TICKS_PER_FRAME = 40;
const CALL_TICKS = 1.5 * TICK_RATE;

const CLIP_NOTES: Record<ClipProblem, string> = {
  cancelled: '클립 저장을 그만뒀어요',
  hidden: '화면이 멈춰서 저장하지 못했어요',
  slow: '컴퓨터가 느려서 저장하지 못했어요',
  recorder: '저장하지 못했어요. 다시 누르면 다른 형식으로 해 볼게요',
  mismatch: '다시 돌린 작동이 달라서 저장하지 않았어요',
};

const SCREEN_FOR: Record<Phase, ScreenName> = {
  title: 'title',
  goal: 'goal',
  build: 'build',
  repair: 'build',
  action: 'action',
  result: 'result',
  replay: 'action',
  clip: 'clip',
  summary: 'summary',
};

const CAMERA_FOR: Record<Phase, CameraMode> = {
  title: 'title',
  goal: 'overview',
  build: 'overview',
  repair: 'overview',
  action: 'action',
  result: 'result',
  replay: 'follow',
  clip: 'clip',
  summary: 'overview',
};

interface Aim {
  result: NudgeResult;
  rot: number;
}

function perPlayer<T>(make: (player: number) => T): T[] {
  return Array.from({ length: MAX_PLAYERS }, (_, i) => make(i));
}

function deviceNames(devices: DeviceId[]): string {
  return devices.map((d) => DEVICES[d].label).join(' + ');
}

export class Game {
  private readonly stage: Stage;
  private readonly screens: Screens;
  private readonly input = new Input();
  private readonly sfx = new Sfx();
  private readonly clips: ClipStudio;
  private readonly loop: Loop;
  private R: Rapier | null = null;
  private simError: string | null = null;

  phase: Phase = 'title';
  private mode = 1;
  private roster: Slot[] = [];
  private hopLeft = perPlayer(() => 0);
  private session: Session | null = null;
  private guide = new Guide(1);
  private hints: (Hint | null)[] = [];
  private posed: number[] = [];
  private starterPath: StarterPath | null = null;
  private goal: GoalDef = GOALS[0];
  private build: BuildState = new BuildState(GOALS[0], 1);
  private characters: Character[] = perPlayer((i) => spawnCharacter(i, this.goal.room));
  private obstacles: Rect[] = obstaclesFor(this.goal);
  private spectators = this.goal.room.spectatorHomes;
  private buildTimeLeft = 0;
  private buildElapsed = 0;
  private goalCardLeft = GOAL_CARD_SECONDS;
  private holdTime = perPlayer(() => 0);
  private preRunLayout: Layout | null = null;
  private preRunCharacters: Character[] | null = null;
  private lastStands: Character[] = [];
  private sim: RunSim | null = null;
  private acc = 0;
  private timeScale = 1;
  private slowUntil: number | null = null;
  private slowMoShown = false;
  private outcome: RunOutcome | null = null;
  private resultStars = 0;
  private resultPenalty = false;
  private baseline: RunSim | null = null;
  private help: 'saved' | 'spoiled' | null = null;
  private lastSeconds = 0;
  private hasCat = false;
  private readonly resultKeys = new ResultKeys(() => this.input.resetHeld());
  private cardLeft = 0;
  private clipNote = '';
  private replayState = { active: false, hash: null as string | null, matches: null as boolean | null };
  private bannerTime = 0;
  private frame = 0;
  private elapsed = 0;
  private paused = false;
  private reducedMotion = false;
  private layoutKey = '';
  private moving = perPlayer(() => false);
  private touched = perPlayer(() => false);
  private acting = perPlayer(() => ({ kind: null as NudgeKind | null, left: 0 }));
  private aims = perPlayer<Aim | null>(() => null);
  private fanOn = false;
  private props: PropState = freshProps(this.goal.room);

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas, this.goal.room);
    const root = canvas.closest('#app');
    if (!(root instanceof HTMLElement)) throw new Error('Missing #app');
    this.screens = new Screens(root);
    this.screens.onQuickStart = (players) => this.quickStart(players);
    this.screens.onContinue = () => this.resultContinue();
    this.screens.onReplay = () => this.startReplay();
    this.screens.onSkip = () => this.skipGoal();
    this.screens.onClip = () => this.startClip();
    this.screens.onClipStop = () => this.stopClip();
    const clipCanvas = root.querySelector<HTMLCanvasElement>('#clip-canvas');
    if (!clipCanvas) throw new Error('Missing #clip-canvas');
    this.clips = new ClipStudio(clipCanvas, canvas, this.sfx);
    this.loop = new Loop(
      (dt) => this.update(dt),
      () => this.render(),
    );
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.unlockAudio);
    window.addEventListener('pointerdown', this.unlockAudio);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.stage.setGoal(this.goal);
    this.screens.setLoading('물리 엔진 불러오는 중…');
    loadRapier()
      .then((R) => {
        this.R = R;
        this.screens.setLoading(null);
      })
      .catch((error: unknown) => {
        this.simError = error instanceof Error ? error.message : String(error);
        console.error('Rapier 초기화 실패', error);
        this.screens.setLoading(`물리 엔진을 불러오지 못했어요: ${this.simError}`);
      });
    this.enterPhase('title');
    this.installTestHooks();
  }

  start(): void {
    this.loop.start();
  }

  dispose(): void {
    this.loop.stop();
    this.input.dispose();
    this.screens.dispose();
    this.sim?.dispose();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.unlockAudio);
    window.removeEventListener('pointerdown', this.unlockAudio);
    document.removeEventListener('visibilitychange', this.onVisibility);
    delete window.__THREE_GAME_DIAGNOSTICS__;
    delete window.__THREE_GAME_TEST_HOOKS__;
  }

  private readonly onResize = () => this.stage.resize();
  private readonly unlockAudio = () => this.sfx.unlock();
  private readonly onVisibility = () => {
    if (document.hidden && this.clips.state !== 'file') this.endClip('hidden');
  };
  private readonly isConnected = (device: DeviceId) => this.input.connected(device);

  private enterPhase(phase: Phase): void {
    this.phase = phase;
    this.input.resetHeld();
    this.holdTime.fill(0);
    this.moving.fill(false);
    this.touched.fill(false);
    this.hopLeft.fill(0);
    this.acting = perPlayer(() => ({ kind: null, left: 0 }));
    this.aims.fill(null);
    this.lastSeconds = 0;
    this.screens.show(SCREEN_FOR[phase]);
    this.stage.setCameraMode(CAMERA_FOR[phase]);
  }

  private setRoster(roster: Slot[]): void {
    this.roster = roster;
    this.input.setRoster(roster.map((s) => s.devices));
    this.screens.setDevices(rosterDevices(roster));
  }

  private quickStart(players: 1 | 2): void {
    if (this.phase !== 'title' || !this.R) return;
    this.setRoster(quickRoster(players));
    this.beginSession();
    this.goToGoal(0);
  }

  private beginSession(): Session {
    this.mode = this.roster.length;
    this.input.forgetUse();
    this.session = new Session(this.mode);
    this.guide = new Guide(this.mode);
    return this.session;
  }

  private goToGoal(index: number): void {
    if (!this.session) return;
    this.session.goalIndex = index;
    if (this.session.finished) {
      this.stage.clearEffects();
      this.screens.summary(this.session.records, this.session.totalStars());
      this.enterPhase('summary');
      return;
    }
    this.disposeSim();
    this.stage.stopRun();
    this.goal = GOALS[index];
    this.clearProps();
    this.build = new BuildState(this.goal, this.mode);
    this.characters = perPlayer((i) => spawnCharacter(i, this.goal.room));
    this.obstacles = obstaclesFor(this.goal);
    this.stage.setGoal(this.goal);
    if (index === 0 && this.R && !this.starterPath) {
      this.starterPath = traceStarter(this.R, this.goal);
      this.stage.buildPath(this.goal.starter.kind, this.starterPath.dots);
    }
    this.stage.setBreakMarker(null);
    this.outcome = null;
    this.goalCardLeft = GOAL_CARD_SECONDS;
    this.buildElapsed = 0;
    this.enterPhase('goal');
  }

  private startBuild(repair: boolean): void {
    this.buildTimeLeft = repair ? this.goal.repairSeconds : this.goal.buildSeconds;
    this.stage.setBreakMarker(null);
    this.enterPhase(repair ? 'repair' : 'build');
  }

  private startAction(): void {
    if (!this.R || !this.session) return;
    this.preRunLayout = this.build.snapshot();
    this.preRunCharacters = this.characters.map((c) => ({ ...c }));
    this.disposeSim();
    this.spectators = spectatorSpots(this.goal, this.build.layout);
    this.takeStands([]);
    this.hasCat = this.build.layout.placements.some((p) => PARTS[p.kind].behavior === 'runner');
    this.sim = new RunSim(this.R, this.goal, this.build.snapshot(), { players: this.mode });
    this.syncLayout();
    this.stage.startRun(this.sim);
    this.acc = 0;
    this.slowUntil = null;
    this.slowMoShown = false;
    this.outcome = null;
    this.replayState = { active: false, hash: null, matches: null };
    this.clipNote = '';
    this.session.current.runs += 1;
    this.bannerTime = 1.4;
    this.screens.clearPopups();
    this.enterPhase('action');
  }

  private takeStands(nudges: NudgeRecord[]): void {
    this.characters.forEach((c, i) => {
      if (this.build.players[i]?.pose) return;
      const spot = this.spectators[i];
      c.x = spot.x;
      c.z = spot.z;
      faceToward(c, -spot.x, -spot.z);
    });
    for (const n of nudges) {
      const c = this.characters[n.player];
      c.x = n.xMm / 1000;
      c.z = n.zMm / 1000;
      faceToward(c, yawCos(n.rot), -yawSin(n.rot));
    }
  }

  private finishRun(replay: boolean, skipped = false): void {
    const sim = this.sim;
    if (!sim?.outcome) return;
    const outcome = sim.outcome;
    this.settleRun(sim, skipped);
    if (replay) {
      this.characters = this.lastStands.map((c) => ({ ...c }));
      this.replayState = { active: false, hash: outcome.hash, matches: outcome.hash === this.outcome?.hash };
      if (!this.replayState.matches) console.error('리플레이 해시 불일치', outcome.hash, this.outcome?.hash);
    } else {
      this.outcome = outcome;
      this.lastStands = this.characters.map((c) => ({ ...c }));
      if (!this.session) return;
      this.help = this.judgeHelp(outcome);
      this.session.current.nudges += outcome.nudges.length;
      if (this.help === 'saved') this.session.current.saves += 1;
      if (this.help === 'spoiled') this.session.current.spoils += 1;
      if (outcome.success) {
        this.resultPenalty = this.session.current.repairs > 0 && outcome.starCount > 1;
        this.resultStars = this.session.scoreSuccess(outcome.starCount, outcome.stages);
        this.sfx.success();
      } else {
        this.resultPenalty = false;
        this.resultStars = 0;
        this.session.current.stages = Math.max(this.session.current.stages, outcome.stages);
        this.sfx.fail();
      }
    }
    this.openResult(this.outcome ?? outcome);
  }

  private settleRun(sim: RunSim, quiet: boolean): void {
    this.stage.syncRun(sim, 0);
    this.props = { ...sim.props };
    this.stage.setProps(this.props, quiet);
    this.setFanSound(false);
  }

  private openResult(shown: RunOutcome): void {
    this.stage.setBreakMarker(shown.success || !shown.breakPoint ? null : shown.breakPoint.position);
    this.disposeSim();
    this.renderResult();
    this.enterPhase('result');
    this.resultKeys.open();
  }

  private judgeHelp(outcome: RunOutcome): 'saved' | 'spoiled' | null {
    if (!this.baseline) return null;
    const alone = this.baseline.runToEnd().success;
    if (alone === outcome.success) return null;
    return outcome.success ? 'saved' : 'spoiled';
  }

  private renderResult(): void {
    const o = this.outcome;
    if (!o || !this.session) return;
    this.screens.result({
      success: o.success,
      reason: o.reason,
      stars: this.resultStars,
      starFlags: o.stars,
      penalty: this.resultPenalty,
      stages: o.stages,
      chain: o.chain,
      breakKey: o.breakPoint?.key ?? null,
      breakLabel: o.breakPoint?.label ?? null,
      nudges: o.nudges,
      help: this.help,
      goal: this.goal,
      last: this.session.goalIndex >= GOALS.length - 1,
      canClip: this.clips.format !== null,
      clipNote: this.clipNote,
    });
  }

  private rerun(from = 0): RunSim | null {
    if (this.phase !== 'result' || !this.R || !this.preRunLayout) return null;
    const nudges = this.outcome?.nudges ?? [];
    this.disposeSim();
    this.takeStands(nudges);
    const sim = new RunSim(this.R, this.goal, cloneLayout(this.preRunLayout), { nudges });
    while (sim.tick < from) sim.step();
    this.sim = sim;
    this.stage.setBreakMarker(null);
    this.stage.startRun(sim);
    this.props = { ...sim.props };
    this.stage.setProps(this.props, true);
    this.acc = 0;
    this.slowUntil = null;
    this.screens.clearPopups();
    return sim;
  }

  private startReplay(): void {
    if (!this.rerun()) return;
    this.replayState = { active: true, hash: null, matches: null };
    this.enterPhase('replay');
  }

  private startClip(): void {
    if (!this.outcome || !this.clips.format) return;
    const plan = planClip(this.outcome);
    const sim = this.rerun(plan.from);
    if (!sim) return;
    this.enterPhase('clip');
    this.stage.setClipping(true);
    this.stage.setFocus(sim.focusPoint());
    this.frameClip(sim);
    this.stage.settleCamera();
    this.clips.open(plan);
  }

  private stopClip(): void {
    if (this.clips.state !== 'file') this.endClip('cancelled');
  }

  private endClip(problem: ClipProblem | null): void {
    const { sim, outcome, clips } = this;
    if (this.phase !== 'clip' || !sim || !outcome) return;
    while (!sim.finished) sim.step();
    const hash = sim.outcome?.hash ?? '';
    clips.end(problem, hash, outcome, this.goal.title);
    if (!clips.matches) console.error('클립 해시 불일치', hash, outcome.hash);
    this.clipNote = clips.problem ? CLIP_NOTES[clips.problem] : `저장했어요: ${clips.file?.name}${clips.sound ? '' : ' · 소리 없이 저장했어요. 창을 한 번 클릭하면 다음부터 소리가 들어가요'}`;
    this.stage.setClipping(false);
    this.settleRun(sim, true);
    this.characters = this.lastStands.map((c) => ({ ...c }));
    this.screens.clearPopups();
    this.openResult(outcome);
  }

  private resultContinue(): void {
    if (this.phase === 'summary') {
      this.resetToTitle();
      return;
    }
    if (this.phase !== 'result' || !this.outcome || !this.session) return;
    if (this.outcome.success) {
      this.goToGoal(this.session.goalIndex + 1);
      return;
    }
    this.stage.stopRun();
    this.clearProps();
    this.stage.setBreakMarker(null);
    if (this.preRunLayout) this.build.restore(this.preRunLayout);
    if (this.preRunCharacters) this.characters = this.preRunCharacters.map((c) => ({ ...c }));
    this.session.current.repairs += 1;
    this.startBuild(true);
  }

  private skipGoal(): void {
    if (this.phase !== 'result' || !this.outcome || this.outcome.success || !this.session) return;
    this.session.skip();
    this.goToGoal(this.session.goalIndex + 1);
  }

  private resetToTitle(): void {
    this.disposeSim();
    this.stage.stopRun();
    this.session = null;
    this.mode = 1;
    this.setRoster(keepLastUsed(this.roster, this.isConnected, (d) => this.input.usedAt(d)));
    this.goal = GOALS[0];
    this.clearProps();
    this.build = new BuildState(this.goal, this.mode);
    this.characters = perPlayer((i) => spawnCharacter(i, this.goal.room));
    this.stage.setGoal(this.goal);
    this.stage.setBreakMarker(null);
    this.outcome = null;
    this.enterPhase('title');
  }

  private disposeSim(): void {
    this.sim?.dispose();
    this.sim = null;
    this.baseline?.dispose();
    this.baseline = null;
  }

  private clearProps(): void {
    this.props = freshProps(this.goal.room);
  }

  private update(dt: number): void {
    this.frame += 1;
    this.elapsed += dt;
    this.input.update();
    this.sfx.frame();
    if (!this.paused) {
      if (this.phase !== 'title') this.updateTakeOver();
      if (this.phase === 'title') this.updateTitle(dt);
      else if (this.phase === 'goal') this.updateGoal(dt);
      else if (this.phase === 'build' || this.phase === 'repair') this.updateBuild(dt);
      else if (this.phase === 'action' || this.phase === 'replay') this.updateRun(dt);
      else if (this.phase === 'clip') this.updateClip(dt);
      else if (this.phase === 'result') this.updateResult(dt);
      else if (this.phase === 'summary') this.updateSummary();
    }
    this.hints = this.session ? this.guide.update(this.paused ? 0 : dt, this.guideScene(this.session.goalIndex)) : [];
    this.syncVisuals(this.paused ? 0 : dt);
    this.publishDiagnostics();
  }

  private anyRunPressed(): boolean {
    for (let i = 0; i < this.mode; i++) if (this.input.intent(i).runPressed) return true;
    return false;
  }

  private updateTitle(dt: number): void {
    if (this.R && (this.input.pressed('Digit1') || this.input.pressed('Numpad1'))) return this.quickStart(1);
    if (this.R && (this.input.pressed('Digit2') || this.input.pressed('Numpad2'))) return this.quickStart(2);
    const press = (d: DeviceId) => {
      const { cycle, action, runPressed } = this.input.device(d);
      return { leave: cycle, join: action, start: runPressed };
    };
    const lobby = updateLobby(this.roster, press, this.isConnected, this.R !== null);
    const gone = this.roster.length + lobby.joined.length - lobby.roster.length;
    this.hopLeft = this.hopLeft.map((left) => (gone > 0 ? 0 : Math.max(0, left - dt)));
    for (const player of lobby.joined) this.hopLeft[player] = JOIN_HOP_SECONDS;
    if (gone > 0 || lobby.joined.length > 0) this.setRoster(lobby.roster);
    if (lobby.joined.length > 0) this.sfx.place('place');
    if (lobby.left > 0) this.sfx.place('pick');
    if (lobby.rejected) this.sfx.place('reject');
    this.screens.title(perPlayer((i) => (this.roster[i] ? deviceNames(this.roster[i].devices) : null)));
    if (!lobby.start) return;
    this.beginSession();
    this.goToGoal(0);
  }

  private updateTakeOver(): void {
    for (const device of DEVICE_ORDER) {
      if (!this.input.device(device).action) continue;
      const player = takeOver(this.roster, device, this.isConnected);
      if (player < 0) continue;
      this.setRoster(this.roster.map((slot, i) => (i === player ? { devices: [device] } : slot)));
      this.input.releaseUntilUp(device);
    }
  }

  private updateGoal(dt: number): void {
    this.goalCardLeft -= dt;
    this.screens.goal(this.goal, this.session?.goalIndex ?? 0, GOALS.length, Math.max(0, this.goalCardLeft), (k) => this.build.budget(k));
    if (this.goalCardLeft <= 0 || this.anyRunPressed()) this.startBuild(false);
    else if (this.session?.goalIndex === 0 && this.roster.some((_, i) => this.input.intent(i).cycle)) this.resetToTitle();
  }

  private updateBuild(dt: number): void {
    if (!this.session) return;
    this.buildTimeLeft -= dt;
    if (this.phase === 'build') this.buildElapsed += dt;
    for (let i = 0; i < this.mode; i++) {
      const intent = this.input.intent(i);
      const c = this.characters[i];
      const p = this.build.players[i];
      this.moving[i] = !p.pose && this.walk(i, dt);
      this.touched[i] = this.moving[i] || intent.action || intent.rotLeft || intent.rotRight || intent.cycle || intent.freeze;
      const { kind, rot } = p;
      if (intent.rotLeft) this.turn(i, -1);
      if (intent.rotRight) this.turn(i, 1);
      if (intent.cycle) this.swap(i);
      if (intent.freeze) {
        const feedback = this.build.freeze(i, c);
        if (feedback === 'freeze') {
          this.standAsBody(i);
          this.session.current.freezes += 1;
          this.guide.did(i, 'freeze');
          this.posed.push(i);
          this.sfx.place('freeze');
        } else if (feedback === 'unfreeze') {
          this.guide.did(i, 'release');
          this.posed.push(i);
          this.sfx.place('pick');
        } else this.sfx.place('reject');
      }
      const ghost = this.build.updateGhost(i, c);
      if (ghost && ghost.state !== 'pick') {
        if (p.rot !== rot) this.guide.did(i, 'rotate');
        if (p.kind !== kind) this.guide.did(i, 'cycle');
      }
      this.holdTime[i] = intent.runHeld ? this.holdTime[i] + dt : 0;
    }
    for (let i = 0; i < this.mode; i++) {
      if (!this.input.intent(i).action) continue;
      const feedback = this.build.act(i);
      if (feedback === 'place') {
        this.guide.did(i, 'place');
        this.sfx.place('place');
        if (this.session.current.firstPlaceSeconds === null) this.session.current.firstPlaceSeconds = this.buildElapsed;
      } else if (feedback === 'pick') this.sfx.place('pick');
      else {
        this.guide.rejected(i);
        this.sfx.place('reject');
      }
    }
    for (let i = 0; i < this.mode; i++) this.build.updateGhost(i, this.characters[i]);
    const gauge = this.holdGauge();
    this.screens.build(this.goal, this.phase === 'repair' ? '수리' : '빌드', this.buildTimeLeft, gauge, (k) => this.build.budget(k), this.playerPanels());
    if (gauge >= 1) this.guide.ranByHand();
    if (gauge >= 1 || this.buildTimeLeft <= 0) this.startAction();
  }

  private turn(player: number, step: number): void {
    if (this.build.rotate(player, step) === 'reject') this.sfx.place('reject');
    this.standAsBody(player);
  }

  private swap(player: number): void {
    const feedback = this.build.cycle(player);
    if (!this.build.body(player)) return;
    if (feedback === 'freeze') {
      this.standAsBody(player);
      this.guide.did(player, 'pose');
      this.posed.push(player);
    }
    this.sfx.place(feedback === 'freeze' ? 'freeze' : 'reject');
  }

  private standAsBody(player: number): void {
    const body = this.build.body(player);
    if (!body) return;
    const c = this.characters[player];
    const { x, z } = gridPosition(body.gx, body.gz, body.yMm);
    Object.assign(c, { x, z });
    faceRot(c, body.rot);
  }

  private walk(player: number, dt: number): boolean {
    const c = this.characters[player];
    const { x, z } = c;
    const moved = moveCharacter(c, this.input.intent(player), dt, this.obstacles, this.goal.room);
    this.guide.walked(player, Math.hypot(c.x - x, c.z - z));
    return moved;
  }

  private guideScene(goalIndex: number): GuideScene {
    const { placements, bodies } = this.build.layout;
    return {
      phase: this.phase,
      goalIndex,
      kindsLeft: budgetKinds(this.goal).filter((k) => this.build.budget(k) > 0).length,
      pieces: placements.length + bodies.length,
      secondsLeft: this.buildTimeLeft,
      lastChance: this.lastSeconds > 0,
      seats: this.build.players.map(({ kind }, i) => ({
        device: lastUsed(this.roster[i]?.devices.filter(this.isConnected) ?? [], (d) => this.input.usedAt(d)),
        frozen: this.build.players[i].pose !== null,
        otherPose: this.build.otherPose(i) !== null,
        partsLeft: kind ? this.build.budget(kind) : 0,
        badSpot: this.build.badSpot(i),
        noRoom: !this.build.canFreeze(i, this.characters[i]),
        moving: this.moving[i],
        nudge: this.aims[i]?.result ?? null,
      })),
    };
  }

  private pathState(): 'loop' | 'line' | null {
    if (this.phase !== 'build' || this.session?.goalIndex !== 0) return null;
    return this.guide.placed ? 'line' : 'loop';
  }

  private showPath(): void {
    const path = this.starterPath;
    if (!path) return;
    const state = this.pathState();
    const at = this.reducedMotion ? path.steps[path.stop] : ghostStep(path, this.buildElapsed);
    this.stage.showPath(state === 'loop' ? at : null, state !== null);
  }

  private playerPanels(): PlayerPanel[] {
    return this.build.players.slice(0, this.mode).map((p, i) => {
      const { devices } = this.roster[i];
      const on = devices.filter(this.isConnected);
      return {
        device: deviceNames(on.length > 0 ? on : devices),
        lost: on.length === 0,
        kind: p.kind,
        left: p.kind ? this.build.budget(p.kind) : 0,
        rot: this.build.body(i)?.rot ?? p.rot,
        pose: p.pose,
        reason: p.ghost?.reason ?? null,
        state: p.ghost?.state ?? null,
      };
    });
  }

  private updateRun(dt: number): void {
    const sim = this.sim;
    if (!sim) return;
    if (this.phase === 'replay' && this.anyRunPressed()) {
      while (!sim.finished) sim.step();
      this.finishRun(true, true);
      return;
    }
    this.fadeActs(dt);
    if (this.phase === 'action') this.updateHelpers(sim, dt);
    this.advance(sim, dt);
    for (let i = 0; i < BASELINE_TICKS_PER_FRAME; i++) this.baseline?.step();
    this.syncLastChance(sim);
    const still = this.lastSeconds > 0;
    this.showRun(sim, still ? 0 : dt);
    this.setFanSound(!still && this.fanRuns(sim));
    this.aims = perPlayer((i) => (this.phase === 'action' && i < this.mode ? this.aimOf(sim, i) : null));
    this.bannerTime -= dt;
    this.screens.action({
      stages: sim.stages,
      chain: sim.chain,
      nudges: sim.nudges,
      banner: this.bannerTime > 0 && this.phase === 'action',
      helpers: this.helperViews(sim),
      lastChance: still ? { seconds: this.lastSeconds, gauge: this.holdGauge(), stop: keyNames(rosterDevices(this.roster).filter(this.isConnected), 'run') } : null,
    });
    if (sim.finished) this.finishRun(this.phase === 'replay');
  }

  private fadeActs(dt: number): void {
    for (const act of this.acting) {
      act.left -= dt;
      if (act.left <= 0) act.kind = null;
    }
  }

  private advance(sim: RunSim, dt: number, { rate, until } = REAL_PACE): void {
    const slow = this.slowUntil !== null && sim.tick < this.slowUntil;
    this.acc += dt * this.timeScale * (slow ? SLOW_MO_RATE : rate);
    const most = MAX_TICKS_PER_FRAME * rate;
    let steps = 0;
    while (this.acc >= DT && steps < most && !sim.finished && sim.tick < until) {
      this.acc -= DT;
      steps += 1;
      this.handleEvents(sim, sim.step());
    }
    if (steps >= most || sim.tick >= until) this.acc = 0;
  }

  private showRun(sim: RunSim, dt: number): void {
    this.stage.syncRun(sim, dt);
    this.props = { ...sim.props };
    this.stage.setProps(this.props);
    this.stage.setFocus(sim.focusPoint());
  }

  private fanRuns(sim: RunSim): boolean {
    return sim.entities.some((e) => e.behavior === 'blower' && sim.isRunning(e));
  }

  private updateClip(dt: number): void {
    const { sim, clips, outcome } = this;
    if (!sim || !outcome) return;
    if (this.anyRunPressed()) this.stopClip();
    if (this.phase !== 'clip') return;
    const problem = clips.update();
    if (problem) return this.endClip(problem);
    this.fadeActs(dt);
    if (clips.state === 'run') {
      this.advance(sim, dt, paceAt(clips.plan, sim.tick));
      this.showRun(sim, dt);
      this.setFanSound(this.fanRuns(sim));
      this.frameClip(sim);
      if (sim.tick >= clips.plan.to) this.openCard(sim, outcome.success);
    } else if (clips.state === 'card') {
      this.cardLeft -= dt;
      if (this.cardLeft <= 0) clips.finish();
    } else if (clips.packed) this.endClip(null);
    this.screens.clip(clips.left, clips.state === 'file');
  }

  private openCard(sim: RunSim, success: boolean): void {
    this.clips.state = 'card';
    this.cardLeft = CARD_SECONDS;
    this.setFanSound(false);
    if (success) this.sfx.success();
    else this.sfx.fail();
    this.stage.setBreakMarker(success ? null : sim.focusPoint());
    this.stage.setCameraMode('result');
  }

  private frameClip(sim: RunSim): void {
    const helpers = (this.outcome?.nudges ?? []).filter((n) => sim.tick >= n.tick - TICK_RATE && sim.tick < n.tick + CALL_TICKS);
    this.stage.frameClip(this.goal.target, sim.focusPoint(), helpers.map(({ xMm, zMm }) => vec(xMm / 1000, 0, zMm / 1000)));
  }

  private clipView(sim: RunSim, outcome: RunOutcome): ClipView {
    const { success, reason, nudges } = outcome;
    const ending = this.clips.state === 'card' || this.clips.state === 'file';
    return {
      goal: this.goal.title,
      stages: sim.stages,
      fast: this.clips.state === 'run' && paceAt(this.clips.plan, sim.tick).rate > 1,
      heads: perPlayer((i) => (i < this.mode ? this.stage.tagPoint(i) : null)),
      solo: this.mode === 1,
      calls: sim.nudges.filter((n) => sim.tick - n.tick < CALL_TICKS).map(({ player, kind }) => ({ player, label: NUDGES[kind].label })),
      grandpa: this.sleeperLabel(sim.props),
      stuck: ending ? this.stage.breakLabelPoint() : null,
      card: ending ? { success, stars: this.resultStars, reason: reasonLine(success, reason), help: helpLine(this.help, nudges) } : null,
    };
  }

  private updateHelpers(sim: RunSim, dt: number): void {
    for (let i = 0; i < this.mode; i++) {
      const intent = this.input.intent(i);
      this.holdTime[i] = this.lastSeconds > 0 && intent.runHeld ? this.holdTime[i] + dt : 0;
      if (this.build.players[i].pose) continue;
      this.moving[i] = this.walk(i, dt);
      const kind = intent.action ? 'puff' : intent.freeze ? 'stomp' : intent.cycle && this.hasCat ? 'clap' : null;
      if (kind && !this.acting[i].kind) this.tryNudge(sim, i, kind);
    }
    if (this.holdGauge() >= 1) sim.endLastChance();
  }

  private nudgeSpot(sim: RunSim, player: number, kind: NudgeKind): [number, number, number] {
    const c = this.characters[player];
    const xMm = Math.round(c.x * 1000);
    const zMm = Math.round(c.z * 1000);
    const facing = facingRot(c);
    return [xMm, zMm, kind === 'puff' ? sim.aimPuff(xMm, zMm, facing) : facing];
  }

  private tryNudge(sim: RunSim, player: number, kind: NudgeKind): void {
    const [xMm, zMm, rot] = this.nudgeSpot(sim, player, kind);
    const result = sim.nudge(player, kind, xMm, zMm, rot);
    if (result !== 'miss' && result !== 'far') return;
    const target = sim.targetInReach(kind, xMm, zMm, rot);
    if (result === 'miss' || target) this.showAct(player, kind, rot);
    if (target) {
      this.sfx.whistle();
      this.screens.popup(this.stage.project(add(target, vec(0, 0.6, 0))), '직접은 반칙!');
    } else if (result === 'far') {
      this.sfx.place('reject');
      const head = this.stage.tagPoint(player);
      if (head) this.screens.popup(head, '연쇄 곁에서만!');
    }
  }

  private showAct(player: number, kind: NudgeKind, rot: number): void {
    this.acting[player] = { kind, left: ACT_SECONDS };
    const c = this.characters[player];
    faceToward(c, yawCos(rot), -yawSin(rot));
    this.sfx.nudge(kind);
    if (kind === 'stomp') this.stage.impact(-1 - player, vec(c.x, 0.05, c.z), 0.6);
    if (kind === 'puff') this.stage.breath(vec(c.x, 0.5, c.z), facingYaw(c));
  }

  private syncLastChance(sim: RunSim): void {
    const seconds = this.phase === 'action' && sim.lastChance !== null ? Math.ceil(sim.lastChance / TICK_RATE) : 0;
    if (seconds === this.lastSeconds) return;
    const open = seconds > 0;
    const was = this.lastSeconds > 0;
    this.lastSeconds = seconds;
    if (open) this.sfx.countdown();
    if (open === was) return;
    this.holdTime.fill(0);
    if (open) this.input.ignoreHeldRun();
    this.stage.setCameraMode(open ? 'overview' : 'action');
    this.stage.setBreakMarker(open ? sim.stuckPoint() : null);
  }

  private setFanSound(on: boolean): void {
    if (on === this.fanOn) return;
    this.fanOn = on;
    if (on) this.sfx.fanStart();
    else this.sfx.fanStop();
  }

  private holdGauge(): number {
    return Math.max(...this.holdTime.slice(0, this.mode)) / HOLD_TO_RUN;
  }

  private aimOf(sim: RunSim, player: number): Aim {
    const [xMm, zMm, rot] = this.nudgeSpot(sim, player, 'puff');
    return { result: sim.checkNudge(player, 'puff', xMm, zMm, rot), rot };
  }

  private arrowRot(player: number): number | null {
    const aim = this.aims[player];
    return aim?.result === 'ok' && slotConnected(this.roster[player], this.isConnected) ? aim.rot : null;
  }

  private helperViews(sim: RunSim): HelperView[] {
    if (this.phase !== 'action' || sim.successTick !== null) return [];
    return this.roster.map(({ devices }, i) => {
      const on = devices.filter(this.isConnected);
      const result = this.aims[i]?.result;
      const state = result === 'frozen' || result === 'used' ? result : on.length === 0 ? 'lost' : result === 'far' ? 'far' : 'near';
      const keys: HelperView['keys'] = [['puff', keyNames(on, 'place')], ['stomp', keyNames(on, 'freeze')]];
      if (this.hasCat) keys.push(['clap', keyNames(on, 'cycle')]);
      return { state, keys };
    });
  }

  private handleEvents(sim: RunSim, events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'impact') {
        if (e.strength >= 0.25) this.sfx.impact(e.strength);
        if (e.strength >= DUST_STRENGTH) this.stage.impact(e.entity, e.position, e.strength);
      } else if (e.type === 'launch') {
        this.stage.push(e.entity, e.position, sim.entities[e.entity].lastPush);
      } else if (e.type === 'squeak') {
        this.sfx.squeak();
      } else if (e.type === 'meow') {
        const { x, y } = this.stage.project(add(e.position, vec(0, 0.35, 0)));
        this.sfx.meow();
        this.screens.popup({ x: x + 48, y }, '냐앙!');
      } else if (e.type === 'nudge') {
        this.showAct(e.nudge.player, e.nudge.kind, e.nudge.rot);
        if (this.phase === 'action') this.guide.did(e.nudge.player, 'puff');
        if (this.phase === 'action' && this.R && this.preRunLayout) this.baseline ??= new RunSim(this.R, this.goal, cloneLayout(this.preRunLayout));
      } else if (e.type === 'foul') {
        this.sfx.whistle();
        this.screens.popup(this.stage.project(add(e.position, vec(0, 0.6, 0))), '부품을 하나는 거쳐야 해요!');
      } else if (e.type === 'activate') {
        const entity = sim.entities[e.entity];
        if (entity.trackable) this.screens.popup(this.stage.project(add(sim.entityPosition(entity), vec(0, 0.7, 0))), '+1');
      } else if (e.type === 'goal') {
        this.slowUntil = sim.tick + SLOW_MO_TICKS;
        this.slowMoShown = true;
        this.sfx.goalCue();
        this.stage.celebrate(e.position);
      }
    }
  }

  private updateResult(dt: number): void {
    const intents = Array.from({ length: this.mode }, (_, i) => this.input.intent(i));
    const action = this.resultKeys.update(dt, intents, this.outcome?.success === false);
    this.screens.skipGauge(this.resultKeys.gauge);
    if (action === 'continue') this.resultContinue();
    else if (action === 'replay') this.startReplay();
    else if (action === 'clip') this.startClip();
    else if (action === 'skip') this.skipGoal();
  }

  private updateSummary(): void {
    if (this.anyRunPressed()) this.resetToTitle();
  }

  private syncLayout(): void {
    const key = JSON.stringify(this.build.layout);
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.stage.setLayout(this.build.layout);
  }

  private syncVisuals(dt: number): void {
    const building = this.phase === 'build' || this.phase === 'repair';
    this.syncLayout();
    PLAYER_COLORS.forEach((color, i) => {
      const p = this.build.players[i];
      const show = building && i < this.mode && p && !p.pose;
      this.stage.setGhost(i, show && p.ghost ? p.ghost : null, color);
    });
    const title = this.phase === 'title';
    const views: CharacterView[] = this.characters.map((c, i) => {
      const spot = title ? this.goal.room.titleSpots[i] : c;
      const arrow = this.arrowRot(i);
      return {
        x: spot.x,
        z: spot.z,
        gameYaw: facingYaw(c),
        visible: title || (this.session !== null && i < this.mode && this.phase !== 'summary'),
        frozen: !title && Boolean(this.build.players[i]?.pose),
        interacted: building && this.touched[i],
        aim: arrow === null ? null : (arrow * Math.PI) / 12,
        mood: this.moodOf(i),
      };
    });
    this.stage.setCharacters(views);
    this.stage.setGlow((this.phase === 'goal' || building) && !this.reducedMotion);
    this.showPath();
    this.stage.update(dt);
    this.screens.setHeadTags(perPlayer((i) => this.headTag(i)));
    this.showPoseNames(building);
    const running = this.phase === 'action' || this.phase === 'replay' || this.phase === 'result';
    const sleeper = title ? null : this.sleeperLabel(this.props);
    this.screens.setGrandpa(sleeper, running && Boolean(sleeper?.awake));
    this.screens.setBreak(this.phase === 'result' ? this.stage.breakLabelPoint() : null);
  }

  private showPoseNames(building: boolean): void {
    for (const player of this.posed.splice(0)) {
      const pose = building ? this.build.players[player].pose : null;
      this.screens.poseName(player, pose && this.stage.tagPoint(player), pose ? POSES[pose].label : '');
    }
  }

  private sleeperLabel(props: PropState): ClipView['grandpa'] {
    for (const [key, prop] of Object.entries(this.goal.room.props)) {
      if (prop.kind === 'sleeper') return { ...this.stage.project(add(prop.head, vec(0, 0.6, 0))), awake: props[key] };
    }
    return null;
  }

  private headTag(player: number): HeadTag | null {
    const slot = this.roster[player];
    if (!slot) return null;
    const lost = !slotConnected(slot, this.isConnected);
    const named = this.phase === 'title' || this.mode > 1 || lost;
    const hint = this.hints[player] ?? null;
    if (!named && !hint) return null;
    const point = this.stage.tagPoint(player);
    return point && { ...point, name: named ? `P${player + 1}${lost ? ' 연결 끊김' : ''}` : '', hint };
  }

  private moodOf(player: number): Mood {
    if (this.phase === 'title') return this.hopLeft[player] > 0 ? 'cheer' : 'idle';
    const playing = this.phase === 'action' || this.phase === 'replay' || (this.phase === 'clip' && (this.clips.state === 'ready' || this.clips.state === 'run'));
    if (playing) return this.acting[player].kind ?? (this.moving[player] ? 'walk' : 'watch');
    if (this.phase === 'result' || this.phase === 'clip') return this.outcome?.success ? 'cheer' : 'slump';
    return this.moving[player] ? 'walk' : 'idle';
  }

  private render(): void {
    this.stage.render();
    if (this.phase === 'clip' && this.sim && this.outcome) this.clips.draw(this.clipView(this.sim, this.outcome));
  }

  private publishDiagnostics(): void {
    const info = this.stage.renderer.info;
    const c0 = this.characters[0];
    const sim = this.sim;
    const o = this.outcome;
    const budget: Partial<Record<PartKind, number>> = {};
    for (const k of budgetKinds(this.goal)) budget[k] = this.build.budget(k);
    window.__THREE_GAME_DIAGNOSTICS__ = {
      frame: this.frame,
      elapsed: this.elapsed,
      score: this.session?.totalStars() ?? 0,
      targetScore: GOALS.length * 3,
      complete: this.phase === 'summary',
      player: { position: { x: c0.x, y: 0, z: c0.z }, speed: this.moving[0] ? 3.2 : 0 },
      renderer: {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      },
      canvas: {
        clientWidth: this.canvas.clientWidth,
        clientHeight: this.canvas.clientHeight,
        width: this.canvas.width,
        height: this.canvas.height,
        dpr: window.devicePixelRatio || 1,
      },
      phase: this.phase,
      mode: this.mode,
      goalIndex: this.session?.goalIndex ?? 0,
      goalId: this.goal.id,
      simReady: this.R !== null,
      simError: this.simError,
      buildTimeLeft: this.buildTimeLeft,
      timeScale: this.timeScale,
      slowMoShown: this.slowMoShown,
      party: this.roster.map((slot, player) => ({ player, devices: [...slot.devices], connected: slotConnected(slot, this.isConnected) })),
      camera: { mode: this.stage.cameraMode, roomBounds: this.stage.roomBounds(), floor: this.stage.floorEdge() },
      players: this.build.players.slice(0, this.mode).map((p, i) => ({
        position: { x: this.characters[i].x, z: this.characters[i].z },
        frozen: p.pose,
        selectedPart: p.kind,
        rot: p.rot,
        nudge: this.aims[i]?.result ?? null,
        aim: this.arrowRot(i),
        ghost: p.ghost ? { gx: p.ghost.gx, gz: p.ghost.gz, yMm: p.ghost.yMm, valid: p.ghost.valid, state: p.ghost.state, reason: p.ghost.reason } : null,
      })),
      placementCount: this.build.layout.placements.length,
      budgetLeft: budget,
      layout: cloneLayout(this.build.layout),
      run: sim
        ? {
            tick: sim.tick,
            success: sim.successTick !== null,
            reason: sim.reason,
            stages: sim.stages,
            chain: sim.chain.filter((x) => sim.entities[x.entity].trackable).map((x) => x.label),
            breakPoint: null,
            nudges: sim.nudges.map((n) => ({ ...n })),
            lastChance: sim.lastChance,
            hash: null,
            stars: null,
          }
        : o
          ? {
              tick: o.endTick,
              success: o.success,
              reason: o.reason,
              stages: o.stages,
              chain: o.chain.filter((x) => x.key !== 'starter').map((x) => x.label),
              breakPoint: o.breakPoint?.label ?? null,
              nudges: o.nudges.map((n) => ({ ...n })),
              lastChance: null,
              hash: o.hash,
              stars: this.resultStars,
            }
          : null,
      guide: { hints: this.hints, ...this.stage.pathShown() },
      resultLock: this.phase === 'result' ? this.resultKeys.lock : 0,
      replay: { ...this.replayState },
      clip: this.clips.diagnostics(this.phase === 'clip' ? this.stage.targetPoint(this.goal.target) : null),
      session: {
        totalStars: this.session?.totalStars() ?? 0,
        goals: this.session?.records.map((r) => ({ ...r })) ?? [],
      },
      audio: { ...this.sfx.counts },
      art: this.stage.artState(),
      gamepads: this.input.padCount,
    };
  }

  private ensureSession(): Session {
    if (this.session) return this.session;
    if (!this.R) throw new Error('sim not ready');
    this.setRoster(quickRoster(1));
    return this.beginSession();
  }

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: () => undefined,
      setState: (name: string) => {
        if (name === 'title') this.resetToTitle();
        else if (name === 'goal') this.goToGoal(this.ensureSession().goalIndex);
        else if (name === 'build') {
          if (!this.session) this.goToGoal(this.ensureSession().goalIndex);
          this.startBuild(false);
        } else if (name === 'summary') {
          if (!this.session) this.session = new Session(this.mode);
          this.screens.summary(this.session.records, this.session.totalStars());
          this.enterPhase('summary');
        } else throw new Error(`Unknown state ${name}`);
        return { state: this.phase };
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.paused = paused;
      },
      setReducedMotion: (enabled: boolean) => {
        this.reducedMotion = enabled;
        this.stage.setReducedMotion(enabled);
      },
      hideDebugUi: () => undefined,
      loadLayout: (layout: Layout) => {
        if (this.phase !== 'build' && this.phase !== 'repair') return { ok: false, errors: [`지금 단계(${this.phase})에서는 불러올 수 없어요`] };
        const check = validateLayout(this.goal, layout, this.mode);
        if (!check.ok) return check;
        this.build.restore(layout);
        for (const b of layout.bodies) {
          const c = this.characters[b.player];
          if (c) {
            c.x = b.gx * 0.25;
            c.z = b.gz * 0.25;
          }
        }
        return check;
      },
      getLayout: () => cloneLayout(this.build.layout),
      setTimeScale: (scale: number) => {
        this.timeScale = Math.max(1, Math.min(8, scale));
      },
      setBuildTimeLeft: (seconds: number) => {
        this.buildTimeLeft = seconds;
      },
    };
  }
}
