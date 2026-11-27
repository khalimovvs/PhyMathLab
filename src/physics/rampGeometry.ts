import type { RampEntity } from '../types/whiteboard';

export const PENDULUM_PX_PER_M = 110;

export interface RampVertex {
  x: number;
  y: number;
}

export interface RampGeometry {
  angleRad: number;
  base: number;
  height: number;
  rightAngle: RampVertex;
  top: RampVertex;
  bottom: RampVertex;
  /** Unit tangent vector pointing down-slope from top to bottom. */
  tx: number;
  ty: number;
  /** Unit normal vector pointing outward/upward perpendicular to the slope. */
  nx: number;
  ny: number;
  /** Visual & Matter.js rotation angle (radians) for a block resting on the slope. */
  surfaceAngle: number;
}

/**
 * Computes exact right-triangle vertices and local slope basis vectors for a ramp.
 * `(ramp.x, ramp.y)` is the bottom-left corner of the bounding triangle.
 */
export function getRampGeometry(ramp: RampEntity): RampGeometry {
  const angleRad = (ramp.angleDeg * Math.PI) / 180;
  const base = ramp.length * Math.cos(angleRad);
  const height = ramp.length * Math.sin(angleRad);

  if (ramp.direction === 'down-right') {
    const rightAngle = { x: ramp.x, y: ramp.y };
    const top = { x: ramp.x, y: ramp.y - height };
    const bottom = { x: ramp.x + base, y: ramp.y };

    const tx = Math.cos(angleRad);
    const ty = Math.sin(angleRad);
    // Outward normal pointing up-right off the hypotenuse
    const nx = Math.sin(angleRad);
    const ny = -Math.cos(angleRad);

    return {
      angleRad,
      base,
      height,
      rightAngle,
      top,
      bottom,
      tx,
      ty,
      nx,
      ny,
      surfaceAngle: angleRad,
    };
  }

  const rightAngle = { x: ramp.x + base, y: ramp.y };
  const top = { x: ramp.x + base, y: ramp.y - height };
  const bottom = { x: ramp.x, y: ramp.y };

  const tx = -Math.cos(angleRad);
  const ty = Math.sin(angleRad);
  // Outward normal pointing up-left off the hypotenuse
  const nx = -Math.sin(angleRad);
  const ny = -Math.cos(angleRad);

  return {
    angleRad,
    base,
    height,
    rightAngle,
    top,
    bottom,
    tx,
    ty,
    nx,
    ny,
    surfaceAngle: -angleRad,
  };
}

/** Computes a block's center and angle resting flush on the ramp hypotenuse. */
export function getBlockPoseOnRamp(
  ramp: RampEntity,
  distanceFromTop: number,
  blockWidth: number,
  blockHeight: number
): { x: number; y: number; angle: number; distanceFromTop: number } {
  const geom = getRampGeometry(ramp);
  const minS = blockWidth * 0.55;
  const maxS = Math.max(minS, ramp.length - blockWidth * 0.55);
  const s = Math.max(minS, Math.min(maxS, distanceFromTop));
  const offsetN = blockHeight / 2 + 0.5;

  return {
    x: geom.top.x + geom.tx * s + geom.nx * offsetN,
    y: geom.top.y + geom.ty * s + geom.ny * offsetN,
    angle: geom.surfaceAngle,
    distanceFromTop: s,
  };
}

/** Projects a world point onto a ramp's slope tangent & outward normal. */
export function projectPointOntoRamp(
  ramp: RampEntity,
  px: number,
  py: number
): { distanceAlong: number; signedNormalDist: number; withinSpan: boolean } {
  const geom = getRampGeometry(ramp);
  const dx = px - geom.top.x;
  const dy = py - geom.top.y;
  const distanceAlong = dx * geom.tx + dy * geom.ty;
  const signedNormalDist = dx * geom.nx + dy * geom.ny;
  const withinSpan = distanceAlong >= -24 && distanceAlong <= ramp.length + 24;
  return { distanceAlong, signedNormalDist, withinSpan };
}

/** Computes pendulum bob world coordinates from pivot, length (m), and angle (deg). */
export function getPendulumBobPosition(
  pivotX: number,
  pivotY: number,
  lengthM: number,
  angleDeg: number
): { bobX: number; bobY: number; angleRad: number; lengthPx: number } {
  const angleRad = (angleDeg * Math.PI) / 180;
  const lengthPx = lengthM * PENDULUM_PX_PER_M;
  return {
    bobX: pivotX + lengthPx * Math.sin(angleRad),
    bobY: pivotY + lengthPx * Math.cos(angleRad),
    angleRad,
    lengthPx,
  };
}
