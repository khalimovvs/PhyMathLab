import Matter from 'matter-js';
import type {
  FloatingEntity,
  PhysicsEntity,
  SimulationParams,
  VehicleEntity,
  WaterZone,
} from '../types/whiteboard';
import {
  buildRoadSegments,
  createFloatingMatterBody,
  createVehicleMatterComposite,
  getWaveSurfaceY,
  setBodyMassSafely,
  type VehiclePhysicsBundle,
} from './entityFactory';

const { Bodies, Body, Engine, World } = Matter;

const REFERENCE_FLOAT_MASS = 2.5;
const G_DISPLAY = 9.81;

interface BuoyancyResult {
  fg: number;
  fa: number;
  submergedRatio: number;
  buoyancyCenterX: number;
}

/** Manages the Matter.js physics engine, buoyancy, and wheeled vehicle motors. */
export class PhysicsWorld {
  private engine: Matter.Engine;
  private floatingMap = new Map<string, Matter.Body>();
  private vehicleMap = new Map<string, VehiclePhysicsBundle>();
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

    // Invisible containment walls spanning viewport + any panned/dragged entities.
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
      }
    }
  }

  /** Updates mass on a single entity's Matter.js bodies cleanly. */
  updateEntityMass(entity: FloatingEntity | VehicleEntity): void {
    if (entity.type === 'boat') {
      const body = this.floatingMap.get(entity.id);
      if (body) setBodyMassSafely(body, entity.mass);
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
      if (entity.type === 'boat' || entity.type === 'vehicle') {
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
      }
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
