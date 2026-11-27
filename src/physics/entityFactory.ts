import Matter from 'matter-js';
import type {
  FloatingEntity,
  PendulumEntity,
  RampBlockEntity,
  RampEntity,
  VehicleEntity,
  WaterZone,
} from '../types/whiteboard';
import { getRampGeometry, PENDULUM_PX_PER_M } from './rampGeometry';

const { Bodies, Body, Composite, Constraint } = Matter;

/** Computes the animated sinusoidal water surface Y coordinate at position x. */
export function getWaveSurfaceY(
  water: WaterZone,
  x: number,
  waveHeight: number,
  timeSec: number
): number {
  const k = (2 * Math.PI) / water.wavelength;
  const omega = 2.6;
  return water.y + waveHeight * Math.sin(k * (x - water.x) - omega * timeSec);
}

/** Safely sets mass while scaling rotational inertia proportionally. */
export function setBodyMassSafely(body: Matter.Body, targetMass: number): void {
  const clamped = Math.max(0.15, targetMass);
  const prevMass = body.mass || 1;
  const ratio = clamped / prevMass;
  Body.setMass(body, clamped);
  if (Number.isFinite(body.inertia) && body.inertia > 0 && Number.isFinite(ratio) && ratio > 0) {
    Body.setInertia(body, body.inertia * ratio);
  }
}

/** Creates a Matter.js rigid body for a floating boat hull or box. */
export function createFloatingMatterBody(entity: FloatingEntity): Matter.Body {
  const commonOptions: Matter.IBodyDefinition = {
    frictionAir: 0.015,
    friction: 0.35,
    restitution: 0.12,
    label: entity.id,
  };

  let body: Matter.Body;
  if (entity.shape === 'boat') {
    const hw = entity.width / 2;
    const hh = entity.height / 2;
    const vertices = [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw * 0.64, y: hh },
      { x: -hw * 0.64, y: hh },
    ];
    body = Bodies.fromVertices(entity.x, entity.y, [vertices], commonOptions);
  } else {
    body = Bodies.rectangle(entity.x, entity.y, entity.width, entity.height, {
      ...commonOptions,
      chamfer: { radius: 4 },
    });
  }

  Body.setAngle(body, entity.angle);
  setBodyMassSafely(body, entity.mass);
  return body;
}

export interface VehiclePhysicsBundle {
  composite: Matter.Composite;
  chassis: Matter.Body;
  leftWheel: Matter.Body;
  rightWheel: Matter.Body;
}

/** Creates a Matter.js composite (chassis + 2 constrained wheels) for a vehicle. */
export function createVehicleMatterComposite(entity: VehicleEntity): VehiclePhysicsBundle {
  const group = Body.nextGroup(true);
  const wheelY = entity.roadY - entity.wheelRadius;
  const chassisY = Math.min(entity.y, wheelY - entity.height * 0.45);

  const chassis = Bodies.rectangle(entity.x, chassisY, entity.width, entity.height, {
    collisionFilter: { group },
    chamfer: { radius: 6 },
    frictionAir: 0.01,
    friction: 0.3,
    restitution: 0.1,
    label: `${entity.id}-chassis`,
  });

  const leftWheel = Bodies.circle(
    entity.x - entity.wheelOffsetX,
    wheelY,
    entity.wheelRadius,
    {
      collisionFilter: { group },
      friction: 0.9,
      restitution: 0.15,
      frictionAir: 0.008,
      label: `${entity.id}-wheel-l`,
    }
  );

  const rightWheel = Bodies.circle(
    entity.x + entity.wheelOffsetX,
    wheelY,
    entity.wheelRadius,
    {
      collisionFilter: { group },
      friction: 0.9,
      restitution: 0.15,
      frictionAir: 0.008,
      label: `${entity.id}-wheel-r`,
    }
  );

  Body.setAngle(chassis, entity.angle);
  setBodyMassSafely(chassis, Math.max(0.4, entity.mass * 0.7));
  setBodyMassSafely(leftWheel, Math.max(0.15, entity.mass * 0.15));
  setBodyMassSafely(rightWheel, Math.max(0.15, entity.mass * 0.15));

  const axleLocalY = wheelY - chassisY;
  const leftMount = { x: -entity.wheelOffsetX, y: axleLocalY };
  const rightMount = { x: entity.wheelOffsetX, y: axleLocalY };

  const axLeft = Constraint.create({
    bodyA: chassis,
    pointA: leftMount,
    bodyB: leftWheel,
    stiffness: 0.55,
    damping: 0.25,
    length: 0,
  });

  const axRight = Constraint.create({
    bodyA: chassis,
    pointA: rightMount,
    bodyB: rightWheel,
    stiffness: 0.55,
    damping: 0.25,
    length: 0,
  });

  const braceLeft = Constraint.create({
    bodyA: chassis,
    pointA: { x: 0, y: 0 },
    bodyB: leftWheel,
    stiffness: 0.25,
    damping: 0.2,
    length: Math.hypot(entity.wheelOffsetX, axleLocalY),
  });

  const braceRight = Constraint.create({
    bodyA: chassis,
    pointA: { x: 0, y: 0 },
    bodyB: rightWheel,
    stiffness: 0.25,
    damping: 0.2,
    length: Math.hypot(entity.wheelOffsetX, axleLocalY),
  });

  const composite = Composite.create({
    bodies: [chassis, leftWheel, rightWheel],
    constraints: [axLeft, axRight, braceLeft, braceRight],
  });

  return { composite, chassis, leftWheel, rightWheel };
}

