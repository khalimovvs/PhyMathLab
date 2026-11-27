import {
  getBlockPoseOnRamp,
  getPendulumBobPosition,
  PENDULUM_PX_PER_M,
  projectPointOntoRamp,
} from '../physics/rampGeometry';
import type {
  FloatingEntity,
  PendulumEntity,
  PhysicsEntity,
  RampBlockEntity,
  RampEntity,
  SimulationParams,
  Stroke,
  VehicleEntity,
  WaterZone,
  WorldBounds,
} from '../types/whiteboard';
import {
  analyzeBoxOrBoat,
  analyzeCircle,
  analyzeLine,
  analyzeSingleStrokePendulum,
  analyzeTriangleWedge,
  analyzeWave,
  type BoxOrBoatAnalysis,
  type CircleAnalysis,
} from './strokeAnalysis';

export type RecognitionResult =
  | {
      kind: 'water' | 'boat' | 'vehicle' | 'ramp' | 'ramp-block' | 'pendulum';
      entity: PhysicsEntity;
      consumedPendingIds: string[];
      message: string;
    }
  | {
      kind: 'pending';
      hint: string;
    }
  | {
      kind: 'freehand';
      hint: string;
    };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function nextEntityNumber(entities: PhysicsEntity[], type: PhysicsEntity['type']): number {
  return entities.filter((e) => e.type === type).length + 1;
}

interface CandidateClassification {
  stroke: Stroke;
  circle: CircleAnalysis;
  box: BoxOrBoatAnalysis;
}

interface VehicleMatch {
  vehicle: VehicleEntity;
  consumedIds: string[];
}

function findVehicleMatch(
  candidates: Stroke[],
  entities: PhysicsEntity[],
  defaultParams: SimulationParams
): VehicleMatch | null {
  if (candidates.length < 3) return null;

  const classified: CandidateClassification[] = candidates.map((stroke) => ({
    stroke,
    circle: analyzeCircle(stroke.points),
    box: analyzeBoxOrBoat(stroke.points),
  }));

  const chassisCandidates = classified.filter(
    (c) =>
      c.box.isBoxOrBoat &&
      c.box.bbox.width >= 52 &&
      c.box.bbox.height >= 20 &&
      c.box.bbox.width / c.box.bbox.height >= 1.1 &&
      !c.circle.isCircle
  );

  const circleCandidates = classified.filter((c) => c.circle.isCircle);
  if (chassisCandidates.length === 0 || circleCandidates.length < 2) return null;

  for (let ci = chassisCandidates.length - 1; ci >= 0; ci--) {
    const ch = chassisCandidates[ci];
    const cb = ch.box.bbox;

    const nearbyWheels = circleCandidates.filter((w) => {
      if (w.stroke.id === ch.stroke.id) return false;
      const inX = w.circle.cx >= cb.minX - 24 && w.circle.cx <= cb.maxX + 24;
      const inY =
        w.circle.cy >= cb.minY + 0.42 * cb.height &&
        w.circle.cy <= cb.maxY + Math.max(50, w.circle.radius * 2.6);
      return inX && inY;
    });

    if (nearbyWheels.length < 2) continue;

    for (let i = 0; i < nearbyWheels.length; i++) {
      for (let j = i + 1; j < nearbyWheels.length; j++) {
        const w1 = nearbyWheels[i];
        const w2 = nearbyWheels[j];
        const sepX = Math.abs(w1.circle.cx - w2.circle.cx);
        const diffY = Math.abs(w1.circle.cy - w2.circle.cy);

        if (sepX < 0.22 * cb.width) continue;
        if (diffY > Math.max(40, cb.height * 0.65)) continue;

        const leftWheel = w1.circle.cx <= w2.circle.cx ? w1.circle : w2.circle;
        const rightWheel = w1.circle.cx <= w2.circle.cx ? w2.circle : w1.circle;

        const width = clamp(cb.width, 72, 220);
        const height = clamp(cb.height, 28, 92);
        const wheelRadius = clamp((leftWheel.radius + rightWheel.radius) / 2, 12, 26);
        const wheelOffsetX = clamp((rightWheel.cx - leftWheel.cx) / 2, width * 0.24, width * 0.42);
        const avgWheelY = (leftWheel.cy + rightWheel.cy) / 2;
        const roadY = Math.max(leftWheel.cy, rightWheel.cy) + wheelRadius;
        const chassisY = Math.min(cb.cy, avgWheelY - wheelRadius * 0.85);
        const num = nextEntityNumber(entities, 'vehicle');

        const vehicle: VehicleEntity = {
          id: makeId('vehicle'),
          name: `Aravacha #${num}`,
          type: 'vehicle',
          initialX: cb.cx,
          initialY: chassisY,
          initialAngle: 0,
          initialRoadY: roadY,
          width,
          height,
          wheelRadius,
          wheelOffsetX,
          roadY,
          x: cb.cx,
          y: chassisY,
          angle: 0,
          wheels: [
            { x: cb.cx - wheelOffsetX, y: avgWheelY, angle: 0, radius: wheelRadius },
            { x: cb.cx + wheelOffsetX, y: avgWheelY, angle: 0, radius: wheelRadius },
          ],
          vx: 0,
          vy: 0,
          fg: 0,
          fa: 0,
          mass: defaultParams.mass,
          velocity: defaultParams.velocity,
          direction: 1,
        };

        return {
          vehicle,
          consumedIds: [ch.stroke.id, w1.stroke.id, w2.stroke.id],
        };
      }
    }
  }

  return null;
}

