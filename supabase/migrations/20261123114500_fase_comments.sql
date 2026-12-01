-- Migration: Fase Comments (Activity & comments on hierarchical project phases)
-- Allows team members to leave comments, discussions, and updates directly on project phases.

CREATE TABLE IF NOT EXISTS public.fase_comentarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fase_id UUID NOT NULL REFERENCES public.fases(id) ON DELETE CASCADE,
  usuario_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  autor_nombre TEXT NOT NULL CHECK (length(btrim(autor_nombre)) >= 1),
  autor_avatar_url TEXT,
  comentario TEXT NOT NULL CHECK (length(btrim(comentario)) between 1 and 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fase_comentarios_fase_id_idx ON public.fase_comentarios(fase_id, created_at ASC);

-- Enable RLS
ALTER TABLE public.fase_comentarios ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fase_comentarios TO authenticated;

-- RLS: Read visible if the fase's project is visible
DROP POLICY IF EXISTS fase_comentarios_read ON public.fase_comentarios;
CREATE POLICY fase_comentarios_read ON public.fase_comentarios
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.fases f WHERE f.id = fase_comentarios.fase_id AND private.project_visible(f.proyecto_id)
  ));

-- RLS: Insert allowed if user has access to the project
DROP POLICY IF EXISTS fase_comentarios_insert ON public.fase_comentarios;
CREATE POLICY fase_comentarios_insert ON public.fase_comentarios
  FOR INSERT TO authenticated
  WITH CHECK (
    usuario_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.fases f WHERE f.id = fase_comentarios.fase_id AND private.project_visible(f.proyecto_id)
    )
  );

-- RLS: Delete allowed for comment author or project admin
DROP POLICY IF EXISTS fase_comentarios_delete ON public.fase_comentarios;
CREATE POLICY fase_comentarios_delete ON public.fase_comentarios
  FOR DELETE TO authenticated
  USING (
    usuario_id = auth.uid() OR (SELECT private.project_admin())
  );

-- Enable Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.fase_comentarios;