/**
 * Generates static ground segments along `roadY`, leaving open gaps where a
 * water zone intersects the road so vehicles can drive into water naturally.
 */
export function buildRoadSegments(
  roadY: number,
  waterZones: WaterZone[],
  minWorldX: number,
  maxWorldX: number
): Matter.Body[] {
  const gaps = waterZones
    .filter((w) => w.y <= roadY + 24)
    .map((w) => ({ start: w.x, end: w.x + w.width }))
    .sort((a, b) => a.start - b.start);

  const mergedGaps: Array<{ start: number; end: number }> = [];
  for (const gap of gaps) {
    const last = mergedGaps[mergedGaps.length - 1];
    if (!last || gap.start > last.end) {
      mergedGaps.push({ ...gap });
    } else {
      last.end = Math.max(last.end, gap.end);
    }
  }

  const segments: Matter.Body[] = [];
  let cursor = minWorldX;

  for (const gap of mergedGaps) {
    if (gap.end <= cursor) continue;
    const clampedStart = Math.min(gap.start, maxWorldX);
    if (clampedStart > cursor + 8) {
      const segW = clampedStart - cursor;
      segments.push(
        Bodies.rectangle(cursor + segW / 2, roadY + 6, segW, 12, {
          isStatic: true,
          friction: 0.9,
          restitution: 0.05,
        })
      );
    }
    cursor = Math.max(cursor, gap.end);
    if (cursor >= maxWorldX) break;
  }

  if (cursor < maxWorldX - 8) {
    const segW = maxWorldX - cursor;
    segments.push(
      Bodies.rectangle(cursor + segW / 2, roadY + 6, segW, 12, {
        isStatic: true,
        friction: 0.9,
        restitution: 0.05,
      })
    );
  }

  return segments;
}

/** Creates the static triangle wedge and horizontal runout floor for an inclined plane. */
export function createRampMatterBodies(ramp: RampEntity): {
  wedge: Matter.Body;
  floor: Matter.Body;
} {
  const geom = getRampGeometry(ramp);
  const verts =
    ramp.direction === 'down-right'
      ? [geom.top, geom.bottom, geom.rightAngle]
      : [geom.top, geom.rightAngle, geom.bottom];

  const cx = (verts[0].x + verts[1].x + verts[2].x) / 3;
  const cy = (verts[0].y + verts[1].y + verts[2].y) / 3;

  const wedge = Bodies.fromVertices(cx, cy, [verts], {
    isStatic: true,
    friction: 0,
    frictionStatic: 0,
    restitution: 0.02,
    label: ramp.id,
  });

  // Runout floor extending beyond the bottom of the ramp
  const floorWidth = geom.base + 360;
  const floorX =
    ramp.direction === 'down-right'
      ? ramp.x + floorWidth / 2 - 40
      : ramp.x + geom.base - floorWidth / 2 + 40;
  const floor = Bodies.rectangle(floorX, ramp.y + 6, floorWidth, 12, {
    isStatic: true,
    friction: 0,
    frictionStatic: 0,
    restitution: 0.02,
    label: `${ramp.id}-floor`,
  });

  return { wedge, floor };
}

/** Creates a dynamic sliding block on an inclined plane. */
export function createRampBlockMatterBody(block: RampBlockEntity): Matter.Body {
  const body = Bodies.rectangle(block.x, block.y, block.width, block.height, {
    friction: 0,
    frictionStatic: 0,
    frictionAir: 0.002,
    restitution: 0.02,
    label: block.id,
  });
  Body.setAngle(body, block.angle);
  setBodyMassSafely(body, block.mass);
  return body;
}

export interface PendulumPhysicsBundle {
  composite: Matter.Composite;
  bob: Matter.Body;
  constraint: Matter.Constraint;
}

/** Creates a fixed pivot constraint and swinging bob for a simple pendulum. */
export function createPendulumMatterComposite(
  pendulum: PendulumEntity
): PendulumPhysicsBundle {
  const bob = Bodies.circle(pendulum.bobX, pendulum.bobY, pendulum.bobRadius, {
    frictionAir: 0.0012,
    friction: 0.1,
    restitution: 0.2,
    label: `${pendulum.id}-bob`,
  });
  setBodyMassSafely(bob, pendulum.mass);

  const constraint = Constraint.create({
    pointA: { x: pendulum.pivotX, y: pendulum.pivotY },
    bodyB: bob,
    length: pendulum.lengthM * PENDULUM_PX_PER_M,
    stiffness: 1,
    damping: 0,
  });

  const composite = Composite.create({
    bodies: [bob],
    constraints: [constraint],
  });

  return { composite, bob, constraint };
}
