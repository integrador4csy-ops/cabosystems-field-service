import { dateKey, parseDateKey, shiftDate, weekDates } from './taskDates';

export type CompanyAgendaView = 'month' | 'week' | 'day';

// Include weekends: company events must remain discoverable on every date.
export function agendaDays(anchor: string, view: CompanyAgendaView): string[] {
  if (view === 'day') return [anchor];
  if (view === 'week') return weekDates(anchor);
  const date = parseDateKey(anchor);
  const first = dateKey(new Date(date.getFullYear(), date.getMonth(), 1, 12));
  const last = dateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0, 12));
  const start = weekDates(first)[0];
  const end = weekDates(last)[6];
  const days: string[] = [];
  for (let day = start; day <= end; day = shiftDate(day, 1)) days.push(day);
  return days;
}

export function addOneHour(time: string): string {
  const match = time.match(/^(\d{2}):(\d{2})$/);
  if (!match) return '10:00';
  const total = Math.min(23 * 60 + 59, Number(match[1]) * 60 + Number(match[2]) + 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function formatDateChip(val: string, locale: string, weekdayStyle: 'short' | 'long' = 'short'): string {
  if (!val) return '';
  const d = parseDateKey(val);
  const weekday = d.toLocaleDateString(locale, { weekday: weekdayStyle }).replace('.', '');
  const dayNum = d.getDate();
  const monthName = d.toLocaleDateString(locale, { month: 'long' });
  return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${dayNum} ${monthName}`;
}
