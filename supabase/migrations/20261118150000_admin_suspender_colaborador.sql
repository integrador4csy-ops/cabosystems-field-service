-- Migration: Add RPC function to suspend collaborator
CREATE OR REPLACE FUNCTION admin_suspender_colaborador(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'ID de usuario requerido');
  END IF;

  UPDATE public.profiles
  SET activo = FALSE
  WHERE id = p_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Colaborador suspendido exitosamente'
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

GRANT EXECUTE ON FUNCTION admin_suspender_colaborador(UUID) TO anon, authenticated, service_role;
