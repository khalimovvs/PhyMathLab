import Matter from 'matter-js';
import type {
  FloatingEntity,
  PendulumEntity,
  PhysicsEntity,
  RampBlockEntity,
  RampEntity,
  SimulationParams,
  VehicleEntity,
  WaterZone,
} from '../types/whiteboard';
import {
  buildRoadSegments,
  createFloatingMatterBody,
  createPendulumMatterComposite,
  createRampBlockMatterBody,
  createRampMatterBodies,
  createVehicleMatterComposite,
  getWaveSurfaceY,
  setBodyMassSafely,
  type PendulumPhysicsBundle,
  type VehiclePhysicsBundle,
} from './entityFactory';
import {
  getRampGeometry,
  PENDULUM_PX_PER_M,
  projectPointOntoRamp,
} from './rampGeometry';

const { Bodies, Body, Engine, World } = Matter;

const REFERENCE_FLOAT_MASS = 2.5;
const G_DISPLAY = 9.81;
const PX_STEP_TO_MS = 60 / PENDULUM_PX_PER_M;

interface BuoyancyResult {
  fg: number;
  fa: number;
  submergedRatio: number;
  buoyancyCenterX: number;
}

/** Manages the Matter.js physics engine across water, vehicles, ramps, and pendulums. */
export class PhysicsWorld {
  private engine: Matter.Engine;
  private floatingMap = new Map<string, Matter.Body>();
  private vehicleMap = new Map<string, VehiclePhysicsBundle>();
  private rampMap = new Map<string, { wedge: Matter.Body; floor: Matter.Body }>();
  private rampBlockMap = new Map<string, Matter.Body>();
  private pendulumMap = new Map<string, PendulumPhysicsBundle>();
  private worldMinX = 0;
  private worldMaxX = 1280;

  constructor() {
    this.engine = Engine.create({
      gravity: { x: 0, y: 1, scale: 0.001 },
    });
  }

  /** Rebuilds all static bounds and dynamic physics bodies from entities. */
  rebuild(
    entities: PhysicsEntity[],
    _params: SimulationParams,
    canvasWidth: number,
    canvasHeight: number
  ): void {
    World.clear(this.engine.world, false);
    this.floatingMap.clear();
    this.vehicleMap.clear();
    this.rampMap.clear();
    this.rampBlockMap.clear();
    this.pendulumMap.clear();

    let minX = 0;
    let maxX = Math.max(300, canvasWidth);
    let minY = 0;
    let maxY = Math.max(300, canvasHeight);

    for (const ent of entities) {
      if (ent.type === 'water') {
        minX = Math.min(minX, ent.x - 160);
        maxX = Math.max(maxX, ent.x + ent.width + 160);
        minY = Math.min(minY, ent.y - 240);
        maxY = Math.max(maxY, ent.y + ent.height);
      } else if (ent.type === 'ramp') {
        const geom = getRampGeometry(ent);
        minX = Math.min(minX, ent.x - 240);
        maxX = Math.max(maxX, ent.x + geom.base + 280);
        minY = Math.min(minY, ent.y - geom.height - 160);
        maxY = Math.max(maxY, ent.y + 160);
      } else if (ent.type === 'pendulum') {
        const span = ent.lengthM * PENDULUM_PX_PER_M + ent.bobRadius + 120;
        minX = Math.min(minX, ent.pivotX - span);
        maxX = Math.max(maxX, ent.pivotX + span);
        minY = Math.min(minY, ent.pivotY - 80);
        maxY = Math.max(maxY, ent.pivotY + span);
      } else {
        minX = Math.min(minX, ent.x - ent.width - 160);
        maxX = Math.max(maxX, ent.x + ent.width + 160);
        minY = Math.min(minY, ent.y - ent.height - 160);
        maxY = Math.max(maxY, ent.y + ent.height + 160);
      }
    }

    this.worldMinX = minX;
    this.worldMaxX = maxX;
    const spanW = maxX - minX;
    const spanH = maxY - minY;
    const wallThickness = 60;

    const walls = [
      Bodies.rectangle(minX + spanW / 2, maxY + wallThickness / 2, spanW + 200, wallThickness, {
        isStatic: true,
        friction: 0.85,
      }),
      Bodies.rectangle(minX - wallThickness / 2, minY + spanH / 2, wallThickness, spanH + 400, {
        isStatic: true,
        friction: 0.2,
      }),
      Bodies.rectangle(maxX + wallThickness / 2, minY + spanH / 2, wallThickness, spanH + 400, {
        isStatic: true,
        friction: 0.2,
      }),
      Bodies.rectangle(minX + spanW / 2, minY - wallThickness * 2, spanW + 200, wallThickness, {
        isStatic: true,
      }),
    ];
    World.add(this.engine.world, walls);

    const waterZones = entities.filter((e): e is WaterZone => e.type === 'water');
    const seenRoads = new Set<number>();

    for (const entity of entities) {
      if (entity.type === 'boat') {
        const body = createFloatingMatterBody(entity);
        this.floatingMap.set(entity.id, body);
        World.add(this.engine.world, body);
      } else if (entity.type === 'vehicle') {
        const bundle = createVehicleMatterComposite(entity);
        this.vehicleMap.set(entity.id, bundle);
        World.add(this.engine.world, bundle.composite);

        const roadKey = Math.round(entity.roadY);
        if (!seenRoads.has(roadKey)) {
          seenRoads.add(roadKey);
          const segments = buildRoadSegments(entity.roadY, waterZones, minX, maxX);
          if (segments.length > 0) {
            World.add(this.engine.world, segments);
          }
        }
      } else if (entity.type === 'ramp') {
        const pair = createRampMatterBodies(entity);
        this.rampMap.set(entity.id, pair);
        World.add(this.engine.world, [pair.wedge, pair.floor]);
      } else if (entity.type === 'ramp-block') {
        const body = createRampBlockMatterBody(entity);
        this.rampBlockMap.set(entity.id, body);
        World.add(this.engine.world, body);
      } else if (entity.type === 'pendulum') {
        const bundle = createPendulumMatterComposite(entity);
        this.pendulumMap.set(entity.id, bundle);
        World.add(this.engine.world, bundle.composite);
      }
    }
  }

