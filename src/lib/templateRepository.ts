import { getDatabase } from './db';
import type { GardenPlan, PlanTemplate } from '../types/garden';

const storageKey = 'garden-planner.templates';

type TemplateRow = {
  id: string;
  name: string;
  planJson: string;
  updatedAt: string;
};

function normalizePlan(plan: GardenPlan): GardenPlan {
  return {
    ...plan,
    zones: plan.zones ?? [],
    plants: plan.plants ?? [],
  };
}

function readStoredTemplates(): PlanTemplate[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(storageKey);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as PlanTemplate[];
    return Array.isArray(parsed)
      ? parsed
          .filter((entry) => entry && entry.plan)
          .map((entry) => ({ ...entry, plan: normalizePlan(entry.plan) }))
      : [];
  } catch {
    return [];
  }
}

function writeStoredTemplates(templates: PlanTemplate[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(storageKey, JSON.stringify(templates));
}

function parseTemplateRow(row: TemplateRow): PlanTemplate {
  return {
    id: row.id,
    name: row.name,
    plan: normalizePlan(JSON.parse(row.planJson) as GardenPlan),
    updatedAt: row.updatedAt,
  };
}

export async function listTemplates(): Promise<PlanTemplate[]> {
  const db = await getDatabase();

  if (!db) {
    return readStoredTemplates();
  }

  const rows = await db.select<TemplateRow[]>(
    'SELECT id, name, plan_json AS planJson, updated_at AS updatedAt FROM templates ORDER BY updated_at DESC',
  );

  return rows.map(parseTemplateRow);
}

export async function saveTemplate(template: PlanTemplate): Promise<void> {
  const db = await getDatabase();

  if (!db) {
    const updatedAt = new Date().toISOString();
    writeStoredTemplates([
      {
        ...template,
        plan: normalizePlan(template.plan),
        updatedAt,
      },
      ...readStoredTemplates().filter((entry) => entry.id !== template.id),
    ]);
    return;
  }

  await db.execute(
    `INSERT INTO templates (id, name, plan_json, updated_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       plan_json = excluded.plan_json,
       updated_at = CURRENT_TIMESTAMP`,
    [
      template.id,
      template.name,
      JSON.stringify(normalizePlan(template.plan)),
    ],
  );
}

export async function deleteTemplate(templateId: string): Promise<void> {
  const db = await getDatabase();

  if (!db) {
    writeStoredTemplates(readStoredTemplates().filter((entry) => entry.id !== templateId));
    return;
  }

  await db.execute('DELETE FROM templates WHERE id = ?', [templateId]);
}
