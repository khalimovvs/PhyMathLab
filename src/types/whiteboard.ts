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
  normal: boolean;
  friction: boolean;
  tension: boolean;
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

export interface BoardImage {
  id: string;
  name: string;
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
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

export interface RampEntity {
  id: string;
  name: string;
  type: 'ramp';
  /** Bottom-left corner X coordinate of the ramp wedge. */
  x: number;
  /** Bottom base Y coordinate of the ramp wedge. */
  y: number;
  /** Hypotenuse slope length in world px. */
  length: number;
  /** Inclination angle alpha in degrees (10..60). */
  angleDeg: number;
  direction: 'down-right' | 'down-left';
  /** Kinetic/static friction coefficient mu (0.00..1.00). */
  friction: number;
}

export interface RampBlockEntity {
  id: string;
  name: string;
  type: 'ramp-block';
  rampId: string;
  initialDistanceAlongRamp: number;
  width: number;
  height: number;
  initialX: number;
  initialY: number;
  initialAngle: number;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  mass: number;
  fg: number;
  normalForce: number;
  frictionForce: number;
  frictionDirX: number;
  frictionDirY: number;
  normalDirX: number;
  normalDirY: number;
  onRamp: boolean;
}

export interface PendulumEntity {
  id: string;
  name: string;
  type: 'pendulum';
  pivotX: number;
  pivotY: number;
  /** String length in meters (0.5..3.0 m). */
  lengthM: number;
  /** Initial release angle theta in degrees (-75..75). */
  initialAngleDeg: number;
  mass: number;
  bobRadius: number;
  bobX: number;
  bobY: number;
  angleRad: number;
  vx: number;
  vy: number;
  fg: number;
  tension: number;
  tensionDirX: number;
  tensionDirY: number;
}

export type PhysicsEntity =
  | WaterZone
  | FloatingEntity
  | VehicleEntity
  | RampEntity
  | RampBlockEntity
  | PendulumEntity;

export interface SimulationParams {
  waveHeight: number;
  mass: number;
  velocity: number;
}

export interface WhiteboardSnapshot {
  strokes: Stroke[];
  entities: PhysicsEntity[];
  images: BoardImage[];
}

export interface ToastMessage {
  id: number;
  text: string;
  variant: 'success' | 'hint' | 'info';
}
