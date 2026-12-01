import { useMemo } from 'react';
import { AppSelect } from '../ui/AppSelect';
import './AgendaScheduleChips.css';

function formatTime12(time24: string): string {
  if (!time24) return '9:00am';
  const match = time24.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return time24;
  const hour = parseInt(match[1], 10);
  const min = match[2];
  const period = hour >= 12 ? 'pm' : 'am';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${min}${period}`;
}

const TIME_SLOTS_15 = (() => {
  const slots: { time: string; label: string }[] = [];
  for (let hour = 0; hour < 24; hour++) {
    for (let min = 0; min < 60; min += 15) {
      const timeStr = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      const period = hour >= 12 ? 'pm' : 'am';
      const h12 = hour % 12 === 0 ? 12 : hour % 12;
      const mStr = String(min).padStart(2, '0');
      slots.push({ time: timeStr, label: `${h12}:${mStr}${period}` });
    }
  }
  return slots;
})();

export function TimeSelect15({
  value,
  disabled,
  label,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  label?: string;
  onChange: (time: string) => void;
}) {
  const displayLabel = useMemo(() => formatTime12(value), [value]);
  const options = useMemo(() => {
    if (!value || TIME_SLOTS_15.some((slot) => slot.time === value)) return TIME_SLOTS_15;
    return [...TIME_SLOTS_15, { time: value, label: displayLabel }].sort((a, b) => a.time.localeCompare(b.time));
  }, [value, displayLabel]);

  return (
    <AppSelect
      value={value}
      disabled={disabled}
      aria-label={label}
      className="gcal-time-chip"
      triggerContent={<span>{displayLabel}</span>}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((slot) => (
        <option key={slot.time} value={slot.time}>
          {slot.label}
        </option>
      ))}
    </AppSelect>
  );
}
