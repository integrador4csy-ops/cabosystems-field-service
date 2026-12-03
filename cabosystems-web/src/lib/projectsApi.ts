import { supabase } from './supabase';
import type { Proyecto, ProyectoRecurso, Tarea, Subtarea, Fase, FaseComentario } from '../types/projects';
import type { Profile } from '../types/fleet';
import { isEligibleTaskAssignee } from './taskAssignees';
import { prepareTaskEvidence } from './taskProgress';
import type { UserTaskAccessGrants } from './taskProgressAccess';

export interface TaskProgressActivity {
  id: number;
  request_id: string;
  actor_name: string;
  tarea_id: string;
  subtarea_id: string | null;
  subtarea_titulo: string | null;
  accion: 'estado' | 'subtarea';
  anterior: string | null;
  siguiente: string;
  comentario: string | null;
  evidencia_path: string | null;
  captured_at: string;
  accepted_at: string;
  evidence_url?: string | null;
}

export interface RecordTaskProgressInput {
  requestId: string;
  taskId: string;
  projectId: string;
  actorId: string;
  taskStatus?: Tarea['estatus'];
  subtaskId?: string;
  subtaskCompleted?: boolean;
  comment?: string;
  photo?: File | null;
  capturedAt?: string;
}

/**
 * Obtener todos los proyectos (villas y desarrollos)
 */
export async function getProjects(): Promise<Proyecto[]> {
  const { data, error } = await supabase
    .from('proyectos')
    .select('*')
    .order('desarrollo', { ascending: true })
    .order('villa', { ascending: true });

  if (error) {
    console.error('Error fetching projects:', error);
    throw error;
  }

  // Normalizar en caso de que existan columnas 'unidad' o 'villa'
  return (data || []).map((p: any) => ({
    id: p.id,
    desarrollo: p.desarrollo || 'Sin Desarrollo',
    desarrollo_id: p.desarrollo_id ?? null,
    villa: p.villa || p.unidad || 'Sin Villa',
    integrador_id: p.integrador_id ?? null,
    tecnico_id: p.tecnico_id ?? null,
    numero_proyecto: p.numero_proyecto ?? null,
    cliente: p.cliente ?? null,
    descripcion: p.descripcion,
    estatus: p.estatus || 'activo',
    latitud: p.latitud ?? null,
    longitud: p.longitud ?? null,
    radio_geocerca_m: p.radio_geocerca_m ?? 150,
    created_at: p.created_at,
  }));
}

/**
 * Crear un nuevo proyecto / villa bajo un desarrollo
 */
export async function createProject(payload: {
  desarrollo: string;
  villa: string;
  descripcion?: string;
  estatus?: 'activo' | 'pausado' | 'en_conciliacion' | 'finalizado' | 'prospecto';
  latitud?: number | null;
  longitud?: number | null;
  radio_geocerca_m?: number | null;
}): Promise<Proyecto> {
  const insertPayload: any = {
    desarrollo: payload.desarrollo.trim(),
    villa: payload.villa.trim(),
    descripcion: payload.descripcion?.trim() || null,
    estatus: payload.estatus || 'activo',
  };

  if (payload.latitud !== undefined && payload.latitud !== null) {
    insertPayload.latitud = payload.latitud;
  }
  if (payload.longitud !== undefined && payload.longitud !== null) {
    insertPayload.longitud = payload.longitud;
  }
  if (payload.radio_geocerca_m !== undefined && payload.radio_geocerca_m !== null) {
    insertPayload.radio_geocerca_m = payload.radio_geocerca_m;
  }

  const { data, error } = await supabase
    .from('proyectos')
    .insert([insertPayload])
    .select('*')
    .single();

  if (error) {
    console.error('Error creating project:', error);
    throw error;
  }

  return {
    ...data,
    villa: data.villa || data.unidad,
  };
}

/**
 * Actualizar una villa/proyecto
 */
export async function updateProject(
  id: string,
  payload: Partial<Omit<Proyecto, 'id' | 'created_at'>>
): Promise<Proyecto> {
  const { data, error } = await supabase
    .from('proyectos')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    console.error('Error updating project:', error);
    throw error;
  }

  return {
    ...data,
    villa: data.villa || data.unidad,
  };
}

/**
 * Eliminar una villa/proyecto y sus tareas asociadas
 */
export async function deleteProject(id: string): Promise<void> {
  const { error } = await supabase.from('proyectos').delete().eq('id', id);
  if (error) {
    console.error('Error deleting project:', error);
    throw error;
  }
}

