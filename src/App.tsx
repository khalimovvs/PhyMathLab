import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CanvasControls } from './components/CanvasControls';
import { FloatingToolbar } from './components/FloatingToolbar';
import { ParameterPanel } from './components/ParameterPanel';
import { RecognitionToast } from './components/RecognitionToast';
import { WhiteboardCanvas } from './components/WhiteboardCanvas';
import { usePointerDrawing } from './hooks/usePointerDrawing';
import { useSimulationLoop } from './hooks/useSimulationLoop';
import { PhysicsWorld } from './physics/physicsWorld';
import {
  getBlockPoseOnRamp,
  getPendulumBobPosition,
  getRampGeometry,
} from './physics/rampGeometry';
import type {
  BackgroundMode,
  BoardImage,
  FloatingEntity,
  PendulumEntity,
  PenSettings,
  PhysicsEntity,
  Point,
  RampBlockEntity,
  RampEntity,
  SimulationParams,
  Stroke,
  ToastMessage,
  ToolType,
  VectorVisibility,
  VehicleEntity,
  ViewportTransform,
  WaterZone,
  WhiteboardSnapshot,
} from './types/whiteboard';

const DEFAULT_PARAMS: SimulationParams = {
  waveHeight: 16,
  mass: 2.5,
  velocity: 3.5,
};

const DEFAULT_PEN_SETTINGS: PenSettings = {
  color: '#111827',
  thickness: 'medium',
};

const DEFAULT_VECTOR_VISIBILITY: VectorVisibility = {
  velocity: true,
  gravity: true,
  buoyancy: true,
  normal: true,
  friction: true,
  tension: true,
};

const DEFAULT_VIEWPORT: ViewportTransform = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
};

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.5;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resetEntityFromSnapshot(
  entity: PhysicsEntity,
  snapshotEntities: PhysicsEntity[] | null
): PhysicsEntity {
  const snap = snapshotEntities?.find((s) => s.id === entity.id);
  const src = snap ?? entity;

  if (src.type === 'water' || src.type === 'ramp') {
    return { ...src };
  }
  if (src.type === 'boat') {
    return {
      ...src,
      x: src.initialX,
      y: src.initialY,
      angle: src.initialAngle,
      vx: 0,
      vy: 0,
      fg: 0,
      fa: 0,
      submergedRatio: 0,
      buoyancyCenterX: src.initialX,
    };
  }
  if (src.type === 'ramp-block') {
    return {
      ...src,
      x: src.initialX,
      y: src.initialY,
      angle: src.initialAngle,
      vx: 0,
      vy: 0,
      fg: 0,
      normalForce: 0,
      frictionForce: 0,
      onRamp: true,
    };
  }
  if (src.type === 'pendulum') {
    const pose = getPendulumBobPosition(
      src.pivotX,
      src.pivotY,
      src.lengthM,
      src.initialAngleDeg
    );
    return {
      ...src,
      bobX: pose.bobX,
      bobY: pose.bobY,
      angleRad: pose.angleRad,
      vx: 0,
      vy: 0,
      fg: 0,
      tension: 0,
      tensionDirX: -Math.sin(pose.angleRad),
      tensionDirY: -Math.cos(pose.angleRad),
    };
  }
  const wheelY = src.initialRoadY - src.wheelRadius;
  return {
    ...src,
    roadY: src.initialRoadY,
    x: src.initialX,
    y: src.initialY,
    angle: src.initialAngle,
    wheels: [
      {
        x: src.initialX - src.wheelOffsetX,
        y: wheelY,
        angle: 0,
        radius: src.wheelRadius,
      },
      {
        x: src.initialX + src.wheelOffsetX,
        y: wheelY,
        angle: 0,
        radius: src.wheelRadius,
      },
    ],
    vx: 0,
    vy: 0,
    fg: 0,
    fa: 0,
    direction: 1,
  };
}

