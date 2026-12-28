export type CameraPose3D = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
};

export const CAMERA_STEP_OPTIONS_CM = [40, 80, 120, 160, 200] as const;
export const DEFAULT_CAMERA_STEP_CM = 40;
export const DEFAULT_CAMERA_HEIGHT_M = 1.6;
export const MIN_CAMERA_HEIGHT_M = 0.4;
export const MAX_CAMERA_HEIGHT_M = 2;
export const MAX_PITCH_RAD = (70 * Math.PI) / 180;
export const WHEEL_DOLLY_SCALE_M = 0.004;
export const WHEEL_DOLLY_MAX_STEP_M = 1.5;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampCameraHeight(heightM: number): number {
  if (!Number.isFinite(heightM)) {
    return DEFAULT_CAMERA_HEIGHT_M;
  }

  return clamp(heightM, MIN_CAMERA_HEIGHT_M, MAX_CAMERA_HEIGHT_M);
}

export function clampPitch(pitch: number): number {
  if (!Number.isFinite(pitch)) {
    return 0;
  }

  return clamp(pitch, -MAX_PITCH_RAD, MAX_PITCH_RAD);
}

export function normalizeStepCm(stepCm: unknown): number {
  return typeof stepCm === 'number'
    && (CAMERA_STEP_OPTIONS_CM as readonly number[]).includes(stepCm)
    ? stepCm
    : DEFAULT_CAMERA_STEP_CM;
}

export function applyVerticalStep(
  heightM: number,
  stepCm: number,
  direction: 1 | -1,
): number {
  const next = Math.round(
    (clampCameraHeight(heightM) + (direction * normalizeStepCm(stepCm)) / 100) * 1000,
  ) / 1000;

  return clampCameraHeight(next);
}

export function wheelDollyDistance(deltaY: number): number {
  if (!Number.isFinite(deltaY)) {
    return 0;
  }

  return clamp(-deltaY * WHEEL_DOLLY_SCALE_M, -WHEEL_DOLLY_MAX_STEP_M, WHEEL_DOLLY_MAX_STEP_M);
}

export function isCameraPose3D(value: unknown): value is CameraPose3D {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return ['x', 'y', 'z', 'yaw', 'pitch'].every(
    (key) => typeof candidate[key] === 'number' && Number.isFinite(candidate[key]),
  );
}

export function clampCameraPoseToBounds(
  pose: CameraPose3D,
  limitX: number,
  limitZ: number,
): CameraPose3D {
  return {
    x: clamp(pose.x, -limitX, limitX),
    y: clampCameraHeight(pose.y),
    z: clamp(pose.z, -limitZ, limitZ),
    yaw: Number.isFinite(pose.yaw) ? pose.yaw : 0,
    pitch: clampPitch(pose.pitch),
  };
}
