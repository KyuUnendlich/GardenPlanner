import { create } from 'zustand';
import { listTemplates } from '../lib/templateRepository';
import type { PlanTemplate } from '../types/garden';

type TemplateState = {
  templates: PlanTemplate[];
  setTemplates: (templates: PlanTemplate[]) => void;
  loadTemplates: () => Promise<void>;
};

export const useTemplateStore = create<TemplateState>((set) => ({
  templates: [],
  setTemplates: (templates) => set({ templates }),
  loadTemplates: async () => {
    const templates = await listTemplates();
    set({ templates });
  },
}));
