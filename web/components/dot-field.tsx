"use client";

import { useEffect, useRef, useState } from "react";

type RGB = [number, number, number];

/* Colors */
const ACCENT: RGB = [0, 113, 227];
const DEEP: RGB = [0, 74, 158];
const BUCKETS = 8; // colors are quantized so dots can be filled in 8 batches

/* Grid and dot size */
const CELL = 10;
const MAX_RADIUS = 3.5;
const MIN_RADIUS = 0.6;
const MAX_DPR = 2;

/* Hover */
const HOVER_RADIUS = 130;
const HOVER_GROW = 0.3;
const HOVER_TINT = 0.9;

/* Reveal. The last dot appears at progress 1.08 and needs 0.1 more to
   finish growing, so the animation ends at 1.18. */
const REVEAL_END = 1.18;
const REVEAL_MS = 2000;
const REVEAL_DELAY_MS = 50;
const POP_RANGE = 0.1;
const START_SCALE = 0.25;

const TAU = Math.PI * 2;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/* Deterministic noise in [0, 1): same dot, same value, on every render. */
function hash(i: number, j: number) {
  let x = (i * 73856093) ^ (j * 19349663);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function mix(from: RGB, to: RGB, k: number) {
  return from.map((value, index) => Math.round(value + (to[index] - value) * k));
}

const COLORS = Array.from({ length: BUCKETS }, (_, bucket) => {
  const [r, g, b] = mix(ACCENT, DEEP, bucket / (BUCKETS - 1));
  return `rgba(${r}, ${g}, ${b}, 0.9)`;
});

/* ---------------------------------------------------------------------------
   Static layout. Computed once per resize, never per frame.
   Only dots that are big enough to be visible are stored, and they are sorted
   by reveal time so a frame can stop at the first dot that has not appeared.
--------------------------------------------------------------------------- */

type Dots = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  radius: Float32Array;
  appear: Float32Array;
  bucket: Uint8Array;
};

const EMPTY: Dots = {
  count: 0,
  x: new Float32Array(0),
  y: new Float32Array(0),
  radius: new Float32Array(0),
  appear: new Float32Array(0),
  bucket: new Uint8Array(0),
};

function buildDots(width: number, height: number): Dots {
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const max = cols * rows;

  const x = new Float32Array(max);
  const y = new Float32Array(max);
  const radius = new Float32Array(max);
  const appear = new Float32Array(max);
  const bucket = new Uint8Array(max);
  let count = 0;

  for (let j = 0; j < rows; j += 1) {
    const cy = j * CELL + CELL / 2;
    const ny = clamp01(cy / height); // 0 at the top of the screen
    const depth = 1 - ny;            // 1 at the top: dots are largest there

    for (let i = 0; i < cols; i += 1) {
      const cx = i * CELL + CELL / 2;
      const nx = cx / width;

      const edge = smoothstep(0, 0.22, nx) * smoothstep(0, 0.22, 1 - nx);
      const base = 0.45 + 0.55 * edge;
      const spread = depth < 0.5 ? base : base + (1 - base) * ((depth - 0.5) / 0.5);
      const noise = hash(i, j);
      const r = MAX_RADIUS * clamp01(Math.pow(depth, 1.5) * (0.65 + 0.7 * noise) * spread);
      if (r < MIN_RADIUS) continue;

      const tint = depth < 0.85 ? 0 : (depth - 0.85) / 0.15;

      x[count] = cx;
      y[count] = cy;
      radius[count] = r;
      appear[count] = clamp01(0.74 * ny + 0.26 * nx + (noise - 0.5) * 0.16);
      bucket[count] = Math.round(tint * (BUCKETS - 1));
      count += 1;
    }
  }

  const order = Array.from({ length: count }, (_, k) => k).sort((a, b) => appear[a] - appear[b]);
  const sorted: Dots = {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    radius: new Float32Array(count),
    appear: new Float32Array(count),
    bucket: new Uint8Array(count),
  };

  order.forEach((source, target) => {
    sorted.x[target] = x[source];
    sorted.y[target] = y[source];
    sorted.radius[target] = radius[source];
    sorted.appear[target] = appear[source];
    sorted.bucket[target] = bucket[source];
  });

  return sorted;
}

/* ---------------------------------------------------------------------------
   One frame. Cheap per dot, and one fill() per color instead of one per dot.
--------------------------------------------------------------------------- */

type Pointer = { x: number; y: number; active: boolean };

