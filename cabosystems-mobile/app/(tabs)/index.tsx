import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  AppState,
  Platform,
  PanResponder,
  Animated,
  Easing,
  Dimensions,
  LayoutAnimation,
  UIManager,
} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import NetInfo from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import {
  ChevronRight,
  Calendar,
  CalendarDays,
  Clock,
  ClipboardList,
  RefreshCw,
  Plus,
  Folder,
  User,
  Building2,
  ListFilter,
  Flag,
  Search,
  X,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { afterTabPaint } from '@/lib/tabPreparation';
import { useTabStartup } from '@/lib/tabStartup';
import { HeaderCaboSystems, useHeaderHeight } from '@/components/HeaderCaboSystems';
import { TaskFilterSelect } from '@/components/TaskFilterSelect';
import { matchesTaskAssignee } from '@/lib/taskListFilters';
import {
  buildDevelopmentGroupedProjectOptions,
  formatCompactProjectLocation,
  getTaskProjectLocation,
} from '@/lib/projectLocation';
import { EqualSegmentedTabs, type EqualSegmentedTab } from '@/components/EqualSegmentedTabs';
import { useLanguage } from '@/lib/i18n';
import { Colors, Spacing, BorderRadius } from '@/constants/Theme';

import { useAuth } from '@/lib/auth';
import { useProjects } from '@/lib/projects';
import { supabase } from '@/lib/supabase';
import { getAccessibleTasks, getStaffProfiles, type TaskWithProject } from '@/lib/api';
import { listOfflineTasks, syncAssignedTasksOffline } from '@/lib/assignedTaskOfflineStore';
import {
  dateKey,
  parseDateKey,
  shiftDate,
  shiftMonth,
  weekDates,
} from '@/lib/agenda';
import { agendaSwipeDirection } from '@/lib/agendaGestures';
import { companyDays } from '@/lib/companyAgenda';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { AssigneeAvatar } from '@/components/AssigneeAvatar';
import { MonthScheduleView } from '@/components/agenda/MonthScheduleView';
import { ScheduleTaskCard } from '@/components/agenda/ScheduleTaskCard';

type TaskViewMode = 'all' | 'week' | 'month';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const STATUS_META: Record<
  string,
  {
    color: string;
    label: string;
  }
> = {
  pendiente: {
    color: Colors.brandSlate,
    label: 'To do',
  },
  en_proceso: {
    color: Colors.primary,
    label: 'Doing',
  },
  completada: {
    color: '#000000',
    label: 'Done',
  },
};

const PRIORITY_META = {
  alta: { es: 'Alta', en: 'High', backgroundColor: Colors.primary, borderColor: Colors.primary, color: Colors.textWhite },
  media: { es: 'Media', en: 'Medium', backgroundColor: Colors.brandSlate, borderColor: Colors.brandSlate, color: Colors.textWhite },
  baja: { es: 'Baja', en: 'Low', backgroundColor: Colors.textWhite, borderColor: Colors.text, color: Colors.text },
} as const;

const shortDateFormatters = new Map<string, Intl.DateTimeFormat>();

function formatShortCardDate(dateStr: string, en: boolean): string {
  const locale = en ? 'en-US' : 'es-MX';
  let formatter = shortDateFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
    shortDateFormatters.set(locale, formatter);
  }
  return formatter.format(parseDateKey(dateStr));
}

function formatHour(timeStr?: string | null): string {
  if (!timeStr) return '';
  const parts = timeStr.split(':');
  if (parts.length >= 2) {
    const h = parseInt(parts[0], 10);
    const m = parts[1];
    const ampm = h >= 12 ? 'PM' : 'AM';
    const displayH = h % 12 || 12;
    return `${displayH}:${m} ${ampm}`;
  }
  return timeStr;
}