export default function App() {
  const [tool, setTool] = useState<ToolType>('smart');
  const [penSettings, setPenSettings] = useState<PenSettings>(DEFAULT_PEN_SETTINGS);
  const [backgroundMode, setBackgroundMode] = useState<BackgroundMode>('dots');
  const [viewport, setViewport] = useState<ViewportTransform>(DEFAULT_VIEWPORT);
  const [isSpacePanning, setIsSpacePanning] = useState(false);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [vectorVisibility, setVectorVisibility] = useState<VectorVisibility>(
    DEFAULT_VECTOR_VISIBILITY
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasSimulated, setHasSimulated] = useState(false);
  const [isPanelOpen, setIsPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [params, setParams] = useState<SimulationParams>(DEFAULT_PARAMS);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [, setEntityRevision] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<BoardImage[]>([]);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const entitiesRef = useRef<PhysicsEntity[]>([]);
  const cursorRef = useRef<Point | null>(null);
  const canvasSizeRef = useRef({ width: 1280, height: 720 });
  const viewportRef = useRef<ViewportTransform>(DEFAULT_VIEWPORT);
  const paramsRef = useRef<SimulationParams>(DEFAULT_PARAMS);
  const selectedEntityIdRef = useRef<string | null>(null);
  const selectedImageIdRef = useRef<string | null>(null);
  const isSpacePanningRef = useRef(false);
  const spaceDidPanRef = useRef(false);
  const undoStackRef = useRef<WhiteboardSnapshot[]>([]);
  const redoStackRef = useRef<WhiteboardSnapshot[]>([]);
  const simulationStartSnapshotRef = useRef<PhysicsEntity[] | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const physicsWorld = useMemo(() => new PhysicsWorld(), []);

  const showToast = useCallback((text: string, variant: ToastMessage['variant']) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, variant });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const rebuildPhysics = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    physicsWorld.rebuild(entitiesRef.current, paramsRef.current, width, height);
  }, [physicsWorld]);

  const selectEntity = useCallback((id: string | null) => {
    selectedEntityIdRef.current = id;
    setSelectedEntityId(id);
  }, []);

  const selectImage = useCallback((id: string | null) => {
    selectedImageIdRef.current = id;
    setSelectedImageId(id);
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    const snapshot: WhiteboardSnapshot = {
      strokes: structuredClone(strokesRef.current),
      entities: structuredClone(entitiesRef.current),
      images: structuredClone(imagesRef.current),
    };
    undoStackRef.current.push(snapshot);
    if (undoStackRef.current.length > 40) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  }, []);

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;

    redoStackRef.current.push({
      strokes: structuredClone(strokesRef.current),
      entities: structuredClone(entitiesRef.current),
      images: structuredClone(imagesRef.current),
    });

    strokesRef.current = prev.strokes;
    entitiesRef.current = prev.entities;
    imagesRef.current = prev.images;

    if (
      selectedEntityIdRef.current &&
      !prev.entities.some((e) => e.id === selectedEntityIdRef.current)
    ) {
      selectEntity(null);
    }
    if (
      selectedImageIdRef.current &&
      !prev.images.some((img) => img.id === selectedImageIdRef.current)
    ) {
      selectImage(null);
    }
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    setIsPlaying(false);
    setHasSimulated(false);
    simulationStartSnapshotRef.current = null;
    rebuildPhysics();
    setEntityRevision((r) => r + 1);
    showToast('Oxirgi amal bekor qilindi', 'info');
  }, [rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleRedo = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) return;

    undoStackRef.current.push({
      strokes: structuredClone(strokesRef.current),
      entities: structuredClone(entitiesRef.current),
      images: structuredClone(imagesRef.current),
    });

    strokesRef.current = next.strokes;
    entitiesRef.current = next.entities;
    imagesRef.current = next.images;

    if (
      selectedEntityIdRef.current &&
      !next.entities.some((e) => e.id === selectedEntityIdRef.current)
    ) {
      selectEntity(null);
    }
    if (
      selectedImageIdRef.current &&
      !next.images.some((img) => img.id === selectedImageIdRef.current)
    ) {
      selectImage(null);
    }
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    setIsPlaying(false);
    setHasSimulated(false);
    simulationStartSnapshotRef.current = null;
    rebuildPhysics();
    setEntityRevision((r) => r + 1);
    showToast('Amal qayta tiklandi', 'info');
  }, [rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleClear = useCallback(() => {
    if (
      strokesRef.current.length === 0 &&
      entitiesRef.current.length === 0 &&
      imagesRef.current.length === 0
    ) {
      return;
    }
    pushUndoSnapshot();
    strokesRef.current = [];
    activeStrokeRef.current = null;
    entitiesRef.current = [];
    imagesRef.current = [];
    selectEntity(null);
    selectImage(null);
    setIsPlaying(false);
    setHasSimulated(false);
    simulationStartSnapshotRef.current = null;
    rebuildPhysics();
    showToast('Doska tozalandi', 'info');
  }, [pushUndoSnapshot, rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next && !simulationStartSnapshotRef.current) {
        simulationStartSnapshotRef.current = structuredClone(entitiesRef.current);
      }
      if (next) {
        setHasSimulated(true);
      }
      return next;
    });
  }, []);

  const handleResetSimulation = useCallback(() => {
    setIsPlaying(false);
    setHasSimulated(false);
    const snapshot = simulationStartSnapshotRef.current;
    entitiesRef.current = entitiesRef.current.map((ent) =>
      resetEntityFromSnapshot(ent, snapshot)
    );
    simulationStartSnapshotRef.current = null;
    rebuildPhysics();
    setEntityRevision((r) => r + 1);
    showToast('Jismlar boshlang‘ich holatga qaytarildi', 'info');
  }, [rebuildPhysics, showToast]);

  const handleDeleteSelected = useCallback(() => {
    const imgId = selectedImageIdRef.current;
    if (imgId) {
      pushUndoSnapshot();
      imagesRef.current = imagesRef.current.filter((img) => img.id !== imgId);
      selectImage(null);
      setEntityRevision((r) => r + 1);
      showToast('Rasm o‘chirildi', 'info');
      return;
    }

    const id = selectedEntityIdRef.current;
    if (!id) return;
    const exists = entitiesRef.current.some((e) => e.id === id);
    if (!exists) return;

    pushUndoSnapshot();
    entitiesRef.current = entitiesRef.current.filter((e) => e.id !== id);
    selectEntity(null);
    rebuildPhysics();
    setEntityRevision((r) => r + 1);
    showToast('Tanlangan jism o‘chirildi', 'info');
  }, [pushUndoSnapshot, rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleChangeWaveHeight = useCallback((waveHeight: number) => {
    const next = { ...paramsRef.current, waveHeight };
    paramsRef.current = next;
    setParams(next);
  }, []);

  const handleChangeMass = useCallback(
    (mass: number) => {
      const selId = selectedEntityIdRef.current;
      const sel = selId ? entitiesRef.current.find((e) => e.id === selId) : null;

      if (sel && (sel.type === 'boat' || sel.type === 'vehicle')) {
        sel.mass = mass;
        physicsWorld.updateEntityMass(sel);
        setEntityRevision((r) => r + 1);
        return;
      }

      const next = { ...paramsRef.current, mass };
      paramsRef.current = next;
      setParams(next);
      for (const ent of entitiesRef.current) {
        if (ent.type === 'boat' || ent.type === 'vehicle') {
          ent.mass = mass;
        }
      }
      physicsWorld.updateAllMasses(entitiesRef.current);
    },
    [physicsWorld]
  );

  const handleChangeVelocity = useCallback((velocity: number) => {
    const selId = selectedEntityIdRef.current;
    const sel = selId ? entitiesRef.current.find((e) => e.id === selId) : null;

    if (sel && (sel.type === 'boat' || sel.type === 'vehicle')) {
      sel.velocity = velocity;
      setEntityRevision((r) => r + 1);
      return;
    }

    const next = { ...paramsRef.current, velocity };
    paramsRef.current = next;
    setParams(next);
    for (const ent of entitiesRef.current) {
      if (ent.type === 'vehicle') {
        ent.velocity = velocity;
      }
    }
  }, []);

  const getLinkedRampAndBlock = useCallback(() => {
    const selId = selectedEntityIdRef.current;
    const sel = selId ? entitiesRef.current.find((e) => e.id === selId) ?? null : null;
    if (!sel) return { ramp: null, block: null };

    if (sel.type === 'ramp') {
      const block =
        entitiesRef.current.find(
          (e): e is RampBlockEntity => e.type === 'ramp-block' && e.rampId === sel.id
        ) ?? null;
      return { ramp: sel, block };
    }
    if (sel.type === 'ramp-block') {
      const ramp =
        entitiesRef.current.find(
          (e): e is RampEntity => e.type === 'ramp' && e.id === sel.rampId
        ) ?? null;
      return { ramp, block: sel };
    }
    return { ramp: null, block: null };
  }, []);

  const handleChangeRampAngle = useCallback(
    (angleDeg: number) => {
      const { ramp } = getLinkedRampAndBlock();
      if (!ramp) return;
      ramp.angleDeg = clamp(angleDeg, 10, 60);

      for (const ent of entitiesRef.current) {
        if (ent.type === 'ramp-block' && ent.rampId === ramp.id) {
          const pose = getBlockPoseOnRamp(
            ramp,
            ent.initialDistanceAlongRamp,
            ent.width,
            ent.height
          );
          ent.x = pose.x;
          ent.y = pose.y;
          ent.angle = pose.angle;
          ent.initialX = pose.x;
          ent.initialY = pose.y;
          ent.initialAngle = pose.angle;
          ent.vx = 0;
          ent.vy = 0;
        }
      }
      rebuildPhysics();
      setEntityRevision((r) => r + 1);
    },
    [getLinkedRampAndBlock, rebuildPhysics]
  );

  const handleChangeRampFriction = useCallback((friction: number) => {
    const { ramp } = getLinkedRampAndBlock();
    if (!ramp) return;
    ramp.friction = clamp(friction, 0, 1);
    setEntityRevision((r) => r + 1);
  }, [getLinkedRampAndBlock]);

  const handleChangeRampBlockMass = useCallback(
    (mass: number) => {
      const { block } = getLinkedRampAndBlock();
      if (!block) return;
      block.mass = clamp(mass, 0.5, 10);
      physicsWorld.updateEntityMass(block);
      setEntityRevision((r) => r + 1);
    },
    [getLinkedRampAndBlock, physicsWorld]
  );

  const handleChangePendulumLength = useCallback(
    (lengthM: number) => {
      const selId = selectedEntityIdRef.current;
      const sel = selId ? entitiesRef.current.find((e) => e.id === selId) : null;
      if (!sel || sel.type !== 'pendulum') return;

      sel.lengthM = clamp(lengthM, 0.5, 3.0);
      const pose = getPendulumBobPosition(
        sel.pivotX,
        sel.pivotY,
        sel.lengthM,
        sel.initialAngleDeg
      );
      sel.bobX = pose.bobX;
      sel.bobY = pose.bobY;
      sel.angleRad = pose.angleRad;
      sel.vx = 0;
      sel.vy = 0;
      rebuildPhysics();
      setEntityRevision((r) => r + 1);
    },
    [rebuildPhysics]
  );

  const handleChangePendulumMass = useCallback(
    (mass: number) => {
      const selId = selectedEntityIdRef.current;
      const sel = selId ? entitiesRef.current.find((e) => e.id === selId) : null;
      if (!sel || sel.type !== 'pendulum') return;

      sel.mass = clamp(mass, 0.5, 8.0);
      physicsWorld.updateEntityMass(sel);
      setEntityRevision((r) => r + 1);
    },
    [physicsWorld]
  );

  const handleChangePendulumAngle = useCallback(
    (angleDeg: number) => {
      const selId = selectedEntityIdRef.current;
      const sel = selId ? entitiesRef.current.find((e) => e.id === selId) : null;
      if (!sel || sel.type !== 'pendulum') return;

      sel.initialAngleDeg = clamp(angleDeg, -75, 75);
      const pose = getPendulumBobPosition(
        sel.pivotX,
        sel.pivotY,
        sel.lengthM,
        sel.initialAngleDeg
      );
      sel.bobX = pose.bobX;
      sel.bobY = pose.bobY;
      sel.angleRad = pose.angleRad;
      sel.vx = 0;
      sel.vy = 0;
      sel.tensionDirX = -Math.sin(pose.angleRad);
      sel.tensionDirY = -Math.cos(pose.angleRad);
      rebuildPhysics();
      setEntityRevision((r) => r + 1);
    },
    [rebuildPhysics]
  );

  const handleToggleVector = useCallback((key: keyof VectorVisibility) => {
    setVectorVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const updateViewport = useCallback(
    (updater: (prev: ViewportTransform) => ViewportTransform) => {
      const next = updater(viewportRef.current);
      viewportRef.current = next;
      setViewport(next);
    },
    []
  );

  const handleZoomAt = useCallback(
    (screenX: number, screenY: number, nextZoomRaw: number) => {
      updateViewport((prev) => {
        const nextZoom = clamp(Number(nextZoomRaw.toFixed(3)), MIN_ZOOM, MAX_ZOOM);
        if (nextZoom === prev.zoom) return prev;
        const worldX = (screenX - prev.offsetX) / prev.zoom;
        const worldY = (screenY - prev.offsetY) / prev.zoom;
        return {
          zoom: nextZoom,
          offsetX: screenX - worldX * nextZoom,
          offsetY: screenY - worldY * nextZoom,
        };
      });
    },
    [updateViewport]
  );

  const handleWheelZoom = useCallback(
    (screenX: number, screenY: number, deltaY: number) => {
      const factor = deltaY < 0 ? 1.1 : 0.9;
      handleZoomAt(screenX, screenY, viewportRef.current.zoom * factor);
    },
    [handleZoomAt]
  );

  const handleZoomIn = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    handleZoomAt(width / 2, height / 2, viewportRef.current.zoom + 0.15);
  }, [handleZoomAt]);

  const handleZoomOut = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    handleZoomAt(width / 2, height / 2, viewportRef.current.zoom - 0.15);
  }, [handleZoomAt]);

  const handleResetZoom = useCallback(() => {
    updateViewport(() => DEFAULT_VIEWPORT);
  }, [updateViewport]);

  const handlePanBy = useCallback(
    (dxScreen: number, dyScreen: number) => {
      updateViewport((prev) => ({
        ...prev,
        offsetX: prev.offsetX + dxScreen,
        offsetY: prev.offsetY + dyScreen,
      }));
    },
    [updateViewport]
  );

  const handlePinchTransform = useCallback(
    (midX: number, midY: number, dx: number, dy: number, scaleFactor: number) => {
      updateViewport((prev) => {
        const nextZoom = clamp(Number((prev.zoom * scaleFactor).toFixed(3)), MIN_ZOOM, MAX_ZOOM);
        const prevMidWorldX = (midX - dx - prev.offsetX) / prev.zoom;
        const prevMidWorldY = (midY - dy - prev.offsetY) / prev.zoom;
        return {
          zoom: nextZoom,
          offsetX: midX - prevMidWorldX * nextZoom,
          offsetY: midY - prevMidWorldY * nextZoom,
        };
      });
    },
    [updateViewport]
  );

  const getViewportCenterWorld = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    const vp = viewportRef.current;
    return {
      cx: (width / 2 - vp.offsetX) / vp.zoom,
      cy: (height / 2 - vp.offsetY) / vp.zoom,
    };
  }, []);

  const addImageFromFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (!src) return;

        const imgEl = new Image();
        imgEl.onload = () => {
          pushUndoSnapshot();
          const { cx, cy } = getViewportCenterWorld();
          const maxW = Math.min(400, canvasSizeRef.current.width * 0.65);
          const scale = Math.min(1, maxW / Math.max(1, imgEl.naturalWidth));
          const width = Math.max(80, Math.round(imgEl.naturalWidth * scale));
          const height = Math.max(60, Math.round(imgEl.naturalHeight * scale));
          const count = imagesRef.current.length + 1;

          const boardImg: BoardImage = {
            id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            name: `Masala rasmi #${count}`,
            src,
            x: cx - width / 2,
            y: cy - height / 2,
            width,
            height,
            naturalWidth: imgEl.naturalWidth,
            naturalHeight: imgEl.naturalHeight,
          };

          imagesRef.current.push(boardImg);
          selectEntity(null);
          selectImage(boardImg.id);
          setTool('select');
          setEntityRevision((r) => r + 1);
          showToast(`${boardImg.name} doskaga qo‘shildi`, 'success');
        };
        imgEl.src = src;
      };
      reader.readAsDataURL(file);
    },
    [getViewportCenterWorld, pushUndoSnapshot, selectEntity, selectImage, showToast]
  );

  const handleSpawnWaveAndBoat = useCallback(() => {
    pushUndoSnapshot();
    const { cx, cy } = getViewportCenterWorld();
    const waterCount = entitiesRef.current.filter((e) => e.type === 'water').length + 1;
    const boatCount = entitiesRef.current.filter((e) => e.type === 'boat').length + 1;

    const waterWidth = 460;
    const waterY = cy + 60;
    const water: WaterZone = {
      id: `water-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Suv to‘lqini #${waterCount}`,
      type: 'water',
      x: cx - waterWidth / 2,
      y: waterY,
      width: waterWidth,
      height: 240,
      wavelength: 140,
    };

    const boatY = waterY - 36;
    const boat: FloatingEntity = {
      id: `boat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Qayiq #${boatCount}`,
      type: 'boat',
      shape: 'boat',
      initialX: cx,
      initialY: boatY,
      initialAngle: 0,
      width: 112,
      height: 44,
      x: cx,
      y: boatY,
      angle: 0,
      vx: 0,
      vy: 0,
      fg: 0,
      fa: 0,
      mass: paramsRef.current.mass,
      velocity: 0,
      submergedRatio: 0,
      buoyancyCenterX: cx,
    };

    entitiesRef.current.push(water, boat);
    rebuildPhysics();
    selectImage(null);
    selectEntity(boat.id);
    setEntityRevision((r) => r + 1);
    if (window.innerWidth < 768) {
      setIsPanelOpen(false);
    }
    showToast('To‘lqin va qayiq qo‘shildi', 'success');
  }, [getViewportCenterWorld, pushUndoSnapshot, rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleSpawnVehicle = useCallback(() => {
    pushUndoSnapshot();
    const { cx, cy } = getViewportCenterWorld();
    const vehicleCount = entitiesRef.current.filter((e) => e.type === 'vehicle').length + 1;

    const width = 128;
    const height = 46;
    const wheelRadius = 18;
    const wheelOffsetX = 38;
    const roadY = cy + 36;
    const wheelY = roadY - wheelRadius;
    const chassisY = wheelY - height * 0.55;

    const vehicle: VehicleEntity = {
      id: `vehicle-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Aravacha #${vehicleCount}`,
      type: 'vehicle',
      initialX: cx,
      initialY: chassisY,
      initialAngle: 0,
      initialRoadY: roadY,
      width,
      height,
      wheelRadius,
      wheelOffsetX,
      roadY,
      x: cx,
      y: chassisY,
      angle: 0,
      wheels: [
        { x: cx - wheelOffsetX, y: wheelY, angle: 0, radius: wheelRadius },
        { x: cx + wheelOffsetX, y: wheelY, angle: 0, radius: wheelRadius },
      ],
      vx: 0,
      vy: 0,
      fg: 0,
      fa: 0,
      mass: paramsRef.current.mass,
      velocity: paramsRef.current.velocity,
      direction: 1,
    };

    entitiesRef.current.push(vehicle);
    rebuildPhysics();
    selectImage(null);
    selectEntity(vehicle.id);
    setEntityRevision((r) => r + 1);
    if (window.innerWidth < 768) {
      setIsPanelOpen(false);
    }
    showToast(`${vehicle.name} qo‘shildi`, 'success');
  }, [getViewportCenterWorld, pushUndoSnapshot, rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleSpawnRampAndBlock = useCallback(() => {
    pushUndoSnapshot();
    const { cx, cy } = getViewportCenterWorld();
    const rampCount = entitiesRef.current.filter((e) => e.type === 'ramp').length + 1;
    const blockCount = entitiesRef.current.filter((e) => e.type === 'ramp-block').length + 1;

    const ramp: RampEntity = {
      id: `ramp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Qiya tekislik #${rampCount}`,
      type: 'ramp',
      x: cx - 140,
      y: cy + 90,
      length: 280,
      angleDeg: 30,
      direction: 'down-right',
      friction: 0.25,
    };

    const geom = getRampGeometry(ramp);
    ramp.x = cx - geom.base / 2;

    const bw = 48;
    const bh = 32;
    const pose = getBlockPoseOnRamp(ramp, 44, bw, bh);

    const block: RampBlockEntity = {
      id: `ramp-block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Yuk #${blockCount}`,
      type: 'ramp-block',
      rampId: ramp.id,
      initialDistanceAlongRamp: pose.distanceFromTop,
      width: bw,
      height: bh,
      initialX: pose.x,
      initialY: pose.y,
      initialAngle: pose.angle,
      x: pose.x,
      y: pose.y,
      angle: pose.angle,
      vx: 0,
      vy: 0,
      mass: paramsRef.current.mass,
      fg: 0,
      normalForce: 0,
      frictionForce: 0,
      frictionDirX: -geom.tx,
      frictionDirY: -geom.ty,
      normalDirX: geom.nx,
      normalDirY: geom.ny,
      onRamp: true,
    };

    entitiesRef.current.push(ramp, block);
    rebuildPhysics();
    selectImage(null);
    selectEntity(block.id);
    setEntityRevision((r) => r + 1);
    if (window.innerWidth < 768) {
      setIsPanelOpen(false);
    }
    showToast('Qiya tekislik va yuk qo‘shildi', 'success');
  }, [getViewportCenterWorld, pushUndoSnapshot, rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleSpawnPendulum = useCallback(() => {
    pushUndoSnapshot();
    const { cx, cy } = getViewportCenterWorld();
    const pendCount = entitiesRef.current.filter((e) => e.type === 'pendulum').length + 1;

    const pivotX = cx;
    const pivotY = cy - 110;
    const lengthM = 1.6;
    const initialAngleDeg = 35;
    const pose = getPendulumBobPosition(pivotX, pivotY, lengthM, initialAngleDeg);

    const pendulum: PendulumEntity = {
      id: `pendulum-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Matematik mayatnik #${pendCount}`,
      type: 'pendulum',
      pivotX,
      pivotY,
      lengthM,
      initialAngleDeg,
      mass: paramsRef.current.mass,
      bobRadius: 18,
      bobX: pose.bobX,
      bobY: pose.bobY,
      angleRad: pose.angleRad,
      vx: 0,
      vy: 0,
      fg: 0,
      tension: 0,
      tensionDirX: -Math.sin(pose.angleRad),
      tensionDirY: -Math.cos(pose.angleRad),
    };

    entitiesRef.current.push(pendulum);
    rebuildPhysics();
    selectImage(null);
    selectEntity(pendulum.id);
    setEntityRevision((r) => r + 1);
    if (window.innerWidth < 768) {
      setIsPanelOpen(false);
    }
    showToast(`${pendulum.name} qo‘shildi`, 'success');
  }, [getViewportCenterWorld, pushUndoSnapshot, rebuildPhysics, selectEntity, selectImage, showToast]);

  const handleDragEntity = useCallback(
    (entity: PhysicsEntity, dx: number, dy: number) => {
      physicsWorld.moveEntity(entity, dx, dy);
    },
    [physicsWorld]
  );

  const handleDragEntityEnd = useCallback(
    (entity: PhysicsEntity) => {
      if (entity.type === 'water' || entity.type === 'vehicle' || entity.type === 'ramp') {
        rebuildPhysics();
      }
      setEntityRevision((r) => r + 1);
    },
    [rebuildPhysics]
  );

  const handleCanvasResize = useCallback(
    (width: number, height: number) => {
      physicsWorld.rebuild(entitiesRef.current, paramsRef.current, width, height);
    },
    [physicsWorld]
  );

  // Global clipboard image paste (Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            addImageFromFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addImageFromFile]);

  useEffect(() => {
    const isInputTarget = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isInputTarget(e.target)) {
        if (selectedEntityIdRef.current || selectedImageIdRef.current) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (e.code === 'Space' && !isInputTarget(e.target)) {
        e.preventDefault();
        if (!e.repeat) {
          isSpacePanningRef.current = true;
          spaceDidPanRef.current = false;
          setIsSpacePanning(true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const wasSpaceHeld = isSpacePanningRef.current;
        const didPan = spaceDidPanRef.current;
        isSpacePanningRef.current = false;
        spaceDidPanRef.current = false;
        setIsSpacePanning(false);
        if (wasSpaceHeld && !didPan && !isInputTarget(e.target)) {
          e.preventDefault();
          handleTogglePlay();
        }
      }
    };

    const onWindowBlur = () => {
      isSpacePanningRef.current = false;
      spaceDidPanRef.current = false;
      setIsSpacePanning(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [handleDeleteSelected, handleRedo, handleTogglePlay, handleUndo]);

  const pointerHandlers = usePointerDrawing({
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
    onSelectEntity: selectEntity,
    onSelectImage: selectImage,
    onImageChanged: () => setEntityRevision((r) => r + 1),
    onDragEntity: handleDragEntity,
    onDragEntityEnd: handleDragEntityEnd,
    onPanBy: handlePanBy,
    onPinchTransform: handlePinchTransform,
    onSpacePanned: () => {
      spaceDidPanRef.current = true;
    },
    onPushUndoSnapshot: pushUndoSnapshot,
    onEntitiesChanged: rebuildPhysics,
    onToast: showToast,
  });

  useSimulationLoop({
    canvasRef,
    physicsWorld,
    imagesRef,
    selectedImageIdRef,
    strokesRef,
    activeStrokeRef,
    entitiesRef,
    cursorRef,
    canvasSizeRef,
    viewportRef,
    paramsRef,
    selectedEntityIdRef,
    isPlaying,
    showVectors: isPlaying || hasSimulated,
    vectorVisibility,
    backgroundMode,
    tool,
  });

  const selectedEntity = selectedEntityId
    ? entitiesRef.current.find((e) => e.id === selectedEntityId) ?? null
    : null;
  const selectedImage = selectedImageId
    ? imagesRef.current.find((img) => img.id === selectedImageId) ?? null
    : null;
  const { ramp: linkedRamp, block: linkedRampBlock } = getLinkedRampAndBlock();

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-white">
      <WhiteboardCanvas
        canvasRef={canvasRef}
        canvasSizeRef={canvasSizeRef}
        tool={tool}
        isSpacePanning={isSpacePanning}
        onPointerDown={pointerHandlers.handlePointerDown}
        onPointerMove={pointerHandlers.handlePointerMove}
        onPointerUp={pointerHandlers.handlePointerUp}
        onPointerCancel={pointerHandlers.handlePointerCancel}
        onPointerLeave={pointerHandlers.handlePointerLeave}
        onWheelZoom={handleWheelZoom}
        onResize={handleCanvasResize}
      />

      <FloatingToolbar
        tool={tool}
        onSelectTool={setTool}
        penSettings={penSettings}
        onChangePenSettings={setPenSettings}
        onUploadImageFile={addImageFromFile}
        onClear={handleClear}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        canResetSimulation={hasSimulated || isPlaying}
        onResetSimulation={handleResetSimulation}
        hasSelection={selectedEntity !== null || selectedImage !== null}
        onDeleteSelected={handleDeleteSelected}
        isPanelOpen={isPanelOpen}
        onTogglePanel={() => setIsPanelOpen((prev) => !prev)}
      />

      <ParameterPanel
        isOpen={isPanelOpen}
        onOpen={() => setIsPanelOpen(true)}
        onClose={() => setIsPanelOpen(false)}
        params={params}
        selectedEntity={selectedEntity}
        selectedImage={selectedImage}
        linkedRamp={linkedRamp}
        linkedRampBlock={linkedRampBlock}
        onChangeWaveHeight={handleChangeWaveHeight}
        onChangeMass={handleChangeMass}
        onChangeVelocity={handleChangeVelocity}
        onChangeRampAngle={handleChangeRampAngle}
        onChangeRampFriction={handleChangeRampFriction}
        onChangeRampBlockMass={handleChangeRampBlockMass}
        onChangePendulumLength={handleChangePendulumLength}
        onChangePendulumMass={handleChangePendulumMass}
        onChangePendulumAngle={handleChangePendulumAngle}
        onDeselect={() => {
          selectEntity(null);
          selectImage(null);
        }}
        onDeleteSelected={handleDeleteSelected}
        vectorVisibility={vectorVisibility}
        onToggleVector={handleToggleVector}
        onSpawnWaveAndBoat={handleSpawnWaveAndBoat}
        onSpawnVehicle={handleSpawnVehicle}
        onSpawnRampAndBlock={handleSpawnRampAndBlock}
        onSpawnPendulum={handleSpawnPendulum}
        isPlaying={isPlaying}
      />

      <CanvasControls
        backgroundMode={backgroundMode}
        onChangeBackground={setBackgroundMode}
        canUndo={undoCount > 0}
        canRedo={redoCount > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        zoom={viewport.zoom}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetZoom={handleResetZoom}
      />

      <RecognitionToast toast={toast} />
    </main>
  );
}