export const GENERAL_TASK_PROJECT_SENTINEL = '00000000-0000-0000-0000-000000000000';

/**
 * Obtener tareas de una villa/proyecto con perfiles asignados y subtareas
 */
export async function getTasksByProject(
  projectId?: string,
  assigneeId?: string,
  scope: 'all' | 'villa' | 'general' = 'all'
): Promise<Tarea[]> {
  let query = supabase
    .from('tareas')
    .select(`
      id,
      proyecto_id,
      es_general,
      created_by,
      fase_id,
      asignado_a,
      titulo,
      descripcion,
      estatus,
      prioridad,
      prioridad_orden,
      fecha_programada,
      fecha_fin,
      hora_programada,
      orden_plantilla,
      created_at,
      fases:fase_id (
        id,
        titulo,
        orden,
        estatus
      ),
      profiles:asignado_a (
        id,
        nombre,
        avatar_url,
        rol
      ),
      subtareas (
        id,
        tarea_id,
        titulo,
        completada,
        orden_plantilla,
        created_at
      )
    `);
  if (projectId) query = query.eq('proyecto_id', projectId);
  if (assigneeId) query = query.eq('asignado_a', assigneeId);
  if (scope === 'villa') query = query.eq('es_general', false);
  else if (scope === 'general') query = query.eq('es_general', true);
  query = query.order('orden_plantilla', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false }).order('id');
  const allRows: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await query.range(offset, offset + 499);
    if (error) throw error;
    allRows.push(...(data || []));
    if (!data || data.length < 500) break;
  }

  return allRows.map((t: any) => ({
    id: t.id,
    proyecto_id: t.proyecto_id ?? null,
    es_general: Boolean(t.es_general),
    created_by: t.created_by ?? null,
    fase_id: t.fase_id ?? null,
    asignado_a: t.asignado_a,
    titulo: t.titulo,
    descripcion: t.descripcion,
    estatus: t.estatus,
    prioridad: t.prioridad,
    prioridad_orden: t.prioridad_orden,
    fecha_programada: t.fecha_programada ?? null,
    fecha_fin: t.fecha_fin ?? null,
    hora_programada: t.hora_programada ?? null,
    orden_plantilla: t.orden_plantilla ?? null,
    created_at: t.created_at,
    fases: t.fases ?? null,
    profiles: t.profiles,
    subtareas: (t.subtareas || []).sort(
      (a: Subtarea, b: Subtarea) =>
        (a.orden_plantilla ?? Number.MAX_SAFE_INTEGER) - (b.orden_plantilla ?? Number.MAX_SAFE_INTEGER) || new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    ),
  }));
}

/**
 * Crear una nueva tarea
 */
export async function createTask(payload: {
  proyecto_id?: string | null;
  es_general?: boolean;
  fase_id?: string | null;
  asignado_a?: string | null;
  titulo: string;
  descripcion?: string;
  estatus?: 'pendiente' | 'en_proceso' | 'completada';
  prioridad?: 'baja' | 'media' | 'alta';
  fecha_programada?: string | null;
  fecha_fin?: string | null;
  hora_programada?: string | null;
}): Promise<Tarea> {
  const { data, error } = await supabase
    .from('tareas')
    .insert([
      {
        proyecto_id: payload.proyecto_id ?? null,
        es_general: Boolean(payload.es_general),
        fase_id: payload.fase_id || null,
        asignado_a: payload.asignado_a || null,
        titulo: payload.titulo.trim(),
        descripcion: payload.descripcion?.trim() || null,
        estatus: payload.estatus || 'pendiente',
        prioridad: payload.prioridad || 'media',
        fecha_programada: payload.fecha_programada || null,
        fecha_fin: payload.fecha_fin || null,
        hora_programada: payload.hora_programada || null,
      },
    ])
    .select(`
      *,
      fases:fase_id (
        id,
        titulo,
        orden,
        estatus
      ),
      profiles:asignado_a (
        id,
        nombre,
        avatar_url,
        rol
      )
    `)
    .single();

  if (error) {
    console.error('Error creating task:', error);
    throw error;
  }

  if (data.asignado_a) {
    void supabase.functions.invoke('operations-push-notifications', {
      body: { kind: 'task_assigned', entityId: data.id, eventKey: `task-created:${data.id}:${data.asignado_a}` },
    }).catch((notificationError) => console.warn('Task assignment notification failed:', notificationError));
  }

  return {
    ...data,
    subtareas: [],
  };
}

