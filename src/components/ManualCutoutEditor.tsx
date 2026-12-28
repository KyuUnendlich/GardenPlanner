import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

type Point = { x: number; y: number };

type Props = {
  imageDataUrl: string;
  onApply: (imageDataUrl: string) => void;
  onClose: () => void;
};

type CutMode = 'edge' | 'polygon' | null;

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

function polygonArea(points: Point[]): number {
  let sum = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += points[j].x * points[i].y - points[i].x * points[j].y;
  }
  return Math.abs(sum) / 2;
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
  const leftDist = Math.abs(point.x - 0);
  const rightDist = Math.abs(point.x - w);
  const topDist = Math.abs(point.y - 0);
  const bottomDist = Math.abs(point.y - h);

  const clamped = { x, y };
  const outside = point.x < 0 || point.x > w || point.y < 0 || point.y > h;
  if (!outside) return clamped;

  const onLeft = x === 0;
  const onRight = x === w;
  const onTop = y === 0;
  const onBottom = y === h;
  const edgeCount = [onLeft, onRight, onTop, onBottom].filter(Boolean).length;
  if (edgeCount <= 1) return clamped;

  const min = Math.min(leftDist, rightDist, topDist, bottomDist);
  if (min === leftDist) return { x: 0, y };
  if (min === rightDist) return { x: w, y };
  if (min === topDist) return { x, y: 0 };
  return { x, y: h };
}

function nearestRectEdgePoint(point: Point, w: number, h: number): Point {
  const x = clamp(point.x, 0, w);
  const y = clamp(point.y, 0, h);
  const candidates: { d: number; p: Point }[] = [
    { d: y, p: { x, y: 0 } },
    { d: w - x, p: { x: w, y } },
    { d: h - y, p: { x, y: h } },
    { d: x, p: { x: 0, y } },
  ];
  return candidates.reduce((best, entry) => (entry.d < best.d ? entry : best)).p;
}

function isOutsideRect(point: Point, w: number, h: number): boolean {
  return point.x < 0 || point.x > w || point.y < 0 || point.y > h;
}

function isOnEdge(point: Point, w: number, h: number): boolean {
  return point.x === 0 || point.x === w || point.y === 0 || point.y === h;
}

function perimeterPos(p: Point, w: number, h: number): { edge: Edge; t: number; pos: number } {
  const eps = 0.001;
  if (Math.abs(p.y - 0) <= eps) return { edge: 'top', t: clamp(p.x / (w || 1), 0, 1), pos: clamp(p.x, 0, w) };
  if (Math.abs(p.x - w) <= eps) return { edge: 'right', t: clamp(p.y / (h || 1), 0, 1), pos: w + clamp(p.y, 0, h) };
  if (Math.abs(p.y - h) <= eps) return { edge: 'bottom', t: clamp((w - p.x) / (w || 1), 0, 1), pos: w + h + clamp(w - p.x, 0, w) };
  if (Math.abs(p.x - 0) <= eps) return { edge: 'left', t: clamp((h - p.y) / (h || 1), 0, 1), pos: 2 * w + h + clamp(h - p.y, 0, h) };
  const proj = projectToRectEdge(p, w, h);
  return perimeterPos(proj, w, h);
}

function edgePath(from: Point, to: Point, w: number, h: number, clockwise: boolean): Point[] {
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

  const cwBoundary = edgePath(end, start, w, h, true);
  const ccwBoundary = edgePath(end, start, w, h, false);

  const regionA = [...points, ...cwBoundary];
  const regionB = [...points, ...ccwBoundary];
  return [regionA, regionB];
}

const INITIAL_STATUS =
  'Click inside the image to draw a cut (close via start point / Close shape), or click outside to start on the image edge.';

