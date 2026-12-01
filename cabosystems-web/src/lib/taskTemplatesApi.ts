import { supabase } from './supabase';
import type { ApplyTemplateResult, TaskTemplate, TaskTemplateApplication, TaskTemplateStage } from './taskTemplates';

export async function listTaskTemplates(signal?: AbortSignal): Promise<TaskTemplate[]> {
  let query = supabase
    .from('project_task_templates')
    .select('id,nombre,version,etapas,updated_at')
    .order('nombre');
  if (signal) {
    query = query.abortSignal(signal);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as TaskTemplate[];
}

export async function getVillaTemplateApplications(
  projectId: string,
  signal?: AbortSignal
): Promise<Record<string, TaskTemplateApplication>> {
  let query = supabase
    .from('project_task_template_applications')
    .select('plantilla_id,version,contenido,tareas_creadas,subtareas_creadas,fases_creadas,created_at')
    .eq('proyecto_id', projectId);
  if (signal) {
    query = query.abortSignal(signal);
  }
  const { data, error } = await query;
  if (error) throw error;
  const map: Record<string, TaskTemplateApplication> = {};
  for (const app of data || []) {
    const row = app as { plantilla_id: string } & TaskTemplateApplication;
    map[row.plantilla_id] = row;
  }
  return map;
}

export async function getVillaTaskTemplate(projectId: string, signal: AbortSignal, templateId = 'csy-general') {
  const [definition, application] = await Promise.all([
    supabase.from('project_task_templates').select('id,nombre,version,etapas').eq('id', templateId).abortSignal(signal).single(),
    supabase.from('project_task_template_applications').select('version,contenido,tareas_creadas,subtareas_creadas,fases_creadas,created_at').eq('proyecto_id', projectId).eq('plantilla_id', templateId).abortSignal(signal).maybeSingle(),
  ]);
  if (definition.error) throw definition.error;
  if (application.error) throw application.error;
  return { template: definition.data as TaskTemplate, application: application.data as TaskTemplateApplication | null };
}

export async function createTaskTemplate(nombre: string, etapas?: TaskTemplateStage[]): Promise<TaskTemplate> {
  const slug = nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .substring(0, 30);
  const id = `tpl-${slug || 'custom'}-${Date.now().toString(36)}`;
  const defaultEtapas: TaskTemplateStage[] =
    etapas && etapas.length > 0
      ? etapas
      : [
          {
            number: 1,
            title: 'Fase 1',
            subtasks: [{ title: 'Tarea 1.1', subtasks: [] }],
          },
        ];

  const { data, error } = await supabase
    .from('project_task_templates')
    .insert({
      id,
      nombre: nombre.trim(),
      etapas: defaultEtapas,
    })
    .select('id,nombre,version,etapas')
    .single();
  if (error) throw error;
  return data as TaskTemplate;
}

export async function saveTaskTemplate(template: TaskTemplate) {
  const { data, error } = await supabase
    .from('project_task_templates')
    .update({ nombre: template.nombre.trim(), etapas: template.etapas })
    .eq('id', template.id)
    .eq('version', template.version)
    .select('id,nombre,version,etapas')
    .single();
  if (error) throw error;
  return data as TaskTemplate;
}

export async function deleteTaskTemplate(templateId: string): Promise<void> {
  const { error } = await supabase
    .from('project_task_templates')
    .delete()
    .eq('id', templateId);
  if (error) throw error;
}

export async function applyVillaTaskTemplate(projectId: string, template: TaskTemplate, selected: number[]) {
  const { data, error } = await supabase.rpc('apply_project_task_template', {
    p_proyecto_id: projectId,
    p_plantilla_id: template.id,
    p_version: template.version,
    p_etapas: selected,
  });
  if (error) throw error;
  return data as ApplyTemplateResult;
}
