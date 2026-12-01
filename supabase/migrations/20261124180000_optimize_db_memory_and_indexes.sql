-- Database memory, index, autovacuum, and RLS InitPlan optimizations.
-- Reduces Postgres shared buffer churn, dead-tuple bloat, and per-row RLS overhead.

-- 1. Missing foreign-key & hot-path query indexes
CREATE INDEX IF NOT EXISTS tareas_proyecto_id_idx
  ON public.tareas (proyecto_id, orden_plantilla, created_at DESC, id);

CREATE INDEX IF NOT EXISTS tareas_proyecto_asignado_idx
  ON public.tareas (proyecto_id, asignado_a)
  WHERE asignado_a IS NOT NULL;

CREATE INDEX IF NOT EXISTS subtareas_tarea_id_idx
  ON public.subtareas (tarea_id, orden_plantilla, created_at, id);

CREATE INDEX IF NOT EXISTS chat_mensajes_created_at_idx
  ON public.chat_mensajes (created_at DESC);

CREATE INDEX IF NOT EXISTS chat_mensajes_remitente_id_idx
  ON public.chat_mensajes (remitente_id);

CREATE INDEX IF NOT EXISTS task_activity_tarea_id_idx
  ON public.task_activity (tarea_id);

CREATE INDEX IF NOT EXISTS pendientes_proyecto_id_idx
  ON public.pendientes (proyecto_id);

CREATE INDEX IF NOT EXISTS registros_campo_tarea_id_idx
  ON public.registros_campo (tarea_id)
  WHERE tarea_id IS NOT NULL;

-- 2. Prevent MVCC heap/index bloat on high-churn live location table via HOT updates & tighter autovacuum
ALTER TABLE public.ubicaciones_usuarios SET (
  fillfactor = 70,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_vacuum_threshold = 10,
  autovacuum_analyze_threshold = 10
);

-- 3. Cache auth.uid() once per statement (InitPlan) inside RLS helper functions
CREATE OR REPLACE FUNCTION private.project_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND activo = true AND rol = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION private.project_global()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.activo = true
      AND (p.rol = 'admin' OR p.rol = 'supervisor_instalacion')
  );
$$;

CREATE OR REPLACE FUNCTION private.project_visible(project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles u
    JOIN public.proyectos p ON p.id = project_id
    WHERE u.id = (SELECT auth.uid()) AND u.activo = true AND (
      private.project_global()
      OR p.integrador_id = u.id
      OR p.tecnico_id = u.id
      OR EXISTS (
        SELECT 1 FROM public.proyecto_participantes m
        WHERE m.proyecto_id = p.id AND m.usuario_id = u.id
      )
      OR EXISTS (
        SELECT 1 FROM public.desarrollo_accesos a
        WHERE a.desarrollo_id = p.desarrollo_id AND a.usuario_id = u.id
      )
      OR EXISTS (
        SELECT 1 FROM public.tareas t
        WHERE t.proyecto_id = p.id AND t.asignado_a = u.id
      )
      OR EXISTS (
        SELECT 1 FROM public.chat_grupos g
        JOIN public.chat_miembros cm ON cm.grupo_id = g.id
        WHERE g.proyecto_id = p.id AND cm.profile_id = u.id
      )
    )
  );
$$;

CREATE OR REPLACE FUNCTION private.task_editor(project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.project_visible(project_id) AND EXISTS (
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
    JOIN public.proyectos p ON p.id = project_id
    WHERE u.id = (SELECT auth.uid()) AND u.activo = true AND (
      u.rol = 'admin'
      OR u.rol = 'supervisor_instalacion'
      OR p.integrador_id = u.id
      OR p.tecnico_id = u.id
      OR EXISTS (
        SELECT 1 FROM public.desarrollo_accesos a
        WHERE a.desarrollo_id = p.desarrollo_id AND a.usuario_id = u.id
      )
      OR EXISTS (
        SELECT 1 FROM public.proyecto_participantes m
        WHERE m.proyecto_id = p.id AND m.usuario_id = u.id AND m.tipo_acceso = 'todas_las_tareas'
      )
    )
  );
$$;

CREATE OR REPLACE FUNCTION private.task_visible(project_id uuid, assignee_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles u
    WHERE u.id = (SELECT auth.uid()) AND u.activo = true
      AND (assignee_id = u.id OR private.task_view_all(project_id))
  );
$$;

CREATE OR REPLACE FUNCTION private.task_progress_member(project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.task_view_all(project_id) OR EXISTS (
    SELECT 1 FROM public.tareas t
    WHERE t.proyecto_id = task_progress_member.project_id
      AND t.asignado_a = (SELECT auth.uid())
  );
$$;

-- 4. Wrap auth.uid() in chat RLS policies so Postgres caches it once per query
DROP POLICY IF EXISTS "Lectura de grupos para miembros" ON public.chat_grupos;
CREATE POLICY "Lectura de grupos para miembros" ON public.chat_grupos
  FOR SELECT TO authenticated
  USING (
    creado_por = (SELECT auth.uid())
    OR public.check_is_group_member(id, (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Lectura de mensajes para miembros" ON public.chat_mensajes;
CREATE POLICY "Lectura de mensajes para miembros" ON public.chat_mensajes
  FOR SELECT TO authenticated
  USING (public.check_is_group_member(grupo_id, (SELECT auth.uid())));

DROP POLICY IF EXISTS "Inserción de mensajes para miembros" ON public.chat_mensajes;
CREATE POLICY "Inserción de mensajes para miembros" ON public.chat_mensajes
  FOR INSERT TO authenticated
  WITH CHECK (public.can_send_chat_message(grupo_id, remitente_id, tipo));

DROP POLICY IF EXISTS "Eliminación de mensajes propios o por admin" ON public.chat_mensajes;
CREATE POLICY "Eliminación de mensajes propios o por admin" ON public.chat_mensajes
  FOR DELETE TO authenticated
  USING (
    (remitente_id = (SELECT auth.uid()) AND tipo <> 'sistema')
    OR public.check_is_group_admin(grupo_id, (SELECT auth.uid()))
  );
