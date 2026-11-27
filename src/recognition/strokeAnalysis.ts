import type { Point } from '../types/whiteboard';

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  diag: number;
}

export interface WaveAnalysis {
  isWave: boolean;
  meanY: number;
  amplitude: number;
  bbox: BoundingBox;
}

export interface CircleAnalysis {
  isCircle: boolean;
  cx: number;
  cy: number;
  radius: number;
  bbox: BoundingBox;
}

export interface BoxOrBoatAnalysis {
  isBoxOrBoat: boolean;
  shape: 'boat' | 'box';
  bbox: BoundingBox;
}

/** Computes axis-aligned bounding box and center metrics for a point list. */
export function getBoundingBox(points: Point[]): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const width = Math.max(0, maxX - minX);
  const height = Math.max(0, maxY - minY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    diag: Math.hypot(width, height),
  };
}

/** Computes total Euclidean polyline length. */
export function pathLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

/** Resamples a polyline at uniform arc-length intervals. */
export function resamplePoints(points: Point[], step = 8): Point[] {
  if (points.length <= 2) return points.slice();

  const out: Point[] = [points[0]];
  let accum = 0;
  let prev = points[0];

  for (let i = 1; i < points.length; i++) {
    const curr = points[i];
    let segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (segLen < 1e-4) continue;

    while (accum + segLen >= step) {
      const t = (step - accum) / segLen;
      const nx = prev.x + (curr.x - prev.x) * t;
      const ny = prev.y + (curr.y - prev.y) * t;
      const np: Point = {
        x: nx,
        y: ny,
        pressure: prev.pressure + (curr.pressure - prev.pressure) * t,
        t: prev.t + (curr.t - prev.t) * t,
      };
      out.push(np);
      prev = np;
      segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      accum = 0;
    }
    accum += segLen;
    prev = curr;
  }

  const last = points[points.length - 1];
  const lastOut = out[out.length - 1];
  if (Math.hypot(last.x - lastOut.x, last.y - lastOut.y) > 1) {
    out.push(last);
  }
  return out;
}

/** Applies 3-point weighted smoothing [0.25, 0.5, 0.25] while preserving endpoints. */
export function smoothPoints(points: Point[]): Point[] {
  if (points.length <= 2) return points.slice();
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1];
    const b = points[i];
    const c = points[i + 1];
    out.push({
      x: 0.25 * a.x + 0.5 * b.x + 0.25 * c.x,
      y: 0.25 * a.y + 0.5 * b.y + 0.25 * c.y,
      pressure: b.pressure,
      t: b.t,
    });
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Recognizes a horizontally dominant wavy line gesture. */
export function analyzeWave(points: Point[]): WaveAnalysis {
  const bbox = getBoundingBox(points);
  const empty: WaveAnalysis = { isWave: false, meanY: bbox.cy, amplitude: bbox.height / 2, bbox };
  if (points.length < 6) return empty;
  if (bbox.width < 100 || bbox.height < 10) return empty;
  if (bbox.width / Math.max(bbox.height, 1) < 2.0) return empty;

  const start = points[0];
  const end = points[points.length - 1];
  const netDx = end.x - start.x;
  if (Math.abs(netDx) < 0.6 * bbox.width) return empty;

  const sampled = smoothPoints(resamplePoints(points, 8));
  if (sampled.length < 6) return empty;

  // Check dominant horizontal direction so closed loops or boxes are not misclassified.
  const expectedSign = netDx >= 0 ? 1 : -1;
  let alignedSteps = 0;
  let totalSteps = 0;
  for (let i = 1; i < sampled.length; i++) {
    const dx = sampled[i].x - sampled[i - 1].x;
    if (Math.abs(dx) > 0.5) {
      totalSteps++;
      if (dx * expectedSign > 0) alignedSteps++;
    }
  }
  if (totalSteps === 0 || alignedSteps / totalSteps < 0.65) return empty;

  let sumY = 0;
  for (const p of sampled) sumY += p.y;
  const meanY = sumY / sampled.length;

  // Count vertical direction reversals with hysteresis to ignore tiny tremor.
  let reversals = 0;
  let lastDir = 0;
  let anchorY = sampled[0].y;
  for (let i = 1; i < sampled.length; i++) {
    const dy = sampled[i].y - anchorY;
    if (Math.abs(dy) >= 5) {
      const dir = dy > 0 ? 1 : -1;
      if (lastDir !== 0 && dir !== lastDir) {
        reversals++;
      }
      lastDir = dir;
      anchorY = sampled[i].y;
    } else if ((lastDir > 0 && sampled[i].y > anchorY) || (lastDir < 0 && sampled[i].y < anchorY)) {
      anchorY = sampled[i].y;
    }
  }

  // Count mean-Y zero crossings as complementary wave oscillation metric.
  let crossings = 0;
  let prevSign = 0;
  const deadband = Math.max(2, bbox.height * 0.08);
  for (const p of sampled) {
    const offset = p.y - meanY;
    if (Math.abs(offset) < deadband) continue;
    const sign = offset > 0 ? 1 : -1;
    if (prevSign !== 0 && sign !== prevSign) {
      crossings++;
    }
    prevSign = sign;
  }

  const isWave = reversals >= 2 || crossings >= 3;
  return {
    isWave,
    meanY,
    amplitude: bbox.height / 2,
    bbox,
  };
}

