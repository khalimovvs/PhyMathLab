import { useCallback, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  getBlockPoseOnRamp,
  getPendulumBobPosition,
  getRampGeometry,
  PENDULUM_PX_PER_M,
  projectPointOntoRamp,
} from '../physics/rampGeometry';
import { recognizeSmartStroke } from '../recognition/gestureRecognizer';
import type {
  BoardImage,
  PendulumEntity,
  PenSettings,
  PenThickness,
  PhysicsEntity,
  Point,
  RampEntity,
  SimulationParams,
  Stroke,
  ToastMessage,
  ToolType,
  ViewportTransform,
} from '../types/whiteboard';

const ERASER_RADIUS = 20;

const THICKNESS_WIDTH: Record<PenThickness, number> = {
  thin: 1.8,
  medium: 3.4,
  thick: 6.0,
};

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function pointInTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): boolean {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-6) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= -0.05 && v >= -0.05 && u + v <= 1.08;
}

function hitsStroke(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const pts = stroke.points;
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) {
      if (Math.hypot(x - pts[0].x, y - pts[0].y) <= radius) return true;
    } else if (
      distToSegment(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= radius
    ) {
      return true;
    }
  }
  return false;
}

function hitsEntity(entity: PhysicsEntity, x: number, y: number, pad = 16): boolean {
  if (entity.type === 'water') {
    return (
      x >= entity.x - 10 &&
      x <= entity.x + entity.width + 10 &&
      y >= entity.y - 28 &&
      y <= entity.y + entity.height
    );
  }
  if (entity.type === 'boat') {
    return (
      Math.abs(x - entity.x) <= entity.width / 2 + pad &&
      Math.abs(y - entity.y) <= entity.height / 2 + pad + 10
    );
  }
  if (entity.type === 'ramp-block') {
    return Math.hypot(x - entity.x, y - entity.y) <= Math.max(entity.width, entity.height) / 2 + pad;
  }
  if (entity.type === 'ramp') {
    const geom = getRampGeometry(entity);
    return (
      pointInTriangle(
        x,
        y,
        geom.rightAngle.x,
        geom.rightAngle.y,
        geom.top.x,
        geom.top.y,
        geom.bottom.x,
        geom.bottom.y
      ) || distToSegment(x, y, geom.top.x, geom.top.y, geom.bottom.x, geom.bottom.y) <= pad
    );
  }
  if (entity.type === 'pendulum') {
    const inBob = Math.hypot(x - entity.bobX, y - entity.bobY) <= entity.bobRadius + pad;
    const inPivot = Math.hypot(x - entity.pivotX, y - entity.pivotY) <= 24;
    const onRod =
      distToSegment(x, y, entity.pivotX, entity.pivotY, entity.bobX, entity.bobY) <= 14;
    return inBob || inPivot || onRod;
  }
  const inChassis =
    Math.abs(x - entity.x) <= entity.width / 2 + pad &&
    Math.abs(y - entity.y) <= entity.height / 2 + pad + 12;
  const inWheel = entity.wheels.some(
    (w) => Math.hypot(x - w.x, y - w.y) <= w.radius + pad
  );
  return inChassis || inWheel;
}

function findTopEntityAt(entities: PhysicsEntity[], wx: number, wy: number): PhysicsEntity | null {
  const foregroundTypes = new Set<PhysicsEntity['type']>([
    'vehicle',
    'boat',
    'ramp-block',
    'pendulum',
  ]);
  for (let i = entities.length - 1; i >= 0; i--) {
    if (foregroundTypes.has(entities[i].type) && hitsEntity(entities[i], wx, wy, 12)) {
      return entities[i];
    }
  }
  for (let i = entities.length - 1; i >= 0; i--) {
    if (!foregroundTypes.has(entities[i].type) && hitsEntity(entities[i], wx, wy, 12)) {
      return entities[i];
    }
  }
  return null;
}

