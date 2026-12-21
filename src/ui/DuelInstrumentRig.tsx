import { useEffect, useRef } from 'react';
import { CHEMIST_IDS } from '../pvp/chemists';
import type { ChemistId } from '../pvp/chemists';
import atlasUrl from '../assets/chemists/inheritor-atlas.webp';
import { CAST_DURATION_MS } from './duelTiming';
import { compactDevice } from '../platform';

const WIDTH = 448;
const HEIGHT = 672;
type Point = readonly [number, number];
type Pose = readonly [progress: number, dx: number, dy: number, degrees: number];
interface Rig {
  bounds: readonly [number, number, number, number];
  pivot: Point;
  poses: readonly Pose[];
}

// 局部网格的外边固定在原画上，仪器和持握手连续变形，避免剪层后在衣袖处出现断缝。
const rigs: Record<ChemistId, Rig> = {
  lavoisier: { bounds: [255, 75, 408, 251], pivot: [325, 129], poses: [
    [0, 0, 0, 0], [.19, -2, -6, -13], [.34, 3, 4, 12], [.51, 5, -9, -7], [.72, 1, 2, 3], [1, 0, 0, 0],
  ] },
  boyle: { bounds: [275, 76, 377, 210], pivot: [317, 128], poses: [
    [0, 0, 0, 0], [.18, 0, -11, 0], [.37, 0, 35, 1], [.56, 0, 25, 0], [.72, 0, -5, 0], [1, 0, 0, 0],
  ] },
  mendeleev: { bounds: [266, 90, 414, 267], pivot: [332, 215], poses: [
    [0, 0, 0, 0], [.2, -5, -8, -15], [.39, 8, 3, 9], [.56, 5, -5, -5], [.76, 0, 0, 0], [1, 0, 0, 0],
  ] },
  avogadro: { bounds: [265, 87, 386, 254], pivot: [315, 215], poses: [
    [0, 0, 0, 0], [.18, -3, -12, -8], [.36, 5, -11, 11], [.53, -4, -6, -10], [.72, 2, -3, 4], [1, 0, 0, 0],
  ] },
  faraday: { bounds: [285, 97, 416, 248], pivot: [332, 197], poses: [
    [0, 0, 0, 0], [.2, 6, -10, 8], [.38, -4, 10, -9], [.53, 5, -5, 6], [.72, 0, 0, 0], [1, 0, 0, 0],
  ] },
  arrhenius: { bounds: [268, 69, 395, 229], pivot: [318, 152], poses: [
    [0, 0, 0, 0], [.18, 2, -9, -4], [.38, -2, 24, 4], [.59, 2, 11, -3], [.76, 0, -4, 0], [1, 0, 0, 0],
  ] },
  sorensen: { bounds: [280, 85, 385, 227], pivot: [313, 152], poses: [
    [0, 0, 0, 0], [.17, 4, -10, 6], [.38, -12, 24, -12], [.55, -9, 16, -7], [.74, 3, -6, 4], [1, 0, 0, 0],
  ] },
  curie: { bounds: [289, 68, 398, 222], pivot: [345, 155], poses: [
    [0, 0, 0, 0], [.21, 7, -10, 15], [.4, -4, -2, -12], [.62, 6, 6, 8], [.78, 0, 0, 0], [1, 0, 0, 0],
  ] },
};

let atlasPromise: Promise<HTMLImageElement> | undefined;
function loadAtlas() {
  if (!atlasPromise) {
    const image = new Image();
    image.src = atlasUrl;
    atlasPromise = image.decode().then(() => image).catch((error: unknown) => {
      atlasPromise = undefined;
      throw error;
    });
  }
  return atlasPromise;
}

function interpolate(poses: readonly Pose[], progress: number) {
  const index = poses.findIndex(([at]) => at >= progress);
  if (index <= 0) return poses[index === 0 ? 0 : poses.length - 1];
  const start = poses[index - 1];
  const end = poses[index];
  const t = (progress - start[0]) / (end[0] - start[0]);
  const ease = t * t * (3 - 2 * t);
  return [progress, start[1] + (end[1] - start[1]) * ease,
    start[2] + (end[2] - start[2]) * ease, start[3] + (end[3] - start[3]) * ease] as const;
}