  /** Updates mass on a single entity's Matter.js bodies cleanly. */
  updateEntityMass(
    entity: FloatingEntity | VehicleEntity | RampBlockEntity | PendulumEntity
  ): void {
    if (entity.type === 'boat') {
      const body = this.floatingMap.get(entity.id);
      if (body) setBodyMassSafely(body, entity.mass);
      return;
    }
    if (entity.type === 'ramp-block') {
      const body = this.rampBlockMap.get(entity.id);
      if (body) setBodyMassSafely(body, entity.mass);
      return;
    }
    if (entity.type === 'pendulum') {
      const bundle = this.pendulumMap.get(entity.id);
      if (bundle) setBodyMassSafely(bundle.bob, entity.mass);
      return;
    }
    const bundle = this.vehicleMap.get(entity.id);
    if (!bundle) return;
    setBodyMassSafely(bundle.chassis, Math.max(0.4, entity.mass * 0.7));
    setBodyMassSafely(bundle.leftWheel, Math.max(0.15, entity.mass * 0.15));
    setBodyMassSafely(bundle.rightWheel, Math.max(0.15, entity.mass * 0.15));
  }

  /** Syncs masses of all entities to active Matter.js bodies. */
  updateAllMasses(entities: PhysicsEntity[]): void {
    for (const entity of entities) {
      if (
        entity.type === 'boat' ||
        entity.type === 'vehicle' ||
        entity.type === 'ramp-block' ||
        entity.type === 'pendulum'
      ) {
        this.updateEntityMass(entity);
      }
    }
  }

  /** Translates a dragged entity's live Matter.js bodies without rebuilding. */
  moveEntity(entity: PhysicsEntity, dx: number, dy: number): void {
    if (entity.type === 'boat') {
      const body = this.floatingMap.get(entity.id);
      if (!body) return;
      Body.translate(body, { x: dx, y: dy });
      Body.setVelocity(body, { x: 0, y: 0 });
      Body.setAngularVelocity(body, 0);
      return;
    }
    if (entity.type === 'ramp-block') {
      const body = this.rampBlockMap.get(entity.id);
      if (!body) return;
      Body.setPosition(body, { x: entity.x, y: entity.y });
      Body.setAngle(body, entity.angle);
      Body.setVelocity(body, { x: 0, y: 0 });
      Body.setAngularVelocity(body, 0);
      return;
    }
    if (entity.type === 'pendulum') {
      const bundle = this.pendulumMap.get(entity.id);
      if (!bundle) return;
      bundle.constraint.pointA.x = entity.pivotX;
      bundle.constraint.pointA.y = entity.pivotY;
      Body.setPosition(bundle.bob, { x: entity.bobX, y: entity.bobY });
      Body.setVelocity(bundle.bob, { x: 0, y: 0 });
      Body.setAngularVelocity(bundle.bob, 0);
      return;
    }
    if (entity.type === 'vehicle') {
      const bundle = this.vehicleMap.get(entity.id);
      if (!bundle) return;
      for (const part of [bundle.chassis, bundle.leftWheel, bundle.rightWheel]) {
        Body.translate(part, { x: dx, y: dy });
        Body.setVelocity(part, { x: 0, y: 0 });
        Body.setAngularVelocity(part, 0);
      }
    }
  }

