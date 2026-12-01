import { useEffect, useState, type ReactNode } from 'react';
import { ClipboardCheck, Clock3, MapPinned, Route } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useTranslation } from '../../context/LanguageContext';
import { supabase } from '../../lib/supabase';
import {
  DEFAULT_GPS_SCHEDULE,
  formatGpsScheduleBadge,
  rowToGpsSchedule,
  type GpsTrackingConfigRow,
  type GpsTrackingSchedule,
} from '../../lib/gpsSchedule';
import { fetchGpsTrackingSchedule } from '../../lib/gpsScheduleApi';
import { CheckHistoryView } from './CheckHistoryView';
import { GpsScheduleModal } from './GpsScheduleModal';

export type TrackingSection = 'map' | 'checks' | 'history';

interface TrackingViewProps {
  section: TrackingSection;
  onSectionChange: (section: TrackingSection) => void;
  map: ReactNode;
  history: ReactNode;
  checks?: ReactNode;
}

export function TrackingView({ section, onSectionChange, map, history, checks }: TrackingViewProps) {
  const { t, language } = useTranslation();
  const { isAdmin, user } = useAdminAuth();
  const [schedule, setSchedule] = useState<GpsTrackingSchedule>(DEFAULT_GPS_SCHEDULE);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);

  useEffect(() => {
    if (!user?.id || !isAdmin) return;
    let active = true;
    fetchGpsTrackingSchedule()
      .then((next) => {
        if (active) setSchedule(next);
      })
      .catch(() => {});

    const channel = supabase
      .channel(`web-gps-schedule-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gps_tracking_config' },
        (payload) => {
          if (payload.new) {
            setSchedule(rowToGpsSchedule(payload.new as GpsTrackingConfigRow));
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [user?.id, isAdmin]);

  return <div className="flex h-full min-h-0 flex-col gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
      <nav className="inline-flex max-w-full shrink-0 items-center gap-[3px] overflow-x-auto rounded-[9px] border border-slate-200 bg-slate-100 p-[3px]" aria-label={t('Vistas de seguimiento')} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'map'}
          aria-pressed={section === 'map'}
          onClick={() => onSectionChange('map')}
          className={`inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3.5 text-[13px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
            section === 'map'
              ? 'bg-brand-500 font-semibold text-white shadow-xs'
              : 'font-medium text-slate-600 hover:bg-slate-200 hover:text-slate-900'
          }`}
        >
          <MapPinned size={15} />
          <span>{t('Mapa en vivo')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'checks'}
          aria-pressed={section === 'checks'}
          onClick={() => onSectionChange('checks')}
          className={`inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3.5 text-[13px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
            section === 'checks'
              ? 'bg-brand-500 font-semibold text-white shadow-xs'
              : 'font-medium text-slate-600 hover:bg-slate-200 hover:text-slate-900'
          }`}
        >
          <ClipboardCheck size={15} />
          <span>{t('Historial de checks')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'history'}
          aria-pressed={section === 'history'}
          onClick={() => onSectionChange('history')}
          className={`inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3.5 text-[13px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
            section === 'history'
              ? 'bg-brand-500 font-semibold text-white shadow-xs'
              : 'font-medium text-slate-600 hover:bg-slate-200 hover:text-slate-900'
          }`}
        >
          <Route size={15} />
          <span>{t('Historial de rutas')}</span>
        </button>
      </nav>
      {isAdmin && (
        <button
          type="button"
          onClick={() => setScheduleModalOpen(true)}
          aria-label={t('Configurar horario de GPS')}
          className="inline-flex h-[36px] shrink-0 items-center gap-2 rounded-[9px] border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 cursor-pointer"
        >
          <Clock3 size={15} className={schedule.scheduleEnabled ? 'text-brand-500' : 'text-slate-400'} />
          <span>{t('Horario GPS')}</span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
            {formatGpsScheduleBadge(schedule, language)}
          </span>
        </button>
      )}
    </div>
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      {section === 'map' ? map : section === 'checks' ? (checks ?? <CheckHistoryView />) : history}
    </div>
    {isAdmin && scheduleModalOpen && (
      <GpsScheduleModal
        isOpen={true}
        initialSchedule={schedule}
        onClose={() => setScheduleModalOpen(false)}
        onSaved={(saved) => setSchedule(saved)}
      />
    )}
  </div>;
}