export default function ManualCutoutEditor({ imageDataUrl, onApply, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const onApplyRef = useRef(onApply);
  onApplyRef.current = onApply;

  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [cutMode, setCutMode] = useState<CutMode>(null);
  const [finished, setFinished] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<'A' | 'B' | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [status, setStatus] = useState(INITIAL_STATUS);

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

    if (finished && selectedRegion) {
      ctx.save();
      ctx.fillStyle = 'rgba(214, 69, 69, 0.35)';

      if (cutMode === 'polygon') {
        ctx.beginPath();
        if (selectedRegion === 'B') {
          ctx.moveTo(0, 0);
          ctx.lineTo(canvas.width, 0);
          ctx.lineTo(canvas.width, canvas.height);
          ctx.lineTo(0, canvas.height);
          ctx.closePath();
        }
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
        ctx.closePath();
        ctx.fill('evenodd');
      } else {
        const regions = buildRegions(points, canvas.width, canvas.height);
        if (regions) {
          const poly = selectedRegion === 'A' ? regions[0] : regions[1];
          ctx.beginPath();
          ctx.moveTo(poly[0].x, poly[0].y);
          for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
          ctx.closePath();
          ctx.fill();
        }
      }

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
      if (finished && cutMode === 'polygon') {
        ctx.closePath();
      } else if (!finished && hover) {
        ctx.lineTo(hover.x, hover.y);
      }
      ctx.stroke();

      if (!finished && points.length >= 3 && !isOnEdge(points[0], canvas.width, canvas.height)) {
        ctx.beginPath();
        ctx.arc(points[0].x, points[0].y, Math.max(10, 10 / display.scale), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(245, 197, 66, 0.85)';
        ctx.lineWidth = Math.max(1.5, 1.5 / display.scale);
        ctx.stroke();
      }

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
  }, [image, display, points, cutMode, finished, hover, selectedRegion]);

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

  function closeInteriorPolygon() {
    if (!canvasRef.current || finished) return;
    const w = canvasRef.current.width;
    const h = canvasRef.current.height;

    const cleaned: Point[] = [];
    for (const p of points) {
      if (!cleaned.length || !samePoint(cleaned[cleaned.length - 1], p)) {
        cleaned.push({ x: clamp(p.x, 0.5, w - 0.5), y: clamp(p.y, 0.5, h - 0.5) });
      }
    }
    if (cleaned.length > 1 && samePoint(cleaned[0], cleaned[cleaned.length - 1])) {
      cleaned.pop();
    }

    if (cleaned.length < 3 || polygonArea(cleaned) < 4) {
      setStatus('Inner shape needs at least 3 non-collinear points — add points further apart or press Esc to reset.');
      return;
    }

    setPoints(cleaned);
    setCutMode('polygon');
    setFinished(true);
    setHover(null);
    setSelectedRegion(null);
    setStatus('Shape closed. Click inside or outside the shape to choose which part to remove (red), then press Delete/Backspace or “Remove selected”.');
  }

  function handleClick(event: React.MouseEvent<HTMLDivElement>) {
    const info = getPointerInfo(event);
    if (!info || !canvasRef.current) return;
    const { point, outside } = info;
    const w = canvasRef.current.width;
    const h = canvasRef.current.height;

    if (finished) {
      const testPoint = {
        x: clamp(point.x, 0.5, w - 0.5),
        y: clamp(point.y, 0.5, h - 0.5),
      };

      if (cutMode === 'polygon') {
        const hitInside = pointInPolygon(testPoint, points);
        setSelectedRegion(hitInside ? 'A' : 'B');
        setStatus(
          hitInside
            ? 'Inside of shape selected (red). Press Delete/Backspace or “Remove selected” to remove the inside.'
            : 'Outside of shape selected (red). Press Delete/Backspace or “Remove selected” to keep only the inside shape.',
        );
        return;
      }

      const regions = buildRegions(points, w, h);
      if (!regions) return;
      const hitA = pointInPolygon(testPoint, regions[0]);
      const hitB = pointInPolygon(testPoint, regions[1]);
      const pick: 'A' | 'B' = hitA ? 'A' : hitB ? 'B' : selectedRegion ?? 'A';
      setSelectedRegion(pick);
      setStatus('Part selected (red). Press Delete/Backspace or “Remove selected” to remove it.');
      return;
    }

    const startOnEdge = points.length > 0 && isOnEdge(points[0], w, h);
    const closeThreshold = display ? Math.max(4, 12 / display.scale) : 8;

    if (!outside && points.length >= 3 && !startOnEdge && distance(point, points[0]) <= closeThreshold) {
      closeInteriorPolygon();
      return;
    }

    if (points.length > 0 && samePoint(point, points[points.length - 1])) return;

    const next = [...points, point];
    const isEdgePoint = outside || isOnEdge(point, w, h);

    if (isEdgePoint && points.length > 0) {
      const startAnchor = startOnEdge ? points[0] : nearestRectEdgePoint(points[0], w, h);
      const endPoint = next[next.length - 1];

      if (!samePoint(startAnchor, endPoint)) {
        const candidate = startOnEdge ? next : [startAnchor, ...next];
        const regions = buildRegions(candidate, w, h);

        if (
          regions &&
          polygonArea(regions[0]) >= 1 &&
          polygonArea(regions[1]) >= 1
        ) {
          setPoints(candidate);
          setCutMode('edge');
          setFinished(true);
          setHover(null);
          setSelectedRegion(null);
          setStatus('Cut finished. Click a part to select it (red), then press Delete/Backspace to remove it.');
          return;
        }
      }
    }

    setPoints(next);
    if (next.length === 1) {
      if (startOnEdge || isOnEdge(next[0], w, h)) {
        setStatus('Start point set on edge. Draw the cut line, then click outside the image (or another edge) to finish.');
      } else {
        setStatus('Started inside the image. Keep drawing, then click outside to cut through to the edge, or click the start point (or “Close shape”) for an inner shape.');
      }
    } else if (!startOnEdge && next.length >= 3) {
      setStatus('Drawing… Click outside to cut to the edge, or click the yellow start point (or “Close shape” / Enter) to close an inner shape.');
    } else {
      setStatus('Drawing cut line… Click outside the image (or on another edge) to finish.');
    }
  }

  function handleMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    if (finished) return;
    const info = getPointerInfo(event);
    if (info) setHover(info.point);
  }

  function removeSelected() {
    if (!image || !finished || !selectedRegion || points.length < 2) return;
    const w = image.naturalWidth;
    const h = image.naturalHeight;

    let removePoly: Point[] | null = null;
    if (cutMode !== 'polygon') {
      const regions = buildRegions(points, w, h);
      if (!regions) return;
      removePoly = selectedRegion === 'A' ? regions[0] : regions[1];
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;

    const bboxSource =
      cutMode === 'polygon'
        ? selectedRegion === 'A'
          ? points
          : null
        : removePoly;

    let minX = 0;
    let minY = 0;
    let maxX = w - 1;
    let maxY = h - 1;
    if (bboxSource) {
      minX = Infinity;
      minY = Infinity;
      maxX = -Infinity;
      maxY = -Infinity;
      for (const p of bboxSource) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      minX = Math.max(0, Math.floor(minX));
      minY = Math.max(0, Math.floor(minY));
      maxX = Math.min(w - 1, Math.ceil(maxX));
      maxY = Math.min(h - 1, Math.ceil(maxY));
    }

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const index = (y * w + x) * 4;
        if (px[index + 3] === 0) continue;
        const test = { x: x + 0.5, y: y + 0.5 };
        const shouldRemove =
          cutMode === 'polygon'
            ? selectedRegion === 'A'
              ? pointInPolygon(test, points)
              : !pointInPolygon(test, points)
            : removePoly !== null && pointInPolygon(test, removePoly);
        if (shouldRemove) {
          px[index + 3] = 0;
        }
      }
    }

    ctx.putImageData(data, 0, 0);
    const nextDataUrl = canvas.toDataURL('image/png');

    const nextImage = new Image();
    nextImage.onload = () => {
      setImage(nextImage);
      setPoints([]);
      setCutMode(null);
      setFinished(false);
      setSelectedRegion(null);
      setHover(null);
      setStatus('Cut applied. Start the next cut anywhere inside or outside the image, or click Finish manual cutout.');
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
          setCutMode(null);
          setHover(null);
          setSelectedRegion(null);
          setStatus(INITIAL_STATUS);
        } else if (finished) {
          setFinished(false);
          setCutMode(null);
          setSelectedRegion(null);
          setPoints([]);
          setHover(null);
          setStatus('Cut cleared (nothing removed yet). Start a new cut inside or outside the image.');
        } else {
          onClose();
        }
        return;
      }
      if (event.key === 'Enter' && !finished && points.length >= 3) {
        event.preventDefault();
        closeInteriorPolygon();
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
  }, [finished, cutMode, points, selectedRegion, image, onClose]);

  function reset() {
    setPoints([]);
    setCutMode(null);
    setFinished(false);
    setSelectedRegion(null);
    setHover(null);
    setStatus(INITIAL_STATUS);
  }

  function finishManualCutout() {
    onClose();
  }

  const canCloseShape =
    !finished &&
    points.length >= 3 &&
    Boolean(image) &&
    !isOnEdge(points[0], image?.naturalWidth ?? 0, image?.naturalHeight ?? 0);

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
              disabled={!canCloseShape}
              title="Close the current inside points into a closed shape (also Enter or clicking the start point)"
              onClick={closeInteriorPolygon}
            >
              Close shape
            </button>
            <button
              type="button"
              disabled={!finished || !selectedRegion}
              onClick={removeSelected}
            >
              Remove selected
            </button>
            <span className="hint">Start inside (close via start / Close shape / Enter) or outside for edge cuts. Click a side to select, Delete removes. Ctrl+Z last point, Esc reset/close.</span>
            <button type="button" className="primary-button" onClick={finishManualCutout}>
              Finish manual cutout
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
