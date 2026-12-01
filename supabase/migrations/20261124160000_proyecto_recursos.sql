-- Migration: Project resources (links, PDFs, attached files, text notes) per villa/project
-- Editable only by administrators (web), readable by anyone with project access (web & mobile).

CREATE TABLE IF NOT EXISTS public.proyecto_recursos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id UUID NOT NULL REFERENCES public.proyectos(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL CHECK (length(btrim(titulo)) BETWEEN 1 AND 200),
  contenido TEXT NOT NULL DEFAULT '',
  archivo_path TEXT,
  archivo_nombre TEXT,
  archivo_tipo TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT proyecto_recursos_content_or_file CHECK (
    length(btrim(coalesce(contenido, ''))) > 0 OR archivo_path IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS proyecto_recursos_proyecto_id_idx
  ON public.proyecto_recursos(proyecto_id, orden, created_at);

ALTER TABLE public.proyecto_recursos ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.proyecto_recursos TO authenticated;

DROP POLICY IF EXISTS proyecto_recursos_read ON public.proyecto_recursos;
CREATE POLICY proyecto_recursos_read ON public.proyecto_recursos
  FOR SELECT TO authenticated
  USING (private.project_visible(proyecto_id));

DROP POLICY IF EXISTS proyecto_recursos_admin_write ON public.proyecto_recursos;
CREATE POLICY proyecto_recursos_admin_write ON public.proyecto_recursos
  FOR ALL TO authenticated
  USING ((select private.project_admin()))
  WITH CHECK ((select private.project_admin()));

-- Private storage bucket for project resource attachments (PDFs, images, docs, etc.)
INSERT INTO storage.buckets (id, name, public)
VALUES ('project-resources', 'project-resources', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS project_resources_storage_read ON storage.objects;
CREATE POLICY project_resources_storage_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'project-resources'
    AND EXISTS (
      SELECT 1
      FROM public.proyecto_recursos r
      WHERE r.archivo_path = name
        AND private.project_visible(r.proyecto_id)
    )
  );

DROP POLICY IF EXISTS project_resources_storage_admin_insert ON storage.objects;
CREATE POLICY project_resources_storage_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'project-resources'
    AND (select private.project_admin())
  );

DROP POLICY IF EXISTS project_resources_storage_admin_update ON storage.objects;
CREATE POLICY project_resources_storage_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'project-resources'
    AND (select private.project_admin())
  )
  WITH CHECK (
    bucket_id = 'project-resources'
    AND (select private.project_admin())
  );

DROP POLICY IF EXISTS project_resources_storage_admin_delete ON storage.objects;
CREATE POLICY project_resources_storage_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'project-resources'
    AND (select private.project_admin())
  );
