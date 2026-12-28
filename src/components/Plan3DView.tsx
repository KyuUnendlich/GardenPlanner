import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createRoundedPlantGeometry } from '../lib/roundedPlantGeometry';
import {
  ZONE_BASE_Y_M,
  ZONE_STEP_Y_M,
  sortZonesByPriority,
} from '../lib/zonePriority';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
import { usePlantStore } from '../store/usePlantStore';
import type {
  GardenPlan,
  PlantDisplayMode,
  PlantSpecies,
  Point,
  Zone,
  ZoneKind,
} from '../types/garden';

const CAMERA_HEIGHT_M = 1.8;
const MAX_PITCH_RAD = (70 * Math.PI) / 180;
const LOOK_SENSITIVITY = 0.0022;
const WALK_SPEED_MPS = 2.5;
const SPRINT_SPEED_MPS = 5;
const BOUNDARY_MARGIN_M = 2;
const RADIAL_BILLBOARD_COUNT = 8;

const zoneColors: Record<ZoneKind, string> = {
  grass: '#a9d07a',
  flowerbed: '#b87a4b',
  path: '#d6cfbd',
  soil: '#8a6244',
  water: '#79b8d6',
  paved: '#b9b7af',
  inaccessible: '#8e9491',
};

function toWorld(point: Point, plan: GardenPlan): [number, number] {
  return [
    (point.x - plan.widthCm / 2) / 100,
    (point.y - plan.heightCm / 2) / 100,
  ];
}

function ZoneSurface({
  zone,
  plan,
  layerIndex,
}: {
  zone: Zone;
  plan: GardenPlan;
  layerIndex: number;
}) {
  const shape = useMemo(() => {
    const worldPoints = zone.points.map((point) => {
      const [x, z] = toWorld(point, plan);
      return new THREE.Vector2(x, -z);
    });
    const sampledPoints = zone.smooth
      ? new THREE.SplineCurve(worldPoints).getPoints(Math.max(16, worldPoints.length * 8))
      : worldPoints;
    const result = new THREE.Shape();
    result.setFromPoints(sampledPoints);
    return result;
  }, [zone, plan.widthCm, plan.heightCm]);

  const heightM = ZONE_BASE_Y_M + layerIndex * ZONE_STEP_Y_M;

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, heightM, 0]}
      renderOrder={10 + layerIndex}
    >
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial
        color={zoneColors[zone.kind]}
        side={THREE.DoubleSide}
        roughness={1}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-(4 + layerIndex * 2)}
      />
    </mesh>
  );
}