/**
 * Actualizar estatus o datos de una tarea
 */
export async function updateTask(
  id: string,
  payload: Partial<Omit<Tarea, 'id' | 'created_at' | 'profiles' | 'subtareas'>>
): Promise<Tarea> {
  const previousAssignee = payload.asignado_a !== undefined
    ? await supabase.from('tareas').select('asignado_a').eq('id', id).single()
    : null;
  const { data, error } = await supabase
    .from('tareas')
    .update(payload)
    .eq('id', id)
    .select(`
      *,
      fases:fase_id (
        id,
        titulo,
        orden,
        estatus
      ),
      profiles:asignado_a (
        id,
        nombre,
        avatar_url,
        rol
      )
    `)
    .single();

  if (error) {
    console.error('Error updating task:', error);
    throw error;
  }

  if (payload.asignado_a && previousAssignee?.data?.asignado_a !== data.asignado_a) {
    void supabase.functions.invoke('operations-push-notifications', {
      body: { kind: 'task_assigned', entityId: data.id, eventKey: `task-assigned:${data.id}:${data.asignado_a}:${Date.now()}` },
    }).catch((notificationError) => console.warn('Task assignment notification failed:', notificationError));
  }

  return data;
}

/**
 * Actualizar en lote estatus o prioridad de múltiples tareas
 */