const DayTaskRow = React.memo(function DayTaskRow({
  item,
  onPress,
  en,
  tr,
  isSwipingRef,
  showVillaTag = false,
}: {
  item: TaskWithProject;
  onPress: (id: string) => void;
  en: boolean;
  tr: (key: string, values?: Record<string, string>) => string;
  isSwipingRef?: React.MutableRefObject<boolean>;
  showVillaTag?: boolean;
}) {
  const meta = STATUS_META[item.estatus] ?? STATUS_META.pendiente;
  const priority = PRIORITY_META[item.prioridad || 'media'];
  const status = en
    ? meta.label
    : item.estatus === 'completada'
    ? tr('Completada')
    : item.estatus === 'en_proceso'
    ? tr('En proceso')
    : tr('Pendiente');
  const handlePress = useCallback(() => {
    if (isSwipingRef?.current) return;
    onPress(item.id);
  }, [item.id, onPress, isSwipingRef]);

  const isDoing = item.estatus === 'en_proceso';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.titulo}, ${en ? priority.en : priority.es}, ${status}`}
      onPress={handlePress}
      android_ripple={{ color: 'rgba(247, 140, 38, 0.12)' }}
      style={({ pressed }) => [
        styles.dayTaskRow,
        isDoing && styles.dayTaskRowDoing,
        Platform.OS !== 'android' && pressed && styles.taskRowPressed,
      ]}
    >
      <View style={styles.taskBody}>
        <Text style={styles.taskTitle} numberOfLines={2}>
          {item.titulo}
        </Text>
        {!!item.descripcion && (
          <Text style={styles.taskDescription} numberOfLines={2}>
            {item.descripcion}
          </Text>
        )}
        <View style={styles.taskMeta}>
          <View
            style={[
              styles.priorityBadge,
              {
                backgroundColor: priority.backgroundColor,
                borderColor: priority.borderColor,
              },
            ]}
          >
            <Text style={[styles.priorityText, { color: priority.color }]}>
              {en ? priority.en : priority.es}
            </Text>
          </View>
          <View style={styles.taskStatus}>
            <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
            <Text style={styles.statusText}>{status}</Text>
          </View>
          {item.hora_programada ? (
            <View style={styles.taskTime}>
              <Clock size={11} color={Colors.primary} style={{ marginRight: 3 }} />
              <Text style={styles.taskTimeText}>{formatHour(item.hora_programada)}</Text>
            </View>
          ) : null}
          {!item.fecha_programada ? (
            <View style={styles.noDateBadge}>
              <Text style={styles.noDateBadgeText}>{en ? 'Unscheduled' : tr('Sin fecha')}</Text>
            </View>
          ) : null}
          {showVillaTag && !!(item.proyectos?.villa || item.proyectos?.unidad) && (
            <Text style={styles.taskVillaTag} numberOfLines={1}>
              {item.proyectos.villa || item.proyectos.unidad}
            </Text>
          )}
        </View>
      </View>
      <ChevronRight size={18} color={Colors.brandSlate} />
    </Pressable>
  );
});

const WeekTaskCard = React.memo(function WeekTaskCard({
  item,
  onPress,
  en,
  isSwipingRef,
  showScheduleDate = false,
  todayKey,
  showAssignee = false,
}: {
  item: TaskWithProject;
  onPress: (id: string) => void;
  en: boolean;
  isSwipingRef?: React.MutableRefObject<boolean>;
  showScheduleDate?: boolean;
  todayKey?: string;
  showAssignee?: boolean;
}) {
  const { t: tr } = useInterfaceTranslation();
  const priority = PRIORITY_META[item.prioridad || 'media'];
  const isDoing = item.estatus === 'en_proceso';
  const handlePress = useCallback(() => {
    if (isSwipingRef?.current) return;
    onPress(item.id);
  }, [item.id, onPress, isSwipingRef]);

  const {
    villa: villaName,
    development: developmentName,
    developmentInitials,
  } = getTaskProjectLocation(item.proyectos);
  const hasProjectLocation = Boolean(villaName || developmentName);
  const timeLabel = item.hora_programada
    ? formatHour(item.hora_programada)
    : en
    ? 'All day'
    : tr('Todo el día');

  const isDone = item.estatus === 'completada';
  const isTaskOverdue = Boolean(
    showScheduleDate && !isDone && item.fecha_programada && todayKey && item.fecha_programada < todayKey
  );
  const dateLabel = showScheduleDate
    ? item.fecha_programada
      ? formatShortCardDate(item.fecha_programada, en)
      : en
      ? 'Unscheduled'
      : tr('Sin fecha')
    : '';
  const dotColor = isDone
    ? '#10B981'
    : item.prioridad === 'alta'
    ? '#EF4444'
    : item.prioridad === 'baja'
    ? '#94A3B8'
    : '#3B82F6';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.titulo, timeLabel, dateLabel, en ? priority.en : priority.es, developmentName, villaName].filter(Boolean).join(', ')}
      onPress={handlePress}
      android_ripple={{ color: 'rgba(52, 62, 72, 0.08)' }}
      style={({ pressed }) => [
        styles.weekOrangeCard,
        isDone && styles.weekCardDone,
        Platform.OS !== 'android' && pressed && styles.weekOrangeCardPressed,
      ]}
    >
      <View style={styles.weekCardBody}>
        <View style={styles.weekCardHeaderRow}>
          <View style={styles.weekCardTimeBox}>
            <View style={[styles.weekCardStatusDot, { backgroundColor: dotColor }]} />
            <Text style={styles.weekCardTimeText} numberOfLines={1}>
              {dateLabel ? (
                <>
                  <Text style={isTaskOverdue ? styles.weekCardDateOverdueText : undefined}>{dateLabel}</Text>
                  {' · '}
                  {timeLabel}
                </>
              ) : (
                timeLabel
              )}
            </Text>
          </View>

          <View
            style={[
              styles.weekCardPriorityBadge,
              item.prioridad === 'alta'
                ? styles.weekCardPriorityHigh
                : item.prioridad === 'baja'
                ? styles.weekCardPriorityLow
                : styles.weekCardPriorityMedium,
            ]}
          >
            <Text
              style={[
                styles.weekCardDoingText,
                item.prioridad === 'alta'
                  ? { color: '#B91C1C' }
                  : item.prioridad === 'baja'
                  ? { color: '#64748B' }
                  : { color: '#343E48' },
              ]}
            >
              {en ? priority.en : priority.es}
            </Text>
          </View>
        </View>

        <Text
          style={[styles.weekCardTitle, isDone && styles.weekCardTitleDone]}
          numberOfLines={2}
        >
          {item.titulo}
        </Text>

        <View style={styles.weekCardFooterRow}>
          <View style={styles.weekCardFooterLeft}>
            {hasProjectLocation && (
              <View style={styles.weekCardVillaWrap}>
                {villaName ? (
                  <>
                    {!!developmentInitials && (
                      <View style={styles.weekCardDevBadge}>
                        <Text style={styles.weekCardDevBadgeText}>{developmentInitials}</Text>
                      </View>
                    )}
                    <Text style={styles.weekCardVillaText} numberOfLines={1}>
                      {villaName}
                    </Text>
                  </>
                ) : (
                  <>
                    <Folder size={11.5} color="#64748B" />
                    <Text style={styles.weekCardVillaFallbackText} numberOfLines={1}>
                      {developmentName}
                    </Text>
                  </>
                )}
              </View>
            )}
            {isDoing && (
              <View style={styles.weekCardDoingBadge}>
                <Text style={styles.weekCardDoingStatusText}>
                  {en ? 'Doing' : tr('En proceso')}
                </Text>
              </View>
            )}
            {showAssignee && (item.profiles?.nombre || item.profiles?.avatar_url) && (
              <AssigneeAvatar
                name={item.profiles?.nombre}
                avatarUrl={item.profiles?.avatar_url}
                size={22}
              />
            )}
          </View>
          <ChevronRight size={15} color="#94A3B8" />
        </View>
      </View>
    </Pressable>
  );
});

const AllTaskRow = React.memo(function AllTaskRow({
  item,
  onPress,
  en,
  todayKey,
  showAssignee,
}: {
  item: TaskWithProject;
  onPress: (id: string) => void;
  en: boolean;
  todayKey: string;
  showAssignee: boolean;
}) {
  const { t: tr } = useInterfaceTranslation();
  const priority = PRIORITY_META[item.prioridad || 'media'];
  const isDoing = item.estatus === 'en_proceso';
  const isDone = item.estatus === 'completada';
  const handlePress = useCallback(() => {
    onPress(item.id);
  }, [item.id, onPress]);

  const {
    villa: villaName,
    development: developmentName,
    developmentInitials,
  } = getTaskProjectLocation(item.proyectos);
  const hasProjectLocation = Boolean(villaName || developmentName);
  const timeLabel = item.hora_programada
    ? formatHour(item.hora_programada)
    : en
    ? 'All day'
    : tr('Todo el día');
  const dateLabel = item.fecha_programada
    ? formatShortCardDate(item.fecha_programada, en)
    : en
    ? 'Unscheduled'
    : tr('Sin fecha');
  const isTaskOverdue = Boolean(
    !isDone && item.fecha_programada && item.fecha_programada < todayKey
  );
  const shortAssignee = showAssignee && item.profiles?.nombre
    ? item.profiles.nombre.trim().split(/\s+/)[0]
    : '';
  const dotColor = isDone
    ? '#10B981'
    : item.prioridad === 'alta'
    ? '#EF4444'
    : item.prioridad === 'baja'
    ? '#94A3B8'
    : '#3B82F6';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.titulo, developmentName, villaName, dateLabel, timeLabel, en ? priority.en : priority.es].filter(Boolean).join(', ')}
      onPress={handlePress}
      android_ripple={{ color: 'rgba(52, 62, 72, 0.08)' }}
      style={({ pressed }) => [
        styles.allRowCard,
        isDone && styles.weekCardDone,
        Platform.OS !== 'android' && pressed && styles.weekOrangeCardPressed,
      ]}
    >
      <View style={styles.allRowHeader}>
        <View style={styles.allRowTitleWrap}>
          <View style={[styles.weekCardStatusDot, { backgroundColor: dotColor }]} />
          <Text
            style={[styles.allRowTitle, isDone && styles.weekCardTitleDone]}
            numberOfLines={2}
          >
            {item.titulo}
          </Text>
        </View>
        <View
          style={[
            styles.weekCardPriorityBadge,
            item.prioridad === 'alta'
              ? styles.weekCardPriorityHigh
              : item.prioridad === 'baja'
              ? styles.weekCardPriorityLow
              : styles.weekCardPriorityMedium,
          ]}
        >
          <Text
            style={[
              styles.weekCardDoingText,
              item.prioridad === 'alta'
                ? { color: '#B91C1C' }
                : item.prioridad === 'baja'
                ? { color: '#64748B' }
                : { color: '#343E48' },
            ]}
          >
            {en ? priority.en : priority.es}
          </Text>
        </View>
      </View>

      <View style={styles.allRowMetaRow}>
        <View style={styles.allRowMetaLeft}>
          {hasProjectLocation && (
            <View style={styles.weekCardVillaWrap}>
              {villaName ? (
                <>
                  {!!developmentInitials && (
                    <View style={styles.weekCardDevBadge}>
                      <Text style={styles.weekCardDevBadgeText}>{developmentInitials}</Text>
                    </View>
                  )}
                  <Text style={styles.weekCardVillaText} numberOfLines={1}>
                    {villaName}
                  </Text>
                </>
              ) : (
                <>
                  <Folder size={11} color="#64748B" />
                  <Text style={styles.weekCardVillaFallbackText} numberOfLines={1}>
                    {developmentName}
                  </Text>
                </>
              )}
            </View>
          )}
          <Text style={styles.allRowScheduleText} numberOfLines={1}>
            <Text style={isTaskOverdue ? styles.weekCardDateOverdueText : undefined}>
              {dateLabel}
            </Text>
            {` · ${timeLabel}`}
          </Text>
          {isDoing && (
            <View style={styles.weekCardDoingBadge}>
              <Text style={styles.weekCardDoingStatusText}>
                {en ? 'Doing' : tr('En proceso')}
              </Text>
            </View>
          )}
          {showAssignee && (item.profiles?.nombre || item.profiles?.avatar_url) && (
            <AssigneeAvatar
              name={item.profiles?.nombre}
              avatarUrl={item.profiles?.avatar_url}
              size={26}
            />
          )}
        </View>
        <ChevronRight size={15} color="#94A3B8" />
      </View>
    </Pressable>
  );
});

const ScheduledTaskCard = React.memo(function ScheduledTaskCard({
  item,
  onPress,
  en,
  showDate = false,
  isSwipingRef,
}: {
  item: TaskWithProject;
  onPress: (id: string) => void;
  en: boolean;
  showDate?: boolean;
  isSwipingRef?: React.MutableRefObject<boolean>;
}) {
  const { t: tr } = useInterfaceTranslation();
  const meta = STATUS_META[item.estatus] ?? STATUS_META.pendiente;
  const priority = PRIORITY_META[item.prioridad || 'media'];
  const status = en
    ? meta.label
    : item.estatus === 'completada'
    ? tr('Completada')
    : item.estatus === 'en_proceso'
    ? tr('En proceso')
    : tr('Pendiente');
  const handlePress = useCallback(() => {
    if (isSwipingRef?.current) return;
    onPress(item.id);
  }, [item.id, onPress, isSwipingRef]);

  const villaLabel = formatCompactProjectLocation(item.proyectos);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.titulo}, ${en ? priority.en : priority.es}, ${status}`}
      onPress={handlePress}
      android_ripple={{ color: 'rgba(247, 140, 38, 0.12)' }}
      style={({ pressed }) => [styles.taskCard, Platform.OS !== 'android' && pressed && styles.taskRowPressed]}
    >
      <View style={styles.taskBody}>
        {/* Top meta: Time & Project */}
        <View style={styles.cardTopMeta}>
          {item.hora_programada ? (
            <View style={styles.timeBadge}>
              <Clock size={12} color={Colors.primary} style={{ marginRight: 4 }} />
              <Text style={styles.timeBadgeText}>{formatHour(item.hora_programada)}</Text>
            </View>
          ) : null}
          {!item.fecha_programada ? (
            <View style={styles.noDateBadge}>
              <Calendar size={11} color="#64748B" style={{ marginRight: 3 }} />
              <Text style={styles.noDateBadgeText}>{en ? 'Unscheduled' : tr('Sin fecha')}</Text>
            </View>
          ) : showDate && item.fecha_programada ? (
            <View style={styles.dateBadge}>
              <Calendar size={12} color={Colors.brandSlate} style={{ marginRight: 4 }} />
              <Text style={styles.dateBadgeText}>{item.fecha_programada}</Text>
            </View>
          ) : null}

          {!!villaLabel && (
            <View style={styles.villaBadge}>
              <Folder size={11} color="#64748B" style={{ marginRight: 3 }} />
              <Text style={styles.villaBadgeText} numberOfLines={1}>
                {villaLabel}
              </Text>
            </View>
          )}
        </View>

        {/* Title & description */}
        <Text style={styles.taskCardTitle} numberOfLines={2}>
          {item.titulo}
        </Text>
        {!!item.descripcion && (
          <Text style={styles.taskDescription} numberOfLines={2}>
            {item.descripcion}
          </Text>
        )}

        {/* Bottom meta: Priority, Status, Assignee */}
        <View style={styles.taskMeta}>
          <View
            style={[
              styles.priorityBadge,
              { backgroundColor: priority.backgroundColor, borderColor: priority.borderColor },
            ]}
          >
            <Text style={[styles.priorityText, { color: priority.color }]}>
              {en ? priority.en : priority.es}
            </Text>
          </View>

          <View style={styles.taskStatus}>
            <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
            <Text style={styles.statusText}>{status}</Text>
          </View>

          {(item.profiles?.nombre || item.profiles?.avatar_url) && (
            <AssigneeAvatar
              name={item.profiles?.nombre}
              avatarUrl={item.profiles?.avatar_url}
              size={26}
            />
          )}
        </View>
      </View>
      <ChevronRight size={18} color={Colors.brandSlate} />
    </Pressable>
  );
});

