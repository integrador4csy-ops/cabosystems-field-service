import React, { useCallback } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { ChevronRight, Folder } from 'lucide-react-native';
import type { TaskWithProject } from '@/lib/api';
import { parseDateKey } from '@/lib/agenda';
import { getTaskProjectLocation } from '@/lib/projectLocation';
import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import { AssigneeAvatar } from '@/components/AssigneeAvatar';

export interface ScheduleTaskCardProps {
  task: TaskWithProject;
  en: boolean;
  onPress: (taskId: string) => void;
  showAssignee?: boolean;
  showScheduleDate?: boolean;
  todayKey?: string;
}

function formatHourShort(hora?: string | null) {
  if (!hora) return '';
  const [hStr, mStr] = hora.split(':');
  const h = parseInt(hStr || '0', 10);
  const m = parseInt(mStr || '0', 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

function formatShortCardDate(dateStr: string, en: boolean) {
  const dateObj = parseDateKey(dateStr);
  const raw = new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', {
    day: 'numeric',
    month: 'short',
  }).format(dateObj);
  return raw.replace('.', '');
}

function getPriorityStyle(prioridad?: string | null) {
  if (prioridad === 'alta') {
    return { bg: '#FEE2E2', border: '#FECACA', text: '#B91C1C', dot: '#EF4444' };
  }
  if (prioridad === 'baja') {
    return { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857', dot: '#10B981' };
  }
  return { bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8', dot: '#3B82F6' };
}

function getStatusStyle(estatus?: string | null) {
  if (estatus === 'completada') {
    return { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857' };
  }
  if (estatus === 'en_proceso') {
    return { bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8' };
  }
  return { bg: '#F1F5F9', border: '#CBD5E1', text: '#475569' };
}

export const ScheduleTaskCard = React.memo(function ScheduleTaskCard({
  task,
  en,
  onPress,
  showAssignee = false,
  showScheduleDate = false,
  todayKey,
}: ScheduleTaskCardProps) {
  const { t: tr } = useInterfaceTranslation();
  const handlePress = useCallback(() => {
    onPress(task.id);
  }, [task.id, onPress]);

  const isDone = task.estatus === 'completada';
  const isDoing = task.estatus === 'en_proceso';
  const priorityStyle = getPriorityStyle(task.prioridad);
  const statusStyle = getStatusStyle(task.estatus);
  const dotColor = isDone ? '#10B981' : priorityStyle.dot;

  const timeLabel = task.hora_programada
    ? formatHourShort(task.hora_programada)
    : en
    ? 'All day'
    : tr('Todo el día');

  const dateLabel = showScheduleDate
    ? task.fecha_programada
      ? formatShortCardDate(task.fecha_programada, en)
      : en
      ? 'Unscheduled'
      : tr('Sin fecha')
    : '';

  const isTaskOverdue = Boolean(
    showScheduleDate && !isDone && task.fecha_programada && todayKey && task.fecha_programada < todayKey
  );

  const {
    villa: villaName,
    development: developmentName,
    developmentInitials,
  } = getTaskProjectLocation(task.proyectos);
  const hasLocation = Boolean(villaName || developmentName);

  const shortAssignee =
    showAssignee && task.profiles?.nombre
      ? task.profiles.nombre.trim().split(/\s+/)[0]
      : '';

  const priorityLabel =
    task.prioridad === 'alta'
      ? en
        ? 'HIGH'
        : 'ALTA'
      : task.prioridad === 'baja'
      ? en
        ? 'LOW'
        : 'BAJA'
      : en
      ? 'MEDIUM'
      : 'MEDIA';

  const statusLabel = isDone
    ? en
      ? 'DONE'
      : 'COMPLETADA'
    : isDoing
    ? en
      ? 'DOING'
      : 'EN PROCESO'
    : en
    ? 'TO DO'
    : 'PENDIENTE';

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={[task.titulo, dateLabel, timeLabel, priorityLabel, statusLabel, developmentName, villaName]
        .filter(Boolean)
        .join(', ')}
      android_ripple={{ color: 'rgba(52, 62, 72, 0.08)' }}
      style={({ pressed }) => [
        styles.card,
        isDone && styles.cardDone,
        pressed && styles.cardPressed,
      ]}
    >
      {/* Top row: dot + time (+ date in General) + priority badge */}
      <View style={styles.headerRow}>
        <View style={styles.timeBox}>
          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
          <Text style={styles.timeText} numberOfLines={1}>
            {dateLabel ? (
              <>
                <Text style={isTaskOverdue ? styles.dateOverdueText : undefined}>{dateLabel}</Text>
                {` · ${timeLabel}`}
              </>
            ) : (
              timeLabel
            )}
          </Text>
        </View>

        <View
          style={[
            styles.priorityBadge,
            { backgroundColor: priorityStyle.bg, borderColor: priorityStyle.border },
          ]}
        >
          <Text style={[styles.priorityText, { color: priorityStyle.text }]}>
            {priorityLabel}
          </Text>
        </View>
      </View>

      {/* Title */}
      <Text style={[styles.title, isDone && styles.titleDone]} numberOfLines={2}>
        {task.titulo}
      </Text>

      {/* Footer row: project/villa + status badge + assignee + chevron */}
      <View style={styles.footerRow}>
        <View style={styles.footerLeft}>
          {hasLocation && (
            <View style={styles.locationWrap}>
              {villaName ? (
                <>
                  {!!developmentInitials && (
                    <View style={styles.devBadge}>
                      <Text style={styles.devBadgeText}>{developmentInitials}</Text>
                    </View>
                  )}
                  <Text style={styles.villaText} numberOfLines={1}>
                    {villaName}
                  </Text>
                </>
              ) : (
                <>
                  <Folder size={11.5} color="#64748B" />
                  <Text style={styles.villaFallbackText} numberOfLines={1}>
                    {developmentName}
                  </Text>
                </>
              )}
            </View>
          )}

          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusStyle.bg, borderColor: statusStyle.border },
            ]}
          >
            <Text style={[styles.statusText, { color: statusStyle.text }]}>
              {statusLabel}
            </Text>
          </View>

          {showAssignee && (task.profiles?.nombre || task.profiles?.avatar_url) && (
            <AssigneeAvatar
              name={task.profiles?.nombre}
              avatarUrl={task.profiles?.avatar_url}
              size={26}
            />
          )}
        </View>

        <ChevronRight size={15} color="#94A3B8" />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.035,
    shadowRadius: 3,
    elevation: 1,
  },
  cardDone: {
    opacity: 0.72,
  },
  cardPressed: {
    backgroundColor: '#F8FAFC',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  timeText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#475569',
  },
  dateOverdueText: {
    color: '#B45309',
    fontFamily: 'Outfit_700Bold',
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  priorityText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.3,
  },
  title: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    lineHeight: 20,
    color: '#0F172A',
  },
  titleDone: {
    textDecorationLine: 'line-through',
    color: '#64748B',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 1,
  },
  footerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
    minWidth: 0,
  },
  locationWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  devBadge: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  devBadgeText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    color: '#475569',
    letterSpacing: 0.3,
  },
  villaText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
    color: '#1E293B',
    flexShrink: 1,
  },
  villaFallbackText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: '#64748B',
    flexShrink: 1,
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.2,
  },
  assigneeText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#64748B',
    flexShrink: 1,
  },
});
