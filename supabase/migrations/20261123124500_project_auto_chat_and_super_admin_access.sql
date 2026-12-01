-- ==============================================================================
-- Migración: 20261123124500_project_auto_chat_and_super_admin_access.sql
-- 1. Los Super Administradores (rol = 'admin') tienen acceso a todos los grupos.
-- 2. Al dar de alta un proyecto (villa), se crea automáticamente un grupo de chat
--    vinculado y se asignan todos los administradores como miembros con rol 'admin'.
-- 3. Cualquier grupo nuevo creado en el sistema incorpora a todos los admins activos.
-- ==============================================================================

-- 1. FUNCIÓN Y TRIGGER: Agregar a todos los administradores a cualquier grupo creado
CREATE OR REPLACE FUNCTION public.handle_new_chat_grupo_add_admins()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Insertar a todos los administradores activos en chat_miembros con rol 'admin'
  INSERT INTO public.chat_miembros (grupo_id, profile_id, rol)
  SELECT NEW.id, p.id, 'admin'
  FROM public.profiles p
  WHERE p.rol = 'admin' AND p.activo = true
  ON CONFLICT (grupo_id, profile_id) DO UPDATE SET rol = 'admin';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_grupo_add_admins ON public.chat_grupos;
CREATE TRIGGER trg_chat_grupo_add_admins
  AFTER INSERT ON public.chat_grupos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_chat_grupo_add_admins();

-- 2. FUNCIÓN Y TRIGGER: Al dar de alta un proyecto (villa), crear grupo y agregar admins
CREATE OR REPLACE FUNCTION public.handle_new_proyecto_create_chat_group()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group_id UUID;
  v_group_name TEXT;
  v_creator_id UUID;
BEGIN
  -- Si ya existe un grupo vinculado a este proyecto, no duplicar
  IF EXISTS (SELECT 1 FROM public.chat_grupos WHERE proyecto_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  -- Usar chr(183) para el separador ' · ' de manera segura ante cualquier codificación de terminal
  v_group_name := TRIM(NEW.desarrollo) || ' ' || chr(183) || ' ' || TRIM(COALESCE(NEW.villa, 'General'));
  v_creator_id := auth.uid();

  IF v_creator_id IS NULL THEN
    SELECT id INTO v_creator_id
    FROM public.profiles
    WHERE rol = 'admin' AND activo = true
    ORDER BY created_at ASC
    LIMIT 1;
  END IF;

  -- Crear el grupo de chat (esto disparará trg_chat_grupo_add_admins para agregar a los admins)
  INSERT INTO public.chat_grupos (
    nombre,
    descripcion,
    creado_por,
    proyecto_id,
    solo_multimedia
  ) VALUES (
    v_group_name,
    'Grupo de coordinaci' || chr(243) || 'n y seguimiento para ' || v_group_name,
    v_creator_id,
    NEW.id,
    FALSE
  ) RETURNING id INTO v_group_id;

  -- Asegurarse de que el creador esté registrado
  IF v_creator_id IS NOT NULL THEN
    INSERT INTO public.chat_miembros (grupo_id, profile_id, rol)
    VALUES (v_group_id, v_creator_id, 'admin')
    ON CONFLICT (grupo_id, profile_id) DO NOTHING;
  END IF;

  -- Si el proyecto tiene integrador asignado, agregarlo como miembro
  IF NEW.integrador_id IS NOT NULL THEN
    INSERT INTO public.chat_miembros (grupo_id, profile_id, rol)
    VALUES (v_group_id, NEW.integrador_id, 'miembro')
    ON CONFLICT (grupo_id, profile_id) DO NOTHING;
  END IF;

  -- Si el proyecto tiene técnico asignado, agregarlo como miembro
  IF NEW.tecnico_id IS NOT NULL THEN
    INSERT INTO public.chat_miembros (grupo_id, profile_id, rol)
    VALUES (v_group_id, NEW.tecnico_id, 'miembro')
    ON CONFLICT (grupo_id, profile_id) DO NOTHING;
  END IF;

  -- Publicar mensaje inicial del sistema
  INSERT INTO public.chat_mensajes (
    grupo_id,
    remitente_id,
    tipo,
    contenido
  ) VALUES (
    v_group_id,
    COALESCE(v_creator_id, (SELECT id FROM public.profiles WHERE rol = 'admin' LIMIT 1)),
    'sistema',
    'Grupo creado autom' || chr(225) || 'ticamente para ' || v_group_name || '. Administradores asignados.'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proyecto_create_chat_group ON public.proyectos;
CREATE TRIGGER trg_proyecto_create_chat_group
  AFTER INSERT ON public.proyectos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_proyecto_create_chat_group();

-- 3. RETROACTIVIDAD: Agregar a todos los administradores a todos los grupos de chat existentes
INSERT INTO public.chat_miembros (grupo_id, profile_id, rol)
SELECT g.id, p.id, 'admin'
FROM public.chat_grupos g
CROSS JOIN public.profiles p
WHERE p.rol = 'admin' AND p.activo = true
ON CONFLICT (grupo_id, profile_id) DO UPDATE SET rol = 'admin';

-- 4. RETROACTIVIDAD: Crear grupos de chat para proyectos existentes que no tengan grupo aún
DO $$
DECLARE
  r RECORD;
  v_gid UUID;
  v_admin_id UUID;
  v_name TEXT;
BEGIN
  SELECT id INTO v_admin_id
  FROM public.profiles
  WHERE rol = 'admin' AND activo = true
  ORDER BY created_at ASC
  LIMIT 1;

  FOR r IN
    SELECT p.id, p.desarrollo, COALESCE(p.villa, 'General') AS vname, p.integrador_id, p.tecnico_id
    FROM public.proyectos p
    WHERE NOT EXISTS (SELECT 1 FROM public.chat_grupos g WHERE g.proyecto_id = p.id)
  LOOP
    v_name := TRIM(r.desarrollo) || ' ' || chr(183) || ' ' || TRIM(r.vname);

    INSERT INTO public.chat_grupos (
      nombre,
      descripcion,
      creado_por,
      proyecto_id,
      solo_multimedia
    ) VALUES (
      v_name,
      'Grupo de coordinaci' || chr(243) || 'n y seguimiento para ' || v_name,
      v_admin_id,
      r.id,
      FALSE
    ) RETURNING id INTO v_gid;

    -- Agregar integrador si existe
    IF r.integrador_id IS NOT NULL THEN
      INSERT INTO public.chat_miembros (grupo_id, profile_id, rol)
      VALUES (v_gid, r.integrador_id, 'miembro')
      ON CONFLICT (grupo_id, profile_id) DO NOTHING;
    END IF;

    -- Agregar técnico si existe
    IF r.tecnico_id IS NOT NULL THEN
      INSERT INTO public.chat_miembros (grupo_id, profile_id, rol)
      VALUES (v_gid, r.tecnico_id, 'miembro')
      ON CONFLICT (grupo_id, profile_id) DO NOTHING;
    END IF;

    -- Mensaje inicial del sistema
    IF v_admin_id IS NOT NULL THEN
      INSERT INTO public.chat_mensajes (
        grupo_id,
        remitente_id,
        tipo,
        contenido
      ) VALUES (
        v_gid,
        v_admin_id,
        'sistema',
        'Grupo creado autom' || chr(225) || 'ticamente para ' || v_name || '. Administradores asignados.'
      );
    END IF;
  END LOOP;
END;
$$;