function render(
  ctx: CanvasRenderingContext2D,
  dots: Dots,
  width: number,
  height: number,
  dpr: number,
  progress: number,
  pointer: Pointer
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const paths = Array.from({ length: BUCKETS }, () => new Path2D());

  for (let k = 0; k < dots.count; k += 1) {
    const appear = dots.appear[k];
    if (appear > progress) break; // sorted: nothing after this has appeared yet

    const x = dots.x[k];
    const y = dots.y[k];
    const elapsed = progress - appear;

    let radius = dots.radius[k];
    if (elapsed < POP_RANGE) {
      radius *= START_SCALE + (1 - START_SCALE) * smoothstep(0, POP_RANGE, elapsed);
    }

    let bucket = dots.bucket[k];

    if (pointer.active) {
      const dx = x - pointer.x;
      const dy = y - pointer.y;
      if (dx > -HOVER_RADIUS && dx < HOVER_RADIUS && dy > -HOVER_RADIUS && dy < HOVER_RADIUS) {
        const hover = 1 - smoothstep(0, HOVER_RADIUS, Math.hypot(dx, dy));
        radius *= 1 + HOVER_GROW * hover;
        bucket = Math.min(BUCKETS - 1, Math.round(bucket + hover * HOVER_TINT * (BUCKETS - 1)));
      }
    }

    const path = paths[bucket];
    path.moveTo(x + radius, y);
    path.arc(x, y, radius, 0, TAU);
  }

  for (let b = 0; b < BUCKETS; b += 1) {
    ctx.fillStyle = COLORS[b];
    ctx.fill(paths[b]);
  }
}

export default function DotField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setFailed(true);
      return;
    }

    const host = canvas.parentElement ?? canvas;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pointer: Pointer = { x: -1e4, y: -1e4, active: false };

    let dots = EMPTY;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let progress = reduceMotion ? REVEAL_END : 0;

    let frame = 0;
    let disposed = false;
    let visible = false;
    let started = reduceMotion;
    let animating = false;
    let startTime = 0;

    function paint(now: number) {
      frame = 0;
      if (disposed || !ctx) return;

      if (animating) {
        const t = clamp01((now - startTime) / REVEAL_MS);
        progress = REVEAL_END * (1 - (1 - t) * (1 - t)); // ease-out
        if (t >= 1) animating = false;
      }

      render(ctx, dots, width, height, dpr, progress, pointer);
      if (animating) request();
    }

    function request() {
      if (disposed || !visible || frame) return;
      frame = requestAnimationFrame(paint);
    }

    function begin() {
      if (started) return;
      started = true;
      animating = true;
      startTime = performance.now() + REVEAL_DELAY_MS;
    }

    function resize(nextWidth: number, nextHeight: number) {
      const w = Math.max(1, Math.round(nextWidth));
      const h = Math.max(1, Math.round(nextHeight));
      const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      if (w === width && h === height && nextDpr === dpr) return;

      width = w;
      height = h;
      dpr = nextDpr;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      dots = buildDots(w, h);
      request();
    }

    function onMove(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const rect = canvas!.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      pointer.active = true;
      request();
    }

    function onLeave() {
      pointer.active = false;
      request();
    }

    // Layout is rebuilt only when the size changes, never inside the frame loop.
    const resizeObserver = new ResizeObserver((entries) => {
      const { width: w, height: h } = entries[0].contentRect;
      resize(w, h);
    });
    resizeObserver.observe(canvas);

    // Nothing is drawn while the field is off screen. The reveal starts when
    // it first scrolls into view.
    const visibilityObserver = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible) {
        begin();
        request();
      }
    });
    visibilityObserver.observe(canvas);

    if (!reduceMotion) {
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerleave", onLeave);
      host.addEventListener("pointercancel", onLeave);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("pointercancel", onLeave);
    };
  }, []);

  return (
    <div data-hero-dots className="absolute inset-0 overflow-hidden opacity-50" aria-hidden="true">
      {failed ? (
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_5px_5px,var(--color-vc-accent)_2px,transparent_2px)] bg-[length:10px_10px] opacity-90 [-webkit-mask-image:linear-gradient(to_top,transparent_0%,rgba(0,0,0,0.25)_45%,#000_100%)] [mask-image:linear-gradient(to_top,transparent_0%,rgba(0,0,0,0.25)_45%,#000_100%)]" />
      ) : (
        <canvas ref={canvasRef} className="absolute inset-0 block size-full" />
      )}
    </div>
  );
}