function GardenGrid({ plan, visible }: { plan: GardenPlan; visible: boolean }) {
  const gridSizeCm = useEditorStore((state) => state.gridSizeCm);

  const geometry = useMemo(() => {
    const halfWidth = plan.widthCm / 200;
    const halfDepth = plan.heightCm / 200;
    const step = Math.max(10, gridSizeCm) / 100;
    const columns = Math.floor((halfWidth * 2) / step);
    const rows = Math.floor((halfDepth * 2) / step);
    const points: THREE.Vector3[] = [];

    for (let index = 0; index <= columns; index += 1) {
      const x = -halfWidth + index * step;
      points.push(new THREE.Vector3(x, 0, -halfDepth), new THREE.Vector3(x, 0, halfDepth));
    }

    for (let index = 0; index <= rows; index += 1) {
      const z = -halfDepth + index * step;
      points.push(new THREE.Vector3(-halfWidth, 0, z), new THREE.Vector3(halfWidth, 0, z));
    }

    return new THREE.BufferGeometry().setFromPoints(points);
  }, [plan.widthCm, plan.heightCm, gridSizeCm]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  if (!visible) {
    return null;
  }

  const gridY = ZONE_BASE_Y_M + plan.zones.length * ZONE_STEP_Y_M + 0.001;

  return (
    <lineSegments geometry={geometry} position={[0, gridY, 0]} renderOrder={500}>
      <lineBasicMaterial
        color="#cbd8c3"
        opacity={0.85}
        transparent
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </lineSegments>
  );
}

function RoundedPlantGeometry({ radius, height }: { radius: number; height: number }) {
  const geometry = useMemo(() => createRoundedPlantGeometry(radius, height), [radius, height]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return <primitive object={geometry} attach="geometry" />;
}

function PlantGeometry({ radius, height }: { radius: number; height: number }) {
  if (height > radius * 2) {
    return <RoundedPlantGeometry radius={radius} height={height} />;
  }

  return <cylinderGeometry args={[radius, radius, height, 16]} />;
}

function PlantBillboard({
  imageData,
  x,
  z,
  radius,
  height,
}: {
  imageData: string;
  x: number;
  z: number;
  radius: number;
  height: number;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const texture = useLoader(THREE.TextureLoader, imageData);

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }, [texture]);

  useFrame(() => {
    if (!meshRef.current) {
      return;
    }

    meshRef.current.rotation.y = Math.atan2(
      camera.position.x - x,
      camera.position.z - z,
    );
  });

  return (
    <mesh ref={meshRef} position={[x, height / 2, z]}>
      <planeGeometry args={[Math.max(0.1, radius * 2), height]} />
      <meshBasicMaterial
        map={texture}
        transparent
        alphaTest={0.05}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

function PlantBillboardFan({
  imageData,
  x,
  z,
  radius,
  height,
}: {
  imageData: string;
  x: number;
  z: number;
  radius: number;
  height: number;
}) {
  const texture = useLoader(THREE.TextureLoader, imageData);

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }, [texture]);

  return (
    <group position={[x, height / 2, z]}>
      {Array.from({ length: RADIAL_BILLBOARD_COUNT }, (_, index) => (
        <mesh key={index} rotation={[0, (index * Math.PI * 2) / RADIAL_BILLBOARD_COUNT, 0]}>
          <planeGeometry args={[Math.max(0.1, radius * 2), height]} />
          <meshBasicMaterial
            map={texture}
            transparent
            alphaTest={0.05}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

type PlantShapeProps = {
  x: number;
  z: number;
  radius: number;
  height: number;
};

function TexturedPlantShape({
  imageData,
  x,
  z,
  radius,
  height,
}: PlantShapeProps & { imageData: string }) {
  const texture = useLoader(THREE.TextureLoader, imageData);

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.needsUpdate = true;
  }, [texture]);

  return (
    <mesh position={[x, height / 2, z]}>
      <PlantGeometry radius={radius} height={height} />
      <meshStandardMaterial
        map={texture}
        transparent
        alphaTest={0.05}
        side={THREE.DoubleSide}
        roughness={0.9}
      />
    </mesh>
  );
}

function ColoredPlantShape({
  color,
  x,
  z,
  radius,
  height,
}: PlantShapeProps & { color: string }) {
  return (
    <mesh position={[x, height / 2, z]}>
      <PlantGeometry radius={radius} height={height} />
      <meshStandardMaterial color={color} roughness={0.9} />
    </mesh>
  );
}

function PlantMeshes({
  plan,
  species,
  displayMode,
}: {
  plan: GardenPlan;
  species: PlantSpecies[];
  displayMode: PlantDisplayMode;
}) {
  const speciesById = useMemo(
    () => new Map(species.map((record) => [record.id, record])),
    [species],
  );

  return (
    <>
      {plan.plants.map((plant) => {
        const [x, z] = toWorld({ x: plant.xCm, y: plant.yCm }, plan);
        const radius = Math.max(0.05, plant.radiusCm / 100);
        const height = Math.max(0.05, plant.heightCm / 100);
        const record = speciesById.get(plant.speciesId);

        if (record?.imageData && displayMode === 'billboards') {
          return (
            <PlantBillboard
              key={plant.id}
              imageData={record.imageData}
              x={x}
              z={z}
              radius={radius}
              height={height}
            />
          );
        }

        if (record?.imageData && displayMode === 'radialBillboards') {
          return (
            <PlantBillboardFan
              key={plant.id}
              imageData={record.imageData}
              x={x}
              z={z}
              radius={radius}
              height={height}
            />
          );
        }

        if (record?.imageData) {
          return (
            <TexturedPlantShape
              key={plant.id}
              imageData={record.imageData}
              x={x}
              z={z}
              radius={radius}
              height={height}
            />
          );
        }

        return (
          <ColoredPlantShape
            key={plant.id}
            color={record?.color ?? '#d95f55'}
            x={x}
            z={z}
            radius={radius}
            height={height}
          />
        );
      })}
    </>
  );
}

function FirstPersonControls({
  plan,
  onExit,
  onTogglePlantDisplay,
}: {
  plan: GardenPlan;
  onExit: () => void;
  onTogglePlantDisplay: () => void;
}) {
  const { camera, gl } = useThree();
  const pressedKeys = useRef<Set<string>>(new Set());
  const yaw = useRef(0);
  const pitch = useRef(0);

  useEffect(() => {
    camera.rotation.order = 'YXZ';
    yaw.current = 0;
    pitch.current = 0;
    camera.position.set(0, CAMERA_HEIGHT_M, Math.max(0, plan.heightCm / 200 - 0.25));
    camera.rotation.set(0, 0, 0);
  }, [camera, plan.id, plan.widthCm, plan.heightCm]);

  useEffect(() => {
    const canvas = gl.domElement;
    let wasLocked = false;

    const handleClick = () => {
      if (document.pointerLockElement !== canvas) {
        void canvas.requestPointerLock();
      }
    };

    const handlePointerLockChange = () => {
      const isLocked = document.pointerLockElement === canvas;

      if (wasLocked && !isLocked) {
        pressedKeys.current.clear();
        onExit();
      }

      wasLocked = isLocked;
    };

    const handleMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement !== canvas) {
        return;
      }

      yaw.current -= event.movementX * LOOK_SENSITIVITY;
      pitch.current -= event.movementY * LOOK_SENSITIVITY;
      pitch.current = Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, pitch.current));
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;

      if (
        target instanceof HTMLInputElement
        || target instanceof HTMLSelectElement
        || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable)
        || document.querySelector('.modal-backdrop')
      ) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === 'escape') {
        if (document.pointerLockElement === canvas) {
          document.exitPointerLock();
        }

        onExit();
        return;
      }

      if (key === 'b') {
        onTogglePlantDisplay();
        return;
      }

      if (key === 'w' || key === 'a' || key === 's' || key === 'd' || key === 'shift') {
        pressedKeys.current.add(key);

        if (key !== 'shift') {
          event.preventDefault();
        }
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      pressedKeys.current.delete(event.key.toLowerCase());
    };

    const handleBlur = () => {
      pressedKeys.current.clear();
    };

    canvas.addEventListener('click', handleClick);
    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      canvas.removeEventListener('click', handleClick);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      pressedKeys.current.clear();

      if (document.pointerLockElement === canvas) {
        document.exitPointerLock();
      }
    };
  }, [gl, onExit, onTogglePlantDisplay]);

  useFrame((_, delta) => {
    camera.rotation.set(pitch.current, yaw.current, 0);
    camera.position.y = CAMERA_HEIGHT_M;

    let forward = 0;
    let strafe = 0;

    if (pressedKeys.current.has('w')) {
      forward += 1;
    }

    if (pressedKeys.current.has('s')) {
      forward -= 1;
    }

    if (pressedKeys.current.has('d')) {
      strafe += 1;
    }

    if (pressedKeys.current.has('a')) {
      strafe -= 1;
    }

    if (forward === 0 && strafe === 0) {
      return;
    }

    const magnitude = Math.hypot(forward, strafe);
    const speed = (pressedKeys.current.has('shift') ? SPRINT_SPEED_MPS : WALK_SPEED_MPS)
      * Math.min(delta, 0.1) / magnitude;
    const sin = Math.sin(yaw.current);
    const cos = Math.cos(yaw.current);
    const limitX = plan.widthCm / 200 + BOUNDARY_MARGIN_M;
    const limitZ = plan.heightCm / 200 + BOUNDARY_MARGIN_M;

    camera.position.x = Math.max(
      -limitX,
      Math.min(limitX, camera.position.x + (-sin * forward + cos * strafe) * speed),
    );
    camera.position.z = Math.max(
      -limitZ,
      Math.min(limitZ, camera.position.z + (-cos * forward - sin * strafe) * speed),
    );
  });

  return null;
}