async function bulkUpdateTasks(
  taskIds: readonly string[],
  payload: Partial<Pick<Tarea, 'estatus' | 'prioridad'>>
): Promise<string[]> {
  const uniqueIds = Array.from(new Set(taskIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const { data, error } = await supabase
    .from('tareas')
    .update(payload)
    .in('id', uniqueIds)
    .select('id');

  if (error) {
    console.error('Error bulk updating tasks:', error);
    throw error;
  }

  return (data || []).map((row: { id: string }) => row.id);
}

/**
 * Actualizar en lote el estatus de múltiples tareas
 */
export async function bulkUpdateTaskStatus(
  taskIds: readonly string[],
  estatus: Tarea['estatus']
): Promise<string[]> {
  return bulkUpdateTasks(taskIds, { estatus });
}

/**
 * Actualizar en lote la prioridad de múltiples tareas
 */
export async function bulkUpdateTaskPriority(
  taskIds: readonly string[],
  prioridad: Tarea['prioridad']
): Promise<string[]> {
  return bulkUpdateTasks(taskIds, { prioridad });
}

/**
 * Eliminar una tarea
 */
export async function deleteTask(id: string): Promise<void> {
  const { error } = await supabase.from('tareas').delete().eq('id', id);
  if (error) {
    console.error('Error deleting task:', error);
    throw error;
  }
}

/**
 * Obtener las fases de una villa/proyecto
 */
export async function getFasesByProject(projectId: string): Promise<Fase[]> {
  const { data, error } = await supabase
    .from('fases')
    .select('*')
    .eq('proyecto_id', projectId)
    .order('orden', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching fases:', error);
    throw error;
  }
  return data || [];
}

/**
 * Crear una nueva fase en una villa/proyecto
 */
export async function createFase(payload: {
  proyecto_id: string;
  titulo: string;
  descripcion?: string | null;
  orden?: number;
  estatus?: 'pendiente' | 'en_proceso' | 'completada';
}): Promise<Fase> {
  const { data, error } = await supabase
    .from('fases')
    .insert([
      {
        proyecto_id: payload.proyecto_id,
        titulo: payload.titulo.trim(),
        descripcion: payload.descripcion?.trim() || null,
        orden: payload.orden ?? 0,
        estatus: payload.estatus || 'pendiente',
      },
    ])
    .select('*')
    .single();

  if (error) {
    console.error('Error creating fase:', error);
    throw error;
  }
  return data;
}

/**
 * Actualizar una fase
 */
export async function updateFase(
  id: string,
  payload: Partial<Omit<Fase, 'id' | 'proyecto_id' | 'created_at'>>
): Promise<Fase> {
  const { data, error } = await supabase
    .from('fases')
    .update({ ...payload, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    console.error('Error updating fase:', error);
    throw error;
  }
  return data;
}

/**
 * Eliminar una fase (sus tareas hijas quedan con fase_id = null)
 */
export async function deleteFase(id: string): Promise<void> {
  const { error } = await supabase.from('fases').delete().eq('id', id);
  if (error) {
    console.error('Error deleting fase:', error);
    throw error;
  }
}

/**
 * Obtener comentarios de una fase
 */
export async function getFaseComments(faseId: string): Promise<FaseComentario[]> {
  const { data, error } = await supabase
    .from('fase_comentarios')
    .select('*')
    .eq('fase_id', faseId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching fase comments:', error);
    throw error;
  }
  return data ?? [];
}

/**
 * Obtener conteo de comentarios para un conjunto de fases
 */
export async function getFaseCommentCounts(faseIds: string[]): Promise<Record<string, number>> {
  if (!faseIds.length) return {};
  const { data, error } = await supabase
    .from('fase_comentarios')
    .select('fase_id')
    .in('fase_id', faseIds);

  if (error) {
    console.error('Error fetching fase comment counts:', error);
    return {};
  }
  const counts: Record<string, number> = {};
  for (const row of (data as { fase_id: string }[] | null) || []) {
    counts[row.fase_id] = (counts[row.fase_id] || 0) + 1;
  }
  return counts;
}

/**
 * Agregar un nuevo comentario a una fase
 */
export async function addFaseComment(
  faseId: string,
  comentario: string,
  autorNombre: string,
  autorAvatarUrl?: string | null
): Promise<FaseComentario> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Usuario no autenticado');

  const { data, error } = await supabase
    .from('fase_comentarios')
    .insert({
      fase_id: faseId,
      usuario_id: user.id,
      autor_nombre: autorNombre,
      autor_avatar_url: autorAvatarUrl || null,
      comentario: comentario.trim(),
    })
    .select('*')
    .single();

  if (error) {
    console.error('Error adding fase comment:', error);
    throw error;
  }
  return data;
}

/**
 * Eliminar un comentario de una fase
 */
export async function deleteFaseComment(commentId: string): Promise<void> {
  const { error } = await supabase
    .from('fase_comentarios')
    .delete()
    .eq('id', commentId);

  if (error) {
    console.error('Error deleting fase comment:', error);
    throw error;
  }
}

/**
 * Crear una nueva subtarea
 */
export async function createSubtask(payload: {
  tarea_id: string;
  titulo: string;
}): Promise<Subtarea> {
  const { data, error } = await supabase
    .from('subtareas')
    .insert([
      {
        tarea_id: payload.tarea_id,
        titulo: payload.titulo.trim(),
        completada: false,
      },
    ])
    .select('*')
    .single();

  if (error) {
    console.error('Error creating subtask:', error);
    throw error;
  }

  return data;
}

/**
 * Alternar estatus completado de una subtarea
 */
export async function toggleSubtask(id: string, completada: boolean): Promise<Subtarea> {
  const { data, error } = await supabase
    .from('subtareas')
    .update({ completada })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    console.error('Error updating subtask:', error);
    throw error;
  }

  return data;
}

async function uploadTaskEvidence(input: RecordTaskProgressInput): Promise<string | null> {
  if (!input.photo) return null;
  const path = `${input.projectId}/${input.taskId}/${input.actorId}/${input.requestId}.jpg`;
  const body = await prepareTaskEvidence(input.photo);
  const bucket = supabase.storage.from('task-evidence');
  const { error } = await bucket.upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) {
    const duplicate = String((error as { statusCode?: string }).statusCode) === '409' || /already exists|duplicate/i.test(error.message);
    if (!duplicate) throw error;
    const existing = await bucket.info(path);
    if (existing.error) throw existing.error;
  }
  return path;
}

async function dispatchTaskActivityNotifications(activity: TaskProgressActivity, projectId: string, actorId: string) {
  if (!projectId || projectId === GENERAL_TASK_PROJECT_SENTINEL) return;
  try {
    const { data: groups } = await supabase
      .from('chat_grupos')
      .select('id, nombre')
      .eq('proyecto_id', projectId);

    if (!groups || groups.length === 0) return;

    for (const group of groups) {
      const content =
        activity.accion === 'subtarea'
          ? (activity.siguiente === 'true'
              ? `${activity.actor_name} completó la subtarea «${activity.subtarea_titulo || 'Subtarea'}»`
              : `${activity.actor_name} reabrió la subtarea «${activity.subtarea_titulo || 'Subtarea'}»`)
          : `${activity.actor_name} cambió el estado a ${
              activity.siguiente === 'en_proceso'
                ? 'En Proceso'
                : activity.siguiente === 'completada'
                ? 'Completada'
                : 'Pendiente'
            }`;

      supabase.functions
        .invoke('chat-push-notifications', {
          body: {
            record: {
              grupo_id: group.id,
              remitente_id: actorId,
              tipo: 'sistema',
              contenido: content,
              task_id: activity.tarea_id,
              subtask_id: activity.subtarea_id,
            },
          },
        })
        .catch((err) => {
          console.warn('Push notification dispatch error for task progress:', err);
        });
    }
  } catch (err) {
    console.warn('Could not dispatch task progress notifications:', err);
  }
}

