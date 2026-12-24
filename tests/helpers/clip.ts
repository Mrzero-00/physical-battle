// 클립 테스트 도우미 (모두 한 프레임에 개입하기, 녹화 중 진단 모으기, 바닥의 한 점이 클립 화면에서 어디인지, 저장한 파일을 새 페이지에서 열어 길이·그림·소리 확인)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Download, Page } from '@playwright/test';
import { PNG } from 'pngjs';
import type { ClipDiagnostics } from '../../src/game/clipStudio';
import { LIVING_ROOM as ROOM } from '../../src/sim/data/livingRoom';
import { waitFrames } from './pads';

export interface ClipSample {
  clip: ClipDiagnostics;
  tick: number;
  success: boolean;
  calls: number;
  roomRight: number;
  heads: ({ x: number; y: number } | null)[];
  floor: Record<'left' | 'front' | 'right', { x: number; y: number }>;
}

export interface ClipFile {
  name: string;
  bytes: Buffer;
  width: number;
  height: number;
  seconds: number;
  loudest(from: number, to: number): Promise<number | null>;
  picture(at: number, path: string): Promise<PNG>;
  close(): Promise<void>;
}

const SMALL_WIDTH = 360;

export async function actAtOnce(page: Page, key: string, presses: [pad: number, button: number][]): Promise<void> {
  for (const type of ['keydown', 'keyup']) {
    await page.evaluate(
      ({ type, key, presses }) => {
        const { __pads: pads } = window as unknown as { __pads: { buttons: { pressed: boolean; value: number }[] }[] };
        const pressed = type === 'keydown';
        for (const [pad, button] of presses) pads[pad].buttons[button] = { pressed, value: pressed ? 1 : 0 };
        window.dispatchEvent(new KeyboardEvent(type, { code: key }));
      },
      { type, key, presses },
    );
    await waitFrames(page);
  }
}

export async function watchClip(page: Page): Promise<ClipSample[]> {
  return page.evaluate(
    () =>
      new Promise<ClipSample[]>((resolve) => {
        const out: ClipSample[] = [];
        const step = () => {
          const d = window.__THREE_GAME_DIAGNOSTICS__;
          if (d?.phase === 'clip') {
            out.push(
              JSON.parse(
                JSON.stringify({ clip: d.clip, tick: d.run?.tick, success: d.run?.success, calls: d.renderer.calls, roomRight: d.camera.roomBounds.maxX, heads: d.art.characters.map((c) => c.head), floor: d.camera.floor }),
              ),
            );
          } else if (out.length > 0) {
            resolve(out);
            return;
          }
          requestAnimationFrame(step);
        };
        step();
      }),
  );
}

export function onFloor({ floor: { left, front, right } }: ClipSample, { x, z }: { x: number; z: number }): { x: number; y: number } {
  const [a, b] = [(ROOM.maxX + 0.05 - x) / (ROOM.maxX - ROOM.minX + 0.2), (ROOM.maxZ + 0.05 - z) / (ROOM.maxZ - ROOM.minZ + 0.2)];
  const mix = (axis: 'x' | 'y') => front[axis] + a * (left[axis] - front[axis]) + b * (right[axis] - front[axis]);
  return { x: mix('x'), y: mix('y') };
}

export async function openClip(page: Page, download: Download): Promise<ClipFile> {
  const path = await download.path();
  const viewer = await page.context().newPage();
  await viewer.setContent('<input type="file"><video muted playsinline></video>');
  await viewer.setInputFiles('input', path);
  const size = await viewer.evaluate(async () => {
    const video = document.querySelector('video') as HTMLVideoElement;
    const file = document.querySelector('input')?.files?.[0] as File;
    const wait = (type: string) =>
      new Promise<void>((resolve, reject) => {
        video.addEventListener(type, () => resolve(), { once: true });
        video.addEventListener('error', () => reject(new Error(video.error?.message)), { once: true });
      });
    const loaded = wait('loadeddata');
    video.src = URL.createObjectURL(file);
    await loaded;
    if (!Number.isFinite(video.duration)) {
      const end = wait('seeked');
      video.currentTime = 1e6;
      await end;
    }
    return { width: video.videoWidth, height: video.videoHeight, seconds: Number.isFinite(video.duration) ? video.duration : video.currentTime };
  });
  return {
    ...size,
    name: download.suggestedFilename(),
    bytes: readFileSync(path),
    loudest: (from, to) =>
      viewer.evaluate(
        async ({ from, to }) => {
          const data = await (document.querySelector('input')?.files?.[0] as File).arrayBuffer();
          const sound = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(data).catch(() => null);
          if (!sound) return null;
          const part = sound.getChannelData(0).subarray(Math.round(from * sound.sampleRate), Math.round(to * sound.sampleRate));
          return part.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
        },
        { from, to },
      ),
    picture: async (at, path) => {
      const [full, small] = await viewer.evaluate(
        async ({ at, smallWidth }) => {
          const video = document.querySelector('video') as HTMLVideoElement;
          const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
          video.currentTime = at;
          await seeked;
          return [video.videoWidth, smallWidth].map((width) => {
            const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * video.videoHeight) / video.videoWidth) });
            const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/png').split(',')[1];
          });
        },
        { at, smallWidth: SMALL_WIDTH },
      );
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(`${path}.png`, Buffer.from(full, 'base64'));
      writeFileSync(`${path}-${SMALL_WIDTH}.png`, Buffer.from(small, 'base64'));
      return PNG.sync.read(Buffer.from(full, 'base64'));
    },
    close: () => viewer.close(),
  };
}

export function colorsIn(png: PNG, x: number, y: number, width: number, height: number): number {
  const seen = new Set<number>();
  for (let row = y; row < y + height; row += 2) {
    for (let col = x; col < x + width; col += 2) {
      const at = (row * png.width + col) * 4;
      seen.add(((png.data[at] >> 4) << 8) | ((png.data[at + 1] >> 4) << 4) | (png.data[at + 2] >> 4));
    }
  }
  return seen.size;
}

export function changedShare(a: PNG, b: PNG): number {
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 60) changed += 1;
  return changed / (a.data.length / 4);
}
