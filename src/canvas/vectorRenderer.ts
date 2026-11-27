import type {
  FloatingEntity,
  PendulumEntity,
  RampBlockEntity,
  VectorVisibility,
  VehicleEntity,
} from '../types/whiteboard';

type BadgeAlign = 'left' | 'right' | 'center';

function drawLabelBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  align: BadgeAlign
): void {
  ctx.save();
  ctx.font = '600 11.5px Inter, system-ui, -apple-system, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 6;
  const boxH = 20;
  const boxW = metrics.width + padX * 2;

  let boxX = x - boxW / 2;
  if (align === 'left') boxX = x;
  else if (align === 'right') boxX = x - boxW;
  const boxY = y - boxH / 2;

  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 6);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.93)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.95)';
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2 + 0.5);
  ctx.restore();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  label: string,
  badgeOffset: { dx: number; dy: number; align: BadgeAlign }
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 4) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(11, Math.max(7, len * 0.25));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  drawLabelBadge(
    ctx,
    label,
    x2 + badgeOffset.dx,
    y2 + badgeOffset.dy,
    color,
    badgeOffset.align
  );
}

/**
 * Renders live academic physics vectors (`Fg`, `Fa`, `N`, `Fishq`, `T`, `v`)
 * with formatted numeric readouts positioned cleanly without overlap.
 */
export function drawEntityVectors(
  ctx: CanvasRenderingContext2D,
  entity: FloatingEntity | VehicleEntity | RampBlockEntity | PendulumEntity,
  visibility: VectorVisibility
): void {
  const forceScale = 1.65; // px per Newton
  const clampForceLen = (n: number) => Math.min(96, Math.max(24, n * forceScale));

  const originX = entity.type === 'pendulum' ? entity.bobX : entity.x;
  const originY = entity.type === 'pendulum' ? entity.bobY : entity.y;

  // Gravity vector Fg (red, straight downward)
  if (visibility.gravity && entity.fg > 0.1) {
    const fgLen = clampForceLen(entity.fg);
    drawArrow(
      ctx,
      originX,
      originY,
      originX,
      originY + fgLen,
      '#dc2626',
      `Fg = ${entity.fg.toFixed(1)} N`,
      { dx: 10, dy: 0, align: 'left' }
    );
  }

  // Buoyancy vector Fa (emerald, upward)
  if (
    visibility.buoyancy &&
    (entity.type === 'boat' || entity.type === 'vehicle') &&
    entity.fa > 0.4
  ) {
    const faLen = clampForceLen(entity.fa);
    const bx = entity.type === 'boat' ? entity.buoyancyCenterX : entity.x;
    drawArrow(
      ctx,
      bx,
      originY,
      bx,
      originY - faLen,
      '#059669',
      `Fa = ${entity.fa.toFixed(1)} N`,
      { dx: -10, dy: 0, align: 'right' }
    );
  }

  // Normal reaction force N (purple, perpendicular to incline/floor)
  if (visibility.normal && entity.type === 'ramp-block' && entity.normalForce > 0.4) {
    const nLen = clampForceLen(entity.normalForce);
    const align: BadgeAlign = entity.normalDirX >= 0 ? 'left' : 'right';
    drawArrow(
      ctx,
      originX,
      originY,
      originX + entity.normalDirX * nLen,
      originY + entity.normalDirY * nLen,
      '#7c3aed',
      `N = ${entity.normalForce.toFixed(1)} N`,
      {
        dx: entity.normalDirX >= 0 ? 10 : -10,
        dy: -8,
        align,
      }
    );
  }

  // Friction force Fishq (amber, opposing motion/tendency along surface)
  if (visibility.friction && entity.type === 'ramp-block' && entity.frictionForce > 0.2) {
    const fLen = clampForceLen(entity.frictionForce);
    const align: BadgeAlign = entity.frictionDirX >= 0 ? 'left' : 'right';
    drawArrow(
      ctx,
      originX,
      originY,
      originX + entity.frictionDirX * fLen,
      originY + entity.frictionDirY * fLen,
      '#d97706',
      `Fishq = ${entity.frictionForce.toFixed(1)} N`,
      {
        dx: entity.frictionDirX >= 0 ? 10 : -10,
        dy: -10,
        align,
      }
    );
  }

  // Pendulum tension T (teal, along string toward pivot)
  if (visibility.tension && entity.type === 'pendulum' && entity.tension > 0.3) {
    const tLen = clampForceLen(entity.tension);
    const align: BadgeAlign = entity.tensionDirX >= 0 ? 'right' : 'left';
    drawArrow(
      ctx,
      originX,
      originY,
      originX + entity.tensionDirX * tLen,
      originY + entity.tensionDirY * tLen,
      '#0891b2',
      `T = ${entity.tension.toFixed(1)} N`,
      {
        dx: entity.tensionDirX >= 0 ? -12 : 12,
        dy: 0,
        align,
      }
    );
  }

  // Velocity vector v (blue, along instantaneous velocity)
  const speed = Math.hypot(entity.vx, entity.vy);
  if (visibility.velocity && speed > 0.12) {
    const dirX = entity.vx / speed;
    const dirY = entity.vy / speed;
    const vLen = Math.min(92, Math.max(24, speed * 14));
    const endX = originX + dirX * vLen;
    const endY = originY + dirY * vLen;

    let dx = dirX >= 0 ? 10 : -10;
    let dy = dirY >= 0 ? 10 : -10;
    let align: BadgeAlign = dirX >= 0 ? 'left' : 'right';
    if (Math.abs(dirX) < 0.35) {
      dx = dirY >= 0 ? -12 : 12;
      align = dirY >= 0 ? 'right' : 'left';
      dy = 0;
    }

    drawArrow(ctx, originX, originY, endX, endY, '#2563eb', `v = ${speed.toFixed(1)} m/s`, {
      dx,
      dy,
      align,
    });
  }
}
