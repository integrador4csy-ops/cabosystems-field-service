ALTER TABLE public.tareas ADD COLUMN IF NOT EXISTS fecha_fin DATE;
COMMENT ON COLUMN public.tareas.fecha_fin IS 'Optional inclusive end calendar day for multi-day tasks.';