function findTopImageAt(images: BoardImage[], wx: number, wy: number): BoardImage | null {
  for (let i = images.length - 1; i >= 0; i--) {
    const img = images[i];
    if (wx >= img.x && wx <= img.x + img.width && wy >= img.y && wy <= img.y + img.height) {
      return img;
    }
  }
  return null;
}

function translateEntity(
  entity: PhysicsEntity,
  dx: number,
  dy: number,
  allEntities: PhysicsEntity[],
  onAlsoMove?: (other: PhysicsEntity, ox: number, oy: number) => void
): void {
  if (entity.type === 'water') {
    entity.x += dx;
    entity.y += dy;
    return;
  }
  if (entity.type === 'boat') {
    entity.x += dx;
    entity.y += dy;
    entity.initialX += dx;
    entity.initialY += dy;
    entity.buoyancyCenterX += dx;
    return;
  }
  if (entity.type === 'ramp') {
    entity.x += dx;
    entity.y += dy;
    for (const other of allEntities) {
      if (other.type === 'ramp-block' && other.rampId === entity.id) {
        other.x += dx;
        other.y += dy;
        other.initialX += dx;
        other.initialY += dy;
        onAlsoMove?.(other, dx, dy);
      }
    }
    return;
  }
  if (entity.type === 'ramp-block') {
    entity.x += dx;
    entity.y += dy;
    entity.initialX = entity.x;
    entity.initialY = entity.y;
    const ramp = allEntities.find((e): e is RampEntity => e.type === 'ramp' && e.id === entity.rampId);
    if (ramp) {
      const proj = projectPointOntoRamp(ramp, entity.x, entity.y);
      if (proj.withinSpan && Math.abs(proj.signedNormalDist) <= 75) {
        const pose = getBlockPoseOnRamp(ramp, proj.distanceAlong, entity.width, entity.height);
        entity.x = pose.x;
        entity.y = pose.y;
        entity.angle = pose.angle;
        entity.initialX = pose.x;
        entity.initialY = pose.y;
        entity.initialAngle = pose.angle;
        entity.initialDistanceAlongRamp = pose.distanceFromTop;
      }
    }
    return;
  }
  if (entity.type === 'pendulum') {
    entity.pivotX += dx;
    entity.pivotY += dy;
    entity.bobX += dx;
    entity.bobY += dy;
    return;
  }
  entity.x += dx;
  entity.y += dy;
  entity.initialX += dx;
  entity.initialY += dy;
  entity.roadY += dy;
  entity.initialRoadY += dy;
  entity.wheels[0].x += dx;
  entity.wheels[0].y += dy;
  entity.wheels[1].x += dx;
  entity.wheels[1].y += dy;
}

type DragMode =
  | { kind: 'entity'; entity: PhysicsEntity }
  | { kind: 'pendulum-bob'; entity: PendulumEntity }
  | { kind: 'image-move'; image: BoardImage }
  | {
      kind: 'image-resize';
      image: BoardImage;
      startWorldX: number;
      startWidth: number;
    };

export interface UsePointerDrawingArgs {
  tool: ToolType;
  penSettings: PenSettings;
  strokesRef: React.MutableRefObject<Stroke[]>;
  activeStrokeRef: React.MutableRefObject<Stroke | null>;
  entitiesRef: React.MutableRefObject<PhysicsEntity[]>;
  imagesRef: React.MutableRefObject<BoardImage[]>;
  cursorRef: React.MutableRefObject<Point | null>;
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  viewportRef: React.MutableRefObject<ViewportTransform>;
  paramsRef: React.MutableRefObject<SimulationParams>;
  isSpacePanningRef: React.MutableRefObject<boolean>;
  selectedEntityIdRef: React.MutableRefObject<string | null>;
  selectedImageIdRef: React.MutableRefObject<string | null>;
  onSelectEntity: (id: string | null) => void;
  onSelectImage: (id: string | null) => void;
  onImageChanged: () => void;
  onDragEntity: (entity: PhysicsEntity, dx: number, dy: number) => void;
  onDragEntityEnd: (entity: PhysicsEntity) => void;
  onPanBy: (dxScreen: number, dyScreen: number) => void;
  onPinchTransform: (
    midX: number,
    midY: number,
    dx: number,
    dy: number,
    scaleFactor: number
  ) => void;
  onSpacePanned: () => void;
  onPushUndoSnapshot: () => void;
  onEntitiesChanged: () => void;
  onToast: (text: string, variant: ToastMessage['variant']) => void;
}