/** Recognizes small circular wheel strokes. */
export function analyzeCircle(points: Point[]): CircleAnalysis {
  const bbox = getBoundingBox(points);
  const empty: CircleAnalysis = {
    isCircle: false,
    cx: bbox.cx,
    cy: bbox.cy,
    radius: Math.max(bbox.width, bbox.height) / 2,
    bbox,
  };

  if (points.length < 8) return empty;
  const maxDim = Math.max(bbox.width, bbox.height);
  const minDim = Math.min(bbox.width, bbox.height);
  if (minDim < 16 || maxDim > 110) return empty;
  if (minDim / maxDim < 0.52) return empty;

  const sampled = resamplePoints(points, 5);
  let sumX = 0;
  let sumY = 0;
  for (const p of sampled) {
    sumX += p.x;
    sumY += p.y;
  }
  const cx = sumX / sampled.length;
  const cy = sumY / sampled.length;

  const radii = sampled.map((p) => Math.hypot(p.x - cx, p.y - cy));
  const meanR = radii.reduce((acc, r) => acc + r, 0) / radii.length;
  if (meanR < 7) return empty;

  const variance = radii.reduce((acc, r) => acc + (r - meanR) ** 2, 0) / radii.length;
  const stdDev = Math.sqrt(variance);
  if (stdDev / meanR > 0.34) return empty;

  // Reject sharp-cornered rectangles/squares that touch 3+ bounding-box corners.
  const corners: Array<[number, number]> = [
    [bbox.minX, bbox.minY],
    [bbox.maxX, bbox.minY],
    [bbox.minX, bbox.maxY],
    [bbox.maxX, bbox.maxY],
  ];
  let cornersTouched = 0;
  for (const [cxCorner, cyCorner] of corners) {
    let minD = Infinity;
    for (const p of points) {
      const d = Math.hypot(p.x - cxCorner, p.y - cyCorner);
      if (d < minD) minD = d;
    }
    if (minD <= 0.11 * bbox.diag) cornersTouched++;
  }
  if (cornersTouched >= 3) return empty;

  const start = points[0];
  const end = points[points.length - 1];
  const closeDist = Math.hypot(end.x - start.x, end.y - start.y);

  // Measure total winding angle around centroid to handle spirals/overdrawn circles.
  let totalAngle = 0;
  for (let i = 1; i < sampled.length; i++) {
    const a1 = Math.atan2(sampled[i - 1].y - cy, sampled[i - 1].x - cx);
    const a2 = Math.atan2(sampled[i].y - cy, sampled[i].x - cx);
    let diff = a2 - a1;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    totalAngle += diff;
  }

  const isClosedOrWrapped = closeDist <= 0.65 * maxDim || Math.abs(totalAngle) >= 4.2;
  if (!isClosedOrWrapped) return empty;

  return {
    isCircle: true,
    cx,
    cy,
    radius: meanR,
    bbox,
  };
}

