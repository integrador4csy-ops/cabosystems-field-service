// Stub del contexto de admin para la vista de prueba (sin Supabase).
export function useAdminAuth() {
  return {
    user: { id: 'admin', email: 'admin@demo.test' },
    adminProfile: {
      id: 'admin',
      nombre: 'Usuario de prueba',
      email: 'admin@demo.test',
      avatar_url: null,
      rol: 'admin',
      activo: true,
    },
  };
}