export function usePointerDrawing({
  tool,
  penSettings,
  strokesRef,
  activeStrokeRef,
  entitiesRef,
  imagesRef,
  cursorRef,
  canvasSizeRef,
  viewportRef,
  paramsRef,
  isSpacePanningRef,
  selectedEntityIdRef,
  selectedImageIdRef,
  onSelectEntity,
  onSelectImage,
  onImageChanged,
  onDragEntity,
  onDragEntityEnd,
  onPanBy,
  onPinchTransform,
  onSpacePanned,
  onPushUndoSnapshot,
  onEntitiesChanged,
  onToast,
}: UsePointerDrawingArgs) {
  const activePointerIdRef = useRef<number | null>(null);
  const eraseSnapshotTakenRef = useRef(false);
  const isPanningDragRef = useRef(false);
  const lastScreenPtRef = useRef<{ x: number; y: number } | null>(null);

  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const isPinchingRef = useRef(false);
  const lastPinchRef = useRef<{ midX: number; midY: number; dist: number } | null>(null);

  const dragModeRef = useRef<DragMode | null>(null);
  const dragLastWorldRef = useRef<{ x: number; y: number } | null>(null);
  const dragSnapshotTakenRef = useRef(false);
  const dragMovedRef = useRef(false);

  const getScreenPoint = useCallback((e: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.5,
      t: performance.now(),
    };
  }, []);

  const toWorldPoint = useCallback(
    (screenPt: Point): Point => {
      const vp = viewportRef.current;
      return {
        x: (screenPt.x - vp.offsetX) / vp.zoom,
        y: (screenPt.y - vp.offsetY) / vp.zoom,
        pressure: screenPt.pressure,
        t: screenPt.t,
      };
    },
    [viewportRef]
  );

  const eraseAt = useCallback(
    (worldPt: Point) => {
      const radius = ERASER_RADIUS / Math.max(0.4, viewportRef.current.zoom);
      const prevStrokeLen = strokesRef.current.length;
      const prevEntityLen = entitiesRef.current.length;

      const nextStrokes = strokesRef.current.filter(
        (s) => !hitsStroke(s, worldPt.x, worldPt.y, radius)
      );
      const nextEntities = entitiesRef.current.filter(
        (ent) => !hitsEntity(ent, worldPt.x, worldPt.y, radius)
      );

      const changed =
        nextStrokes.length !== prevStrokeLen || nextEntities.length !== prevEntityLen;
      if (!changed) return;

      if (!eraseSnapshotTakenRef.current) {
        onPushUndoSnapshot();
        eraseSnapshotTakenRef.current = true;
      }

      strokesRef.current = nextStrokes;
      if (nextEntities.length !== prevEntityLen) {
        if (
          selectedEntityIdRef.current &&
          !nextEntities.some((e) => e.id === selectedEntityIdRef.current)
        ) {
          onSelectEntity(null);
        }
        entitiesRef.current = nextEntities;
        onEntitiesChanged();
      }
    },
    [
      entitiesRef,
      onEntitiesChanged,
      onPushUndoSnapshot,
      onSelectEntity,
      selectedEntityIdRef,
      strokesRef,
      viewportRef,
    ]
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      const screenPt = getScreenPoint(e);
      cursorRef.current = screenPt;

      if (e.pointerType === 'touch') {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        activeTouchesRef.current.set(e.pointerId, { x: screenPt.x, y: screenPt.y });

        if (activeTouchesRef.current.size >= 2) {
          isPinchingRef.current = true;
          activePointerIdRef.current = null;
          activeStrokeRef.current = null;
          dragModeRef.current = null;
          dragLastWorldRef.current = null;
          dragSnapshotTakenRef.current = false;
          dragMovedRef.current = false;
          isPanningDragRef.current = false;
          lastScreenPtRef.current = null;

          const [p1, p2] = Array.from(activeTouchesRef.current.values());
          lastPinchRef.current = {
            midX: (p1.x + p2.x) / 2,
            midY: (p1.y + p2.y) / 2,
            dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
          };
          return;
        }
      }

      const isMiddleMouse = e.button === 1;
      const wantsPan = isSpacePanningRef.current || isMiddleMouse;
      if (!wantsPan && e.button !== 0 && e.pointerType === 'mouse') return;
      if (isPinchingRef.current || activePointerIdRef.current !== null) return;

      e.preventDefault();
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      activePointerIdRef.current = e.pointerId;

      if (wantsPan) {
        isPanningDragRef.current = true;
        lastScreenPtRef.current = { x: screenPt.x, y: screenPt.y };
        return;
      }

      const worldPt = toWorldPoint(screenPt);

      if (tool === 'select') {
        // 1. Selected image resize handle check
        if (selectedImageIdRef.current) {
          const selImg = imagesRef.current.find((img) => img.id === selectedImageIdRef.current);
          if (selImg) {
            const handleDist = Math.hypot(
              worldPt.x - (selImg.x + selImg.width),
              worldPt.y - (selImg.y + selImg.height)
            );
            if (handleDist <= 18 / Math.max(0.4, viewportRef.current.zoom)) {
              dragModeRef.current = {
                kind: 'image-resize',
                image: selImg,
                startWorldX: worldPt.x,
                startWidth: selImg.width,
              };
              dragLastWorldRef.current = { x: worldPt.x, y: worldPt.y };
              dragSnapshotTakenRef.current = false;
              dragMovedRef.current = false;
              return;
            }
          }
        }

        // 2. Physics entity hit-test
        const hitEntity = findTopEntityAt(entitiesRef.current, worldPt.x, worldPt.y);
        if (hitEntity) {
          onSelectImage(null);
          onSelectEntity(hitEntity.id);
          if (
            hitEntity.type === 'pendulum' &&
            Math.hypot(worldPt.x - hitEntity.bobX, worldPt.y - hitEntity.bobY) <=
              hitEntity.bobRadius + 16
          ) {
            dragModeRef.current = { kind: 'pendulum-bob', entity: hitEntity };
          } else {
            dragModeRef.current = { kind: 'entity', entity: hitEntity };
          }
          dragLastWorldRef.current = { x: worldPt.x, y: worldPt.y };
          dragSnapshotTakenRef.current = false;
          dragMovedRef.current = false;
          return;
        }

        // 3. Pasted/uploaded image hit-test
        const hitImg = findTopImageAt(imagesRef.current, worldPt.x, worldPt.y);
        if (hitImg) {
          onSelectEntity(null);
          onSelectImage(hitImg.id);
          dragModeRef.current = { kind: 'image-move', image: hitImg };
          dragLastWorldRef.current = { x: worldPt.x, y: worldPt.y };
          dragSnapshotTakenRef.current = false;
          dragMovedRef.current = false;
          return;
        }

        onSelectEntity(null);
        onSelectImage(null);
        return;
      }

      if (tool === 'eraser') {
        eraseSnapshotTakenRef.current = false;
        eraseAt(worldPt);
        return;
      }

      const baseWidth = THICKNESS_WIDTH[penSettings.thickness];
      const strokeWidth =
        tool === 'smart'
          ? 2.8
          : e.pointerType === 'pen'
            ? baseWidth * (0.7 + Math.min(1, worldPt.pressure) * 0.7)
            : baseWidth;

      activeStrokeRef.current = {
        id: `stroke-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        points: [worldPt],
        color: tool === 'smart' ? '#4f46e5' : penSettings.color,
        width: strokeWidth,
        kind: tool === 'smart' ? 'pending-smart' : 'freehand',
      };
    },
    [
      activeStrokeRef,
      cursorRef,
      entitiesRef,
      eraseAt,
      getScreenPoint,
      imagesRef,
      isSpacePanningRef,
      onSelectEntity,
      onSelectImage,
      penSettings.color,
      penSettings.thickness,
      selectedImageIdRef,
      toWorldPoint,
      tool,
      viewportRef,
    ]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      const screenPt = getScreenPoint(e);
      cursorRef.current = screenPt;

      if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
        activeTouchesRef.current.set(e.pointerId, { x: screenPt.x, y: screenPt.y });
      }

      if (isPinchingRef.current) {
        if (activeTouchesRef.current.size >= 2) {
          const [p1, p2] = Array.from(activeTouchesRef.current.values());
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          const prev = lastPinchRef.current;
          if (prev) {
            const dx = midX - prev.midX;
            const dy = midY - prev.midY;
            const scaleFactor = Math.max(0.7, Math.min(1.4, dist / prev.dist));
            onPinchTransform(midX, midY, dx, dy, scaleFactor);
          }
          lastPinchRef.current = { midX, midY, dist };
        }
        return;
      }

      if (activePointerIdRef.current !== e.pointerId) return;

      if (isPanningDragRef.current) {
        const prev = lastScreenPtRef.current;
        if (prev) {
          const dx = screenPt.x - prev.x;
          const dy = screenPt.y - prev.y;
          if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
            onPanBy(dx, dy);
            onSpacePanned();
          }
        }
        lastScreenPtRef.current = { x: screenPt.x, y: screenPt.y };
        return;
      }

      const worldPt = toWorldPoint(screenPt);

      if (tool === 'select') {
        const drag = dragModeRef.current;
        const lastW = dragLastWorldRef.current;
        if (!drag || !lastW) return;

        const dx = worldPt.x - lastW.x;
        const dy = worldPt.y - lastW.y;
        if (Math.hypot(dx, dy) < 0.4) return;

        if (!dragSnapshotTakenRef.current) {
          onPushUndoSnapshot();
          dragSnapshotTakenRef.current = true;
        }
        dragMovedRef.current = true;

        if (drag.kind === 'image-move') {
          drag.image.x += dx;
          drag.image.y += dy;
          onImageChanged();
        } else if (drag.kind === 'image-resize') {
          const ratio = drag.image.naturalHeight / Math.max(1, drag.image.naturalWidth);
          const nextW = Math.max(
            80,
            Math.min(1400, drag.startWidth + (worldPt.x - drag.startWorldX))
          );
          drag.image.width = nextW;
          drag.image.height = Math.max(40, nextW * ratio);
          onImageChanged();
        } else if (drag.kind === 'pendulum-bob') {
          const p = drag.entity;
          const relX = worldPt.x - p.pivotX;
          const relY = Math.max(20, worldPt.y - p.pivotY);
          const angleDeg = Math.max(
            -75,
            Math.min(75, Math.round((Math.atan2(relX, relY) * 180) / Math.PI))
          );
          const pose = getPendulumBobPosition(p.pivotX, p.pivotY, p.lengthM, angleDeg);
          p.initialAngleDeg = angleDeg;
          p.bobX = pose.bobX;
          p.bobY = pose.bobY;
          p.angleRad = pose.angleRad;
          p.tensionDirX = -Math.sin(pose.angleRad);
          p.tensionDirY = -Math.cos(pose.angleRad);
          onDragEntity(p, 0, 0);
        } else {
          translateEntity(drag.entity, dx, dy, entitiesRef.current, onDragEntity);
          onDragEntity(drag.entity, dx, dy);
        }

        dragLastWorldRef.current = { x: worldPt.x, y: worldPt.y };
        return;
      }

      if (tool === 'eraser') {
        eraseAt(worldPt);
        return;
      }

      const current = activeStrokeRef.current;
      if (!current) return;

      const last = current.points[current.points.length - 1];
      const minStep = 2.2 / Math.max(0.4, viewportRef.current.zoom);
      if (!last || Math.hypot(worldPt.x - last.x, worldPt.y - last.y) >= minStep) {
        current.points.push(worldPt);
      }
    },
    [
      activeStrokeRef,
      cursorRef,
      entitiesRef,
      eraseAt,
      getScreenPoint,
      onDragEntity,
      onImageChanged,
      onPanBy,
      onPinchTransform,
      onPushUndoSnapshot,
      onSpacePanned,
      toWorldPoint,
      tool,
      viewportRef,
    ]
  );

  const finishStroke = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (e.pointerType === 'touch') {
        activeTouchesRef.current.delete(e.pointerId);
        if (isPinchingRef.current) {
          if (activeTouchesRef.current.size < 2) {
            lastPinchRef.current = null;
          }
          if (activeTouchesRef.current.size === 0) {
            isPinchingRef.current = false;
          }
          return;
        }
      }

      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;

      if (isPanningDragRef.current) {
        isPanningDragRef.current = false;
        lastScreenPtRef.current = null;
        return;
      }

      if (tool === 'select') {
        const drag = dragModeRef.current;
        const moved = dragMovedRef.current;
        dragModeRef.current = null;
        dragLastWorldRef.current = null;
        dragSnapshotTakenRef.current = false;
        dragMovedRef.current = false;
        if (drag && moved && (drag.kind === 'entity' || drag.kind === 'pendulum-bob')) {
          onDragEntityEnd(drag.entity);
        }
        return;
      }

      if (tool === 'eraser') {
        eraseSnapshotTakenRef.current = false;
        return;
      }

      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      if (!finished || finished.points.length < 2) return;

      onPushUndoSnapshot();

      if (tool === 'pen') {
        strokesRef.current.push({ ...finished, kind: 'freehand' });
        return;
      }

      const pending = strokesRef.current.filter((s) => s.kind === 'pending-smart');
      const { width, height } = canvasSizeRef.current;
      const vp = viewportRef.current;
      const worldBounds = {
        minX: -vp.offsetX / vp.zoom,
        maxX: (width - vp.offsetX) / vp.zoom,
        minY: -vp.offsetY / vp.zoom,
        maxY: (height - vp.offsetY) / vp.zoom,
      };

      const result = recognizeSmartStroke(
        finished,
        pending,
        entitiesRef.current,
        paramsRef.current,
        worldBounds
      );

      if (result.kind === 'pending') {
        strokesRef.current.push({ ...finished, kind: 'pending-smart' });
        onToast(result.hint, 'hint');
      } else if (result.kind === 'freehand') {
        strokesRef.current.push({ ...finished, kind: 'freehand', color: '#334155' });
        onToast(result.hint, 'info');
      } else {
        if (result.consumedPendingIds.length > 0) {
          const consumedSet = new Set(result.consumedPendingIds);
          strokesRef.current = strokesRef.current.filter((s) => !consumedSet.has(s.id));
        }
        entitiesRef.current.push(result.entity);
        onEntitiesChanged();
        onSelectImage(null);
        onSelectEntity(result.entity.id);
        onToast(result.message, 'success');
      }
    },
    [
      activeStrokeRef,
      canvasSizeRef,
      entitiesRef,
      onDragEntityEnd,
      onEntitiesChanged,
      onPushUndoSnapshot,
      onSelectEntity,
      onSelectImage,
      onToast,
      paramsRef,
      strokesRef,
      tool,
      viewportRef,
    ]
  );

  const handlePointerLeave = useCallback(() => {
    if (activePointerIdRef.current === null) {
      cursorRef.current = null;
    }
  }, [cursorRef]);

  return {
    handlePointerDown,
    handlePointerMove,
    handlePointerUp: finishStroke,
    handlePointerCancel: finishStroke,
    handlePointerLeave,
  };
}

export { PENDULUM_PX_PER_M };
