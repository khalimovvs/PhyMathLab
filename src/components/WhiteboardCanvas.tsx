import { useEffect } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ToolType } from '../types/whiteboard';

interface WhiteboardCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  tool: ToolType;
  isSpacePanning: boolean;
  onPointerDown: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  onPointerLeave: () => void;
  onWheelZoom: (screenX: number, screenY: number, deltaY: number) => void;
  onResize: (width: number, height: number) => void;
}

export function WhiteboardCanvas({
  canvasRef,
  canvasSizeRef,
  tool,
  isSpacePanning,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onWheelZoom,
  onResize,
}: WhiteboardCanvasProps) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = window.devicePixelRatio || 1;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvasSizeRef.current = { width, height };
      onResize(width, height);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(canvas);

    return () => observer.disconnect();
  }, [canvasRef, canvasSizeRef, onResize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      onWheelZoom(e.clientX - rect.left, e.clientY - rect.top, e.deltaY);
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [canvasRef, onWheelZoom]);

  const cursorClass = isSpacePanning
    ? 'cursor-grab active:cursor-grabbing'
    : tool === 'eraser'
      ? 'cursor-none'
      : tool === 'select'
        ? 'cursor-default'
        : 'cursor-crosshair';

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
      className={`block h-full w-full touch-none select-none bg-white ${cursorClass}`}
    />
  );
}
