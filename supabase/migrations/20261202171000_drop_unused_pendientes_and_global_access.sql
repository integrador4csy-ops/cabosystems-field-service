-- Drop unused/obsolete tables `pendientes` and `proyecto_accesos_globales`.
-- First update private.task_view_all so it no longer references `proyecto_accesos_globales`.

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

DROP TABLE IF EXISTS public.pendientes CASCADE;
DROP TABLE IF EXISTS public.proyecto_accesos_globales CASCADE;
