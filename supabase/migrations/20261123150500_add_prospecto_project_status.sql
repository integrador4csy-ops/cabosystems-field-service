-- Migración: Añadir 'prospecto' como estatus válido en la tabla proyectos
ALTER TABLE public.proyectos
  DROP CONSTRAINT IF EXISTS proyectos_estatus_check;

ALTER TABLE public.proyectos
  ADD CONSTRAINT proyectos_estatus_check
  CHECK (estatus IN ('activo', 'pausado', 'en_conciliacion', 'finalizado', 'prospecto'));
