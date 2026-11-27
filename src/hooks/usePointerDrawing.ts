import { useCallback, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { recognizeSmartStroke } from '../recognition/gestureRecognizer';
import type {
  PenSettings,
  PenThickness,
  PhysicsEntity,
  Point,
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
  const inChassis =
    Math.abs(x - entity.x) <= entity.width / 2 + pad &&
    Math.abs(y - entity.y) <= entity.height / 2 + pad + 12;
  const inWheel = entity.wheels.some(
    (w) => Math.hypot(x - w.x, y - w.y) <= w.radius + pad
  );
  return inChassis || inWheel;
}

function findTopEntityAt(entities: PhysicsEntity[], wx: number, wy: number): PhysicsEntity | null {
  // Prefer solid foreground objects (vehicles & boats) over background water zones.
  for (let i = entities.length - 1; i >= 0; i--) {
    if (entities[i].type !== 'water' && hitsEntity(entities[i], wx, wy, 12)) {
      return entities[i];
    }
  }
  for (let i = entities.length - 1; i >= 0; i--) {
    if (entities[i].type === 'water' && hitsEntity(entities[i], wx, wy, 12)) {
      return entities[i];
    }
  }
  return null;
}

function translateEntity(entity: PhysicsEntity, dx: number, dy: number): void {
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

export interface UsePointerDrawingArgs {
  tool: ToolType;
  penSettings: PenSettings;
  strokesRef: React.MutableRefObject<Stroke[]>;
  activeStrokeRef: React.MutableRefObject<Stroke | null>;
  entitiesRef: React.MutableRefObject<PhysicsEntity[]>;
  cursorRef: React.MutableRefObject<Point | null>;
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  viewportRef: React.MutableRefObject<ViewportTransform>;
  paramsRef: React.MutableRefObject<SimulationParams>;
  isSpacePanningRef: React.MutableRefObject<boolean>;
  selectedEntityIdRef: React.MutableRefObject<string | null>;
  onSelectEntity: (id: string | null) => void;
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
  cursorRef,
  canvasSizeRef,
  viewportRef,
  paramsRef,
  isSpacePanningRef,
  selectedEntityIdRef,
  onSelectEntity,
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

  const draggingEntityRef = useRef<PhysicsEntity | null>(null);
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
          draggingEntityRef.current = null;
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
        const hit = findTopEntityAt(entitiesRef.current, worldPt.x, worldPt.y);
        onSelectEntity(hit ? hit.id : null);
        if (hit) {
          draggingEntityRef.current = hit;
          dragLastWorldRef.current = { x: worldPt.x, y: worldPt.y };
          dragSnapshotTakenRef.current = false;
          dragMovedRef.current = false;
        }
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
      isSpacePanningRef,
      onSelectEntity,
      penSettings.color,
      penSettings.thickness,
      toWorldPoint,
      tool,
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
        const entity = draggingEntityRef.current;
        const lastW = dragLastWorldRef.current;
        if (!entity || !lastW) return;

        const dx = worldPt.x - lastW.x;
        const dy = worldPt.y - lastW.y;
        if (Math.hypot(dx, dy) < 0.4) return;

        if (!dragSnapshotTakenRef.current) {
          onPushUndoSnapshot();
          dragSnapshotTakenRef.current = true;
        }
        dragMovedRef.current = true;
        translateEntity(entity, dx, dy);
        onDragEntity(entity, dx, dy);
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
      eraseAt,
      getScreenPoint,
      onDragEntity,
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
        const dragged = draggingEntityRef.current;
        const moved = dragMovedRef.current;
        draggingEntityRef.current = null;
        dragLastWorldRef.current = null;
        dragSnapshotTakenRef.current = false;
        dragMovedRef.current = false;
        if (dragged && moved) {
          onDragEntityEnd(dragged);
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