export default function Plan3DView() {
  const plan = useGardenStore((state) => state.plan);
  const species = usePlantStore((state) => state.species);
  const sortedZones = useMemo(() => sortZonesByPriority(plan.zones), [plan.zones]);
  const showGrid = useEditorStore((state) => state.showGrid);
  const setViewMode = useEditorStore((state) => state.setViewMode);
  const plantDisplayMode = useEditorStore((state) => state.plantDisplayMode);
  const setPlantDisplayMode = useEditorStore((state) => state.setPlantDisplayMode);
  const exitView = useCallback(() => setViewMode('2d'), [setViewMode]);
  const togglePlantDisplay = useCallback(() => {
    const current = useEditorStore.getState().plantDisplayMode;
    const next = current === 'shapes'
      ? 'billboards'
      : current === 'billboards'
        ? 'radialBillboards'
        : 'shapes';
    setPlantDisplayMode(next);
  }, [setPlantDisplayMode]);

  return (
    <div className="view-3d">
      <Canvas
        camera={{
          fov: 72,
          near: 0.05,
          far: 250,
          position: [0, CAMERA_HEIGHT_M, Math.max(0, plan.heightCm / 200 - 0.25)],
        }}
      >
        <color attach="background" args={['#b9d5e8']} />
        <ambientLight intensity={1.5} />
        <directionalLight position={[6, 12, 4]} intensity={1.5} />

        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[plan.widthCm / 100, plan.heightCm / 100]} />
          <meshStandardMaterial color="#f6f3e8" roughness={1} />
        </mesh>
        {sortedZones.map((zone, index) => (
          <ZoneSurface key={zone.id} zone={zone} plan={plan} layerIndex={index} />
        ))}
        <GardenGrid plan={plan} visible={showGrid} />
        <PlantMeshes plan={plan} species={species} displayMode={plantDisplayMode} />
        <FirstPersonControls
          plan={plan}
          onExit={exitView}
          onTogglePlantDisplay={togglePlantDisplay}
        />
      </Canvas>
      <div className="view-3d-hint">
        <strong>3D walkthrough</strong>
        <span>Click to look around · WASD to move · Shift to sprint · B cycles plant view · Esc to return to 2D</span>
        <button type="button" className="view-3d-toggle" onClick={togglePlantDisplay}>
          {plantDisplayMode === 'shapes'
            ? 'Show 2D images (B)'
            : plantDisplayMode === 'billboards'
              ? `Show ${RADIAL_BILLBOARD_COUNT} images (B)`
              : 'Show 3D shapes (B)'}
        </button>
      </div>
    </div>
  );
}
