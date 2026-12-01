-- Separate general/daily tasks (es_general = true) from villa/project tasks (es_general = false).
-- General tasks can optionally reference a villa (proyecto_id) for location context
-- or have proyecto_id IS NULL, while remaining excluded from villa project task lists.

ALTER TABLE public.tareas
  ADD COLUMN IF NOT EXISTS es_general BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.tareas
  ALTER COLUMN proyecto_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS tareas_es_general_idx
  ON public.tareas (es_general, fecha_programada, created_at DESC, id);

ALTER TABLE public.task_activity
  ALTER COLUMN proyecto_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION private.task_editor(project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (project_id IS NULL OR private.project_visible(project_id))
    AND EXISTS (
      SELECT 1 FROM public.profiles u
      WHERE u.id = (SELECT auth.uid()) AND u.activo = true
        AND u.rol IN ('admin', 'supervisor_instalacion')
    );
$$;

CREATE OR REPLACE FUNCTION private.task_view_all(project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles u
    LEFT JOIN public.proyectos p ON p.id = project_id
    WHERE u.id = (SELECT auth.uid()) AND u.activo = true AND (
      u.rol = 'admin'
      OR u.rol = 'supervisor_instalacion'
      OR EXISTS (
        SELECT 1 FROM public.proyecto_accesos_globales g
        WHERE g.usuario_id = u.id
      )
      OR (p.id IS NOT NULL AND (
        p.integrador_id = u.id
        OR p.tecnico_id = u.id
        OR EXISTS (
          SELECT 1 FROM public.desarrollo_accesos a
          WHERE a.desarrollo_id = p.desarrollo_id AND a.usuario_id = u.id
        )
        OR EXISTS (
          SELECT 1 FROM public.proyecto_participantes m
          WHERE m.proyecto_id = p.id AND m.usuario_id = u.id AND m.tipo_acceso = 'todas_las_tareas'
        )
      ))
    )
  );
$$;

DROP POLICY IF EXISTS task_activity_visible ON public.task_activity;
CREATE POLICY task_activity_visible ON public.task_activity FOR SELECT TO authenticated
  USING (
    actor_id = (SELECT auth.uid())
    OR (proyecto_id IS NOT NULL AND private.project_visible(proyecto_id))
    OR private.task_view_all(NULL)
  );

CREATE OR REPLACE FUNCTION private.task_evidence_access(object_name text, require_progress boolean default false)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  allowed boolean;
  path_parts text[];
  file_parts text[];
  path_project uuid;
  path_task uuid;
  path_actor uuid;
  path_request uuid;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  path_parts := string_to_array(object_name, '/');
  IF array_length(path_parts, 1) <> 4 THEN RETURN false; END IF;
  file_parts := string_to_array(path_parts[4], '.');
  IF array_length(file_parts, 1) <> 2 OR lower(file_parts[2]) NOT IN ('jpg', 'jpeg', 'png', 'webp') THEN
    RETURN false;
  END IF;
  BEGIN
    path_project := path_parts[1]::uuid;
    path_task := path_parts[2]::uuid;
    path_actor := path_parts[3]::uuid;
    path_request := file_parts[1]::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN false;
  END;
  IF require_progress AND path_actor <> auth.uid() THEN RETURN false; END IF;

  SELECT CASE WHEN require_progress
    THEN private.task_progress_allowed(t.proyecto_id, t.asignado_a)
    ELSE private.task_visible(t.proyecto_id, t.asignado_a)
  END INTO allowed
  FROM public.tareas t
  WHERE t.id = path_task
    AND COALESCE(t.proyecto_id, '00000000-0000-0000-0000-000000000000'::uuid) = path_project;

  RETURN COALESCE(allowed, false);
END;
$$;

CREATE OR REPLACE FUNCTION private.record_task_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  task_row public.tareas%rowtype;
  project_row public.proyectos%rowtype;
  person_name text;
  assigned_name text;
  before_value text;
  after_value text;
  sub_id uuid;
  sub_title text;
  progress_request uuid;
  progress_comment text;
  progress_evidence text;
  progress_captured timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RETURN new; END IF;
  IF tg_table_name = 'tareas' THEN
    IF tg_op = 'UPDATE' THEN
      IF old.estatus IS NOT DISTINCT FROM new.estatus THEN RETURN new; END IF;
      before_value := old.estatus;
    ELSIF new.estatus = 'pendiente' THEN
      RETURN new;
    END IF;
    task_row := new;
    after_value := new.estatus;
  ELSE
    IF tg_op = 'UPDATE' THEN
      IF old.completada IS NOT DISTINCT FROM new.completada THEN RETURN new; END IF;
      before_value := old.completada::text;
    ELSIF NOT new.completada THEN
      RETURN new;
    END IF;
    SELECT * INTO STRICT task_row FROM public.tareas WHERE id = new.tarea_id;
    after_value := new.completada::text;
    sub_id := new.id;
    sub_title := new.titulo;
  END IF;

  IF NOT COALESCE(private.task_progress_allowed(task_row.proyecto_id, task_row.asignado_a), false) THEN
    RAISE EXCEPTION 'No tienes permiso para registrar avances en esta tarea' USING errcode = '42501';
  END IF;

  SELECT nombre INTO STRICT person_name FROM public.profiles WHERE id = auth.uid() AND activo = true;
  IF task_row.proyecto_id IS NOT NULL THEN
    SELECT * INTO STRICT project_row FROM public.proyectos WHERE id = task_row.proyecto_id;
  END IF;
  SELECT nombre INTO assigned_name FROM public.profiles WHERE id = task_row.asignado_a;

  progress_request := nullif(current_setting('app.task_progress_request_id', true), '')::uuid;
  progress_comment := nullif(btrim(current_setting('app.task_progress_comment', true)), '');
  progress_evidence := nullif(current_setting('app.task_progress_evidence', true), '');
  progress_captured := nullif(current_setting('app.task_progress_captured_at', true), '')::timestamptz;

  INSERT INTO public.task_activity(
    fecha, actor_id, actor_name, proyecto_id, desarrollo, villa, tarea_id, tarea_titulo,
    subtarea_id, subtarea_titulo, accion, anterior, siguiente, estado_registrado, encargado_nombre,
    request_id, comentario, evidencia_path, captured_at, accepted_at
  )
  VALUES (
    (statement_timestamp() at time zone 'America/Mazatlan')::date,
    auth.uid(),
    person_name,
    task_row.proyecto_id,
    COALESCE(project_row.desarrollo, 'General'),
    COALESCE(project_row.villa, 'General'),
    task_row.id,
    task_row.titulo,
    sub_id,
    sub_title,
    CASE WHEN tg_table_name = 'tareas' THEN 'estado' ELSE 'subtarea' END,
    before_value,
    after_value,
    task_row.estatus,
    assigned_name,
    COALESCE(progress_request, gen_random_uuid()),
    progress_comment,
    progress_evidence,
    COALESCE(progress_captured, statement_timestamp()),
    statement_timestamp()
  );

  RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_task_progress(
  p_request_id uuid,
  p_task_id uuid,
  p_task_status text default null,
  p_subtask_id uuid default null,
  p_subtask_completed boolean default null,
  p_comment text default null,
  p_evidence_path text default null,
  p_captured_at timestamptz default null
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  task_row public.tareas%rowtype;
  activity_row public.task_activity%rowtype;
  clean_comment text := nullif(btrim(p_comment), '');
  clean_evidence text := nullif(btrim(p_evidence_path), '');
  action_count integer;
  evidence_project_prefix text;
BEGIN
  IF auth.uid() IS NULL OR p_request_id IS NULL OR p_task_id IS NULL THEN
    RAISE EXCEPTION 'Solicitud de avance no valida' USING errcode = '22023';
  END IF;

  SELECT * INTO activity_row FROM public.task_activity
  WHERE actor_id = auth.uid() AND request_id = p_request_id;
  IF found THEN RETURN to_jsonb(activity_row); END IF;

  action_count := (p_task_status IS NOT NULL)::integer
    + (p_subtask_id IS NOT NULL OR p_subtask_completed IS NOT NULL)::integer;
  IF action_count <> 1
    OR (p_subtask_id IS NULL) <> (p_subtask_completed IS NULL)
    OR (p_task_status IS NOT NULL AND p_task_status NOT IN ('pendiente', 'en_proceso', 'completada'))
    OR length(COALESCE(clean_comment, '')) > 2000
  THEN
    RAISE EXCEPTION 'Parametros de avance no validos' USING errcode = '22023';
  END IF;

  SELECT * INTO task_row FROM public.tareas WHERE id = p_task_id FOR UPDATE;
  IF NOT found OR NOT COALESCE(private.task_progress_allowed(task_row.proyecto_id, task_row.asignado_a), false) THEN
    RAISE EXCEPTION 'No tienes permiso para registrar avances en esta tarea' USING errcode = '42501';
  END IF;
  IF p_captured_at IS NOT NULL AND p_captured_at > statement_timestamp() + interval '5 minutes' THEN
    RAISE EXCEPTION 'La fecha de captura no puede estar en el futuro' USING errcode = '22023';
  END IF;

  evidence_project_prefix := COALESCE(task_row.proyecto_id, '00000000-0000-0000-0000-000000000000'::uuid)::text;
  IF clean_evidence IS NOT NULL AND clean_evidence NOT IN (
    evidence_project_prefix || '/' || task_row.id::text || '/' || auth.uid()::text || '/' || p_request_id::text || '.jpg',
    evidence_project_prefix || '/' || task_row.id::text || '/' || auth.uid()::text || '/' || p_request_id::text || '.jpeg',
    evidence_project_prefix || '/' || task_row.id::text || '/' || auth.uid()::text || '/' || p_request_id::text || '.png',
    evidence_project_prefix || '/' || task_row.id::text || '/' || auth.uid()::text || '/' || p_request_id::text || '.webp'
  ) THEN
    RAISE EXCEPTION 'Ruta de evidencia no valida' USING errcode = '22023';
  END IF;

  PERFORM set_config('app.task_progress_request_id', p_request_id::text, true);
  PERFORM set_config('app.task_progress_comment', COALESCE(clean_comment, ''), true);
  PERFORM set_config('app.task_progress_evidence', COALESCE(clean_evidence, ''), true);
  PERFORM set_config('app.task_progress_captured_at', COALESCE(p_captured_at, statement_timestamp())::text, true);

  IF p_task_status IS NOT NULL THEN
    UPDATE public.tareas SET estatus = p_task_status WHERE id = p_task_id;
  ELSE
    UPDATE public.subtareas SET completada = p_subtask_completed
    WHERE id = p_subtask_id AND tarea_id = p_task_id;
    IF NOT found THEN RAISE EXCEPTION 'Subtarea no encontrada' USING errcode = '22023'; END IF;
  END IF;

  SELECT * INTO activity_row FROM public.task_activity
  WHERE actor_id = auth.uid() AND request_id = p_request_id;
  IF NOT found THEN
    RAISE EXCEPTION 'El avance no contiene un cambio efectivo' USING errcode = '22023';
  END IF;

  PERFORM set_config('app.task_progress_request_id', '', true);
  PERFORM set_config('app.task_progress_comment', '', true);
  PERFORM set_config('app.task_progress_evidence', '', true);
  PERFORM set_config('app.task_progress_captured_at', '', true);
  RETURN to_jsonb(activity_row);
END;
$$;

DROP FUNCTION IF EXISTS public.get_task_activity_report(date,date,uuid,uuid,bigint,bigint,integer);
CREATE FUNCTION public.get_task_activity_report(
  p_from date,
  p_to date,
  p_actor uuid default null,
  p_project uuid default null,
  p_after bigint default 0,
  p_until bigint default null,
  p_limit integer default 500
) RETURNS table(
  id bigint, fecha date, actor_id uuid, actor_name text, proyecto_id uuid, desarrollo text, villa text,
  tarea_id uuid, tarea_titulo text, subtarea_id uuid, subtarea_titulo text, accion text, anterior text, siguiente text,
  estado_registrado text, encargado_nombre text, request_id uuid, comentario text, evidencia_path text,
  captured_at timestamptz, accepted_at timestamptz, estado_actual text, hasta_id bigint
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to OR p_limit IS NULL OR p_limit < 1 OR p_limit > 1000
    OR p_after IS NULL OR p_after < 0 THEN
    RAISE EXCEPTION 'Parametros de informe no validos' USING errcode = '22023';
  END IF;
  RETURN QUERY
  SELECT a.id, a.fecha, a.actor_id, a.actor_name, a.proyecto_id, a.desarrollo, a.villa,
    a.tarea_id, a.tarea_titulo, a.subtarea_id, a.subtarea_titulo, a.accion, a.anterior, a.siguiente,
    a.estado_registrado, a.encargado_nombre, a.request_id, a.comentario, a.evidencia_path, a.captured_at,
    a.accepted_at, t.estatus, max(a.id) OVER()
  FROM public.task_activity a
  LEFT JOIN public.tareas t ON t.id = a.tarea_id AND t.proyecto_id IS NOT DISTINCT FROM a.proyecto_id
  WHERE a.fecha BETWEEN p_from AND p_to
    AND (p_actor IS NULL OR a.actor_id = p_actor)
    AND (p_project IS NULL OR a.proyecto_id = p_project)
    AND a.id > p_after
    AND (p_until IS NULL OR a.id <= p_until)
  ORDER BY a.id
  LIMIT p_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.get_task_activity_report(date,date,uuid,uuid,bigint,bigint,integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_task_activity_report(date,date,uuid,uuid,bigint,bigint,integer) TO authenticated;
