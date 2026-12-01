-- ==============================================================================
-- CABOSYSTEMS FIELD SERVICE - ANCLAR CHATS (POR USUARIO) Y ARCHIVAR (ADMINS)
-- Migración: 20261126143000_chat_pin_and_archive.sql
-- ==============================================================================

-- 1. Columnas de archivo global en chat_grupos (solo administradores)
ALTER TABLE public.chat_grupos
  ADD COLUMN IF NOT EXISTS archivado BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS archivado_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archivado_por UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_chat_grupos_archivado
  ON public.chat_grupos(archivado, created_at DESC);

-- Restringir cambio de estado archivado únicamente a administradores
CREATE OR REPLACE FUNCTION public.guard_chat_grupo_archive()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.archivado IS DISTINCT FROM OLD.archivado THEN
    IF auth.uid() IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND rol = 'admin' AND activo = true
    ) THEN
      RAISE EXCEPTION 'Solo los administradores pueden archivar o desarchivar chats';
    END IF;

    IF NEW.archivado = TRUE THEN
      NEW.archivado_at := COALESCE(NEW.archivado_at, NOW());
      IF auth.uid() IS NOT NULL THEN
        NEW.archivado_por := auth.uid();
      END IF;
    ELSE
      NEW.archivado_at := NULL;
      NEW.archivado_por := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_chat_grupo_archive ON public.chat_grupos;
CREATE TRIGGER trg_guard_chat_grupo_archive
  BEFORE UPDATE OF archivado, archivado_at, archivado_por ON public.chat_grupos
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_chat_grupo_archive();

-- 2. Tabla personal de chats anclados (todos los usuarios pueden anclar los suyos)
CREATE TABLE IF NOT EXISTS public.chat_pinned_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_id UUID NOT NULL REFERENCES public.chat_grupos(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pinned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (grupo_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_pinned_groups_profile
  ON public.chat_pinned_groups(profile_id, pinned_at DESC);

ALTER TABLE public.chat_pinned_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura de chats anclados propios" ON public.chat_pinned_groups;
CREATE POLICY "Lectura de chats anclados propios"
  ON public.chat_pinned_groups
  FOR SELECT TO authenticated
  USING (profile_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Anclar chats propios" ON public.chat_pinned_groups;
CREATE POLICY "Anclar chats propios"
  ON public.chat_pinned_groups
  FOR INSERT TO authenticated
  WITH CHECK (
    profile_id = (SELECT auth.uid())
    AND public.check_is_group_member(grupo_id, (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Desanclar chats propios" ON public.chat_pinned_groups;
CREATE POLICY "Desanclar chats propios"
  ON public.chat_pinned_groups
  FOR DELETE TO authenticated
  USING (profile_id = (SELECT auth.uid()));