const keyExtractor = (item: TaskWithProject) => item.id;
const EMPTY_TASKS: TaskWithProject[] = [];
let taskDataCache: { owner: string; items: TaskWithProject[] } = { owner: '', items: [] };
let taskDataFetchedAt = 0;

const tasksCachePath = (owner: string) => {
  const root = FileSystem.documentDirectory || FileSystem.cacheDirectory;
  return root ? `${root}tasks-cache-${encodeURIComponent(owner)}.json` : null;
};

export async function readTasksDiskCache(owner: string) {
  if (!owner) return null;
  try {
    const path = tasksCachePath(owner);
    const raw =
      Platform.OS === 'web'
        ? localStorage.getItem(`tasks-cache:${owner}`)
        : path
        ? await FileSystem.readAsStringAsync(path)
        : null;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.owner === owner && Array.isArray(parsed.items)) {
      return parsed as { owner: string; items: TaskWithProject[] };
    }
    return null;
  } catch {
    return null;
  }
}

export async function writeTasksDiskCache(data: { owner: string; items: TaskWithProject[] }) {
  if (!data?.owner) return;
  try {
    const raw = JSON.stringify(data);
    if (Platform.OS === 'web') {
      localStorage.setItem(`tasks-cache:${data.owner}`, raw);
    } else {
      const path = tasksCachePath(data.owner);
      if (path) await FileSystem.writeAsStringAsync(path, raw);
    }
  } catch {}
}

export async function preloadMainTasks(userId: string): Promise<TaskWithProject[]> {
  if (!userId) return [];
  if (taskDataCache.owner !== userId) {
    const saved = await readTasksDiskCache(userId);
    if (saved && taskDataCache.owner !== userId) {
      taskDataCache = saved;
      taskDataFetchedAt = 0;
    }
  }
  if (taskDataCache.owner === userId && taskDataCache.items.length) {
    return taskDataCache.items;
  }
  try {
    const tasks = await getAccessibleTasks(userId);
    const nextData = { owner: userId, items: tasks };
    taskDataCache = nextData;
    taskDataFetchedAt = Date.now();
    void writeTasksDiskCache(nextData);
    void syncAssignedTasksOffline(userId, tasks);
    return tasks;
  } catch (e) {
    console.warn('Preload main tasks error:', e);
    return listOfflineTasks();
  }
}

