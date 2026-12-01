-- Allow active users with role 'integrador' to create tasks, view and edit ONLY tasks
-- (and their subtasks) that they created, while still blocking all task deletions.

ALTER TABLE public.tareas
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid();

CREATE INDEX IF NOT EXISTS tareas_created_by_idx
  ON public.tareas (created_by)
  WHERE created_by IS NOT NULL;

CREATE OR REPLACE FUNCTION private.is_active_integrator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles u
    WHERE u.id = (SELECT auth.uid())
      AND u.activo = true
      AND u.rol = 'integrador'
  );
$$;

CREATE OR REPLACE FUNCTION private.task_integrator_owner(creator_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT creator_id IS NOT NULL
    AND creator_id = (SELECT auth.uid())
    AND private.is_active_integrator();
$$;

REVOKE ALL ON FUNCTION private.is_active_integrator(), private.task_integrator_owner(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION private.is_active_integrator(), private.task_integrator_owner(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.protect_task_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  project_id uuid;
  task_created_by uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'tareas' THEN
    project_id := OLD.proyecto_id;
    task_created_by := OLD.created_by;
  ELSE
    SELECT t.proyecto_id, t.created_by
      INTO project_id, task_created_by
    FROM public.tareas t
    WHERE t.id = OLD.tarea_id;
  END IF;

  IF COALESCE(private.task_editor(project_id), false) THEN
    RETURN NEW;
  END IF;

  IF COALESCE(private.task_integrator_owner(task_created_by), false) THEN
    IF TG_TABLE_NAME = 'tareas' AND NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'No puedes cambiar el creador de una tarea' USING errcode = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'tareas'
    AND (to_jsonb(NEW) - 'estatus' - 'prioridad_orden') IS DISTINCT FROM (to_jsonb(OLD) - 'estatus' - 'prioridad_orden')
  THEN
    RAISE EXCEPTION 'Solo administradores, supervisores o el integrador creador pueden editar los datos de una tarea' USING errcode = '42501';
  END IF;

  IF TG_TABLE_NAME = 'subtareas'
    AND (to_jsonb(NEW) - 'completada') IS DISTINCT FROM (to_jsonb(OLD) - 'completada')
  THEN
    RAISE EXCEPTION 'Solo puedes marcar las subtareas de tu villa' USING errcode = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS tareas_select ON public.tareas;
CREATE POLICY tareas_select ON public.tareas FOR SELECT TO authenticated
  USING (
    private.task_visible(proyecto_id, asignado_a)
    OR private.task_integrator_owner(created_by)
  );

DROP POLICY IF EXISTS tareas_integrator_insert ON public.tareas;
CREATE POLICY tareas_integrator_insert ON public.tareas FOR INSERT TO authenticated
  WITH CHECK (
    private.is_active_integrator()
    AND created_by = (SELECT auth.uid())
    AND (
      es_general = true
      OR proyecto_id IS NULL
      OR private.project_visible(proyecto_id)
    )
  );

DROP POLICY IF EXISTS tareas_integrator_update ON public.tareas;
CREATE POLICY tareas_integrator_update ON public.tareas FOR UPDATE TO authenticated
  USING (private.task_integrator_owner(created_by))
  WITH CHECK (
    private.task_integrator_owner(created_by)
    AND (
      es_general = true
      OR proyecto_id IS NULL
      OR private.project_visible(proyecto_id)
    )
  );

DROP POLICY IF EXISTS subtareas_select ON public.subtareas;
CREATE POLICY subtareas_select ON public.subtareas FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tareas t
      WHERE t.id = tarea_id
        AND (
          private.task_visible(t.proyecto_id, t.asignado_a)
          OR private.task_integrator_owner(t.created_by)
        )
    )
  );

DROP POLICY IF EXISTS subtareas_integrator_insert ON public.subtareas;
CREATE POLICY subtareas_integrator_insert ON public.subtareas FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tareas t
      WHERE t.id = tarea_id
        AND private.task_integrator_owner(t.created_by)
    )
  );

DROP POLICY IF EXISTS subtareas_integrator_update ON public.subtareas;
CREATE POLICY subtareas_integrator_update ON public.subtareas FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tareas t
      WHERE t.id = tarea_id
        AND private.task_integrator_owner(t.created_by)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tareas t
      WHERE t.id = tarea_id
        AND private.task_integrator_owner(t.created_by)
    )
  );

DROP POLICY IF EXISTS task_activity_visible ON public.task_activity;
CREATE POLICY task_activity_visible ON public.task_activity FOR SELECT TO authenticated
  USING (
    actor_id = (SELECT auth.uid())
    OR (proyecto_id IS NOT NULL AND private.project_visible(proyecto_id))
    OR private.task_view_all(NULL)
    OR EXISTS (
      SELECT 1 FROM public.tareas t
      WHERE t.id = tarea_id AND private.task_integrator_owner(t.created_by)
    )
  );

CREATE OR REPLACE FUNCTION public.get_task_permissions(p_task_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'user_id', auth.uid(),
    'can_view', private.task_visible(t.proyecto_id, t.asignado_a) OR private.task_integrator_owner(t.created_by),
    'can_view_all', private.task_view_all(t.proyecto_id),
    'can_progress', private.task_progress_allowed(t.proyecto_id, t.asignado_a),
    'can_edit', private.task_editor(t.proyecto_id) OR private.task_integrator_owner(t.created_by),
    'can_delete', private.task_editor(t.proyecto_id)
  )
  FROM public.tareas t
  WHERE t.id = p_task_id;
$$;

REVOKE ALL ON FUNCTION public.get_task_permissions(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_task_permissions(uuid) TO authenticated;
