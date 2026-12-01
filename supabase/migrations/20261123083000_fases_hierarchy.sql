-- Migration: Hierarchical 3-level task system with Fases (Fase -> Tarea -> Subtarea)
-- Creates the public.fases table, links it to public.tareas, and establishes RLS policies.

CREATE TABLE IF NOT EXISTS public.fases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id UUID NOT NULL REFERENCES public.proyectos(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL CHECK (length(btrim(titulo)) between 1 and 250),
  descripcion TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  estatus TEXT NOT NULL DEFAULT 'pendiente' CHECK (estatus IN ('pendiente', 'en_proceso', 'completada')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fases_proyecto_id_idx ON public.fases(proyecto_id, orden);

-- Add nullable fase_id to public.tareas for non-breaking backward compatibility
ALTER TABLE public.tareas ADD COLUMN IF NOT EXISTS fase_id UUID REFERENCES public.fases(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS tareas_fase_id_idx ON public.tareas(fase_id);

-- Enable Row Level Security on fases
ALTER TABLE public.fases ENABLE ROW LEVEL SECURITY;

-- Grant permissions to authenticated users
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fases TO authenticated;

-- RLS: Read visible if the project/villa is visible to the user
DROP POLICY IF EXISTS fases_read ON public.fases;
CREATE POLICY fases_read ON public.fases
  FOR SELECT TO authenticated
  USING (private.project_visible(proyecto_id));

-- RLS: Full management for task editors and administrators
DROP POLICY IF EXISTS fases_write ON public.fases;
CREATE POLICY fases_write ON public.fases
  FOR ALL TO authenticated
  USING (private.task_editor(proyecto_id) OR (select private.project_admin()))
  WITH CHECK (private.task_editor(proyecto_id) OR (select private.project_admin()));
