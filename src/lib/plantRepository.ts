import { getDatabase } from './db';
import type { PlantSpecies } from '../types/garden';

const storageKey = 'garden-planner.plant-species';

type SpeciesRow = {
  id: string;
  name: string;
  color: string;
  imageData: string | null;
  originalImageData: string | null;
  bloomHalfMonths: string;
  radiusCm: number;
  heightCm: number;
};

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function normalizeSpecies(species: PlantSpecies): PlantSpecies {
  const bloomHalfMonths = Array.isArray(species.bloomHalfMonths)
    ? species.bloomHalfMonths.filter(
        (value) => Number.isInteger(value) && value >= 0 && value < 24,
      )
    : [];

  return {
    id: species.id,
    name: species.name,
    color: species.color || '#6fae5a',
    imageData: species.imageData || '',
    originalImageData: species.originalImageData || species.imageData || '',
    bloomHalfMonths,
    radiusCm: finiteOr(species.radiusCm, 10),
    heightCm: finiteOr(species.heightCm, 10),
  };
}

function readStoredSpecies(): PlantSpecies[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(storageKey);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as PlantSpecies[];
    return Array.isArray(parsed) ? parsed.map(normalizeSpecies) : [];
  } catch {
    return [];
  }
}

function writeStoredSpecies(species: PlantSpecies[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(storageKey, JSON.stringify(species));
}

function parseSpeciesRow(row: SpeciesRow): PlantSpecies {
  return normalizeSpecies({
    id: row.id,
    name: row.name,
    color: row.color,
    imageData: row.imageData ?? '',
    originalImageData: row.originalImageData ?? '',
    bloomHalfMonths: JSON.parse(row.bloomHalfMonths) as number[],
    radiusCm: Number(row.radiusCm),
    heightCm: Number(row.heightCm),
  });
}

export async function listSpecies(): Promise<PlantSpecies[]> {
  const db = await getDatabase();

  if (!db) {
    return readStoredSpecies();
  }

  const rows = await db.select<SpeciesRow[]>(
    `SELECT id, name, color, image_data AS imageData,
            original_image_data AS originalImageData,
            bloom_half_months AS bloomHalfMonths,
            radius_cm AS radiusCm,
            height_cm AS heightCm
     FROM plants
     ORDER BY name COLLATE NOCASE`,
  );

  return rows.map(parseSpeciesRow);
}

export async function saveSpecies(species: PlantSpecies): Promise<void> {
  const normalized = normalizeSpecies(species);
  const db = await getDatabase();

  if (!db) {
    const remaining = readStoredSpecies().filter((entry) => entry.id !== normalized.id);
    writeStoredSpecies([normalized, ...remaining]);
    return;
  }

  await db.execute(
    `INSERT INTO plants (id, name, color, image_data, original_image_data, bloom_half_months, radius_cm, height_cm)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       color = excluded.color,
       image_data = excluded.image_data,
       original_image_data = excluded.original_image_data,
       bloom_half_months = excluded.bloom_half_months,
       radius_cm = excluded.radius_cm,
       height_cm = excluded.height_cm`,
    [
      normalized.id,
      normalized.name,
      normalized.color,
      normalized.imageData,
      normalized.originalImageData,
      JSON.stringify(normalized.bloomHalfMonths),
      normalized.radiusCm,
      normalized.heightCm,
    ],
  );
}

export async function deleteSpecies(speciesId: string): Promise<void> {
  const db = await getDatabase();

  if (!db) {
    writeStoredSpecies(readStoredSpecies().filter((entry) => entry.id !== speciesId));
    return;
  }

  await db.execute('DELETE FROM plants WHERE id = ?', [speciesId]);
}
