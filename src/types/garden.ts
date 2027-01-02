export type Point = {
  x: number;
  y: number;
};

export type ZoneKind = 'grass' | 'flowerbed' | 'path' | 'soil' | 'water' | 'paved' | 'inaccessible';

export type DrawingTool = 'select' | 'plant' | 'rectangle' | 'polygon' | 'spline' | 'measure';

export type ViewMode = '2d' | '3d';

export type PlantDisplayMode = 'shapes' | 'billboards' | 'radialBillboards';

export type Zone = {
  id: string;
  kind: ZoneKind;
  points: Point[];
  smooth: boolean;
};

export type PlantSpecies = {
  id: string;
  name: string;
  color: string;
  imageData: string;
  originalImageData: string;
  bloomHalfMonths: number[];
  radiusCm: number;
  heightCm: number;
};

export type PlantInstance = {
  id: string;
  speciesId: string;
  xCm: number;
  yCm: number;
  radiusCm: number;
  heightCm: number;
};

export type Measurement = {
  id: string;
  a: Point;
  b: Point;
};

export type GardenPlan = {
  id: string;
  name: string;
  widthCm: number;
  heightCm: number;
  zones: Zone[];
  plants: PlantInstance[];
  measurements: Measurement[];
};

export type PlanTemplate = {
  id: string;
  name: string;
  plan: GardenPlan;
  updatedAt: string;
};
