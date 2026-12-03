export interface Proyecto {
  id: string;
  desarrollo: string;
  desarrollo_id?: string | null;
  villa: string;
  integrador_id?: string | null;
  tecnico_id?: string | null;
  numero_proyecto?: string | null;
  cliente?: string | null;
  descripcion: string | null;
  estatus: 'activo' | 'pausado' | 'en_conciliacion' | 'finalizado' | 'prospecto';
  latitud?: number | null;
  longitud?: number | null;
  radio_geocerca_m?: number | null;
  created_at?: string;
}

export interface Fase {
  id: string;
  proyecto_id: string;
  titulo: string;
  descripcion?: string | null;
  orden: number;
  estatus: 'pendiente' | 'en_proceso' | 'completada';
  created_at?: string;
  updated_at?: string;
  tareas?: Tarea[];
}

export interface FaseComentario {
  id: string;
  fase_id: string;
  usuario_id: string;
  autor_nombre: string;
  autor_avatar_url?: string | null;
  comentario: string;
  created_at: string;
  updated_at: string;
}

export interface Subtarea {
  orden_plantilla?: number | null;
  id: string;
  tarea_id: string;
  titulo: string;
  completada: boolean;
  created_at?: string;
}

export interface Tarea {
  orden_plantilla?: number | null;
  id: string;
  proyecto_id: string | null;
  es_general?: boolean;
  created_by?: string | null;
  fase_id?: string | null;
  asignado_a: string | null;
  titulo: string;
  descripcion: string | null;
  estatus: 'pendiente' | 'en_proceso' | 'completada';
  prioridad: 'baja' | 'media' | 'alta';
  prioridad_orden?: number;
  fecha_programada?: string | null;
  fecha_fin?: string | null;
  hora_programada?: string | null;
  created_at?: string;
  fases?: {
    id: string;
    titulo: string;
    orden: number;
    estatus: 'pendiente' | 'en_proceso' | 'completada';
  } | null;
  profiles?: {
    id: string;
    nombre: string;
    avatar_url?: string | null;
    rol?: string;
  } | null;
  subtareas?: Subtarea[];
}

export interface DesarrolloGroup {
  nombre: string;
  villasCount: number;
  activeCount: number;
  villas: Proyecto[];
}

export interface ProyectoRecurso {
  id: string;
  proyecto_id: string;
  titulo: string;
  contenido: string;
  archivo_path?: string | null;
  archivo_nombre?: string | null;
  archivo_tipo?: string | null;
  archivo_url?: string | null;
  orden: number;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}
