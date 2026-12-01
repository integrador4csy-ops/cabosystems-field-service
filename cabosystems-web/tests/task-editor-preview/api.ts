import type { Fase } from '../../src/types/projects';

export async function updateTask(_id: string, values: unknown) { document.querySelector('main > p')!.textContent = `Guardado de prueba: ${JSON.stringify(values)}`; }
export async function createTask() { return { id: 'demo-task' }; }
export async function createSubtask() {}
export async function getFasesByProject(_projectId: string): Promise<Fase[]> { return []; }
export async function createFase(payload: { proyecto_id: string; titulo: string; descripcion?: string | null; orden?: number; estatus?: 'pendiente' | 'en_proceso' | 'completada' }): Promise<Fase> {
  return { id: 'demo-fase', proyecto_id: payload.proyecto_id, titulo: payload.titulo, descripcion: payload.descripcion ?? null, orden: payload.orden ?? 0, estatus: payload.estatus ?? 'pendiente' } as Fase;
}
