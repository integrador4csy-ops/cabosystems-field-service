export interface TaskTemplateTask {
  title: string;
  subtasks?: string[];
}

export type TaskTemplateItem = string | TaskTemplateTask;

export interface TaskTemplateStage {
  number: number;
  title: string;
  subtasks: TaskTemplateItem[];
}

export interface TaskTemplate {
  id: string;
  nombre: string;
  version: number;
  etapas: TaskTemplateStage[];
}

export interface TaskTemplateApplication {
  version: number;
  contenido: TaskTemplateStage[];
  tareas_creadas: number;
  subtareas_creadas: number;
  fases_creadas?: number;
  created_at: string;
}

export interface ApplyTemplateResult {
  alreadyApplied: boolean;
  fases?: number;
  tasks: number;
  subtasks?: number;
}

export function normalizeTemplateTask(item: TaskTemplateItem): TaskTemplateTask {
  if (typeof item === 'string') {
    return { title: item, subtasks: [] };
  }
  return {
    title: item.title || '',
    subtasks: Array.isArray(item.subtasks) ? item.subtasks : [],
  };
}

export function parseStageTasksText(text: string): TaskTemplateTask[] {
  const lines = text.split('\n');
  const tasks: TaskTemplateTask[] = [];
  let currentTask: TaskTemplateTask | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const isSubtask =
      rawLine.startsWith('  ') ||
      rawLine.startsWith('\t') ||
      trimmed.startsWith('- ') ||
      trimmed.startsWith('* ') ||
      trimmed.startsWith('• ');
    const cleanTitle = trimmed.replace(/^[-*•]\s*/, '').trim();

    if (isSubtask && currentTask) {
      if (!currentTask.subtasks) currentTask.subtasks = [];
      currentTask.subtasks.push(cleanTitle);
    } else {
      currentTask = { title: cleanTitle, subtasks: [] };
      tasks.push(currentTask);
    }
  }

  return tasks;
}

export function formatStageTasksText(items: TaskTemplateItem[]): string {
  return items
    .map((item) => {
      const task = normalizeTemplateTask(item);
      const subLines = (task.subtasks || []).map((sub) => `  - ${sub}`).join('\n');
      return subLines ? `${task.title}\n${subLines}` : task.title;
    })
    .join('\n');
}

export function templateSelectionCounts(stages: TaskTemplateStage[], selected: number[]) {
  const numbers = new Set(selected);
  let fases = 0;
  let tasks = 0;
  let subtasks = 0;

  for (const stage of stages) {
    if (!numbers.has(stage.number)) continue;
    fases += 1;
    for (const item of stage.subtasks) {
      tasks += 1;
      const normalized = normalizeTemplateTask(item);
      subtasks += normalized.subtasks?.length || 0;
    }
  }

  return { fases, tasks, subtasks };
}

export function validTaskTemplate(template: TaskTemplate) {
  return (
    template.nombre.trim().length > 0 &&
    template.nombre.trim().length <= 200 &&
    template.etapas.length > 0 &&
    template.etapas.length <= 100 &&
    new Set(template.etapas.map((stage) => stage.number)).size === template.etapas.length &&
    template.etapas.every(
      (stage) =>
        Number.isInteger(stage.number) &&
        stage.number > 0 &&
        stage.number < 1000 &&
        stage.title.trim().length > 0 &&
        stage.title.trim().length <= 400 &&
        stage.subtasks.length <= 100 &&
        stage.subtasks.every((item) => {
          const t = normalizeTemplateTask(item);
          return t.title.trim().length > 0 && t.title.trim().length <= 500;
        })
    ) &&
    template.etapas.reduce((total, stage) => total + stage.subtasks.length, 0) <= 2000
  );
}