  /** Advances the simulation by one fixed step (16.67 ms) and syncs entity state. */
  step(entities: PhysicsEntity[], params: SimulationParams, simTimeSec: number): void {
    const waterZones = entities.filter((e): e is WaterZone => e.type === 'water');
    const ramps = entities.filter((e): e is RampEntity => e.type === 'ramp');
    const gScale = this.engine.gravity.y * this.engine.gravity.scale;

    for (const entity of entities) {
      if (entity.type === 'boat') {
        const body = this.floatingMap.get(entity.id);
        if (!body) continue;

        if (Math.abs(entity.velocity) > 0.05) {
          const targetVx = entity.velocity * 0.85;
          const nextVx = body.velocity.x + (targetVx - body.velocity.x) * 0.08;
          Body.setVelocity(body, { x: nextVx, y: body.velocity.y });
        }

        const buoy = this.applyBuoyancy(
          body,
          entity.mass,
          waterZones,
          params.waveHeight,
          simTimeSec,
          gScale
        );
        entity.fg = buoy.fg;
        entity.fa = buoy.fa;
        entity.submergedRatio = buoy.submergedRatio;
        entity.buoyancyCenterX = buoy.buoyancyCenterX;
      } else if (entity.type === 'vehicle') {
        const bundle = this.vehicleMap.get(entity.id);
        if (!bundle) continue;

        this.applyVehicleDrive(entity, bundle);
        const buoy = this.applyBuoyancy(
          bundle.chassis,
          entity.mass,
          waterZones,
          params.waveHeight,
          simTimeSec,
          gScale
        );
        entity.fg = entity.mass * G_DISPLAY;
        entity.fa = buoy.fa;
      } else if (entity.type === 'ramp-block') {
        const body = this.rampBlockMap.get(entity.id);
        if (!body) continue;
        this.applyRampFriction(entity, body, ramps, gScale);
      }
    }

    Engine.update(this.engine, 1000 / 60);

    for (const entity of entities) {
      if (entity.type === 'boat') {
        const body = this.floatingMap.get(entity.id);
        if (!body) continue;
        entity.x = body.position.x;
        entity.y = body.position.y;
        entity.angle = body.angle;
        entity.vx = body.velocity.x;
        entity.vy = body.velocity.y;
      } else if (entity.type === 'vehicle') {
        const bundle = this.vehicleMap.get(entity.id);
        if (!bundle) continue;
        entity.x = bundle.chassis.position.x;
        entity.y = bundle.chassis.position.y;
        entity.angle = bundle.chassis.angle;
        entity.vx = bundle.chassis.velocity.x;
        entity.vy = bundle.chassis.velocity.y;
        entity.wheels[0].x = bundle.leftWheel.position.x;
        entity.wheels[0].y = bundle.leftWheel.position.y;
        entity.wheels[0].angle = bundle.leftWheel.angle;
        entity.wheels[1].x = bundle.rightWheel.position.x;
        entity.wheels[1].y = bundle.rightWheel.position.y;
        entity.wheels[1].angle = bundle.rightWheel.angle;
      } else if (entity.type === 'ramp-block') {
        const body = this.rampBlockMap.get(entity.id);
        if (!body) continue;
        entity.x = body.position.x;
        entity.y = body.position.y;
        entity.angle = body.angle;
        entity.vx = body.velocity.x * PX_STEP_TO_MS;
        entity.vy = body.velocity.y * PX_STEP_TO_MS;
      } else if (entity.type === 'pendulum') {
        const bundle = this.pendulumMap.get(entity.id);
        if (!bundle) continue;
        const bob = bundle.bob;
        const dx = bob.position.x - entity.pivotX;
        const dy = bob.position.y - entity.pivotY;
        const dist = Math.max(1, Math.hypot(dx, dy));

        entity.bobX = bob.position.x;
        entity.bobY = bob.position.y;
        entity.angleRad = Math.atan2(dx, dy);
        entity.vx = bob.velocity.x * PX_STEP_TO_MS;
        entity.vy = bob.velocity.y * PX_STEP_TO_MS;

        const speedMs = Math.hypot(entity.vx, entity.vy);
        entity.fg = entity.mass * G_DISPLAY;
        entity.tension = Math.max(
          0,
          entity.fg * Math.cos(entity.angleRad) +
            (entity.mass * speedMs * speedMs) / Math.max(0.3, entity.lengthM)
        );
        entity.tensionDirX = -dx / dist;
        entity.tensionDirY = -dy / dist;
      }
    }
  }