/** Recognizes a closed box/polygon or an open U-shaped boat hull. */
export function analyzeBoxOrBoat(points: Point[]): BoxOrBoatAnalysis {
  const bbox = getBoundingBox(points);
  const empty: BoxOrBoatAnalysis = { isBoxOrBoat: false, shape: 'box', bbox };
  if (points.length < 6) return empty;
  if (bbox.width < 40 || bbox.height < 18) return empty;

  const aspect = bbox.width / bbox.height;
  if (aspect < 0.45 || aspect > 5.5) return empty;

  const start = points[0];
  const end = points[points.length - 1];
  const closeDist = Math.hypot(end.x - start.x, end.y - start.y);
  const isClosed = closeDist <= 0.55 * bbox.diag;

  const isOpenUHull =
    !isClosed &&
    start.y <= bbox.minY + 0.48 * bbox.height &&
    end.y <= bbox.minY + 0.48 * bbox.height &&
    Math.abs(end.x - start.x) >= 0.5 * bbox.width &&
    points.some((p) => p.y >= bbox.maxY - 0.18 * bbox.height);

  if (!isClosed && !isOpenUHull) return empty;

  // Distinguish boat hull (wider top than bottom, or open U-hull) from rectangular box.
  const topBandMaxY = bbox.minY + bbox.height * 0.35;
  const botBandMinY = bbox.maxY - bbox.height * 0.35;
  const topPoints = points.filter((p) => p.y <= topBandMaxY);
  const botPoints = points.filter((p) => p.y >= botBandMinY);

  let isBoatShape = isOpenUHull;
  if (!isBoatShape && topPoints.length >= 2 && botPoints.length >= 2) {
    const topSpan =
      Math.max(...topPoints.map((p) => p.x)) - Math.min(...topPoints.map((p) => p.x));
    const botSpan =
      Math.max(...botPoints.map((p) => p.x)) - Math.min(...botPoints.map((p) => p.x));
    if (topSpan > botSpan * 1.18) {
      isBoatShape = true;
    }
  }

  return {
    isBoxOrBoat: true,
    shape: isBoatShape ? 'boat' : 'box',
    bbox,
  };
}

export interface LineAnalysis {
  isLine: boolean;
  start: Point;
  end: Point;
  length: number;
  angleFromHorizDeg: number;
  angleFromVertDeg: number;
}

/** Recognizes a relatively straight line stroke and its orientation. */
export function analyzeLine(points: Point[]): LineAnalysis {
  const start = points[0];
  const end = points[points.length - 1];
  if (!start || !end || points.length < 3) {
    return {
      isLine: false,
      start: start ?? { x: 0, y: 0, pressure: 0.5, t: 0 },
      end: end ?? { x: 0, y: 0, pressure: 0.5, t: 0 },
      length: 0,
      angleFromHorizDeg: 0,
      angleFromVertDeg: 90,
    };
  }

  const directLen = Math.hypot(end.x - start.x, end.y - start.y);
  const totalLen = pathLength(points);
  const isLine = directLen >= 65 && totalLen / Math.max(1, directLen) <= 1.24;
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  const angleFromHorizDeg = (Math.atan2(dy, Math.max(1e-4, dx)) * 180) / Math.PI;

  return {
    isLine,
    start,
    end,
    length: directLen,
    angleFromHorizDeg,
    angleFromVertDeg: 90 - angleFromHorizDeg,
  };
}

export interface TriangleWedgeAnalysis {
  isWedge: boolean;
  direction: 'down-right' | 'down-left';
  angleDeg: number;
  length: number;
  x: number;
  y: number;
}

