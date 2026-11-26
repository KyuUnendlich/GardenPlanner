import { getDatabase } from './db';
import type { GardenPlan } from '../types/garden';

const storageKey = 'garden-planner.plans';
const lastOpenedPlanKey = 'garden-planner.last-opened-plan';

export type PlanSummary = {
  id: string;
  name: string;
  updatedAt: string;
};

type StoredPlan = PlanSummary & {
  plan: GardenPlan;
};

type PlanRow = {
  id: string;
  name: string;
  widthCm: number;
  heightCm: number;
  zonesJson: string;
  plantsJson: string;
  updatedAt: string;
};

type PlanSummaryRow = {
  id: string;
  name: string;
  updatedAt: string;
};

function normalizePlan(plan: GardenPlan): GardenPlan {
  return {
    ...plan,
    zones: (plan.zones ?? []).map((zone) => ({
      ...zone,
      smooth: zone.smooth ?? false,
    })),
    plants: plan.plants ?? [],
  };
}

function readStoredPlans(): StoredPlan[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(storageKey);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as StoredPlan[];
    return Array.isArray(parsed) ? parsed.map((entry) => ({ ...entry, plan: normalizePlan(entry.plan) })) : [];
  } catch {
    return [];
  }
}

function writeStoredPlans(plans: StoredPlan[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(storageKey, JSON.stringify(plans));
}

function parsePlanRow(row: PlanRow): GardenPlan {
  return normalizePlan({
    id: row.id,
    name: row.name,
    widthCm: Number(row.widthCm),
    heightCm: Number(row.heightCm),
    zones: JSON.parse(row.zonesJson) as GardenPlan['zones'],
    plants: JSON.parse(row.plantsJson) as GardenPlan['plants'],
  });
}

export async function listPlans(): Promise<PlanSummary[]> {
  const db = await getDatabase();

  if (!db) {
    return readStoredPlans().map(({ id, name, updatedAt }) => ({ id, name, updatedAt }));
  }

  const rows = await db.select<PlanSummaryRow[]>(
    'SELECT id, name, updated_at AS updatedAt FROM garden_plans ORDER BY updated_at DESC',
  );

  return rows;
}

export async function loadPlan(planId: string): Promise<GardenPlan | null> {
  const db = await getDatabase();

  if (!db) {
    return readStoredPlans().find((entry) => entry.id === planId)?.plan ?? null;
  }

  const rows = await db.select<PlanRow[]>(
    `SELECT id, name, width_cm AS widthCm, height_cm AS heightCm,
            zones_json AS zonesJson, plants_json AS plantsJson, updated_at AS updatedAt
     FROM garden_plans
     WHERE id = ?`,
    [planId],
  );

  return rows[0] ? parsePlanRow(rows[0]) : null;
}

export async function deletePlan(planId: string): Promise<void> {
  const db = await getDatabase();

  if (!db) {
    writeStoredPlans(readStoredPlans().filter((entry) => entry.id !== planId));
    return;
  }

  await db.execute('DELETE FROM garden_plans WHERE id = ?', [planId]);
}

export async function savePlan(plan: GardenPlan): Promise<void> {
  const normalizedPlan = normalizePlan(plan);
  const db = await getDatabase();

  if (!db) {
    const updatedAt = new Date().toISOString();
    const plans = readStoredPlans().filter((entry) => entry.id !== normalizedPlan.id);

    writeStoredPlans([
      {
        id: normalizedPlan.id,
        name: normalizedPlan.name,
        updatedAt,
        plan: normalizedPlan,
      },
      ...plans,
    ]);
    return;
  }

  await db.execute(
    `INSERT INTO garden_plans (id, name, width_cm, height_cm, zones_json, plants_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       width_cm = excluded.width_cm,
       height_cm = excluded.height_cm,
       zones_json = excluded.zones_json,
       plants_json = excluded.plants_json,
       updated_at = CURRENT_TIMESTAMP`,
    [
      normalizedPlan.id,
      normalizedPlan.name,
      normalizedPlan.widthCm,
      normalizedPlan.heightCm,
      JSON.stringify(normalizedPlan.zones),
      JSON.stringify(normalizedPlan.plants),
    ],
  );
}

export function getLastOpenedPlanId(): string {
  if (typeof window === 'undefined') {
    return '';
  }

  try {
    return window.localStorage.getItem(lastOpenedPlanKey) ?? '';
  } catch {
    return '';
  }
}

export function setLastOpenedPlanId(planId: string): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    if (planId) {
      window.localStorage.setItem(lastOpenedPlanKey, planId);
    } else {
      window.localStorage.removeItem(lastOpenedPlanKey);
    }
  } catch {
    return;
  }
}
