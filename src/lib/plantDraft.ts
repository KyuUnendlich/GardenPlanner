import type { BackgroundModel } from './backgroundRemoval';
import type { PlantSpecies } from '../types/garden';

export type CutoutQuality = BackgroundModel | 'manual';

export const QUALITY_OPTIONS: { id: CutoutQuality; label: string; download: string }[] = [
  { id: 'manual', label: 'Manual', download: '' },
  { id: 'isnet', label: 'Balanced', download: '~178 MB' },
  { id: 'birefnet', label: 'High', download: '~214 MB' },
  { id: 'birefnet-general', label: 'Max', download: '~973 MB' },
];

export type PlantDraft = Omit<PlantSpecies, 'radiusCm' | 'heightCm'> & {
  diameterCm: string;
  heightCm: string;
};

export function formatDiameter(radiusCm: number): string {
  return String(Math.round(radiusCm * 20) / 10);
}

export function emptyDraft(): PlantDraft {
  return {
    id: '',
    name: '',
    color: '#6fae5a',
    imageData: '',
    originalImageData: '',
    bloomHalfMonths: [],
    diameterCm: '80',
    heightCm: '60',
  };
}

export function toDraft(record: PlantSpecies): PlantDraft {
  return {
    id: record.id,
    name: record.name,
    color: record.color,
    imageData: record.imageData,
    originalImageData: record.originalImageData,
    bloomHalfMonths: [...record.bloomHalfMonths],
    diameterCm: formatDiameter(record.radiusCm),
    heightCm: String(record.heightCm),
  };
}