/** Recognizes a closed right-triangle wedge representing an inclined plane. */
export function analyzeTriangleWedge(points: Point[]): TriangleWedgeAnalysis {
  const bbox = getBoundingBox(points);
  const empty: TriangleWedgeAnalysis = {
    isWedge: false,
    direction: 'down-right',
    angleDeg: 30,
    length: 260,
    x: bbox.minX,
    y: bbox.maxY,
  };
  if (points.length < 8) return empty;
  if (bbox.width < 90 || bbox.height < 40) return empty;

  const start = points[0];
  const end = points[points.length - 1];
  if (Math.hypot(end.x - start.x, end.y - start.y) > 0.48 * bbox.diag) return empty;

  const minCornerDist = (cx: number, cy: number) => {
    let best = Infinity;
    for (const p of points) {
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < best) best = d;
    }
    return best;
  };

  const dTL = minCornerDist(bbox.minX, bbox.minY);
  const dTR = minCornerDist(bbox.maxX, bbox.minY);
  const dBL = minCornerDist(bbox.minX, bbox.maxY);
  const dBR = minCornerDist(bbox.maxX, bbox.maxY);

  if (dBL > 0.26 * bbox.diag || dBR > 0.26 * bbox.diag) return empty;

  const isDownRight = dTL <= 0.26 * bbox.diag && dTR >= 0.34 * bbox.diag;
  const isDownLeft = dTR <= 0.26 * bbox.diag && dTL >= 0.34 * bbox.diag;
  if (!isDownRight && !isDownLeft) return empty;

  const angleDeg = Math.max(
    10,
    Math.min(60, Math.round((Math.atan2(bbox.height, bbox.width) * 180) / Math.PI))
  );
  const length = Math.max(150, Math.min(420, Math.hypot(bbox.width, bbox.height)));

  return {
    isWedge: true,
    direction: isDownRight ? 'down-right' : 'down-left',
    angleDeg,
    length,
    x: bbox.minX,
    y: bbox.maxY,
  };
}

export interface SinglePendulumAnalysis {
  isPendulum: boolean;
  pivotX: number;
  pivotY: number;
  bobX: number;
  bobY: number;
  bobRadius: number;
}

/**
 * Recognizes a single continuous stroke drawn downward from a pivot and ending
 * in a small circular bob loop.
 */
export function analyzeSingleStrokePendulum(points: Point[]): SinglePendulumAnalysis {
  const empty: SinglePendulumAnalysis = {
    isPendulum: false,
    pivotX: 0,
    pivotY: 0,
    bobX: 0,
    bobY: 0,
    bobRadius: 16,
  };
  if (points.length < 14) return empty;

  const start = points[0];
  const minSplit = Math.max(3, Math.floor(points.length * 0.2));
  const maxSplit = Math.floor(points.length * 0.78);

  for (let split = minSplit; split <= maxSplit; split++) {
    const head = points.slice(0, split + 1);
    const tail = points.slice(split);
    if (tail.length < 7) continue;

    const headEnd = head[head.length - 1];
    const headDirect = Math.hypot(headEnd.x - start.x, headEnd.y - start.y);
    if (headEnd.y - start.y < 55 || headDirect < 60) continue;
    if (pathLength(head) / headDirect > 1.28) continue;

    const tailBox = getBoundingBox(tail);
    const maxDim = Math.max(tailBox.width, tailBox.height);
    const minDim = Math.min(tailBox.width, tailBox.height);
    if (minDim < 14 || maxDim > 84 || minDim / maxDim < 0.48) continue;

    const sampled = resamplePoints(tail, 5);
    const cx = sampled.reduce((s, p) => s + p.x, 0) / sampled.length;
    const cy = sampled.reduce((s, p) => s + p.y, 0) / sampled.length;
    const radii = sampled.map((p) => Math.hypot(p.x - cx, p.y - cy));
    const meanR = radii.reduce((s, r) => s + r, 0) / radii.length;
    if (meanR < 6) continue;

    const variance = radii.reduce((s, r) => s + (r - meanR) ** 2, 0) / radii.length;
    if (Math.sqrt(variance) / meanR > 0.42) continue;

    let totalAngle = 0;
    for (let i = 1; i < sampled.length; i++) {
      const a1 = Math.atan2(sampled[i - 1].y - cy, sampled[i - 1].x - cx);
      const a2 = Math.atan2(sampled[i].y - cy, sampled[i].x - cx);
      let diff = a2 - a1;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      totalAngle += diff;
    }

    const tailClose = Math.hypot(
      tail[tail.length - 1].x - tail[0].x,
      tail[tail.length - 1].y - tail[0].y
    );
    if (Math.abs(totalAngle) < 3.4 && tailClose > 0.65 * maxDim) continue;
    if (Math.hypot(cx - headEnd.x, cy - headEnd.y) > Math.max(40, meanR * 2.2)) continue;

    return {
      isPendulum: true,
      pivotX: start.x,
      pivotY: start.y,
      bobX: cx,
      bobY: cy,
      bobRadius: Math.max(12, Math.min(26, meanR)),
    };
  }

  return empty;
}
