import { getWaveSurfaceY } from '../physics/entityFactory';
import type {
  BackgroundMode,
  FloatingEntity,
  PhysicsEntity,
  Point,
  SimulationParams,
  Stroke,
  ToolType,
  VectorVisibility,
  VehicleEntity,
  ViewportTransform,
  WaterZone,
} from '../types/whiteboard';
import { drawEntityVectors } from './vectorRenderer';

export interface RenderState {
  dpr: number;
  width: number;
  height: number;
  strokes: Stroke[];
  activeStroke: Stroke | null;
  entities: PhysicsEntity[];
  params: SimulationParams;
  waveTimeSec: number;
  showVectors: boolean;
  vectorVisibility: VectorVisibility;
  tool: ToolType;
  cursor: Point | null;
  backgroundMode: BackgroundMode;
  viewport: ViewportTransform;
  selectedEntityId: string | null;
}

function drawSmoothStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.kind === 'pending-smart') {
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 5]);
  } else {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  if (pts.length === 1) {
    ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
  } else if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  ctx.stroke();
  ctx.restore();
}

function drawBackgroundPattern(
  ctx: CanvasRenderingContext2D,
  mode: BackgroundMode,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  zoom: number
): void {
  if (mode === 'white') return;

  const spacing = 28;
  const startX = Math.floor(minX / spacing) * spacing;
  const startY = Math.floor(minY / spacing) * spacing;

  ctx.save();
  if (mode === 'dots') {
    ctx.fillStyle = '#cbd5e1';
    const r = Math.min(1.8, Math.max(0.75, 1.05 / Math.sqrt(zoom)));
    for (let x = startX; x <= maxX; x += spacing) {
      for (let y = startY; y <= maxY; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const major = spacing * 5;
    ctx.lineWidth = 1 / zoom;

    ctx.strokeStyle = '#eef2f6';
    ctx.beginPath();
    for (let x = startX; x <= maxX; x += spacing) {
      if (Math.round(x) % major === 0) continue;
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = startY; y <= maxY; y += spacing) {
      if (Math.round(y) % major === 0) continue;
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();

    const startMajorX = Math.floor(minX / major) * major;
    const startMajorY = Math.floor(minY / major) * major;
    ctx.strokeStyle = '#dbe3ee';
    ctx.beginPath();
    for (let x = startMajorX; x <= maxX; x += major) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = startMajorY; y <= maxY; y += major) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawFloatingBody(ctx: CanvasRenderingContext2D, entity: FloatingEntity): void {
  ctx.save();
  ctx.translate(entity.x, entity.y);
  ctx.rotate(entity.angle);

  const hw = entity.width / 2;
  const hh = entity.height / 2;

  if (entity.shape === 'boat') {
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw * 0.64, hh);
    ctx.lineTo(-hw * 0.64, hh);
    ctx.closePath();
    ctx.fillStyle = '#fef3c7';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    const cabinW = entity.width * 0.36;
    const cabinH = Math.max(10, entity.height * 0.34);
    ctx.beginPath();
    ctx.roundRect(-cabinW / 2, -hh - cabinH + 2, cabinW, cabinH, [4, 4, 0, 0]);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#334155';
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, entity.width, entity.height, 6);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  ctx.restore();
}

function drawRoadTrack(
  ctx: CanvasRenderingContext2D,
  roadY: number,
  waterZones: WaterZone[],
  minX: number,
  maxX: number
): void {
  const gaps = waterZones
    .filter((w) => w.y <= roadY + 24)
    .map((w) => ({ start: w.x, end: w.x + w.width }))
    .sort((a, b) => a.start - b.start);

  ctx.save();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;

  let cursor = minX;
  for (const gap of gaps) {
    if (gap.end <= cursor) continue;
    const clampedStart = Math.min(gap.start, maxX);
    if (clampedStart > cursor + 8) {
      ctx.beginPath();
      ctx.moveTo(cursor, roadY);
      ctx.lineTo(clampedStart, roadY);
      ctx.stroke();
    }
    cursor = Math.max(cursor, gap.end);
    if (cursor >= maxX) break;
  }
  if (cursor < maxX - 8) {
    ctx.beginPath();
    ctx.moveTo(cursor, roadY);
    ctx.lineTo(maxX, roadY);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVehicle(ctx: CanvasRenderingContext2D, entity: VehicleEntity): void {
  ctx.save();
  ctx.translate(entity.x, entity.y);
  ctx.rotate(entity.angle);

  const hw = entity.width / 2;
  const hh = entity.height / 2;

  ctx.beginPath();
  ctx.roundRect(-hw, -hh, entity.width, entity.height, 8);
  ctx.fillStyle = '#dbeafe';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#1e3a8a';
  ctx.stroke();

  const roofW = entity.width * 0.52;
  const roofH = Math.max(10, entity.height * 0.34);
  ctx.beginPath();
  ctx.roundRect(-roofW / 2, -hh - roofH + 2, roofW, roofH, [5, 5, 0, 0]);
  ctx.fillStyle = '#eff6ff';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#1e3a8a';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#1e3a8a';
  ctx.fill();

  ctx.restore();

  for (const wheel of entity.wheels) {
    ctx.save();
    ctx.translate(wheel.x, wheel.y);
    ctx.rotate(wheel.angle);

    ctx.beginPath();
    ctx.arc(0, 0, wheel.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (wheel.radius - 3), Math.sin(a) * (wheel.radius - 3));
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, Math.max(3, wheel.radius * 0.28), 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();

    ctx.restore();
  }
}

function drawWaterZone(
  ctx: CanvasRenderingContext2D,
  water: WaterZone,
  waveHeight: number,
  timeSec: number
): void {
  const step = 10;
  const xEnd = water.x + water.width;
  const yBottom = water.y + water.height;

  ctx.save();

  ctx.beginPath();
  ctx.moveTo(water.x, yBottom);
  for (let x = water.x; x <= xEnd; x += step) {
    const y = getWaveSurfaceY(water, x + 22, waveHeight * 0.72, timeSec * 0.8 + 1.1);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(xEnd, getWaveSurfaceY(water, xEnd + 22, waveHeight * 0.72, timeSec * 0.8 + 1.1));
  ctx.lineTo(xEnd, yBottom);
  ctx.closePath();
  ctx.fillStyle = 'rgba(14, 165, 233, 0.11)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(water.x, yBottom);
  for (let x = water.x; x <= xEnd; x += step) {
    ctx.lineTo(x, getWaveSurfaceY(water, x, waveHeight, timeSec));
  }
  ctx.lineTo(xEnd, getWaveSurfaceY(water, xEnd, waveHeight, timeSec));
  ctx.lineTo(xEnd, yBottom);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, water.y - waveHeight, 0, yBottom);
  grad.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
  grad.addColorStop(1, 'rgba(2, 132, 199, 0.18)');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  for (let x = water.x; x <= xEnd; x += step) {
    const y = getWaveSurfaceY(water, x, waveHeight, timeSec);
    if (x === water.x) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineTo(xEnd, getWaveSurfaceY(water, xEnd, waveHeight, timeSec));
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(water.x, water.y);
  ctx.lineTo(xEnd, water.y);
  ctx.strokeStyle = 'rgba(2, 132, 199, 0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

function drawSelectionHighlight(ctx: CanvasRenderingContext2D, entity: PhysicsEntity): void {
  ctx.save();
  ctx.strokeStyle = '#4f46e5';
  ctx.fillStyle = 'rgba(79, 70, 229, 0.05)';
  ctx.lineWidth = 1.6;

  const drawHandles = (x: number, y: number, w: number, h: number) => {
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    const corners: Array<[number, number]> = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };

  if (entity.type === 'water') {
    drawHandles(entity.x - 4, entity.y - 24, entity.width + 8, entity.height + 24);
  } else if (entity.type === 'boat') {
    ctx.translate(entity.x, entity.y);
    ctx.rotate(entity.angle);
    const pad = 10;
    const cabinExtra = entity.shape === 'boat' ? Math.max(10, entity.height * 0.34) : 0;
    drawHandles(
      -entity.width / 2 - pad,
      -entity.height / 2 - cabinExtra - pad * 0.5,
      entity.width + pad * 2,
      entity.height + cabinExtra + pad * 1.5
    );
  } else {
    const minX = Math.min(
      entity.x - entity.width / 2,
      entity.wheels[0].x - entity.wheels[0].radius,
      entity.wheels[1].x - entity.wheels[1].radius
    );
    const maxX = Math.max(
      entity.x + entity.width / 2,
      entity.wheels[0].x + entity.wheels[0].radius,
      entity.wheels[1].x + entity.wheels[1].radius
    );
    const roofH = Math.max(10, entity.height * 0.34);
    const minY = entity.y - entity.height / 2 - roofH;
    const maxY = Math.max(
      entity.y + entity.height / 2,
      entity.wheels[0].y + entity.wheels[0].radius,
      entity.wheels[1].y + entity.wheels[1].radius
    );
    drawHandles(minX - 10, minY - 8, maxX - minX + 20, maxY - minY + 16);
  }

  ctx.restore();
}

/** Renders the full whiteboard scene for a single animation frame. */
export function renderWhiteboard(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const {
    dpr,
    width,
    height,
    strokes,
    activeStroke,
    entities,
    params,
    waveTimeSec,
    showVectors,
    vectorVisibility,
    tool,
    cursor,
    backgroundMode,
    viewport,
    selectedEntityId,
  } = state;

  // Screen-space white clear
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // World-space transform for pan & zoom
  ctx.setTransform(
    dpr * viewport.zoom,
    0,
    0,
    dpr * viewport.zoom,
    dpr * viewport.offsetX,
    dpr * viewport.offsetY
  );

  const minWX = -viewport.offsetX / viewport.zoom;
  const maxWX = (width - viewport.offsetX) / viewport.zoom;
  const minWY = -viewport.offsetY / viewport.zoom;
  const maxWY = (height - viewport.offsetY) / viewport.zoom;

  drawBackgroundPattern(ctx, backgroundMode, minWX, maxWX, minWY, maxWY, viewport.zoom);

  const waterZones = entities.filter((e): e is WaterZone => e.type === 'water');
  const drawnRoads = new Set<number>();

  for (const entity of entities) {
    if (entity.type === 'vehicle') {
      const roadKey = Math.round(entity.roadY);
      if (!drawnRoads.has(roadKey)) {
        drawnRoads.add(roadKey);
        drawRoadTrack(ctx, entity.roadY, waterZones, minWX - 80, maxWX + 80);
      }
    }
  }

  for (const stroke of strokes) {
    drawSmoothStroke(ctx, stroke);
  }
  if (activeStroke) {
    drawSmoothStroke(ctx, activeStroke);
  }

  for (const entity of entities) {
    if (entity.type === 'boat') {
      drawFloatingBody(ctx, entity);
    } else if (entity.type === 'vehicle') {
      drawVehicle(ctx, entity);
    }
  }

  for (const water of waterZones) {
    drawWaterZone(ctx, water, params.waveHeight, waveTimeSec);
  }

  if (selectedEntityId) {
    const selected = entities.find((e) => e.id === selectedEntityId);
    if (selected) {
      drawSelectionHighlight(ctx, selected);
    }
  }

  if (showVectors) {
    for (const entity of entities) {
      if (entity.type === 'boat' || entity.type === 'vehicle') {
        drawEntityVectors(ctx, entity, vectorVisibility);
      }
    }
  }

  // Screen-space eraser cursor ring
  if (tool === 'eraser' && cursor) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, 18, 0, Math.PI * 2);
    ctx.strokeStyle = '#64748b';
    ctx.fillStyle = 'rgba(241, 245, 249, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
