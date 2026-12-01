import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle as SvgCircle } from 'react-native-svg';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
} from 'lucide-react-native';
import { Colors } from '@/constants/Theme';
import type { TaskWithProject } from '@/lib/api';
import { parseDateKey, weekDates } from '@/lib/agenda';
import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import { ScheduleTaskCard } from './ScheduleTaskCard';

interface MonthScheduleViewProps {
  anchor: string;
  today: string;
  tasks: TaskWithProject[];
  en: boolean;
  showAssignee: boolean;
  sortTasks: (list: TaskWithProject[]) => TaskWithProject[];
  onNavigateMonth: (delta: number) => void;
  onSelectToday: () => void;
  onOpenTask: (taskId: string) => void;
}

interface DayGroup {
  date: string;
  tasks: TaskWithProject[];
}

interface WeekGroup {
  key: string;
  label: string;
  days: DayGroup[];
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

function formatWeekRangeLabel(weekStart: string, weekEnd: string, en: boolean): string {
  const startDate = parseDateKey(weekStart);
  const endDate = parseDateKey(weekEnd);
  const locale = en ? 'en-US' : 'es-MX';
  const sameMonth = startDate.getMonth() === endDate.getMonth();

  const startMonth = new Intl.DateTimeFormat(locale, { month: 'short' })
    .format(startDate)
    .replace('.', '');
  const endMonth = new Intl.DateTimeFormat(locale, { month: 'short' })
    .format(endDate)
    .replace('.', '');

  if (sameMonth) {
    return en
      ? `${startMonth} ${startDate.getDate()}–${endDate.getDate()}`
      : `${startDate.getDate()}–${endDate.getDate()} ${endMonth}`;
  }
  return en
    ? `${startMonth} ${startDate.getDate()} – ${endMonth} ${endDate.getDate()}`
    : `${startDate.getDate()} ${startMonth} – ${endDate.getDate()} ${endMonth}`;
}

function getCardTheme(task: TaskWithProject) {
  if (task.estatus === 'completada') {
    return {
      bg: '#ECFDF5',
      border: '#A7F3D0',
      accent: '#10B981',
      titleColor: '#065F46',
      metaColor: '#047857',
      badgeBg: '#D1FAE5',
      badgeText: '#065F46',
    };
  }
  if (task.estatus === 'en_proceso') {
    return {
      bg: '#FFF7ED',
      border: '#FED7AA',
      accent: Colors.primary,
      titleColor: '#0F172A',
      metaColor: '#9A3412',
      badgeBg: '#FFEDD5',
      badgeText: '#C2410C',
    };
  }
  if (task.prioridad === 'alta') {
    return {
      bg: '#FEF2F2',
      border: '#FECACA',
      accent: '#EF4444',
      titleColor: '#7F1D1D',
      metaColor: '#B91C1C',
      badgeBg: '#FEE2E2',
      badgeText: '#B91C1C',
    };
  }
  if (task.prioridad === 'baja') {
    return {
      bg: '#F8FAFC',
      border: '#E2E8F0',
      accent: '#64748B',
      titleColor: '#1E293B',
      metaColor: '#475569',
      badgeBg: '#E2E8F0',
      badgeText: '#475569',
    };
  }
  // Media (default)
  return {
    bg: '#EFF6FF',
    border: '#BFDBFE',
    accent: '#2563EB',
    titleColor: '#1E3A8A',
    metaColor: '#1D4ED8',
    badgeBg: '#DBEAFE',
    badgeText: '#1D4ED8',
  };
}

export const MonthScheduleView = React.memo(function MonthScheduleView({
  anchor,
  today,
  tasks,
  en,
  showAssignee,
  sortTasks,
  onNavigateMonth,
  onSelectToday,
  onOpenTask,
}: MonthScheduleViewProps) {
  const { t: tr } = useInterfaceTranslation();
  const monthPrefix = anchor.slice(0, 7);
  const isCurrentMonth = monthPrefix === today.slice(0, 7);
  const locale = en ? 'en-US' : 'es-MX';

  const monthTitle = useMemo(() => {
    const raw = new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
    }).format(parseDateKey(anchor));
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [anchor, locale]);

  const { weekGroups, totalMonthTasks } = useMemo(() => {
    const dayMap = new Map<string, TaskWithProject[]>();
    let total = 0;

    for (const task of tasks) {
      if (task.fecha_programada && task.fecha_programada.startsWith(`${monthPrefix}-`)) {
        const list = dayMap.get(task.fecha_programada) || [];
        list.push(task);
        dayMap.set(task.fecha_programada, list);
        total++;
      }
    }

    const sortedDays = Array.from(dayMap.keys()).sort((a, b) => a.localeCompare(b));
    const weeksMap = new Map<string, WeekGroup>();

    for (const day of sortedDays) {
      const wDates = weekDates(day);
      const wStart = wDates[0];
      const wEnd = wDates[6];
      let wGroup = weeksMap.get(wStart);
      if (!wGroup) {
        wGroup = {
          key: wStart,
          label: formatWeekRangeLabel(wStart, wEnd, en),
          days: [],
        };
        weeksMap.set(wStart, wGroup);
      }
      wGroup.days.push({
        date: day,
        tasks: sortTasks(dayMap.get(day) || []),
      });
    }

    return {
      weekGroups: Array.from(weeksMap.values()),
      totalMonthTasks: total,
    };
  }, [tasks, monthPrefix, en, sortTasks]);

  return (
    <View style={styles.container}>
      {/* Google-Calendar-inspired Month Banner Header adapted to Cabo Systems */}
      <View style={styles.bannerWrapper}>
        <LinearGradient
          colors={['#1E293B', '#343E48', '#475569']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.bannerGradient}
        >
          {/* Decorative calm slate-blue horizon vector */}
          <View style={styles.bannerArt} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 360 110" preserveAspectRatio="none">
              <SvgCircle cx="305" cy="28" r="26" fill="rgba(148, 163, 184, 0.16)" />
              <SvgCircle cx="305" cy="28" r="14" fill="rgba(226, 232, 240, 0.22)" />
              <Path
                d="M0 110 L0 80 Q 65 55 130 78 T 255 68 T 360 82 L360 110 Z"
                fill="rgba(255, 255, 255, 0.06)"
              />
              <Path
                d="M0 110 L0 92 Q 95 72 185 90 T 360 86 L360 110 Z"
                fill="rgba(148, 163, 184, 0.12)"
              />
            </Svg>
          </View>

          <View style={styles.bannerTopRow}>
            <View style={styles.bannerTitleGroup}>
              <Text style={styles.bannerTitle} numberOfLines={1}>
                {monthTitle}
              </Text>
              <Text style={styles.bannerSubtitle}>
                {totalMonthTasks}{' '}
                {en
                  ? totalMonthTasks === 1
                    ? 'task scheduled'
                    : 'tasks scheduled'
                  : totalMonthTasks === 1
                  ? 'tarea programada'
                  : 'tareas programadas'}
              </Text>
            </View>

            <View style={styles.bannerControls}>
              {!isCurrentMonth && (
                <Pressable
                  onPress={onSelectToday}
                  style={({ pressed }) => [styles.bannerTodayBtn, pressed && { opacity: 0.75 }]}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Hoy')}
                >
                  <Text style={styles.bannerTodayText}>{tr('Hoy')}</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => onNavigateMonth(-1)}
                style={({ pressed }) => [styles.bannerNavBtn, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={en ? 'Previous month' : 'Mes anterior'}
              >
                <ChevronLeft size={18} color="#FFFFFF" />
              </Pressable>
              <Pressable
                onPress={() => onNavigateMonth(1)}
                style={({ pressed }) => [styles.bannerNavBtn, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={en ? 'Next month' : 'Mes siguiente'}
              >
                <ChevronRight size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </LinearGradient>
      </View>

      {/* Week-grouped chronological schedule */}
      {weekGroups.length > 0 ? (
        <View style={styles.timelineList}>
          {weekGroups.map((week) => (
            <View key={week.key} style={styles.weekSection}>
              {/* Week range header (e.g. "7–13 dic") aligned with right column */}
              <View style={styles.weekHeaderRow}>
                <View style={styles.dayColumnSpacer} />
                <Text style={styles.weekHeaderLabel}>{week.label}</Text>
              </View>

              {week.days.map((dayGroup) => {
                const dateObj = parseDateKey(dayGroup.date);
                const isDayToday = dayGroup.date === today;
                const rawWeekday = new Intl.DateTimeFormat(locale, { weekday: 'short' })
                  .format(dateObj)
                  .replace('.', '');
                const weekdayLabel = rawWeekday.toLowerCase();
                const dayNumber = dateObj.getDate();

                return (
                  <View key={dayGroup.date} style={styles.dayRow}>
                    {/* Left sticky-style date column */}
                    <View style={styles.dayColumn}>
                      <Text
                        style={[
                          styles.dayWeekday,
                          isDayToday && styles.dayWeekdayToday,
                        ]}
                        numberOfLines={1}
                      >
                        {weekdayLabel}
                      </Text>
                      <View style={[styles.dayNumberCircle, isDayToday && styles.dayNumberCircleToday]}>
                        <Text
                          style={[
                            styles.dayNumberText,
                            isDayToday && styles.dayNumberTextToday,
                          ]}
                        >
                          {dayNumber}
                        </Text>
                      </View>
                    </View>

                    {/* Right column: Google-style rounded event/task cards */}
                    <View style={styles.cardsColumn}>
                      {dayGroup.tasks.map((task) => (
                        <ScheduleTaskCard
                          key={task.id}
                          task={task}
                          en={en}
                          showAssignee={showAssignee}
                          onPress={onOpenTask}
                        />
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <CalendarDays size={28} color={Colors.brandSlate} style={{ marginBottom: 8 }} />
          <Text style={styles.emptyTitle}>
            {en ? 'No tasks scheduled this month' : 'No hay tareas programadas en este mes'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {en
              ? 'Adjust your filters or switch to another month.'
              : 'Ajusta los filtros o cambia a otro mes para ver más tareas.'}
          </Text>
          {!isCurrentMonth && (
            <Pressable onPress={onSelectToday} style={styles.emptyTodayBtn}>
              <Text style={styles.emptyTodayBtnText}>{en ? 'Go to today' : 'Ir a hoy'}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 12,
  },
  bannerWrapper: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  bannerGradient: {
    paddingHorizontal: 16,
    paddingVertical: 18,
    minHeight: 84,
    justifyContent: 'center',
    position: 'relative',
  },
  bannerArt: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  bannerTitleGroup: {
    flex: 1,
    minWidth: 0,
  },
  bannerTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 21,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  bannerSubtitle: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.78)',
    marginTop: 2,
  },
  bannerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bannerTodayBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  bannerTodayText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  bannerNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineList: {
    gap: 14,
  },
  weekSection: {
    gap: 10,
  },
  weekHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  dayColumnSpacer: {
    width: 44,
  },
  weekHeaderLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#64748B',
    letterSpacing: 0.2,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  dayColumn: {
    width: 44,
    alignItems: 'center',
    paddingTop: 2,
  },
  dayWeekday: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    color: '#64748B',
    marginBottom: 2,
  },
  dayWeekdayToday: {
    color: Colors.primary,
    fontFamily: 'Outfit_700Bold',
  },
  dayNumberCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumberCircleToday: {
    backgroundColor: Colors.primary,
  },
  dayNumberText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 18,
    color: '#0F172A',
  },
  dayNumberTextToday: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_700Bold',
  },
  cardsColumn: {
    flex: 1,
    gap: 7,
    minWidth: 0,
  },
  taskCard: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  taskCardPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
  cardAccentBar: {
    width: 4,
  },
  cardContent: {
    flex: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 5,
    minWidth: 0,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  cardStatusIcon: {
    marginTop: 2,
    flexShrink: 0,
  },
  cardTitle: {
    flex: 1,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    lineHeight: 19,
  },
  cardTitleDone: {
    textDecorationLine: 'line-through',
    opacity: 0.75,
  },
  cardBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    flexShrink: 0,
    marginTop: 1,
  },
  cardBadgeText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.3,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingLeft: 22,
  },
  cardMetaLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
    minWidth: 0,
  },
  cardTimeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cardMetaText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  cardLocationWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  cardDevBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  cardDevBadgeText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    color: '#334155',
  },
  cardLocationText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    flexShrink: 1,
  },
  cardAssigneeText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    color: '#64748B',
    flexShrink: 1,
  },
  emptyCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  emptyTodayBtn: {
    marginTop: 12,
    backgroundColor: Colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  emptyTodayBtnText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 12.5,
    color: '#FFFFFF',
  },
});
