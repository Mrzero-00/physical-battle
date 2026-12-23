// Web Audio 합성 효과음 (충돌·삑·선풍기·성공·실패·놓기·개입·호루라기, 재생 횟수 집계, 녹화에 연결)
import type { NudgeKind } from '../sim/nudge';
import { createSeededRandom } from '../utils/random';

export interface AudioCounts {
  place: number;
  impact: number;
  squeak: number;
  fan: number;
  success: number;
  fail: number;
  puff: number;
  stomp: number;
  clap: number;
  meow: number;
  whistle: number;
}

export class Sfx {
  readonly counts: AudioCounts = { place: 0, impact: 0, squeak: 0, fan: 0, success: 0, fail: 0, puff: 0, stomp: 0, clap: 0, meow: 0, whistle: 0 };
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private fan: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private impactsThisFrame = 0;
  private tap: { output: MediaStreamAudioDestinationNode; silence: ConstantSourceNode } | null = null;

  get waking(): boolean {
    return this.ctx?.state === 'suspended';
  }

  openTap(): MediaStreamTrack[] {
    if (!this.ctx || !this.master || this.ctx.state !== 'running') return [];
    const output = this.ctx.createMediaStreamDestination();
    const silence = this.ctx.createConstantSource();
    silence.offset.value = 0;
    silence.connect(output);
    silence.start();
    this.master.connect(output);
    this.tap = { output, silence };
    return output.stream.getAudioTracks();
  }

  closeTap(): void {
    if (!this.tap) return;
    this.master?.disconnect(this.tap.output);
    this.tap.silence.stop();
    this.tap = null;
  }

  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      const rand = createSeededRandom(7);
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = rand() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  frame(): void {
    this.impactsThisFrame = 0;
  }

  private tone(type: OscillatorType, from: number, to: number, start: number, length: number, volume: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private burst(frequency: number, length: number, volume: number, start = 0): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime + start;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t, 0, length + 0.02);
  }

  place(kind: 'place' | 'pick' | 'freeze' | 'reject'): void {
    if (kind === 'reject') {
      this.tone('square', 160, 110, 0, 0.12, 0.08);
      return;
    }
    this.counts.place += 1;
    if (kind === 'pick') this.tone('sine', 660, 420, 0, 0.12, 0.2);
    else if (kind === 'freeze') this.tone('triangle', 300, 900, 0, 0.18, 0.2);
    else this.tone('sine', 420, 700, 0, 0.1, 0.22);
  }

  impact(strength: number): void {
    if (this.impactsThisFrame >= 4) return;
    this.impactsThisFrame += 1;
    this.counts.impact += 1;
    this.burst(400 + strength * 1600, 0.08 + strength * 0.12, 0.08 + strength * 0.35);
  }

  nudge(kind: NudgeKind): void {
    this.counts[kind] += 1;
    if (kind === 'puff') this.burst(1100, 0.38, 0.32);
    else if (kind === 'stomp') {
      this.tone('sine', 150, 45, 0, 0.22, 0.45);
      this.burst(320, 0.14, 0.3);
    } else {
      this.burst(2600, 0.07, 0.4, 0.12);
      this.burst(2200, 0.09, 0.4, 0.37);
    }
  }

  meow(): void {
    this.counts.meow += 1;
    this.tone('triangle', 620, 980, 0, 0.14, 0.24);
    this.tone('triangle', 980, 520, 0.12, 0.32, 0.22);
  }

  whistle(): void {
    this.counts.whistle += 1;
    for (const start of [0, 0.16]) this.tone('square', 2300, 2450, start, start > 0 ? 0.3 : 0.12, 0.09);
  }

  countdown(): void {
    this.tone('triangle', 720, 700, 0, 0.09, 0.2);
  }

  squeak(): void {
    this.counts.squeak += 1;
    this.tone('sine', 1300, 2100, 0, 0.09, 0.25);
    this.tone('sine', 2000, 1200, 0.09, 0.12, 0.22);
  }

  fanStart(): void {
    this.counts.fan += 1;
    if (!this.ctx || !this.master || !this.noise || this.fan) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.8;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.12;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    this.fan = { src, gain };
  }

  fanStop(): void {
    if (!this.fan || !this.ctx) return;
    const { src, gain } = this.fan;
    gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
    src.stop(this.ctx.currentTime + 0.4);
    this.fan = null;
  }

  success(): void {
    this.counts.success += 1;
    [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, i * 0.09, 0.22, 0.25));
  }

  fail(): void {
    this.counts.fail += 1;
    [392, 330, 262].forEach((f, i) => this.tone('sawtooth', f, f * 0.94, i * 0.16, 0.24, 0.12));
  }

  goalCue(): void {
    this.tone('sine', 880, 1320, 0, 0.15, 0.18);
  }
}
