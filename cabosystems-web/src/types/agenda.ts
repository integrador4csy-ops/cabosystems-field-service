export type AgendaKind = 'evento' | 'recordatorio';
export type RecurrenceFrequency = 'ninguna' | 'diaria' | 'semanal' | 'mensual' | 'anual';

export interface EventRecurrence {
  repeticion: RecurrenceFrequency;
  intervalo: number;
  dias_semana: number[]; // ISO weekdays: Monday = 1, Sunday = 7.
  repetir_hasta: string | null;
}

export interface EventAttendee {
  email: string;
  displayName?: string;
  responseStatus?: string;
  avatar_url?: string;
}

export interface CompanyEvent extends EventRecurrence {
  id: string;
  titulo: string;
  descripcion: string | null;
  tipo: AgendaKind;
  fecha: string;
  fecha_fin?: string;
  hora: string | null;
  hora_fin?: string | null;
  ubicacion: string | null;
  created_at: string;
  occurrence_date?: string;
  attendees?: EventAttendee[];
  google?: { calendarId: string; calendarName: string; calendarColor?: string; etag: string; recurring: boolean; editable: boolean; availabilityOnly?: boolean; endDate: string; endTime: string | null; lastDay: string; timeZone: string; attendees?: EventAttendee[] };
}

export type EventInput = Omit<CompanyEvent, 'id' | 'created_at' | 'occurrence_date' | 'google'> & {
  calendar_id?: string; google_etag?: string; request_id?: string; fecha_fin?: string; hora_fin?: string | null; attendees?: EventAttendee[];
};
export interface AgendaGoogleCalendar { id: string; name: string; timeZone: string; backgroundColor?: string; editable?: boolean }