function drawTriangle(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, src: readonly [Point, Point, Point], dst: readonly [Point, Point, Point]) {
  const [[x, y], [xx], [, yy]] = src;
  const [[dx, dy], [ex, ey], [fx, fy]] = dst;
  const a = (ex - dx) / (xx - x);
  const b = (ey - dy) / (xx - x);
  const c = (fx - dx) / (yy - y);
  const d = (fy - dy) / (yy - y);
  // 邻接三角形轻微重叠，消除浏览器抗锯齿造成的透明细线。
  const centerX = (dx + ex + fx) / 3;
  const centerY = (dy + ey + fy) / 3;
  const clip = dst.map(([px, py]) => {
    const scale = 1 + .5 / Math.max(1, Math.hypot(px - centerX, py - centerY));
    return [centerX + (px - centerX) * scale, centerY + (py - centerY) * scale] as Point;
  });
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...clip[0]);
  ctx.lineTo(...clip[1]);
  ctx.lineTo(...clip[2]);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(a, b, c, d, dx - a * x - c * y, dy - b * x - d * y);
  // 只采样当前三角形所在的局部矩形，避免每次变形都搬运整张角色原画。
  const left = Math.min(x, xx) - 1;
  const top = Math.min(y, yy) - 1;
  const width = Math.abs(xx - x) + 2;
  const height = Math.abs(yy - y) + 2;
  ctx.drawImage(source, left, top, width, height, left, top, width, height);
  ctx.restore();
}

function renderRig(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, rig: Rig, progress: number, grid: number) {
  const [left, top, right, bottom] = rig.bounds;
  const [, moveX, moveY, degrees] = interpolate(rig.poses, progress);
  const [pivotX, pivotY] = rig.pivot;
  const angle = degrees * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const original: Point[][] = [];
  const deformed: Point[][] = [];
  for (let row = 0; row <= grid; row++) {
    const points: Point[] = [];
    const moved: Point[] = [];
    for (let col = 0; col <= grid; col++) {
      const x = left + (right - left) * col / grid;
      const y = top + (bottom - top) * row / grid;
      const weight = Math.pow(Math.max(0, Math.sin(Math.PI * col / grid) * Math.sin(Math.PI * row / grid)), .65);
      const rotatedX = pivotX + (x - pivotX) * cos - (y - pivotY) * sin;
      const rotatedY = pivotY + (x - pivotX) * sin + (y - pivotY) * cos;
      points.push([x, y]);
      moved.push([x + (rotatedX - x + moveX) * weight, y + (rotatedY - y + moveY) * weight]);
    }
    original.push(points);
    deformed.push(moved);
  }
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.drawImage(source, 0, 0);
  ctx.clearRect(left, top, right - left, bottom - top);
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      drawTriangle(ctx, source, [original[row][col], original[row][col + 1], original[row + 1][col]],
        [deformed[row][col], deformed[row][col + 1], deformed[row + 1][col]]);
      drawTriangle(ctx, source, [original[row + 1][col + 1], original[row + 1][col], original[row][col + 1]],
        [deformed[row + 1][col + 1], deformed[row + 1][col], deformed[row][col + 1]]);
    }
  }
}

// 一局通常只有两个角色，复用裁切好的原画，避免每回合重新分配和上传纹理。
const sources = new Map<ChemistId, HTMLCanvasElement>();
function sourceFor(atlas: HTMLImageElement, id: ChemistId): HTMLCanvasElement | undefined {
  const cached = sources.get(id);
  if (cached) return cached;
  const source = document.createElement('canvas');
  source.width = WIDTH;
  source.height = HEIGHT;
  const sourceCtx = source.getContext('2d');
  if (!sourceCtx) return;
  const cell = CHEMIST_IDS.indexOf(id);
  sourceCtx.drawImage(atlas, cell % 4 * WIDTH, Math.floor(cell / 4) * HEIGHT, WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT);
  if (sources.size >= 2) sources.delete(sources.keys().next().value!);
  sources.set(id, source);
  return source;
}

/** 只在出招期间绘制现有原画的局部动作，待机继续使用缓存图集。 */
export function InstrumentRig({ id, delay }: { id: ChemistId; delay: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let stopped = false;
    let request = 0;
    let lastPaint = -Infinity;
    const compact = compactDevice();
    const grid = compact ? 4 : 6;
    const frameInterval = compact ? 40 : 28;
    const start = performance.now() + delay;
    void loadAtlas().then((atlas) => {
      if (stopped) return;
      const source = sourceFor(atlas, id);
      if (!source) return;
      const paint = (now: number) => {
        if (stopped) return;
        const elapsed = now - start;
        if (elapsed >= CAST_DURATION_MS) { canvas.dataset.rigActive = 'false'; return; }
        if (elapsed >= 0 && now - lastPaint >= frameInterval) {
          renderRig(ctx, source, rigs[id], elapsed / CAST_DURATION_MS, grid);
          if (canvas.dataset.rigActive !== 'true') canvas.dataset.rigActive = 'true';
          lastPaint = now;
        }
        request = requestAnimationFrame(paint);
      };
      request = requestAnimationFrame(paint);
    }).catch(() => { /* 图集载入失败时保留静态画面。 */ });
    return () => { stopped = true; cancelAnimationFrame(request); canvas.dataset.rigActive = 'false'; };
  }, [id, delay]);
  return <canvas ref={ref} className="inheritor-rig" width={WIDTH} height={HEIGHT} data-rig={id} data-rig-active="false" />;
}
