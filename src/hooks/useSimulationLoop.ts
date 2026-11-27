import { useEffect, useRef } from 'react';
import { renderWhiteboard } from '../canvas/whiteboardRenderer';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type {
  BackgroundMode,
  BoardImage,
  PhysicsEntity,
  Point,
  SimulationParams,
  Stroke,
  ToolType,
  VectorVisibility,
  ViewportTransform,
} from '../types/whiteboard';

export interface UseSimulationLoopArgs {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  physicsWorld: PhysicsWorld;
  imagesRef: React.MutableRefObject<BoardImage[]>;
  selectedImageIdRef: React.MutableRefObject<string | null>;
  strokesRef: React.MutableRefObject<Stroke[]>;
  activeStrokeRef: React.MutableRefObject<Stroke | null>;
  entitiesRef: React.MutableRefObject<PhysicsEntity[]>;
  cursorRef: React.MutableRefObject<Point | null>;
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  viewportRef: React.MutableRefObject<ViewportTransform>;
  paramsRef: React.MutableRefObject<SimulationParams>;
  selectedEntityIdRef: React.MutableRefObject<string | null>;
  isPlaying: boolean;
  showVectors: boolean;
  vectorVisibility: VectorVisibility;
  backgroundMode: BackgroundMode;
  tool: ToolType;
}

const FIXED_STEP_MS = 1000 / 60;

/** Drives the 60fps Canvas render loop and fixed-timestep Matter.js physics updates. */
export function useSimulationLoop({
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
  showVectors,
  vectorVisibility,
  backgroundMode,
  tool,
}: UseSimulationLoopArgs): void {
  const waveTimeRef = useRef(0);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;

    const frame = (now: number) => {
      const dtMs = Math.min(50, Math.max(0, now - lastTime));
      lastTime = now;

      waveTimeRef.current += (dtMs / 1000) * (isPlaying ? 1.0 : 0.45);

      if (isPlaying) {
        accumulator += dtMs;
        let substeps = 0;
        while (accumulator >= FIXED_STEP_MS && substeps < 3) {
          physicsWorld.step(entitiesRef.current, paramsRef.current, waveTimeRef.current);
          accumulator -= FIXED_STEP_MS;
          substeps++;
        }
      } else {
        accumulator = 0;
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const { width, height } = canvasSizeRef.current;
          renderWhiteboard(ctx, {
            dpr,
            width,
            height,
            images: imagesRef.current,
            selectedImageId: selectedImageIdRef.current,
            strokes: strokesRef.current,
            activeStroke: activeStrokeRef.current,
            entities: entitiesRef.current,
            params: paramsRef.current,
            waveTimeSec: waveTimeRef.current,
            showVectors,
            vectorVisibility,
            tool,
            cursor: cursorRef.current,
            backgroundMode,
            viewport: viewportRef.current,
            selectedEntityId: selectedEntityIdRef.current,
          });
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [
    activeStrokeRef,
    backgroundMode,
    canvasRef,
    canvasSizeRef,
    cursorRef,
    entitiesRef,
    imagesRef,
    isPlaying,
    paramsRef,
    physicsWorld,
    selectedEntityIdRef,
    selectedImageIdRef,
    showVectors,
    strokesRef,
    tool,
    vectorVisibility,
    viewportRef,
  ]);
}