  private applyRampFriction(
    block: RampBlockEntity,
    body: Matter.Body,
    ramps: RampEntity[],
    gScale: number
  ): void {
    const ramp = ramps.find((r) => r.id === block.rampId) ?? ramps[0];
    block.fg = block.mass * G_DISPLAY;

    if (!ramp) {
      block.onRamp = false;
      block.normalForce = 0;
      block.frictionForce = 0;
      return;
    }

    const geom = getRampGeometry(ramp);
    const proj = projectPointOntoRamp(ramp, body.position.x, body.position.y);
    const onRamp =
      proj.withinSpan &&
      proj.signedNormalDist >= -6 &&
      proj.signedNormalDist <= block.height * 0.85 + 14;

    block.onRamp = onRamp;
    const mu = ramp.friction;

    if (onRamp) {
      const alpha = geom.angleRad;
      const normalN = block.fg * Math.cos(alpha);
      block.normalForce = normalN;
      block.normalDirX = geom.nx;
      block.normalDirY = geom.ny;

      const vTan = body.velocity.x * geom.tx + body.velocity.y * geom.ty;
      const fParallel = block.fg * Math.sin(alpha);
      const fMaxStatic = mu * normalN;

      if (Math.abs(vTan) < 0.08 && fParallel <= fMaxStatic) {
        // Static equilibrium on the incline
        block.frictionForce = fParallel;
        block.frictionDirX = -geom.tx;
        block.frictionDirY = -geom.ty;

        Body.setVelocity(body, { x: 0, y: 0 });
        Body.setAngularVelocity(body, 0);
        // Cancel gravitational acceleration vector so static friction holds cleanly
        Body.applyForce(body, body.position, {
          x: 0,
          y: -body.mass * gScale,
        });
      } else {
        // Kinetic friction opposing down-slope / up-slope motion
        const motionSign = Math.abs(vTan) > 0.04 ? Math.sign(vTan) : 1;
        block.frictionForce = fMaxStatic;
        block.frictionDirX = -motionSign * geom.tx;
        block.frictionDirY = -motionSign * geom.ty;

        const fMatter = body.mass * gScale * mu * Math.cos(alpha);
        Body.applyForce(body, body.position, {
          x: fMatter * block.frictionDirX,
          y: fMatter * block.frictionDirY,
        });
        Body.setAngularVelocity(body, body.angularVelocity * 0.65);
      }
      return;
    }

    // Sliding along horizontal runout floor at y = ramp.y
    const nearFloor = Math.abs(body.position.y + block.height / 2 - ramp.y) <= 10;
    if (nearFloor) {
      block.normalForce = block.fg;
      block.normalDirX = 0;
      block.normalDirY = -1;

      if (Math.abs(body.velocity.x) > 0.04) {
        const sign = Math.sign(body.velocity.x);
        block.frictionForce = mu * block.fg;
        block.frictionDirX = -sign;
        block.frictionDirY = 0;

        const fMatter = body.mass * gScale * mu;
        Body.applyForce(body, body.position, { x: -sign * fMatter, y: 0 });
      } else {
        Body.setVelocity(body, { x: 0, y: body.velocity.y });
        block.frictionForce = 0;
      }
    } else {
      block.normalForce = 0;
      block.frictionForce = 0;
    }
  }

