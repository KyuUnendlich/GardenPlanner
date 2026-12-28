import { union } from 'polygon-clipping';
import type { Pair } from 'polygon-clipping';
import type { Point, Zone } from '../types/garden';

export function zoneCombineStaticError(
  zoneA: Zone | undefined,
  zoneB: Zone | undefined,
  zoneEditingEnabled: boolean,
): string | null {
  if (!zoneEditingEnabled) {
    return 'Unlock zones to combine';
  }

  if (!zoneA || !zoneB) {
    return 'Select exactly 2 zones to combine';
  }

  if (zoneA.id === zoneB.id) {
    return 'Select 2 different zones to combine';
  }

  if (zoneA.kind !== zoneB.kind) {
    return 'Zones must have the same type to combine';
  }

  if (zoneA.smooth || zoneB.smooth) {
    return 'Spline zones cannot be combined (polygon zones only)';
  }

  if (zoneA.points.length < 3 || zoneB.points.length < 3) {
    return 'Zones need at least 3 points to combine';
  }

  return null;
}

export function getZoneCombineStaticIssue(zones: Zone[], zoneEditingEnabled: boolean): string | null {
  if (zones.length !== 2) {
    return zoneEditingEnabled ? 'Select exactly 2 zones to combine' : 'Unlock zones to combine';
  }

  return zoneCombineStaticError(zones[0], zones[1], zoneEditingEnabled);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function perpendicularDistanceCm(point: Point, lineStart: Point, lineEnd: Point): number {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const length = Math.hypot(dx, dy);

  if (length < 1e-9) {
    return Math.hypot(point.x - lineStart.x, point.y - lineStart.y);
  }

  return Math.abs(dx * (point.y - lineStart.y) - dy * (point.x - lineStart.x)) / length;
}

function cleanRing(ring: Pair[]): Point[] {
  const raw: Point[] = [];

  for (const pair of ring) {
    const candidate = { x: round2(pair[0]), y: round2(pair[1]) };
    const last = raw[raw.length - 1];

    if (!last || Math.hypot(candidate.x - last.x, candidate.y - last.y) >= 0.01) {
      raw.push(candidate);
    }
  }

  while (
    raw.length > 1
    && Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].y - raw[raw.length - 1].y) < 0.01
  ) {
    raw.pop();
  }

  let points = raw;
  let changed = true;
  let guard = 0;

  while (changed && points.length > 3 && guard < 200) {
    changed = false;
    guard += 1;
    const nextPoints: Point[] = [];

    for (let index = 0; index < points.length; index += 1) {
      const prev = points[(index - 1 + points.length) % points.length];
      const current = points[index];
      const next = points[(index + 1) % points.length];

      if (perpendicularDistanceCm(current, prev, next) <= 0.02) {
        changed = true;
        continue;
      }

      nextPoints.push(current);
    }

    points = nextPoints;
  }

  return points;
}

function signedAreaCm2(points: Point[]): number {
  let sum = 0;

  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    sum += current.x * next.y - next.x * current.y;
  }

  return sum / 2;
}

function toClosedRing(points: Point[]): Pair[] {
  const pairs: Pair[] = points.map((point) => [point.x, point.y]);
  pairs.push([points[0].x, points[0].y]);
  return pairs;
}

export function combineZonePolygons(
  zoneA: Zone,
  zoneB: Zone,
): { ok: true; points: Point[] } | { ok: false; error: string } {
  let multiPolygon;

  try {
    multiPolygon = union([toClosedRing(zoneA.points)], [toClosedRing(zoneB.points)]);
  } catch {
    return { ok: false, error: 'Zone outlines are invalid and could not be combined' };
  }

  const polygons = multiPolygon.filter(
    (polygon) => polygon.length > 0 && polygon[0].length >= 4,
  );

  if (polygons.length === 0) {
    return { ok: false, error: 'Combining produced an empty shape' };
  }

  if (polygons.length > 1) {
    return {
      ok: false,
      error: 'Zones must overlap or touch along an edge to combine into one zone',
    };
  }

  const polygon = polygons[0];

  if (polygon.slice(1).some((hole) => Math.abs(signedAreaCm2(hole.map(([x, y]) => ({ x, y })))) > 1)) {
    return {
      ok: false,
      error: 'Combining these shapes would enclose a hole, which zones do not support',
    };
  }

  const cleaned = cleanRing(polygon[0]);

  if (cleaned.length < 3 || Math.abs(signedAreaCm2(cleaned)) < 1) {
    return { ok: false, error: 'Combined shape is too small or invalid' };
  }

  return { ok: true, points: cleaned };
}