function buildPendulumFromPoints(
  pivotX: number,
  pivotY: number,
  bobX: number,
  bobY: number,
  bobRadius: number,
  entities: PhysicsEntity[],
  defaultParams: SimulationParams
): PendulumEntity {
  const dx = bobX - pivotX;
  const dy = Math.max(20, bobY - pivotY);
  const rawLenPx = Math.hypot(dx, dy);
  const lengthM = clamp(Number((rawLenPx / PENDULUM_PX_PER_M).toFixed(2)), 0.5, 3.0);
  const angleDeg = clamp(Math.round((Math.atan2(dx, dy) * 180) / Math.PI), -75, 75);
  const pose = getPendulumBobPosition(pivotX, pivotY, lengthM, angleDeg);
  const num = nextEntityNumber(entities, 'pendulum');

  return {
    id: makeId('pendulum'),
    name: `Matematik mayatnik #${num}`,
    type: 'pendulum',
    pivotX,
    pivotY,
    lengthM,
    initialAngleDeg: angleDeg,
    mass: defaultParams.mass,
    bobRadius: clamp(bobRadius, 12, 24),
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

function findTwoStrokePendulumMatch(
  candidates: Stroke[],
  entities: PhysicsEntity[],
  defaultParams: SimulationParams
): { pendulum: PendulumEntity; consumedIds: string[] } | null {
  if (candidates.length < 2) return null;

  const lines = candidates
    .map((stroke) => ({ stroke, line: analyzeLine(stroke.points) }))
    .filter((item) => item.line.isLine && item.line.angleFromVertDeg <= 72);

  const circles = candidates
    .map((stroke) => ({ stroke, circle: analyzeCircle(stroke.points) }))
    .filter((item) => item.circle.isCircle);

  if (lines.length === 0 || circles.length === 0) return null;

  for (let li = lines.length - 1; li >= 0; li--) {
    const lItem = lines[li];
    const { start, end } = lItem.line;
    const topPt = start.y <= end.y ? start : end;
    const botPt = start.y <= end.y ? end : start;

    for (let ci = circles.length - 1; ci >= 0; ci--) {
      const cItem = circles[ci];
      if (cItem.stroke.id === lItem.stroke.id) continue;

      const distToBottom = Math.hypot(cItem.circle.cx - botPt.x, cItem.circle.cy - botPt.y);
      if (
        distToBottom <= Math.max(45, cItem.circle.radius * 2.5) &&
        cItem.circle.cy > topPt.y + 30
      ) {
        const pendulum = buildPendulumFromPoints(
          topPt.x,
          topPt.y,
          cItem.circle.cx,
          cItem.circle.cy,
          cItem.circle.radius,
          entities,
          defaultParams
        );
        return {
          pendulum,
          consumedIds: [lItem.stroke.id, cItem.stroke.id],
        };
      }
    }
  }

  return null;
}

/**
 * Evaluates a newly completed Smart Physics Pen stroke (together with recent
 * pending smart strokes) and promotes recognized shapes into physics entities.
 */
export function recognizeSmartStroke(
  newStroke: Stroke,
  pendingSmartStrokes: Stroke[],
  entities: PhysicsEntity[],
  defaultParams: SimulationParams,
  worldBounds: WorldBounds
): RecognitionResult {
  const allCandidates = [...pendingSmartStrokes, newStroke];

  // 1. Single-stroke pendulum (line going down into a bob circle)
  const singlePendulum = analyzeSingleStrokePendulum(newStroke.points);
  if (singlePendulum.isPendulum) {
    const pendulum = buildPendulumFromPoints(
      singlePendulum.pivotX,
      singlePendulum.pivotY,
      singlePendulum.bobX,
      singlePendulum.bobY,
      singlePendulum.bobRadius,
      entities,
      defaultParams
    );
    return {
      kind: 'pendulum',
      entity: pendulum,
      consumedPendingIds: [],
      message: `${pendulum.name} yaratildi`,
    };
  }

  // 2. Two-stroke pendulum (line + circle at bottom end)
  const twoStrokePendulum = findTwoStrokePendulumMatch(allCandidates, entities, defaultParams);
  if (twoStrokePendulum) {
    return {
      kind: 'pendulum',
      entity: twoStrokePendulum.pendulum,
      consumedPendingIds: twoStrokePendulum.consumedIds,
      message: `${twoStrokePendulum.pendulum.name} yaratildi`,
    };
  }

  // 3. Composite wheeled vehicle (chassis + 2 wheels underneath)
  const vehicleMatch = findVehicleMatch(allCandidates, entities, defaultParams);
  if (vehicleMatch) {
    return {
      kind: 'vehicle',
      entity: vehicleMatch.vehicle,
      consumedPendingIds: vehicleMatch.consumedIds,
      message: `${vehicleMatch.vehicle.name} yaratildi`,
    };
  }

  // 4. Horizontal wavy line -> water zone
  const wave = analyzeWave(newStroke.points);
  if (wave.isWave) {
    const x = Math.max(worldBounds.minX, wave.bbox.minX - 10);
    const width = Math.max(120, Math.min(worldBounds.maxX - x, wave.bbox.width + 20));
    const minWaterY = worldBounds.minY + 90;
    const maxWaterY = Math.max(minWaterY + 30, worldBounds.maxY - 90);
    const y = clamp(wave.meanY, minWaterY, maxWaterY);
    const num = nextEntityNumber(entities, 'water');

    const water: WaterZone = {
      id: makeId('water'),
      name: `Suv to‘lqini #${num}`,
      type: 'water',
      x,
      y,
      width,
      height: Math.max(180, worldBounds.maxY - y),
      wavelength: clamp(wave.bbox.width / 2.8, 95, 190),
    };

    return {
      kind: 'water',
      entity: water,
      consumedPendingIds: [],
      message: `${water.name} yaratildi`,
    };
  }

  // 5. Inclined plane ramp (right-triangle wedge OR slanted straight line)
  const wedge = analyzeTriangleWedge(newStroke.points);
  const line = analyzeLine(newStroke.points);
  if (wedge.isWedge) {
    const num = nextEntityNumber(entities, 'ramp');
    const ramp: RampEntity = {
      id: makeId('ramp'),
      name: `Qiya tekislik #${num}`,
      type: 'ramp',
      x: wedge.x,
      y: wedge.y,
      length: wedge.length,
      angleDeg: wedge.angleDeg,
      direction: wedge.direction,
      friction: 0.25,
    };
    return {
      kind: 'ramp',
      entity: ramp,
      consumedPendingIds: [],
      message: `${ramp.name} yaratildi`,
    };
  }

  if (line.isLine && line.length >= 110 && line.angleFromHorizDeg >= 12 && line.angleFromHorizDeg <= 58) {
    const leftPt = line.start.x <= line.end.x ? line.start : line.end;
    const rightPt = line.start.x <= line.end.x ? line.end : line.start;
    const direction: RampEntity['direction'] = leftPt.y <= rightPt.y ? 'down-right' : 'down-left';
    const angleDeg = clamp(Math.round(line.angleFromHorizDeg), 10, 60);
    const length = clamp(line.length, 150, 420);
    const bottomY = Math.max(leftPt.y, rightPt.y);
    const num = nextEntityNumber(entities, 'ramp');

    const ramp: RampEntity = {
      id: makeId('ramp'),
      name: `Qiya tekislik #${num}`,
      type: 'ramp',
      x: leftPt.x,
      y: bottomY,
      length,
      angleDeg,
      direction,
      friction: 0.25,
    };
    return {
      kind: 'ramp',
      entity: ramp,
      consumedPendingIds: [],
      message: `${ramp.name} yaratildi`,
    };
  }

  // 6. Small box/rectangle near an existing RampEntity -> snap block onto incline
  const boxOrBoat = analyzeBoxOrBoat(newStroke.points);
  const circle = analyzeCircle(newStroke.points);
  const ramps = entities.filter((e): e is RampEntity => e.type === 'ramp');

  if (boxOrBoat.isBoxOrBoat && !circle.isCircle && ramps.length > 0) {
    for (let ri = ramps.length - 1; ri >= 0; ri--) {
      const ramp = ramps[ri];
      const proj = projectPointOntoRamp(ramp, boxOrBoat.bbox.cx, boxOrBoat.bbox.cy);
      if (proj.withinSpan && Math.abs(proj.signedNormalDist) <= 95) {
        const bw = clamp(boxOrBoat.bbox.width, 34, 72);
        const bh = clamp(boxOrBoat.bbox.height, 24, 52);
        const pose = getBlockPoseOnRamp(ramp, proj.distanceAlong, bw, bh);
        const num = nextEntityNumber(entities, 'ramp-block');

        const block: RampBlockEntity = {
          id: makeId('ramp-block'),
          name: `Yuk #${num}`,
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
          mass: defaultParams.mass,
          fg: 0,
          normalForce: 0,
          frictionForce: 0,
          frictionDirX: 0,
          frictionDirY: 0,
          normalDirX: 0,
          normalDirY: -1,
          onRamp: true,
        };

        return {
          kind: 'ramp-block',
          entity: block,
          consumedPendingIds: [],
          message: 'Qiya tekislikda yuk yaratildi',
        };
      }
    }
  }

  // 7. Boat hull / box placed over or near an existing water zone
  const waterZones = entities.filter((e): e is WaterZone => e.type === 'water');
  if (boxOrBoat.isBoxOrBoat && !circle.isCircle) {
    const overWater = waterZones.find((water) => {
      const inHorizontalRange =
        boxOrBoat.bbox.cx >= water.x - 36 &&
        boxOrBoat.bbox.cx <= water.x + water.width + 36;
      if (!inHorizontalRange) return false;

      if (boxOrBoat.shape === 'boat') {
        return boxOrBoat.bbox.maxY <= water.y + 140;
      }
      return (
        boxOrBoat.bbox.maxY >= water.y - 130 &&
        boxOrBoat.bbox.maxY <= water.y + 120
      );
    });

    if (overWater) {
      const width = clamp(boxOrBoat.bbox.width, 52, 170);
      const height = clamp(boxOrBoat.bbox.height, 26, 84);
      const num = nextEntityNumber(entities, 'boat');
      const label = boxOrBoat.shape === 'boat' ? `Qayiq #${num}` : `Suzuvchi jism #${num}`;

      const boat: FloatingEntity = {
        id: makeId('boat'),
        name: label,
        type: 'boat',
        shape: boxOrBoat.shape,
        initialX: boxOrBoat.bbox.cx,
        initialY: boxOrBoat.bbox.cy,
        initialAngle: 0,
        width,
        height,
        x: boxOrBoat.bbox.cx,
        y: boxOrBoat.bbox.cy,
        angle: 0,
        vx: 0,
        vy: 0,
        fg: 0,
        fa: 0,
        mass: defaultParams.mass,
        velocity: 0,
        submergedRatio: 0,
        buoyancyCenterX: boxOrBoat.bbox.cx,
      };

      return {
        kind: 'boat',
        entity: boat,
        consumedPendingIds: [],
        message: `${label} yaratildi`,
      };
    }
  }

  // 8. Keep partial pendulum or vehicle components pending
  if (line.isLine && line.angleFromVertDeg <= 32) {
    return {
      kind: 'pending',
      hint: 'Mayatnik uchun chiziq ostiga aylana chizing',
    };
  }

  if (circle.isCircle || (boxOrBoat.isBoxOrBoat && boxOrBoat.bbox.width >= 52)) {
    const classified = allCandidates.map((s) => ({
      circle: analyzeCircle(s.points).isCircle,
      box: analyzeBoxOrBoat(s.points),
    }));
    const circleCount = classified.filter((c) => c.circle).length;
    const chassisCount = classified.filter(
      (c) => !c.circle && c.box.isBoxOrBoat && c.box.bbox.width >= 52
    ).length;

    let hint = 'Yana 1 ta g‘ildirak va korpus chizing';
    if (chassisCount >= 1 && circleCount === 1) {
      hint = 'Yana 1 ta g‘ildirak chizing';
    } else if (chassisCount >= 1 && circleCount === 0) {
      hint = 'Aravacha uchun ostiga 2 ta aylana chizing';
    } else if (chassisCount === 0 && circleCount >= 2) {
      hint = 'G‘ildiraklar ustiga korpus (quti) chizing';
    }

    return {
      kind: 'pending',
      hint,
    };
  }

  return {
    kind: 'freehand',
    hint: 'Shakl tanilmadi: to‘lqin, qayiq, aravacha, qiya tekislik yoki mayatnik chizing',
  };
}
