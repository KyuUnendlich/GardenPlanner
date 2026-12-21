import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

type Point = { x: number; y: number };

type Props = {
  imageDataUrl: string;
  onApply: (imageDataUrl: string) => void;
  onClose: () => void;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersects =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function samePoint(a: Point, b: Point): boolean {
  return distance(a, b) < 0.5;
}

type Edge = 'top' | 'right' | 'bottom' | 'left';

function projectToRectEdge(point: Point, w: number, h: number): Point {
  const x = clamp(point.x, 0, w);
  const y = clamp(point.y, 0, h);
  // If already inside (not outside), return as-is; caller decides.
  const leftDist = Math.abs(point.x - 0);
  const rightDist = Math.abs(point.x - w);
  const topDist = Math.abs(point.y - 0);
  const bottomDist = Math.abs(point.y - h);

  // When outside, clamp to bounds gives a border point; but for corners outside we want nearest edge.
  const clamped = { x, y };
  const outside = point.x < 0 || point.x > w || point.y < 0 || point.y > h;
  if (!outside) return clamped;

  // If clamped lands on a corner area, pick nearest edge by distance to the infinite edge line.
  const onLeft = x === 0;
  const onRight = x === w;
  const onTop = y === 0;
  const onBottom = y === h;
  const edgeCount = [onLeft, onRight, onTop, onBottom].filter(Boolean).length;
  if (edgeCount <= 1) return clamped;

  // Corner: choose closest edge.
  const min = Math.min(leftDist, rightDist, topDist, bottomDist);
  if (min === leftDist) return { x: 0, y };
  if (min === rightDist) return { x: w, y };
  if (min === topDist) return { x, y: 0 };
  return { x, y: h };
}

function isOutsideRect(point: Point, w: number, h: number): boolean {
  return point.x < 0 || point.x > w || point.y < 0 || point.y > h;
}

function isOnEdge(point: Point, w: number, h: number): boolean {
  return point.x === 0 || point.x === w || point.y === 0 || point.y === h;
}

function perimeterPos(p: Point, w: number, h: number): { edge: Edge; t: number; pos: number } {
  // Clockwise perimeter starting at (0,0) along top edge.
  // top: (x,0) x in [0,w], pos = x
  // right: (w,y) y in [0,h], pos = w + y
  // bottom: (w-x,h) x in [0,w], pos = w + h + x
  // left: (0,h-y) y in [0,h], pos = 2w + h + y
  const eps = 0.001;
  if (Math.abs(p.y - 0) <= eps) return { edge: 'top', t: clamp(p.x / (w || 1), 0, 1), pos: clamp(p.x, 0, w) };
  if (Math.abs(p.x - w) <= eps) return { edge: 'right', t: clamp(p.y / (h || 1), 0, 1), pos: w + clamp(p.y, 0, h) };
  if (Math.abs(p.y - h) <= eps) return { edge: 'bottom', t: clamp((w - p.x) / (w || 1), 0, 1), pos: w + h + clamp(w - p.x, 0, w) };
  if (Math.abs(p.x - 0) <= eps) return { edge: 'left', t: clamp((h - p.y) / (h || 1), 0, 1), pos: 2 * w + h + clamp(h - p.y, 0, h) };
  // Fallback: project to nearest edge
  const proj = projectToRectEdge(p, w, h);
  return perimeterPos(proj, w, h);
}

function edgePath(from: Point, to: Point, w: number, h: number, clockwise: boolean): Point[] {
  // Boundary points from `from` to `to` along rectangle perimeter (excluding `from`, including `to`).
  const total = 2 * w + 2 * h;
  if (total <= 0) return [{ ...to }];
  const start = perimeterPos(from, w, h).pos;
  const end = perimeterPos(to, w, h).pos;
  const eps = 0.001;

  if (clockwise) {
    let distToEnd = end - start;
    if (distToEnd <= eps) distToEnd += total;
    const corners = [
      { p: 0, pt: { x: 0, y: 0 } },
      { p: w, pt: { x: w, y: 0 } },
      { p: w + h, pt: { x: w, y: h } },
      { p: 2 * w + h, pt: { x: 0, y: h } },
    ];
    const between = corners
      .map((c) => {
        let d = c.p - start;
        if (d <= eps) d += total;
        return { d, pt: c.pt };
      })
      .filter((c) => c.d < distToEnd - eps)
      .sort((a, b) => a.d - b.d)
      .map((c) => c.pt)
      .filter((p, i, arr) => !samePoint(p, from) && !samePoint(p, to) && (i === 0 || !samePoint(p, arr[i - 1])));
    return [...between, { ...to }];
  }

  // CCW: reverse of CW path from `to` to `from`.
  const forward = edgePath(to, from, w, h, true);
  const rev = forward.slice(0, -1).reverse();
  rev.push({ ...to });
  return rev.filter((p, i) => i === 0 || !samePoint(p, rev[i - 1]));
}

function buildRegions(points: Point[], w: number, h: number): [Point[], Point[]] | null {
  if (points.length < 2) return null;
  const start = points[0];
  const end = points[points.length - 1];
  if (!isOnEdge(start, w, h) || !isOnEdge(end, w, h)) return null;

  const cwBoundary = edgePath(end, start, w, h, true); // end -> ... -> start
  const ccwBoundary = edgePath(end, start, w, h, false);

  const regionA = [...points, ...cwBoundary];
  const regionB = [...points, ...ccwBoundary];
  return [regionA, regionB];
}

export default function ManualCutoutEditor({ imageDataUrl, onApply, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const onApplyRef = useRef(onApply);
  onApplyRef.current = onApply;

  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [finished, setFinished] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<'A' | 'B' | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [status, setStatus] = useState(
    'Click outside the image to set a start point on the edge, draw the cut line, then click outside again to finish.',
  );

  useEffect(() => {
    const img = new Image();
    img.onload = () => setImage(img);
    img.onerror = () => setStatus('Failed to load image.');
    img.src = imageDataUrl;
  }, [imageDataUrl]);

  const display = useMemo(() => {
    if (!image) return null;
    const maxW = Math.min(980, window.innerWidth - 160);
    const maxH = Math.min(460, window.innerHeight - 360);
    const scale = Math.min(1, maxW / image.naturalWidth, maxH / image.naturalHeight);
    return {
      width: Math.round(image.naturalWidth * scale),
      height: Math.round(image.naturalHeight * scale),
      scale,
    };
  }, [image]);

  useEffect(() => {
    if (!image || !display || !canvasRef.current) return;
    const canvas = canvasRef.current;
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);

    const regions = finished ? buildRegions(points, canvas.width, canvas.height) : null;
    if (regions && selectedRegion) {
      const poly = selectedRegion === 'A' ? regions[0] : regions[1];
      ctx.save();
      ctx.fillStyle = 'rgba(214, 69, 69, 0.35)';
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (points.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#1f7ae0';
      ctx.fillStyle = '#1f7ae0';
      ctx.lineWidth = Math.max(2, 2 / display.scale);
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      if (!finished && hover) {
        ctx.lineTo(hover.x, hover.y);
      }
      ctx.stroke();

      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(4, 4 / display.scale), 0, Math.PI * 2);
        const isEndpoint = i === 0 || i === points.length - 1;
        ctx.fillStyle = isEndpoint ? '#f5c542' : '#1f7ae0';
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = Math.max(1.5, 1.5 / display.scale);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [image, display, points, finished, hover, selectedRegion]);

  function getPointerInfo(event: React.MouseEvent<HTMLDivElement>): { point: Point; outside: boolean } | null {
    if (!display || !canvasRef.current) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    const raw = {
      x: ((event.clientX - rect.left) / rect.width) * canvasRef.current.width,
      y: ((event.clientY - rect.top) / rect.height) * canvasRef.current.height,
    };
    const outside = isOutsideRect(raw, canvasRef.current.width, canvasRef.current.height);
    const point = outside
      ? projectToRectEdge(raw, canvasRef.current.width, canvasRef.current.height)
      : raw;
    return { point, outside };
  }

  function handleClick(event: React.MouseEvent<HTMLDivElement>) {
    const info = getPointerInfo(event);
    if (!info || !canvasRef.current) return;
    const { point, outside } = info;

    if (finished) {
      const regions = buildRegions(points, canvasRef.current.width, canvasRef.current.height);
      if (!regions) return;
      // Use a point slightly inset from edge for reliable hit testing.
      const testPoint = {
        x: clamp(point.x, 0.5, canvasRef.current.width - 0.5),
        y: clamp(point.y, 0.5, canvasRef.current.height - 0.5),
      };
      const hitA = pointInPolygon(testPoint, regions[0]);
      const hitB = pointInPolygon(testPoint, regions[1]);
      const pick: 'A' | 'B' = hitA ? 'A' : hitB ? 'B' : selectedRegion ?? 'A';
      setSelectedRegion(pick);
      setStatus('Part selected (red). Press Delete/Backspace or “Remove selected” to remove it.');
      return;
    }

    if (points.length === 0 && !outside) {
      setStatus('Start by clicking outside the image to place the start point on the edge.');
      return;
    }

    // Ignore duplicate point
    if (points.length > 0 && samePoint(point, points[points.length - 1])) return;

    const next = [...points, point];
    const isEdgePoint = outside || isOnEdge(point, canvasRef.current.width, canvasRef.current.height);
    const hasStartOnEdge = points.length > 0 && isOnEdge(points[0], canvasRef.current.width, canvasRef.current.height);

    // Finish when second edge point is placed (and we have a start edge point).
    if (isEdgePoint && hasStartOnEdge && next.length >= 2) {
      if (samePoint(next[0], next[next.length - 1])) return;
      setPoints(next);
      setFinished(true);
      setHover(null);
      setSelectedRegion(null);
      setStatus('Cut finished. Click a part to select it, then press Delete/Backspace to remove it.');
      return;
    }

    setPoints(next);
    if (next.length === 1) {
      setStatus('Start point set on edge. Draw the cut line, then click outside the image to finish.');
    } else {
      setStatus('Drawing cut line… Click outside the image to set the end point and finish.');
    }
  }

  function handleMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    if (finished) return;
    const info = getPointerInfo(event);
    if (info) setHover(info.point);
  }

  function removeSelected() {
    if (!image || !finished || !selectedRegion || points.length < 2) return;
    const regions = buildRegions(points, image.naturalWidth, image.naturalHeight);
    if (!regions) return;
    const removePoly = selectedRegion === 'A' ? regions[0] : regions[1];

    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of removePoly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    minX = Math.max(0, Math.floor(minX));
    minY = Math.max(0, Math.floor(minY));
    maxX = Math.min(canvas.width - 1, Math.ceil(maxX));
    maxY = Math.min(canvas.height - 1, Math.ceil(maxY));

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (pointInPolygon({ x: x + 0.5, y: y + 0.5 }, removePoly)) {
          px[(y * canvas.width + x) * 4 + 3] = 0;
        }
      }
    }

    ctx.putImageData(data, 0, 0);
    const nextDataUrl = canvas.toDataURL('image/png');

    // Apply to the working image but keep editor open for more cuts.
    const nextImage = new Image();
    nextImage.onload = () => {
      setImage(nextImage);
      setPoints([]);
      setFinished(false);
      setSelectedRegion(null);
      setHover(null);
      setStatus('Cut applied. Click outside the image to start another cut, or finish manual cutout.');
    };
    nextImage.src = nextDataUrl;
    onApplyRef.current(nextDataUrl);
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!finished && points.length > 0) {
          setPoints([]);
          setHover(null);
          setSelectedRegion(null);
          setStatus('Points cleared. Click outside the image to set a start point on the edge.');
        } else if (finished) {
          setFinished(false);
          setSelectedRegion(null);
          setStatus('Cut reopened. Adjust by resetting or continue drawing from scratch.');
          // Easier to reset fully for now
          setPoints([]);
          setHover(null);
          setStatus('Points cleared. Click outside the image to set a start point on the edge.');
        } else {
          onClose();
        }
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && finished && selectedRegion) {
        event.preventDefault();
        removeSelected();
        return;
      }
      if ((event.key === 'z' || event.key === 'Z') && (event.ctrlKey || event.metaKey) && !finished && points.length > 0) {
        event.preventDefault();
        setPoints((current) => current.slice(0, -1));
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [finished, selectedRegion, points, image, onClose]);

  function reset() {
    setPoints([]);
    setFinished(false);
    setSelectedRegion(null);
    setHover(null);
    setStatus('Click outside the image to set a start point on the edge, draw the cut line, then click outside again to finish.');
  }

  function finishManualCutout() {
    onClose();
  }

  return (
    <div
      className="modal-backdrop manual-cutout-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="manual-cutout" role="dialog" aria-modal="true" aria-label="Manual cutout">
        <header className="modal-header">
          <div className="modal-title">
            <h2>Manual cutout</h2>
          </div>
          <button type="button" className="icon-button" title="Close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="manual-cutout-body">
          <p className="manual-cutout-status">{status}</p>
          <div
            ref={wrapRef}
            className="manual-cutout-canvas-wrap"
            onClick={handleClick}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => { if (!finished) setHover(null); }}
          >
            {display ? (
              <canvas
                ref={canvasRef}
                className="manual-cutout-canvas"
                style={{ width: display.width, height: display.height }}
              />
            ) : (
              <p className="hint">Loading image…</p>
            )}
          </div>
          <div className="manual-cutout-actions">
            <button type="button" onClick={reset}>Reset points</button>
            <button
              type="button"
              disabled={!finished || !selectedRegion}
              onClick={removeSelected}
            >
              Remove selected
            </button>
            <button type="button" className="primary-button" onClick={finishManualCutout}>
              Finish manual cutout
            </button>
            <span className="hint">Click outside image to start/end on edge. Click a side to select. Delete removes. Ctrl+Z undoes point. Esc resets/closes.</span>
          </div>
        </div>
      </section>
    </div>
  );
}