export default function DashboardScreen() {
  const { t: tr } = useInterfaceTranslation();
  const { markMainReady } = useTabStartup();
  const { language } = useLanguage();
  const en = language === 'en';
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { profile } = useAuth();
  const isAdmin =
    profile?.rol === 'admin' ||
    profile?.rol === 'supervisor_instalacion' ||
    profile?.rol === 'aux_operaciones';

  const { projects, refreshProjects } = useProjects();
  const requestVersion = useRef(0);
  const lastLoadTimeRef = useRef(taskDataCache.owner === profile?.id ? taskDataFetchedAt : 0);

  // Tasks raw data
  const [taskData, setTaskData] = useState<{ owner: string; items: TaskWithProject[] }>(() =>
    taskDataCache.owner === profile?.id ? taskDataCache : { owner: '', items: [] }
  );
  const allAccessibleTasks = taskData.owner === profile?.id ? taskData.items : EMPTY_TASKS;

  const [loading, setLoading] = useState(
    () => taskDataCache.owner !== profile?.id && taskDataCache.items.length === 0
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // View state: 'all' (General / principal), 'week', 'month'
  const [view, setView] = useState<TaskViewMode>('all');
  const today = useMemo(() => dateKey(new Date()), []);
  const initialAnchor = useMemo(() => {
    const d = parseDateKey(today);
    if (d.getDay() === 0) {
      // Sunday is not a working day -> move to Monday
      return shiftDate(today, 1);
    }
    return today;
  }, [today]);
  const [anchor, setAnchorState] = useState<string>(initialAnchor);

  // Ensure anchor never lands on Sunday (non-working day)
  const setAnchor = useCallback((dateOrUpdater: string | ((prev: string) => string)) => {
    setAnchorState((prev) => {
      const nextVal = typeof dateOrUpdater === 'function' ? dateOrUpdater(prev) : dateOrUpdater;
      const d = parseDateKey(nextVal);
      if (d.getDay() === 0) {
        return shiftDate(nextVal, 1);
      }
      return nextVal;
    });
  }, []);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'en_proceso' | 'pendiente' | 'completada'>('all');
  const [assignee, setAssignee] = useState<string>(isAdmin ? 'all' : (profile?.id ?? 'all'));
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'alta' | 'media' | 'baja'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [staffProfiles, setStaffProfiles] = useState<Array<{ id: string; nombre: string; rol: string }>>([]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void getStaffProfiles()
      .then((list) => {
        if (active) setStaffProfiles(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin]);

  // Create Task Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);

  useEffect(() => {
    if (profile?.id && taskData.owner === profile.id) markMainReady();
  }, [profile?.id, taskData.owner, markMainReady]);

  useEffect(() => {
    if (!profile?.id) return;
    if (taskDataCache.owner !== profile.id) {
      void readTasksDiskCache(profile.id).then((saved) => {
        if (saved && taskDataCache.owner !== profile.id) {
          taskDataCache = saved;
          setTaskData(saved);
          setLoading(false);
          markMainReady();
        }
      });
    }
  }, [profile?.id, markMainReady]);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!profile?.id) return;
      const version = ++requestVersion.current;
      if (isRefresh) {
        setRefreshing(true);
      } else if (taskData.owner !== profile.id && taskData.items.length === 0) {
        setLoading(true);
      }
      setError(null);
      const net = await NetInfo.fetch().catch(() => null);
      if (net?.isConnected === false || net?.isInternetReachable === false) {
        const offlineTasks = await listOfflineTasks();
        if (version === requestVersion.current) {
          if (offlineTasks.length > 0) {
            taskDataCache = { owner: profile.id, items: offlineTasks };
            setTaskData(taskDataCache);
            setError(null);
          } else if (taskData.items.length === 0) {
            setError(tr('No se pudieron cargar las tareas'));
          }
          setLoading(false);
          setRefreshing(false);
          markMainReady();
        }
        return;
      }
      try {
        const [, tsks] = await Promise.all([
          refreshProjects(),
          getAccessibleTasks(profile.id),
        ]);
        if (version === requestVersion.current) {
          taskDataCache = { owner: profile.id, items: tsks };
          taskDataFetchedAt = Date.now();
          void writeTasksDiskCache(taskDataCache);
          void syncAssignedTasksOffline(profile.id, tsks);
          setTaskData(taskDataCache);
          lastLoadTimeRef.current = taskDataFetchedAt;
        }
      } catch (e) {
        const offlineTasks = await listOfflineTasks();
        if (offlineTasks.length > 0 && version === requestVersion.current) {
          taskDataCache = { owner: profile.id, items: offlineTasks };
          setTaskData(taskDataCache);
          setError(null);
        } else {
          console.error('Task load error:', e);
          if (version === requestVersion.current) setError(tr('No se pudieron cargar las tareas'));
        }
      } finally {
        markMainReady();
        if (version === requestVersion.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [profile?.id, refreshProjects, taskData.owner, taskData.items.length, markMainReady, tr]
  );

  const loadRef = useRef(load);
  loadRef.current = load;

  useFocusEffect(
    useCallback(() => {
      let cancel = () => {};
      const now = Date.now();
      const isStale = taskData.owner !== profile?.id || now - lastLoadTimeRef.current > 25000;
      if (isStale) {
        cancel = afterTabPaint(() => {
          void load();
        });
      }
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          cancel();
          cancel = afterTabPaint(() => {
            void load(true);
          });
        }
      });
      return () => {
        cancel();
        requestVersion.current++;
        listener.remove();
      };
    }, [load, taskData.owner, taskData.items.length, profile?.id])
  );

  useEffect(() => {
    if (!profile?.id) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channelName = `tareas-unified-${profile.id}-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tareas' },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => void loadRef.current(true), 1_200);
        }
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  // Options for Admin assignee dropdown (active staff + assignees present in tasks)
  const assigneeOptions = useMemo(() => {
    const people = new Map<string, string>();
    const isSuperAdmin = profile?.rol === 'admin';
    for (const member of staffProfiles) {
      if (member.id && member.id !== profile?.id && member.nombre && member.rol !== 'admin') {
        people.set(member.id, member.nombre);
      }
    }
    for (const task of allAccessibleTasks) {
      if (task.asignado_a && task.asignado_a !== profile?.id && !people.has(task.asignado_a)) {
        people.set(
          task.asignado_a,
          task.profiles?.nombre || (en ? 'Unavailable name' : tr('Nombre no disponible'))
        );
      }
    }
    const options = [
      { value: 'all', label: en ? 'All tasks' : tr('Todas las tareas') },
    ];
    if (profile?.id && !isSuperAdmin && allAccessibleTasks.some((t) => t.asignado_a === profile.id)) {
      options.push({ value: profile.id, label: en ? 'My tasks' : tr('Mis tareas') });
    }
    options.push({ value: 'unassigned', label: en ? 'Unassigned' : tr('Sin asignar') });
    options.push(
      ...[...people].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({
        value,
        label,
      }))
    );
    return options;
  }, [allAccessibleTasks, staffProfiles, en, profile?.id, profile?.rol, tr]);

  const hasGeneralTasks = useMemo(
    () => allAccessibleTasks.some((task) => !task.proyecto_id),
    [allAccessibleTasks]
  );

  const projectFilterOptions = useMemo(() => {
    return buildDevelopmentGroupedProjectOptions(
      projects,
      {
        allVillas: en ? 'All villas' : tr('Todas las villas'),
        generalOnly: tr('Sin villa (General)'),
        allInDevelopment: en ? 'All' : tr('Todas'),
      },
      hasGeneralTasks
    );
  }, [projects, hasGeneralTasks, en, tr]);

  const priorityOptions = useMemo(
    () => [
      { value: 'all', label: en ? 'All' : tr('Todas'), selectedLabel: en ? 'Priority' : 'Prioridad' },
      { value: 'alta', label: en ? 'High' : 'Alta' },
      { value: 'media', label: en ? 'Medium' : 'Media' },
      { value: 'baja', label: en ? 'Low' : 'Baja' },
    ],
    [en, tr]
  );

  // Scope tasks according to user role, assignee, project, status, and priority
  const scopedTasks = useMemo(() => {
    return allAccessibleTasks.filter((task) => {
      // Role scope: if collaborator (not admin), strictly their assigned tasks
      if (!isAdmin) {
        if (task.asignado_a !== profile?.id) return false;
      } else {
        if (!matchesTaskAssignee(task, assignee)) return false;
      }

      // Project / development filter
      if (selectedProjectId === 'general') {
        if (task.proyecto_id) return false;
      } else if (selectedProjectId.startsWith('dev:')) {
        const targetDev = selectedProjectId.slice(4);
        const taskDev = (task.proyectos?.desarrollo || '').trim() || 'General';
        if (!task.proyecto_id || taskDev !== targetDev) return false;
      } else if (selectedProjectId !== 'all' && task.proyecto_id !== selectedProjectId) {
        return false;
      }

      // Status filter
      if (statusFilter !== 'all' && task.estatus !== statusFilter) return false;

      // Priority filter
      if (priorityFilter !== 'all' && task.prioridad !== priorityFilter) return false;

      // Admin search filter
      if (isAdmin) {
        const q = searchQuery.trim().toLowerCase();
        if (q) {
          const haystack = [
            task.titulo,
            task.descripcion,
            task.proyectos?.desarrollo,
            task.proyectos?.villa,
            task.profiles?.nombre,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
      }

      return true;
    });
  }, [allAccessibleTasks, isAdmin, profile?.id, assignee, selectedProjectId, statusFilter, priorityFilter, searchQuery]);

  // Sorting: Urgency (alta > media > baja) then scheduled hour
  const sortTasks = useCallback((list: TaskWithProject[]) => {
    const priorityWeight: Record<string, number> = { alta: 1, media: 2, baja: 3 };
    return [...list].sort((a, b) => {
      const pA = priorityWeight[a.prioridad || 'media'] ?? 2;
      const pB = priorityWeight[b.prioridad || 'media'] ?? 2;
      if (pA !== pB) return pA - pB;
      const hA = a.hora_programada || '99:99';
      const hB = b.hora_programada || '99:99';
      return hA.localeCompare(hB);
    });
  }, []);

  // General view: all scoped tasks (scheduled across any date + unscheduled), active before completed, ordered by priority, date and time
  const generalTasks = useMemo(() => {
    const priorityWeight: Record<string, number> = { alta: 1, media: 2, baja: 3 };
    return [...scopedTasks].sort((a, b) => {
      if (statusFilter === 'all') {
        const doneA = a.estatus === 'completada' ? 1 : 0;
        const doneB = b.estatus === 'completada' ? 1 : 0;
        if (doneA !== doneB) return doneA - doneB;
      }
      const pA = priorityWeight[a.prioridad || 'media'] ?? 2;
      const pB = priorityWeight[b.prioridad || 'media'] ?? 2;
      if (pA !== pB) return pA - pB;
      const dA = a.fecha_programada || '9999-99-99';
      const dB = b.fecha_programada || '9999-99-99';
      const dateCmp = dA.localeCompare(dB);
      if (dateCmp !== 0) return dateCmp;
      const hA = a.hora_programada || '99:99';
      const hB = b.hora_programada || '99:99';
      return hA.localeCompare(hB);
    });
  }, [scopedTasks, statusFilter]);

  // Container width for carousel slides (add 24px = 12px left + 12px right padding so pages never touch while swiping)
  const [containerWidth, setContainerWidth] = useState(() => {
    const w = Dimensions.get('window').width;
    return Math.max(280, w - 24);
  });
  const slideWidth = containerWidth + 24;

  const dragX = useRef(new Animated.Value(0)).current;
  const dragOffsetRef = useRef(0);
  const [carouselStep, setCarouselStep] = useState(0);
  const carouselStepRef = useRef(0);
  const isAnimatingRef = useRef(false);

  // Reset carousel when switching views or container width changes
  useEffect(() => {
    carouselStepRef.current = 0;
    dragOffsetRef.current = 0;
    setCarouselStep(0);
    dragX.setValue(0);
    isAnimatingRef.current = false;
  }, [view, slideWidth, dragX]);

  // Working dates (6 days: Mon-Sat, Sunday is excluded)
  const prevAnchor = useMemo(() => shiftDate(anchor, -7), [anchor]);
  const nextAnchor = useMemo(() => shiftDate(anchor, 7), [anchor]);

  const prevMonthAnchor = useMemo(() => shiftMonth(anchor, -1), [anchor]);
  const nextMonthAnchor = useMemo(() => shiftMonth(anchor, 1), [anchor]);

  const prevWeekDates = useMemo(() => weekDates(prevAnchor).slice(0, 6), [prevAnchor]);
  const currentWeekDates = useMemo(() => weekDates(anchor).slice(0, 6), [anchor]);
  const nextWeekDates = useMemo(() => weekDates(nextAnchor).slice(0, 6), [nextAnchor]);

  // Tasks grouped for any week dates list
  const getWeekTasksGrouped = useCallback(
    (dates: string[]) => {
      const map = new Map<string, TaskWithProject[]>();
      for (const d of dates) map.set(d, []);
      for (const task of scopedTasks) {
        if (task.fecha_programada && map.has(task.fecha_programada)) {
          map.get(task.fecha_programada)!.push(task);
        }
      }
      const days: { date: string; tasks: TaskWithProject[] }[] = [];
      for (const d of dates) {
        const list = sortTasks(map.get(d) || []);
        if (list.length > 0) {
          days.push({ date: d, tasks: list });
        }
      }
      return days;
    },
    [scopedTasks, sortTasks]
  );

  // Tasks for a single day
  const getDayTasks = useCallback(
    (targetDate: string) => {
      const scheduled = sortTasks(scopedTasks.filter((t) => t.fecha_programada === targetDate));
      const unscheduled = sortTasks(scopedTasks.filter((t) => !t.fecha_programada));
      return [...scheduled, ...unscheduled];
    },
    [scopedTasks, sortTasks]
  );

  // Month days & counts
  const monthDays = useMemo(() => companyDays(anchor, 'month'), [anchor]);
  const monthTaskCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const task of scopedTasks) {
      if (task.fecha_programada) {
        map.set(task.fecha_programada, (map.get(task.fecha_programada) || 0) + 1);
      }
    }
    return map;
  }, [scopedTasks]);

  // Month view: tasks for the highlighted anchor day
  const monthSelectedDayTasks = useMemo(() => {
    return scopedTasks.filter((t) => t.fecha_programada === anchor);
  }, [scopedTasks, anchor]);

  // Stats for the filter pills
  const stats = useMemo(() => {
    let en_proceso = 0;
    let pendiente = 0;
    let completada = 0;
    for (const t of scopedTasks) {
      if (t.estatus === 'en_proceso') en_proceso++;
      else if (t.estatus === 'pendiente') pendiente++;
      else if (t.estatus === 'completada') completada++;
    }
    return { en_proceso, pendiente, completada };
  }, [scopedTasks]);

  const selectedDevelopmentName = useMemo(
    () => (selectedProjectId.startsWith('dev:') ? selectedProjectId.slice(4) : undefined),
    [selectedProjectId]
  );

  const selectedProject = useMemo(
    () =>
      selectedProjectId === 'all' || selectedProjectId === 'general' || selectedProjectId.startsWith('dev:')
        ? undefined
        : projects.find((p) => p.id === selectedProjectId),
    [projects, selectedProjectId]
  );

  const isSwipingRef = useRef(false);
  const swipeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleOpenTask = useCallback(
    (taskId: string) => {
      if (isSwipingRef.current) return;
      router.push(`/task/${taskId}` as any);
    },
    [router]
  );

  const handleSelectWeekDay = useCallback(
    (d: string) => {
      setAnchor(d);
    },
    [setAnchor]
  );

  const renderDayGroup = useCallback(
    (dateStr: string, list: TaskWithProject[]) => {
      const dateObj = parseDateKey(dateStr);
      const rawHeader = new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(dateObj);
      const headerStr = rawHeader.charAt(0).toUpperCase() + rawHeader.slice(1);
      const isSelectedDay = dateStr === anchor;
      const isDayToday = dateStr === today;

      return (
        <View
          key={dateStr}
          style={styles.weekDayGroup}
        >
          <View style={styles.weekDayGroupHeader}>
            <View style={styles.weekDayGroupHeaderLeft}>
              <Text style={styles.weekDayGroupTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {headerStr}
              </Text>
              {isDayToday && (
                <View style={styles.weekDayTodayBadge}>
                  <Text style={styles.weekDayTodayBadgeText}>{tr('Hoy')}</Text>
                </View>
              )}
            </View>
            <Text style={styles.weekDayGroupCount}>{list.length}</Text>
          </View>
          {list.map((task) => (
            <WeekTaskCard
              key={task.id}
              item={task}
              onPress={handleOpenTask}
              en={en}
              isSwipingRef={isSwipingRef}
              showAssignee={isAdmin && assignee === 'all'}
            />
          ))}
        </View>
      );
    },
    [anchor, today, en, tr, handleOpenTask]
  );

  // Render content of a week (strip + 2-column tasks)
  const renderWeekContent = useCallback(
    (dates: string[], isCurrent: boolean) => {
      const weekDaysWithTasks = getWeekTasksGrouped(dates);

      return (
        <View style={styles.viewContainer}>
          {/* Tira horizontal de los 6 días laborales (LUN a SÁB, sin domingo) */}
          <View style={styles.weekStripWrapper}>
            <View style={styles.weekStripRow}>
              {dates.map((d) => {
                const dateObj = parseDateKey(d);
                const dayName = new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', {
                  weekday: 'short',
                })
                  .format(dateObj)
                  .replace('.', '')
                  .slice(0, 3)
                  .toUpperCase();
                const dayNum = dateObj.getDate();
                const isSelected = isCurrent && d === anchor;
                const isDayToday = d === today;
                const count = scopedTasks.filter((t) => t.fecha_programada === d).length;

                return (
                  <Pressable
                    key={d}
                    onPress={() => isCurrent && handleSelectWeekDay(d)}
                    accessibilityRole="button"
                    accessibilityLabel={`${dayName} ${dayNum}`}
                    style={styles.weekDayColumn}
                  >
                    <Text
                      style={[
                        styles.weekDayHeaderLabel,
                        isSelected && styles.weekDayHeaderLabelSelected,
                        isDayToday && !isSelected && styles.weekDayHeaderLabelToday,
                      ]}
                    >
                      {dayName}
                    </Text>
                    <View
                      style={[
                        styles.weekDayCircle,
                        isSelected && styles.weekDayCircleSelected,
                        isDayToday && !isSelected && styles.weekDayCircleToday,
                      ]}
                    >
                      <Text
                        style={[
                          styles.weekDayNumber,
                          isSelected && styles.weekDayNumberSelected,
                          isDayToday && !isSelected && styles.weekDayNumberToday,
                        ]}
                      >
                        {dayNum}
                      </Text>
                    </View>
                    {/* Dot below the number */}
                    {isSelected ? (
                      <View style={styles.weekDayDotSelected} />
                    ) : count > 0 ? (
                      <View style={styles.weekDayDot} />
                    ) : (
                      <View style={styles.weekDayDotPlaceholder} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Tareas de la semana en 2 columnas (diseño de la imagen de referencia) */}
          <View style={styles.weekTasksContainer}>
            {weekDaysWithTasks.length > 0 ? (
              weekDaysWithTasks.length === 1 ? (
                renderDayGroup(weekDaysWithTasks[0].date, weekDaysWithTasks[0].tasks)
              ) : (
                <View style={styles.weekTwoColumnsRow}>
                  <View style={styles.weekColumn}>
                    {weekDaysWithTasks
                      .filter((_, idx) => idx % 2 === 0)
                      .map(({ date, tasks }) => renderDayGroup(date, tasks))}
                  </View>
                  <View style={styles.weekColumn}>
                    {weekDaysWithTasks
                      .filter((_, idx) => idx % 2 === 1)
                      .map(({ date, tasks }) => renderDayGroup(date, tasks))}
                  </View>
                </View>
              )
            ) : (
              <View style={styles.emptyCard}>
                <CalendarDays size={32} color={Colors.brandSlate} style={{ marginBottom: 10 }} />
                <Text style={styles.emptyCardTitle}>
                  {tr('Sin tareas en esta semana')}
                </Text>
              </View>
            )}
          </View>
        </View>
      );
    },
    [
      anchor,
      today,
      en,
      tr,
      scopedTasks,
      handleSelectWeekDay,
      getWeekTasksGrouped,
      renderDayGroup,
    ]
  );

  // Render General tasks view (all pending/active/filtered tasks regardless of day)
  const renderAllContent = useCallback(() => {
    return (
      <View style={[styles.viewContainer, styles.dayViewContainer]}>
        <View style={styles.projectHeading}>
          <Text accessibilityRole="header" style={styles.projectTitle} numberOfLines={1}>
            {selectedProject ? (
              <>
                {!!selectedProject.desarrollo && (
                  <Text style={styles.projectDevelopment}>{selectedProject.desarrollo + ' · '}</Text>
                )}
                <Text style={styles.projectTitleBold}>
                  {selectedProject.villa || selectedProject.unidad || (en ? 'No villa' : tr('Sin villa'))}
                </Text>
              </>
            ) : selectedDevelopmentName ? (
              <Text style={styles.projectTitleBold}>{selectedDevelopmentName}</Text>
            ) : selectedProjectId === 'general' ? (
              <Text style={styles.projectTitleBold}>{tr('Sin villa (General)')}</Text>
            ) : (
              <Text style={styles.projectTitleBold}>{en ? 'Tasks' : tr('Tareas')}</Text>
            )}
          </Text>
          <Text style={styles.projectCount}>
            {generalTasks.length} {en ? (generalTasks.length === 1 ? 'task' : 'tasks') : (generalTasks.length === 1 ? 'tarea' : 'tareas')}
          </Text>
        </View>

        {generalTasks.length > 0 ? (
          <View style={styles.generalTasksStack}>
            {generalTasks.map((task) => (
              <ScheduleTaskCard
                key={task.id}
                task={task}
                onPress={handleOpenTask}
                en={en}
                showScheduleDate
                todayKey={today}
                showAssignee={isAdmin && assignee === 'all'}
              />
            ))}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <ClipboardList size={28} color={Colors.brandSlate} style={{ marginBottom: 8 }} />
            <Text style={styles.emptyCardTitle}>{tr('No hay tareas con estos filtros')}</Text>
            <Text style={styles.emptyCardSubtitle}>
              {tr('Ajusta los filtros de estado, responsable o villa para ver más tareas.')}
            </Text>
          </View>
        )}
      </View>
    );
  }, [generalTasks, selectedProject, selectedDevelopmentName, selectedProjectId, today, isAdmin, assignee, en, tr, handleOpenTask]);

  // Period navigation
  const navigatePeriod = useCallback(
    (delta: number) => {
      if (view === 'week') {
        setAnchor((prev) => shiftDate(prev, delta * 7));
      } else if (view === 'month') {
        setAnchor((prev) => shiftMonth(prev, delta));
      }
    },
    [view, setAnchor]
  );

  // Swipe gesture: live horizontal sliding with finger tracking and momentum snap (1 week per swipe in week mode)
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, gestureState) => {
          if ((view !== 'week' && view !== 'month') || isAnimatingRef.current) return false;
          const dx = Math.abs(gestureState.dx);
          const dy = Math.abs(gestureState.dy);
          return dx > 12 && dx > dy * 1.3;
        },
        onMoveShouldSetPanResponderCapture: (_, gestureState) => {
          if ((view !== 'week' && view !== 'month') || isAnimatingRef.current) return false;
          const dx = Math.abs(gestureState.dx);
          const dy = Math.abs(gestureState.dy);
          return dx > 12 && dx > dy * 1.3;
        },
        onPanResponderGrant: () => {
          isSwipingRef.current = true;
          if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
          dragX.stopAnimation();
        },
        onPanResponderMove: (_, gestureState) => {
          if (isAnimatingRef.current) return;
          const clampedDx = Math.max(-slideWidth, Math.min(slideWidth, gestureState.dx));
          dragX.setValue(dragOffsetRef.current + clampedDx);
        },
        onPanResponderRelease: (_, gestureState) => {
          if (isAnimatingRef.current) return;
          const dx = gestureState.dx;
          const vx = gestureState.vx || 0;
          const threshold = Math.min(slideWidth * 0.22, 65);

          if (dx < -threshold || vx < -0.35) {
            // Swipe left -> advance to next period (next day/week)
            const nextStep = carouselStepRef.current + 1;
            const targetX = -nextStep * slideWidth;
            isAnimatingRef.current = true;
            Animated.timing(dragX, {
              toValue: targetX,
              duration: 200,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start(({ finished }) => {
              if (finished) {
                dragOffsetRef.current = targetX;
                carouselStepRef.current = nextStep;
                setCarouselStep(nextStep);
                navigatePeriod(1);
              } else {
                dragX.setValue(dragOffsetRef.current);
              }
              isAnimatingRef.current = false;
              if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
              swipeTimeoutRef.current = setTimeout(() => {
                isSwipingRef.current = false;
              }, 100);
            });
          } else if (dx > threshold || vx > 0.35) {
            // Swipe right -> retreat to previous period (prev day/week)
            const nextStep = carouselStepRef.current - 1;
            const targetX = -nextStep * slideWidth;
            isAnimatingRef.current = true;
            Animated.timing(dragX, {
              toValue: targetX,
              duration: 200,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start(({ finished }) => {
              if (finished) {
                dragOffsetRef.current = targetX;
                carouselStepRef.current = nextStep;
                setCarouselStep(nextStep);
                navigatePeriod(-1);
              } else {
                dragX.setValue(dragOffsetRef.current);
              }
              isAnimatingRef.current = false;
              if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
              swipeTimeoutRef.current = setTimeout(() => {
                isSwipingRef.current = false;
              }, 100);
            });
          } else {
            // Cancel / snap back to center
            Animated.spring(dragX, {
              toValue: dragOffsetRef.current,
              friction: 7,
              tension: 40,
              useNativeDriver: true,
            }).start(() => {
              if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
              swipeTimeoutRef.current = setTimeout(() => {
                isSwipingRef.current = false;
              }, 100);
            });
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragX, {
            toValue: dragOffsetRef.current,
            friction: 7,
            tension: 40,
            useNativeDriver: true,
          }).start(() => {
            if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
            swipeTimeoutRef.current = setTimeout(() => {
              isSwipingRef.current = false;
            }, 100);
          });
        },
      }),
    [view, slideWidth, navigatePeriod, dragX]
  );

  // Heading label
  const periodLabel = useMemo(() => {
    const dateObj = parseDateKey(anchor);
    const locale = en ? 'en-US' : 'es-MX';
    if (view === 'week') {
      const start = parseDateKey(currentWeekDates[0]);
      const end = parseDateKey(currentWeekDates[currentWeekDates.length - 1]);
      const sStr = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(start);
      const eStr = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(end);
      return `${sStr} – ${eStr}`;
    }
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(dateObj);
  }, [view, anchor, currentWeekDates, en]);

  const viewFilterOptions = useMemo(
    () => [
      { value: 'all', label: en ? 'All' : tr('Todas') },
      { value: 'week', label: en ? 'Week' : tr('Semanal') },
      { value: 'month', label: en ? 'Month' : tr('Mensual') },
    ],
    [en, tr]
  );

  const statusFilterOptions = useMemo(
    () => [
      {
        value: 'all',
        label: en ? 'All' : tr('Todas'),
        selectedLabel: en ? 'Status' : 'Estado',
      },
      {
        value: 'pendiente',
        label: en ? 'To do' : tr('Pendientes'),
      },
      {
        value: 'en_proceso',
        label: en ? 'Doing' : tr('En proceso'),
      },
      {
        value: 'completada',
        label: en ? 'Done' : tr('Completadas'),
      },
    ],
    [en, tr]
  );

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <HeaderCaboSystems
        seamless
        showProjectSelector={false}
        rightAccessory={
          isAdmin ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('Nueva Tarea')}
              onPress={() => setCreateModalOpen(true)}
              style={({ pressed }) => [styles.headerAddBtn, pressed && { opacity: 0.7 }]}
            >
              <Plus size={20} strokeWidth={2.6} color="#FFFFFF" />
            </Pressable>
          ) : undefined
        }
      />

      <View style={styles.panWrapper} {...panResponder.panHandlers}>
        <ScrollView
          style={styles.mainScroll}
          contentContainerStyle={[
            styles.mainContent,
            { paddingTop: headerHeight + Spacing.sm, paddingBottom: insets.bottom + 110 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Combined Single-Row Filters: View (All/Week/Month) + Status + Priority */}
          <View style={styles.combinedFiltersRow}>
            <View style={{ flex: 1 }}>
              <TaskFilterSelect
                anchored
                label={tr('Modos de vista')}
                value={view}
                options={viewFilterOptions}
                onChange={(val) => setView(val as TaskViewMode)}
                icon={<CalendarDays size={14} color="#64748B" />}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TaskFilterSelect
                anchored
                label={en ? 'Status' : 'Estado'}
                value={statusFilter}
                options={statusFilterOptions}
                onChange={(val) => setStatusFilter(val as typeof statusFilter)}
                icon={<ListFilter size={14} color="#64748B" />}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TaskFilterSelect
                anchored
                label={en ? 'Priority' : 'Prioridad'}
                value={priorityFilter}
                options={priorityOptions}
                onChange={(val) => setPriorityFilter(val as typeof priorityFilter)}
                icon={<Flag size={14} color="#64748B" />}
              />
            </View>
          </View>

          {/* Admin Secondary Filter: Search */}
          {isAdmin && (
            <View style={styles.adminFiltersRow}>
              <View style={styles.adminSearchBox}>
                <Search size={14} color="#64748B" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder={en ? 'Search task, villa, assignee...' : 'Buscar tarea, villa, responsable...'}
                  placeholderTextColor="#94A3B8"
                  style={styles.adminSearchInput}
                  returnKeyType="search"
                  clearButtonMode="never"
                />
                {searchQuery.length > 0 && (
                  <Pressable
                    onPress={() => setSearchQuery('')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={en ? 'Clear search' : 'Limpiar búsqueda'}
                  >
                    <X size={14} color="#64748B" />
                  </Pressable>
                )}
              </View>
            </View>
          )}

          {/* Main content wrapper */}
          <View
            style={{ width: '100%' }}
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0 && Math.abs(w - containerWidth) > 1) {
                setContainerWidth(w);
              }
            }}
          >
            {/* VIEW 1: GENERAL (TODAS LAS TAREAS EN GENERAL, NO LIMITADAS AL DÍA) */}
            {view === 'all' && renderAllContent()}

            {/* VIEW 2: SEMANAL (WEEK - Tira continua animada por semana) */}
            {view === 'week' && (
              <View style={[styles.weekCarouselViewport, { width: slideWidth, marginHorizontal: -12 }]}>
                <Animated.View
                  style={[
                    styles.weekCarouselTrack,
                    {
                      width: slideWidth * 3,
                      marginLeft: (carouselStep - 1) * slideWidth,
                      transform: [{ translateX: dragX }],
                    },
                  ]}
                >
                  {/* Semana Anterior (a la izquierda) */}
                  <View style={[styles.weekCarouselPage, { width: slideWidth, paddingHorizontal: 12 }]}>
                    {renderWeekContent(prevWeekDates, false)}
                  </View>

                  {/* Semana Actual (en el centro) */}
                  <View style={[styles.weekCarouselPage, { width: slideWidth, paddingHorizontal: 12 }]}>
                    {renderWeekContent(currentWeekDates, true)}
                  </View>

                  {/* Semana Siguiente (a la derecha) */}
                  <View style={[styles.weekCarouselPage, { width: slideWidth, paddingHorizontal: 12 }]}>
                    {renderWeekContent(nextWeekDates, false)}
                  </View>
                </Animated.View>
              </View>
            )}

        {/* VIEW 3: MENSUAL (MONTH - Google Calendar Schedule View con swipe horizontal) */}
        {view === 'month' && (
          <View style={[styles.weekCarouselViewport, { width: slideWidth, marginHorizontal: -12 }]}>
            <Animated.View
              style={[
                styles.weekCarouselTrack,
                {
                  width: slideWidth * 3,
                  marginLeft: (carouselStep - 1) * slideWidth,
                  transform: [{ translateX: dragX }],
                },
              ]}
            >
              {/* Mes Anterior */}
              <View style={[styles.weekCarouselPage, { width: slideWidth, paddingHorizontal: 12 }]}>
                <MonthScheduleView
                  anchor={prevMonthAnchor}
                  today={today}
                  tasks={scopedTasks}
                  en={en}
                  showAssignee={isAdmin && assignee === 'all'}
                  sortTasks={sortTasks}
                  onNavigateMonth={navigatePeriod}
                  onSelectToday={() => setAnchor(today)}
                  onOpenTask={handleOpenTask}
                />
              </View>

              {/* Mes Actual */}
              <View style={[styles.weekCarouselPage, { width: slideWidth, paddingHorizontal: 12 }]}>
                <MonthScheduleView
                  anchor={anchor}
                  today={today}
                  tasks={scopedTasks}
                  en={en}
                  showAssignee={isAdmin && assignee === 'all'}
                  sortTasks={sortTasks}
                  onNavigateMonth={navigatePeriod}
                  onSelectToday={() => setAnchor(today)}
                  onOpenTask={handleOpenTask}
                />
              </View>

              {/* Mes Siguiente */}
              <View style={[styles.weekCarouselPage, { width: slideWidth, paddingHorizontal: 12 }]}>
                <MonthScheduleView
                  anchor={nextMonthAnchor}
                  today={today}
                  tasks={scopedTasks}
                  en={en}
                  showAssignee={isAdmin && assignee === 'all'}
                  sortTasks={sortTasks}
                  onNavigateMonth={navigatePeriod}
                  onSelectToday={() => setAnchor(today)}
                  onOpenTask={handleOpenTask}
                />
              </View>
            </Animated.View>
          </View>
        )}
      </View>
    </ScrollView>
      </View>

      {/* Admin Task Creation Modal */}
      {isAdmin && (
        <CreateTaskModal
          visible={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          onTaskCreated={() => void load(true)}
          projects={projects}
          initialDate={anchor}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  mainScroll: {
    flex: 1,
  },
  mainContent: {
    paddingHorizontal: 12,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  headerAddBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  tabsWrapper: {
    marginBottom: 8,
  },
  combinedFiltersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
    width: '100%',
  },
  dateInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 6,
    marginBottom: 8,
  },
  dateInfoLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateInfoText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    textTransform: 'capitalize',
  },
  todayPill: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  todayPillText: {
    color: Colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
    width: '100%',
  },
  filterPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
  },
  filterPillActive: {
    backgroundColor: Colors.primary,
  },
  filterPillText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
    textAlign: 'center',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  adminFiltersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  adminSearchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
  },
  adminSearchInput: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    paddingVertical: 0,
  },
  viewContainer: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    marginBottom: 4,
  },
  sectionHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
    textTransform: 'capitalize',
  },
  todayBadge: {
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FFEDD5',
  },
  todayBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  viewDayPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  viewDayPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.primary,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 8,
    width: '100%',
  },
  emptyCardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
    textAlign: 'center',
  },
  emptyCardSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 4,
  },

  // 3-Page Continuous Carousel Slider
  weekCarouselViewport: {
    width: '100%',
    overflow: 'hidden',
  },
  weekCarouselTrack: {
    position: 'relative',
    flexDirection: 'row',
  },
  weekCarouselPage: {
    // Dynamic width & positioning
  },

  // Week Strip (6 working days: LUN to SÁB, evenly distributed across full width)
  weekStripWrapper: {
    width: '100%',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 14,
  },
  weekStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  weekDayColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  weekDayHeaderLabel: {
    fontSize: 11.5,
    fontFamily: 'Outfit_600SemiBold',
    color: '#94A3B8',
    textTransform: 'uppercase',
    marginBottom: 6,
    letterSpacing: 0.2,
  },
  weekDayHeaderLabelSelected: {
    color: Colors.primary,
    fontFamily: 'Outfit_700Bold',
  },
  weekDayHeaderLabelToday: {
    color: Colors.primary,
  },
  weekDayCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  weekDayCircleSelected: {
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: Colors.primary,
  },
  weekDayCircleToday: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: '#FFF7ED',
  },
  weekDayNumber: {
    fontSize: 16,
    fontFamily: 'Outfit_600SemiBold',
    color: '#1E293B',
  },
  weekDayNumberSelected: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_700Bold',
  },
  weekDayNumberToday: {
    color: Colors.primary,
    fontFamily: 'Outfit_700Bold',
  },
  weekDayDotSelected: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: Colors.primary,
    marginTop: 4,
  },
  weekDayDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: Colors.primary,
    marginTop: 4,
  },
  weekDayDotPlaceholder: {
    width: 4.5,
    height: 4.5,
    marginTop: 4,
  },

  // Week Tasks Container & 2-column layout matching Image 2
  weekTasksContainer: {
    width: '100%',
  },
  weekTwoColumnsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    width: '100%',
  },
  weekColumn: {
    flex: 1,
    gap: 8,
  },
  weekDayGroup: {
    marginBottom: 10,
    width: '100%',
  },
  weekDayGroupHighlighted: {
    backgroundColor: '#FFFDF8',
    padding: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  weekDayGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginBottom: 6,
  },
  weekDayGroupHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  weekDayGroupTitle: {
    fontSize: 13,
    fontFamily: 'Outfit_700Bold',
    color: '#0F172A',
    textTransform: 'capitalize',
    flexShrink: 1,
  },
  weekDayTodayBadge: {
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#FED7AA',
    flexShrink: 0,
  },
  weekDayTodayBadgeText: {
    fontSize: 8.5,
    fontFamily: 'Outfit_700Bold',
    color: Colors.primary,
    textTransform: 'uppercase',
  },
  weekDayGroupCount: {
    fontSize: 13,
    fontFamily: 'Outfit_600SemiBold',
    color: '#64748B',
  },

  // Week/Month Modern Clean Card (Tonal Google/CaboSystems Slate Surface)
  weekOrangeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginBottom: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  weekCardDone: {
    backgroundColor: '#F8FAFC',
    opacity: 0.85,
  },
  weekOrangeCardPressed: {
    backgroundColor: '#F1F5F9',
    transform: [{ scale: 0.988 }],
  },
  weekCardBody: {
    width: '100%',
    gap: 6,
  },
  weekCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  weekCardStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  weekCardTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#0F172A',
    lineHeight: 19,
  },
  weekCardTitleDone: {
    color: '#64748B',
    textDecorationLine: 'line-through',
  },
  weekCardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 1,
  },
  weekCardFooterLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  weekCardVillaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  weekCardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  weekCardTimeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  weekCardTimeBoxScheduled: {
    backgroundColor: '#F1F5F9',
  },
  weekCardTimeText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    color: '#475569',
  },
  weekCardTimeTextScheduled: {
    color: '#334155',
  },
  weekCardDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  weekCardDateText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    color: '#64748B',
    flexShrink: 1,
  },
  weekCardDateOverdueText: {
    color: '#B45309',
    fontFamily: 'Outfit_600SemiBold',
  },
  allRowCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 7,
    gap: 5,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.035,
    shadowRadius: 3,
    elevation: 1,
  },
  allRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  allRowTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  allRowTitle: {
    flex: 1,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13.5,
    color: '#0F172A',
    lineHeight: 18,
  },
  allRowMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingLeft: 14,
  },
  allRowMetaLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    minWidth: 0,
  },
  allRowScheduleText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#475569',
    flexShrink: 1,
  },
  allRowAssigneeText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11,
    color: '#64748B',
    flexShrink: 1,
  },
  weekCardVillaText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#1E293B',
    flexShrink: 1,
  },
  weekCardVillaFallbackText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#64748B',
    flexShrink: 1,
  },
  weekCardDevBadge: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  weekCardDevBadgeText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    color: '#475569',
    letterSpacing: 0.3,
  },
  weekCardWoText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
    color: '#94A3B8',
  },
  weekCardDoingBadge: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  weekCardDoingStatusText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    color: '#1D4ED8',
    textTransform: 'uppercase',
  },
  weekCardPriorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  weekCardPriorityHigh: {
    backgroundColor: '#FEE2E2',
  },
  weekCardPriorityMedium: {
    backgroundColor: '#F1F5F9',
  },
  weekCardPriorityLow: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  weekCardPriorityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  weekCardDoingText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    color: '#343E48',
    textTransform: 'uppercase',
  },
  monthTasksStack: {
    gap: 2,
  },
  generalTasksStack: {
    gap: 8,
    paddingTop: 4,
  },
  monthCalendarCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  monthWeekdaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  monthWeekdayText: {
    width: 38,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    paddingTop: 6,
  },
  monthDayCell: {
    width: '14.28%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  monthDayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthDayToday: {
    backgroundColor: '#FFEDD5',
  },
  monthDaySelected: {
    backgroundColor: Colors.primary,
  },
  monthDayNumber: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  monthDayOutside: {
    color: '#CBD5E1',
  },
  monthDayNumberSelected: {
    color: '#FFFFFF',
  },
  monthDotsRow: {
    flexDirection: 'row',
    gap: 2,
    height: 6,
    alignItems: 'center',
    marginTop: 2,
  },
  monthDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.primary,
  },
  monthDotSelected: {
    backgroundColor: Colors.primary,
  },
  monthDotOutside: {
    backgroundColor: '#CBD5E1',
  },
  monthSelectedDaySection: {
    gap: 8,
  },

  panWrapper: {
    flex: 1,
  },

  dayViewContainer: {
    gap: 0,
  },

  projectHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 10,
    paddingBottom: 4,
  },
  projectTitle: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    color: '#000000',
  },
  projectTitleBold: {
    fontFamily: 'Outfit_600SemiBold',
    fontWeight: '600',
    color: '#000000',
  },
  projectDevelopment: {
    fontFamily: 'Outfit_400Regular',
    color: Colors.brandSlate,
  },
  projectCount: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.brandSlate,
  },

  // Day Task Row styling (compact & tight)
  dayTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
  },
  dayTaskRowDoing: {
    backgroundColor: '#FFF7ED',
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginVertical: 2,
    borderBottomWidth: 0,
  },
  taskRowPressed: {
    opacity: 0.55,
  },

  // Week/Month Task card styling
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 4,
  },
  taskCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 18,
  },

  taskBody: {
    flex: 1,
    gap: 2,
  },
  taskTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15.5,
    lineHeight: 20,
    color: '#000000',
  },
  taskDescription: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    lineHeight: 17,
    color: Colors.brandSlate,
  },
  taskMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 10,
    rowGap: 3,
    marginTop: 2,
  },
  woCodeText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    color: Colors.brandSlate,
  },
  priorityBadge: {
    minHeight: 19,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  priorityText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  taskStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusDot: {
    width: 5.5,
    height: 5.5,
    borderRadius: 2.75,
  },
  statusText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: Colors.brandSlate,
  },
  taskTime: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  taskTimeText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: Colors.primary,
  },
  taskVillaTag: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    color: Colors.brandSlate,
  },

  cardTopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FFEDD5',
  },
  timeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  dateBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#475569',
  },
  noDateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  noDateBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  villaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxWidth: 200,
  },
  villaBadgeText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  assigneeText: {
    fontSize: 11,
    color: '#475569',
    fontStyle: 'italic',
    flexShrink: 1,
  },
});
