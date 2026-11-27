import type { AnnotationItem, NormalizedPoint } from '../types/session';

export const ANNOTATION_COLORS = [
  { name: 'Cobalt', hex: '#2563EB' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Emerald', hex: '#16A34A' },
  { name: 'Slate', hex: '#0F172A' },
] as const;

export const STROKE_WEIGHTS = [
  { label: 'Thin', value: 0.0022 },
  { label: 'Medium', value: 0.0042 },
  { label: 'Thick', value: 0.0085 },
] as const;

export function renderAnnotationsToContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  annotations: AnnotationItem[],
  options: { includeTextBoxes?: boolean } = { includeTextBoxes: true }
): void {
  const { includeTextBoxes = true } = options;

  for (const item of annotations) {
    if (item.type === 'text' && !includeTextBoxes) continue;

    ctx.save();
    const pxWidth = Math.max(1.5, item.strokeWidth * width);

    if (item.type === 'pen' || item.type === 'highlighter') {
      const pts = item.points || [];
      if (pts.length === 0) {
        ctx.restore();
        continue;
      }

      ctx.strokeStyle = item.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (item.type === 'highlighter') {
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = pxWidth * 3.4;
      } else {
        ctx.globalAlpha = 1;
        ctx.lineWidth = pxWidth;
      }

      ctx.beginPath();
      const firstX = pts[0].x * width;
      const firstY = pts[0].y * height;
      ctx.moveTo(firstX, firstY);

      if (pts.length === 1) {
        ctx.lineTo(firstX + 0.01, firstY + 0.01);
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const xc = ((pts[i].x + pts[i + 1].x) / 2) * width;
          const yc = ((pts[i].y + pts[i + 1].y) / 2) * height;
          ctx.quadraticCurveTo(pts[i].x * width, pts[i].y * height, xc, yc);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x * width, last.y * height);
      }
      ctx.stroke();
    } else if (item.type === 'arrow' && item.start && item.end) {
      const x1 = item.start.x * width;
      const y1 = item.start.y * height;
      const x2 = item.end.x * width;
      const y2 = item.end.y * height;

      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = pxWidth;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(12, pxWidth * 4.2);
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
    } else if (item.type === 'rect' && item.start && item.end) {
      const x = Math.min(item.start.x, item.end.x) * width;
      const y = Math.min(item.start.y, item.end.y) * height;
      const w = Math.abs(item.end.x - item.start.x) * width;
      const h = Math.abs(item.end.y - item.start.y) * height;

      ctx.strokeStyle = item.color;
      ctx.lineWidth = pxWidth;
      ctx.lineJoin = 'round';
      ctx.strokeRect(x, y, w, h);
    } else if (item.type === 'circle' && item.start && item.end) {
      const cx = ((item.start.x + item.end.x) / 2) * width;
      const cy = ((item.start.y + item.end.y) / 2) * height;
      const rx = Math.max(2, (Math.abs(item.end.x - item.start.x) * width) / 2);
      const ry = Math.max(2, (Math.abs(item.end.y - item.start.y) * height) / 2);

      ctx.strokeStyle = item.color;
      ctx.lineWidth = pxWidth;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.type === 'text' && item.start && item.text) {
      const x = item.start.x * width;
      const y = item.start.y * height;
      const fontSize = Math.max(14, Math.round(width * 0.015));
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      const lines = item.text.split('\n');
      const lineHeight = fontSize * 1.3;
      const maxWidth = Math.max(
        ...lines.map((line) => ctx.measureText(line || ' ').width),
        40
      );
      const padX = Math.round(fontSize * 0.6);
      const padY = Math.round(fontSize * 0.45);
      const boxW = maxWidth + padX * 2;
      const boxH = lines.length * lineHeight + padY * 2;

      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = item.color;
      ctx.lineWidth = Math.max(1.5, fontSize * 0.1);
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = item.color;
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillText(line, x + padX, y + padY + idx * lineHeight);
      });
    }

    ctx.restore();
  }
}

function distToSegment(p: NormalizedPoint, a: NormalizedPoint, b: NormalizedPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

export function hitTestAnnotation(
  item: AnnotationItem,
  pt: NormalizedPoint,
  tolerance = 0.022
): boolean {
  if ((item.type === 'pen' || item.type === 'highlighter') && item.points) {
    const pts = item.points;
    if (pts.length === 1) {
      return Math.hypot(pt.x - pts[0].x, pt.y - pts[0].y) <= tolerance;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSegment(pt, pts[i], pts[i + 1]) <= tolerance) {
        return true;
      }
    }
    return false;
  }

  if (item.type === 'arrow' && item.start && item.end) {
    return distToSegment(pt, item.start, item.end) <= tolerance;
  }

  if (item.type === 'rect' && item.start && item.end) {
    const minX = Math.min(item.start.x, item.end.x);
    const maxX = Math.max(item.start.x, item.end.x);
    const minY = Math.min(item.start.y, item.end.y);
    const maxY = Math.max(item.start.y, item.end.y);
    const nearLeft = Math.abs(pt.x - minX) <= tolerance && pt.y >= minY - tolerance && pt.y <= maxY + tolerance;
    const nearRight = Math.abs(pt.x - maxX) <= tolerance && pt.y >= minY - tolerance && pt.y <= maxY + tolerance;
    const nearTop = Math.abs(pt.y - minY) <= tolerance && pt.x >= minX - tolerance && pt.x <= maxX + tolerance;
    const nearBottom = Math.abs(pt.y - maxY) <= tolerance && pt.x >= minX - tolerance && pt.x <= maxX + tolerance;
    return nearLeft || nearRight || nearTop || nearBottom;
  }

  if (item.type === 'circle' && item.start && item.end) {
    const cx = (item.start.x + item.end.x) / 2;
    const cy = (item.start.y + item.end.y) / 2;
    const rx = Math.max(0.01, Math.abs(item.end.x - item.start.x) / 2);
    const ry = Math.max(0.01, Math.abs(item.end.y - item.start.y) / 2);
    const norm = ((pt.x - cx) / rx) ** 2 + ((pt.y - cy) / ry) ** 2;
    return Math.abs(Math.sqrt(norm) - 1) <= 0.18;
  }

  if (item.type === 'text' && item.start) {
    const w = 0.18;
    const h = 0.06;
    return (
      pt.x >= item.start.x - 0.01 &&
      pt.x <= item.start.x + w &&
      pt.y >= item.start.y - 0.01 &&
      pt.y <= item.start.y + h
    );
  }

  return false;
}