/** Upload first, then atomically commit task state and activity with one stable request ID. */
export async function recordTaskProgress(input: RecordTaskProgressInput): Promise<TaskProgressActivity> {
  const evidencePath = await uploadTaskEvidence(input);
  const { data, error } = await supabase.rpc('record_task_progress', {
    p_request_id: input.requestId,
    p_task_id: input.taskId,
    p_task_status: input.taskStatus ?? null,
    p_subtask_id: input.subtaskId ?? null,
    p_subtask_completed: input.subtaskCompleted ?? null,
    p_comment: input.comment?.trim() || null,
    p_evidence_path: evidencePath,
    p_captured_at: input.capturedAt ?? new Date().toISOString(),
  });
  if (error) {
    if (evidencePath) {
      const cleanup = await supabase.storage.from('task-evidence').remove([evidencePath]);
      if (cleanup.error) console.warn('Could not remove unreferenced task evidence:', cleanup.error);
    }
    throw error;
  }
  const activity = data as TaskProgressActivity;
  void dispatchTaskActivityNotifications(activity, input.projectId, input.actorId);
  return activity;
}

export async function getTaskProgressHistory(taskId: string): Promise<TaskProgressActivity[]> {
  const { data, error } = await supabase.from('task_activity')
    .select('id,request_id,actor_name,tarea_id,subtarea_id,subtarea_titulo,accion,anterior,siguiente,comentario,evidencia_path,captured_at,accepted_at')
    .eq('tarea_id', taskId).order('id', { ascending: false }).limit(30);
  if (error) throw error;
  return Promise.all(((data || []) as TaskProgressActivity[]).map(async activity => {
    if (!activity.evidencia_path) return { ...activity, evidence_url: null };
    const signed = await supabase.storage.from('task-evidence').createSignedUrl(activity.evidencia_path, 3600);
    return { ...activity, evidence_url: signed.error ? null : signed.data.signedUrl };
  }));
}

/**
 * Eliminar una subtarea
 */
export async function deleteSubtask(id: string): Promise<void> {
  const { error } = await supabase.from('subtareas').delete().eq('id', id);
  if (error) {
    console.error('Error deleting subtask:', error);
    throw error;
  }
}

/**
 * Obtener lista de colaboradores disponibles para asignar tareas
 */
export async function getAssignableStaff(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('activo', true)
    .order('nombre', { ascending: true });

  if (error) {
    console.error('Error fetching assignable staff:', error);
    return [];
  }

  return (data || []).filter(isEligibleTaskAssignee);
}

/**
 * Obtener los permisos de acceso completo a tareas del usuario autenticado
 */
export async function getUserTaskAccessGrants(): Promise<UserTaskAccessGrants> {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user?.id ?? null;
  if (!userId) return { userId: null, allTaskProjectIds: [], developmentIds: [] };

  const [participantsRes, developmentRes] = await Promise.all([
    supabase
      .from('proyecto_participantes')
      .select('proyecto_id')
      .eq('usuario_id', userId)
      .eq('tipo_acceso', 'todas_las_tareas'),
    supabase
      .from('desarrollo_accesos')
      .select('desarrollo_id')
      .eq('usuario_id', userId),
  ]);

  if (participantsRes.error) console.warn('Error fetching participant task access:', participantsRes.error);
  if (developmentRes.error) console.warn('Error fetching development task access:', developmentRes.error);

  return {
    userId,
    allTaskProjectIds: (participantsRes.data || []).map((row: { proyecto_id: string }) => row.proyecto_id),
    developmentIds: (developmentRes.data || []).map((row: { desarrollo_id: string }) => row.desarrollo_id),
  };
}

async function signProjectResourceUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage.from('project-resources').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

