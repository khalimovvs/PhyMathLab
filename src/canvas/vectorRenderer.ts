import type {
  FloatingEntity,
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
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.9)';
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
 * Renders live academic physics vectors (`Fg`, `Fa`, `v`) on active entities
 * with formatted numeric readouts positioned cleanly without overlap.
 */
export function drawEntityVectors(
  ctx: CanvasRenderingContext2D,
  entity: FloatingEntity | VehicleEntity,
  visibility: VectorVisibility
): void {
  const forceScale = 1.65; // px per Newton
  const clampForceLen = (n: number) => Math.min(96, Math.max(24, n * forceScale));

  // Gravity vector Fg (red, downward from center of mass, badge on right)
  if (visibility.gravity && entity.fg > 0.1) {
    const fgLen = clampForceLen(entity.fg);
    drawArrow(
      ctx,
      entity.x,
      entity.y,
      entity.x,
      entity.y + fgLen,
      '#dc2626',
      `Fg = ${entity.fg.toFixed(1)} N`,
      { dx: 10, dy: -2, align: 'left' }
    );
  }

  // Buoyancy vector Fa (emerald, upward from center of buoyancy, badge on left)
  if (visibility.buoyancy && entity.fa > 0.4) {
    const faLen = clampForceLen(entity.fa);
    const originX = entity.type === 'boat' ? entity.buoyancyCenterX : entity.x;
    drawArrow(
      ctx,
      originX,
      entity.y,
      originX,
      entity.y - faLen,
      '#059669',
      `Fa = ${entity.fa.toFixed(1)} N`,
      { dx: -10, dy: 2, align: 'right' }
    );
  }

  // Velocity vector v (blue, along instantaneous velocity)
  const speed = Math.hypot(entity.vx, entity.vy);
  if (visibility.velocity && speed > 0.15) {
    const dirX = entity.vx / speed;
    const dirY = entity.vy / speed;
    const vLen = Math.min(92, Math.max(24, speed * 14));
    const endX = entity.x + dirX * vLen;
    const endY = entity.y + dirY * vLen;

    // Avoid overlapping vertical Fg/Fa labels when moving nearly vertically.
    let dx = dirX * 14;
    let dy = dirY * 14;
    let align: BadgeAlign = 'center';
    if (Math.abs(dirX) < 0.35) {
      dx = dirY >= 0 ? -12 : 12;
      align = dirY >= 0 ? 'right' : 'left';
    } else {
      align = dirX >= 0 ? 'left' : 'right';
      dx = dirX >= 0 ? 8 : -8;
    }

    drawArrow(
      ctx,
      entity.x,
      entity.y,
      endX,
      endY,
      '#2563eb',
      `v = ${speed.toFixed(1)} m/s`,
      { dx, dy, align }
    );
  }
}
