export type ToolType = 'select' | 'pen' | 'smart' | 'eraser';

export type BackgroundMode = 'white' | 'grid' | 'dots';

export type PenThickness = 'thin' | 'medium' | 'thick';

export interface PenSettings {
  color: string;
  thickness: PenThickness;
}

export interface ViewportTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface VectorVisibility {
  velocity: boolean;
  gravity: boolean;
  buoyancy: boolean;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface Point {
  x: number;
  y: number;
  pressure: number;
  t: number;
}

export interface Stroke {
  id: string;
  points: Point[];
  color: string;
  width: number;
  kind: 'freehand' | 'pending-smart';
}

export interface WaterZone {
  id: string;
  name: string;
  type: 'water';
  x: number;
  y: number;
  width: number;
  height: number;
  wavelength: number;
}

export interface FloatingEntity {
  id: string;
  name: string;
  type: 'boat';
  shape: 'boat' | 'box';
  initialX: number;
  initialY: number;
  initialAngle: number;
  width: number;
  height: number;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  fg: number;
  fa: number;
  mass: number;
  velocity: number;
  submergedRatio: number;
  buoyancyCenterX: number;
}

export interface WheelState {
  x: number;
  y: number;
  angle: number;
  radius: number;
}

export interface VehicleEntity {
  id: string;
  name: string;
  type: 'vehicle';
  initialX: number;
  initialY: number;
  initialAngle: number;
  initialRoadY: number;
  width: number;
  height: number;
  wheelRadius: number;
  wheelOffsetX: number;
  roadY: number;
  x: number;
  y: number;
  angle: number;
  wheels: [WheelState, WheelState];
  vx: number;
  vy: number;
  fg: number;
  fa: number;
  mass: number;
  velocity: number;
  direction: 1 | -1;
}

export type PhysicsEntity = WaterZone | FloatingEntity | VehicleEntity;

export interface SimulationParams {
  waveHeight: number;
  mass: number;
  velocity: number;
}

export interface WhiteboardSnapshot {
  strokes: Stroke[];
  entities: PhysicsEntity[];
}

export interface ToastMessage {
  id: number;
  text: string;
  variant: 'success' | 'hint' | 'info';
}