async function uploadProjectResourceFile(proyectoId: string, file: File): Promise<{
  archivo_path: string;
  archivo_nombre: string;
  archivo_tipo: string;
}> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const unique = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  const path = `${proyectoId}/${unique}-${safeName}`;
  const { error } = await supabase.storage
    .from('project-resources')
    .upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
  if (error) {
    console.error('Error uploading project resource file:', error);
    throw error;
  }
  return {
    archivo_path: path,
    archivo_nombre: file.name,
    archivo_tipo: file.type || 'application/octet-stream',
  };
}

export async function getProjectResources(proyectoId: string): Promise<ProyectoRecurso[]> {
  const { data, error } = await supabase
    .from('proyecto_recursos')
    .select('*')
    .eq('proyecto_id', proyectoId)
    .order('orden', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching project resources:', error);
    throw error;
  }

  const rows = (data || []) as ProyectoRecurso[];
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      archivo_url: await signProjectResourceUrl(row.archivo_path),
    }))
  );
}

export async function createProjectResource(payload: {
  proyecto_id: string;
  titulo: string;
  contenido?: string;
  file?: File | null;
  orden?: number;
}): Promise<ProyectoRecurso> {
  const { data: { session } } = await supabase.auth.getSession();
  const uploaded = payload.file ? await uploadProjectResourceFile(payload.proyecto_id, payload.file) : null;

  const { data, error } = await supabase
    .from('proyecto_recursos')
    .insert([
      {
        proyecto_id: payload.proyecto_id,
        titulo: payload.titulo.trim(),
        contenido: (payload.contenido || '').trim(),
        archivo_path: uploaded?.archivo_path ?? null,
        archivo_nombre: uploaded?.archivo_nombre ?? null,
        archivo_tipo: uploaded?.archivo_tipo ?? null,
        orden: payload.orden ?? 0,
        created_by: session?.user?.id ?? null,
      },
    ])
    .select()
    .single();

  if (error) {
    if (uploaded?.archivo_path) {
      void supabase.storage.from('project-resources').remove([uploaded.archivo_path]).catch(() => {});
    }
    console.error('Error creating project resource:', error);
    throw error;
  }

  const row = data as ProyectoRecurso;
  return {
    ...row,
    archivo_url: await signProjectResourceUrl(row.archivo_path),
  };
}

export async function updateProjectResource(
  id: string,
  payload: {
    proyecto_id: string;
    titulo: string;
    contenido?: string;
    file?: File | null;
    removeFile?: boolean;
    previousArchivoPath?: string | null;
  }
): Promise<ProyectoRecurso> {
  let nextArchivo: { archivo_path: string | null; archivo_nombre: string | null; archivo_tipo: string | null } | null = null;
  let uploadedPath: string | null = null;

  if (payload.file) {
    const uploaded = await uploadProjectResourceFile(payload.proyecto_id, payload.file);
    uploadedPath = uploaded.archivo_path;
    nextArchivo = uploaded;
  } else if (payload.removeFile) {
    nextArchivo = { archivo_path: null, archivo_nombre: null, archivo_tipo: null };
  }

  const updateBody: Record<string, unknown> = {
    titulo: payload.titulo.trim(),
    contenido: (payload.contenido || '').trim(),
    updated_at: new Date().toISOString(),
  };
  if (nextArchivo) {
    updateBody.archivo_path = nextArchivo.archivo_path;
    updateBody.archivo_nombre = nextArchivo.archivo_nombre;
    updateBody.archivo_tipo = nextArchivo.archivo_tipo;
  }

  const { data, error } = await supabase
    .from('proyecto_recursos')
    .update(updateBody)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    if (uploadedPath) {
      void supabase.storage.from('project-resources').remove([uploadedPath]).catch(() => {});
    }
    console.error('Error updating project resource:', error);
    throw error;
  }

  if ((payload.file || payload.removeFile) && payload.previousArchivoPath) {
    void supabase.storage.from('project-resources').remove([payload.previousArchivoPath]).catch(() => {});
  }

  const row = data as ProyectoRecurso;
  return {
    ...row,
    archivo_url: await signProjectResourceUrl(row.archivo_path),
  };
}

export async function deleteProjectResource(id: string, archivoPath?: string | null): Promise<void> {
  const { error } = await supabase
    .from('proyecto_recursos')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Error deleting project resource:', error);
    throw error;
  }

  if (archivoPath) {
    void supabase.storage.from('project-resources').remove([archivoPath]).catch(() => {});
  }
}
