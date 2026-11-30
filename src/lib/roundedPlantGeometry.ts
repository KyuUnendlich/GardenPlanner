import * as THREE from 'three';

const FACE_SPAN = (65 * Math.PI) / 180;
const HALF_FACE = FACE_SPAN / 2;
const SECTOR_SPAN = Math.PI / 2;
const FACE_SEGMENTS = 8;

type PerimeterPoint = {
  x: number;
  z: number;
  u: number;
};

function createPerimeter(radius: number): PerimeterPoint[] {
  const arcRadius = radius / (Math.SQRT2 * Math.sin(HALF_FACE));
  const centerOffset = arcRadius * (Math.sin(HALF_FACE) - Math.cos(HALF_FACE));
  const points: PerimeterPoint[] = [];

  for (let sector = 0; sector < 4; sector += 1) {
    const sectorAngle = sector * SECTOR_SPAN;
    const centerX = Math.cos(sectorAngle) * centerOffset;
    const centerZ = Math.sin(sectorAngle) * centerOffset;

    for (let step = 0; step <= FACE_SEGMENTS; step += 1) {
      const fraction = step / FACE_SEGMENTS;
      const normalAngle = sectorAngle - HALF_FACE + FACE_SPAN * fraction;
      points.push({
        x: centerX + Math.cos(normalAngle) * arcRadius,
        z: centerZ + Math.sin(normalAngle) * arcRadius,
        u: fraction,
      });
    }
  }

  return points;
}

export function createRoundedPlantGeometry(radius: number, height: number): THREE.BufferGeometry {
  const points = createPerimeter(radius);
  const positions: number[] = [];
  const uvs: number[] = [];
  const bottom = -height / 2;
  const top = height / 2;

  function pushVertex(x: number, y: number, z: number, u: number, v: number) {
    positions.push(x, y, z);
    uvs.push(u, v);
  }

  function isSamePoint(a: PerimeterPoint, b: PerimeterPoint) {
    return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.z - b.z) < 1e-9;
  }

  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];

    if (isSamePoint(a, b)) {
      continue;
    }

    let nextU = b.u;

    if (nextU - a.u > 0.5) {
      nextU -= 1;
    } else if (a.u - nextU > 0.5) {
      nextU += 1;
    }

    pushVertex(a.x, bottom, a.z, a.u, 0);
    pushVertex(b.x, top, b.z, nextU, 1);
    pushVertex(b.x, bottom, b.z, nextU, 0);

    pushVertex(a.x, bottom, a.z, a.u, 0);
    pushVertex(a.x, top, a.z, a.u, 1);
    pushVertex(b.x, top, b.z, nextU, 1);
  }

  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];

    if (isSamePoint(a, b)) {
      continue;
    }

    const aU = (a.x / radius + 1) / 2;
    const aV = 0.75 + ((a.z / radius + 1) / 2) * 0.25;
    const bU = (b.x / radius + 1) / 2;
    const bV = 0.75 + ((b.z / radius + 1) / 2) * 0.25;

    pushVertex(0, top, 0, 0.5, 0.875);
    pushVertex(b.x, top, b.z, bU, bV);
    pushVertex(a.x, top, a.z, aU, aV);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();

  return geometry;
}