  private applyBuoyancy(
    body: Matter.Body,
    mass: number,
    waterZones: WaterZone[],
    waveHeight: number,
    simTimeSec: number,
    gScale: number
  ): BuoyancyResult {
    const fg = mass * G_DISPLAY;
    if (waterZones.length === 0) {
      return { fg, fa: 0, submergedRatio: 0, buoyancyCenterX: body.position.x };
    }

    const bodyMinX = body.bounds.min.x;
    const bodyMaxX = body.bounds.max.x;
    const bodyMinY = body.bounds.min.y;
    const bodyMaxY = body.bounds.max.y;
    const bodyHeight = Math.max(12, bodyMaxY - bodyMinY);
    const bodyWidth = Math.max(16, bodyMaxX - bodyMinX);

    const numSlices = 5;
    const sliceWidth = bodyWidth / numSlices;
    const maxBuoyancyForce = REFERENCE_FLOAT_MASS * 2.15 * gScale;

    let totalSubmerged = 0;
    let weightedCenterX = 0;
    let totalForceY = 0;

    for (let i = 0; i < numSlices; i++) {
      const sliceX = bodyMinX + (i + 0.5) * sliceWidth;
      const water = waterZones.find((w) => sliceX >= w.x && sliceX <= w.x + w.width);
      if (!water) continue;

      const surfaceY = getWaveSurfaceY(water, sliceX, waveHeight, simTimeSec);
      const depth = bodyMaxY - surfaceY;
      if (depth <= 0) continue;

      const sliceRatio = Math.min(1, depth / bodyHeight);
      const sliceForce = (maxBuoyancyForce / numSlices) * sliceRatio;

      Body.applyForce(
        body,
        { x: sliceX, y: body.position.y },
        { x: 0, y: -sliceForce }
      );

      const slope =
        getWaveSurfaceY(water, sliceX + 6, waveHeight, simTimeSec) -
        getWaveSurfaceY(water, sliceX - 6, waveHeight, simTimeSec);
      Body.applyForce(
        body,
        { x: sliceX, y: body.position.y },
        { x: slope * sliceForce * 0.015, y: 0 }
      );

      totalSubmerged += sliceRatio;
      weightedCenterX += sliceX * sliceRatio;
      totalForceY += sliceForce;
    }

    const submergedRatio = totalSubmerged / numSlices;
    if (submergedRatio > 0.01) {
      const linearDamp = 1 - Math.min(0.08, 0.045 * submergedRatio);
      const angularDamp = 1 - Math.min(0.14, 0.08 * submergedRatio);
      Body.setVelocity(body, {
        x: body.velocity.x * linearDamp,
        y: body.velocity.y * (1 - Math.min(0.12, 0.07 * submergedRatio)),
      });
      Body.setAngularVelocity(body, body.angularVelocity * angularDamp);
    }

    const fa = (totalForceY / gScale) * G_DISPLAY;
    const buoyancyCenterX =
      totalSubmerged > 0.001 ? weightedCenterX / totalSubmerged : body.position.x;

    return { fg, fa, submergedRatio, buoyancyCenterX };
  }

  private applyVehicleDrive(
    entity: VehicleEntity,
    bundle: VehiclePhysicsBundle
  ): void {
    const targetVelocity = entity.velocity;
    const margin = entity.width * 0.55 + 14;
    if (
      bundle.chassis.position.x >= this.worldMaxX - margin &&
      targetVelocity * entity.direction > 0
    ) {
      entity.direction = -1;
    } else if (
      bundle.chassis.position.x <= this.worldMinX + margin &&
      targetVelocity * entity.direction < 0
    ) {
      entity.direction = 1;
    }

    if (Math.abs(targetVelocity) < 0.05) {
      Body.setAngularVelocity(bundle.leftWheel, bundle.leftWheel.angularVelocity * 0.9);
      Body.setAngularVelocity(bundle.rightWheel, bundle.rightWheel.angularVelocity * 0.9);
      return;
    }

    const effectiveVx = targetVelocity * 0.95 * entity.direction;
    const angularSpeed = effectiveVx / Math.max(8, entity.wheelRadius);

    Body.setAngularVelocity(bundle.leftWheel, angularSpeed);
    Body.setAngularVelocity(bundle.rightWheel, angularSpeed);

    const nextVx = bundle.chassis.velocity.x + (effectiveVx - bundle.chassis.velocity.x) * 0.14;
    Body.setVelocity(bundle.chassis, { x: nextVx, y: bundle.chassis.velocity.y });
  }
}
