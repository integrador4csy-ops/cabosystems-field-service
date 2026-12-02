import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import { getLocale } from '@/lib/localization';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert, AppState,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Play,
  CheckCircle2,
  RotateCcw,
  MapPin,
  Calendar,
  User,
  FileText,
  ListChecks,
  Check,
  Clock,
  Flag,
} from 'lucide-react-native';
import { Colors, Spacing } from '@/constants/Theme';
import { Button } from '@/components/ui';
import { AssigneeAvatar } from '@/components/AssigneeAvatar';
import { getTaskById, getTaskPermissions, getTaskProgressHistory, updateTaskStatus, GENERAL_TASK_PROJECT_SENTINEL, type TaskDetail } from '@/lib/api';
import { readOfflineTaskBundle, removeOfflineTask, saveOfflineTaskBundle } from '@/lib/assignedTaskOfflineStore';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { canUpdateTaskProgress } from '@/lib/taskAccess';
import type { Subtarea } from '@/types/database';
import { randomUUID } from 'expo-crypto';
import { recordTaskProgress } from '@/lib/api';
import { TaskProgressModal } from '@/components/TaskProgressModal';
import { TaskProgressHistory } from '@/components/TaskProgressHistory';

const STATUS_META: Record<
  string,
  {
    color: string;
    label: string;
    icon: React.ComponentType<{ size: number; color: string }>;
  }
> = {
  pendiente: {
    color: Colors.brandSlate,
    label: 'Pendiente',
    icon: Clock,
  },
  en_proceso: {
    color: Colors.primary,
    label: 'En Proceso',
    icon: Play,
  },
  completada: {
    color: '#000000',
    label: 'Completada',
    icon: CheckCircle2,
  },
};

const NEXT_STATUS: Record<
  string,
  {
    estatus: 'en_proceso' | 'completada';
    label: string;
    icon: React.ComponentType<{ size: number; color: string }>;
  }
> = {
  pendiente: { estatus: 'en_proceso', label: 'Iniciar Tarea', icon: Play },
  en_proceso: { estatus: 'completada', label: 'Marcar Completada', icon: CheckCircle2 },
  completada: { estatus: 'en_proceso', label: 'Reabrir Tarea', icon: RotateCcw },
};

function formatDate(iso: string | null | undefined, emptyLabel = '—') {
  if (!iso) return emptyLabel;
  try {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    const date = dateOnly
      ? new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12, 0, 0))
      : new Date(iso);
    if (Number.isNaN(date.getTime())) return emptyLabel;
    return new Intl.DateTimeFormat(getLocale(), {
      timeZone: 'America/Mazatlan',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return emptyLabel;
  }
}

export default function TaskDetailScreen() {
  const { t: tr } = useInterfaceTranslation();
  const { id, readOnly } = useLocalSearchParams<{ id: string; readOnly?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
    const [pendingProgress, setPendingProgress] = useState<{
    requestId: string;
    subtask: Subtarea;
  } | null>(null);
  const request = useRef(0);
  const savingLock = useRef(false);
  const canProgress = readOnly === '1' ? false : canUpdateTaskProgress(task, profile);

  const load = useCallback(async () => {
    if (!id) return;
    const sequence = ++request.current;
    let hasLocalTask = false;
    setTask(current => {
      if (current?.id !== id) {
        setLoading(true);
        return null;
      }
      hasLocalTask = true;
      return current;
    });

    const offline = await readOfflineTaskBundle(id);
    if (sequence !== request.current) return;
    if (offline?.task) {
      hasLocalTask = true;
      setTask(offline.task);
      setLoading(false);
    }

    const net = await NetInfo.fetch().catch(() => null);
    if (sequence !== request.current) return;
    if (net?.isConnected === false || net?.isInternetReachable === false) {
      setLoading(false);
      return;
    }

    try {
      const data = await getTaskById(id);
      const permissions = await getTaskPermissions(id);
      const fullTask = { ...data, permissions };
      if (sequence === request.current) setTask(fullTask);
      if (profile?.id) {
        if (fullTask.asignado_a === profile.id && fullTask.estatus !== 'completada') {
          void getTaskProgressHistory(id).then((progress) => saveOfflineTaskBundle(fullTask, progress)).catch(() => {});
        } else {
          void removeOfflineTask(id);
        }
      }
    } catch (e) {
      if (sequence === request.current) {
        if ((e as { code?: string })?.code === 'TASK_UNAVAILABLE') {
          void removeOfflineTask(id);
          setTask(null);
          Alert.alert(tr('No se encontró la tarea'), tr('La tarea fue eliminada o no tienes acceso para verla.'), [{ text: 'OK', onPress: () => router.back() }]);
          return;
        }
        if (hasLocalTask) return;
        console.error('Task load error:', e);
        Alert.alert(tr("Error"), tr("No se pudo cargar la tarea"));
      }
    } finally {
      if (sequence === request.current) setLoading(false);
    }
  }, [id, profile?.id, router, tr]);

  useFocusEffect(useCallback(() => {
    void load();
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => {
      request.current++;
      appSub.remove();
    };
  }, [load]));

  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`task-detail-${id}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tareas', filter: `id=eq.${id}` },
        () => { void load(); }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [id, load]);

  const handleStatusChange = async () => {
    if (!task || !canProgress || savingLock.current) return;
    const next = NEXT_STATUS[task.estatus];
    if (!next) return;
    savingLock.current = true;
    setSaving(true);
    try {
      await updateTaskStatus(task.id, next.estatus);
      setTask((current) =>
        current?.id === task.id ? { ...current, estatus: next.estatus } : current
      );
    } catch (e) {
      console.error('Status update error:', e);
      Alert.alert(tr('Error'), tr('No se pudo actualizar el estatus'));
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  };

  const handleToggleSubtarea = (sub: Subtarea) => {
    if (!task || !canProgress || savingLock.current) return;
    setPendingProgress({ requestId: randomUUID(), subtask: sub });
  };

  const confirmProgress = async (comment: string, photoUri: string | null) => {
    if (!task || !profile || !pendingProgress || savingLock.current) return;
    savingLock.current = true;
    setSaving(true);
    try {
      const subtask = pendingProgress.subtask;
      const nextCompleted = !subtask.completada;
      await recordTaskProgress({
        requestId: pendingProgress.requestId,
        taskId: task.id,
        projectId: task.proyecto_id || GENERAL_TASK_PROJECT_SENTINEL,
        actorId: profile.id,
        subtaskId: subtask.id,
        subtaskCompleted: nextCompleted,
        comment,
        photoUri,
      });
      setTask((current) => {
        if (!current || current.id !== task.id) return current;
        return {
          ...current,
          subtareas: (current.subtareas || []).map((s) =>
            s.id === subtask.id ? { ...s, completada: nextCompleted } : s
          ),
        };
      });
      setPendingProgress(null);
    } catch (e: any) {
      console.error('Progress record error:', e);
      throw e;
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!task) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>{tr("No se encontró la tarea")}</Text>
      </View>
    );
  }

  const meta = STATUS_META[task.estatus] ?? STATUS_META.pendiente;
  const next = NEXT_STATUS[task.estatus] ?? NEXT_STATUS.pendiente;
  const NextIcon = next.icon;
  const development = task.proyectos?.desarrollo ?? '—';
  const villa = task.proyectos?.villa ?? task.proyectos?.unidad ?? (task.es_general ? 'General' : '—');
  const completedSubsCount = task.subtareas.filter((s) => s.completada).length;
  const totalSubsCount = task.subtareas.length;
  const historyVersion = `${task.estatus}:${task.subtareas.map(subtask => `${subtask.id}:${subtask.completada}`).join(',')}`;
  const priorityLabel =
    task.prioridad === 'alta' ? tr('Alta') : task.prioridad === 'baja' ? tr('Baja') : tr('Media');
  const priorityColor =
    task.prioridad === 'alta' ? '#DC2626' : task.prioridad === 'baja' ? '#475569' : '#D97706';
  const priorityBg =
    task.prioridad === 'alta' ? '#FEF2F2' : task.prioridad === 'baja' ? '#F1F5F9' : '#FFFBEB';
  const formattedTime = task.hora_programada ? task.hora_programada.slice(0, 5) : null;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.content}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + Spacing.md }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroBlock}>
          <View style={styles.chipRow}>
            <View style={[styles.statusChip, { backgroundColor: task.estatus === 'en_proceso' ? '#FFF7ED' : task.estatus === 'completada' ? '#F0FDF4' : '#F1F5F9' }]}>
              <View style={[styles.chipDot, { backgroundColor: meta.color }]} />
              <Text style={[styles.chipText, { color: meta.color }]}>{tr(meta.label)}</Text>
            </View>
            <View style={[styles.statusChip, { backgroundColor: priorityBg }]}>
              <Flag size={11} color={priorityColor} />
              <Text style={[styles.chipText, { color: priorityColor }]}>{priorityLabel}</Text>
            </View>
          </View>

          <Text style={styles.title}>{task.titulo}</Text>

          <View style={styles.heroLocationRow}>
            <MapPin size={14} color={Colors.primary} />
            <Text style={styles.category}>{villa}{' · '}{development}</Text>
          </View>
        </View>

        <View style={styles.gcalCard}>
          <View style={styles.gcalRow}>
            <View style={styles.gcalIconBox}>
              <Calendar size={18} color='#64748B' />
            </View>
            <View style={styles.gcalRowContent}>
              <Text style={styles.gcalRowLabel}>{tr('Fecha')}</Text>
              <Text style={styles.gcalRowValue}>
                {formatDate(task.fecha_programada, tr('Sin fecha'))}
                {formattedTime ? ` · ${formattedTime}` : ` · ${tr('Todo el día')}`}
              </Text>
            </View>
          </View>

          <View style={styles.gcalDivider} />

          <View style={styles.gcalRow}>
            <View style={styles.gcalIconBox}>
              {task.profiles?.nombre || task.profiles?.avatar_url ? (
                <AssigneeAvatar
                  name={task.profiles?.nombre}
                  avatarUrl={task.profiles?.avatar_url}
                  size={26}
                />
              ) : (
                <User size={18} color='#64748B' />
              )}
            </View>
            <View style={styles.gcalRowContent}>
              <Text style={styles.gcalRowLabel}>{tr('Responsable')}</Text>
              <Text style={styles.gcalRowValue} numberOfLines={1}>
                {task.profiles?.nombre ?? '—'}
              </Text>
            </View>
          </View>

          <View style={styles.gcalDivider} />

          <View style={styles.gcalRow}>
            <View style={styles.gcalIconBox}>
              <FileText size={18} color='#64748B' />
            </View>
            <View style={styles.gcalRowContent}>
              <Text style={styles.gcalRowLabel}>{tr('Detalle y especificaciones')}</Text>
              <Text style={styles.scopeText}>
                {task.descripcion || tr('Sin especificaciones adicionales registradas.')}
              </Text>
            </View>
          </View>
        </View>

        {totalSubsCount > 0 && (
          <View style={styles.gcalCard}>
            <View style={styles.checklistHeader}>
              <View style={styles.sectionHeaderNoMargin}>
                <ListChecks size={18} color={Colors.primary} />
                <Text style={styles.sectionTitle}>{tr('Actividades')}</Text>
              </View>
              <View style={styles.progressPill}>
                <Text style={styles.progressCount}>{completedSubsCount}/{totalSubsCount}</Text>
              </View>
            </View>

            <View style={styles.checklistContainer}>
              {task.subtareas.map((sub, idx) => (
                <Pressable
                  key={sub.id}
                  style={({ pressed }) => [
                    styles.subtareaRow,
                    idx > 0 && styles.subtareaRowBorder,
                    pressed && { opacity: 0.75 },
                  ]}
                  onPress={() => handleToggleSubtarea(sub)}
                  disabled={!canProgress || saving}
                  accessibilityRole='checkbox'
                  accessibilityState={{ checked: sub.completada, disabled: !canProgress || saving }}
                >
                  <View style={[styles.gcalCheckbox, sub.completada && styles.gcalCheckboxChecked]}>
                    {sub.completada ? <Check size={13} color='#FFFFFF' strokeWidth={3} /> : null}
                  </View>
                  <Text
                    style={[
                      styles.subtareaText,
                      sub.completada && styles.subtareaTextCompleted,
                    ]}
                  >
                    {sub.titulo}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        <TaskProgressHistory taskId={task.id} version={historyVersion} />
      </ScrollView>

      {/* Footer de Acciones Ergonómico TailAdmin */}
      {canProgress ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
        <Button
          variant={task.estatus === 'completada' ? 'outline' : 'primary'}
          size="lg"
          loading={saving}
          startIcon={
            <NextIcon
              size={18}
              color={task.estatus === 'completada' ? Colors.text : '#FFFFFF'}
            />
          }
          onPress={handleStatusChange}
        >
          {tr(next.label)}
        </Button>
      </View> : <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}><Text style={styles.emptyText}>{tr("Solo consulta. El responsable o un administrador puede actualizar esta tarea.")}</Text></View>}
      {pendingProgress ? (
        <TaskProgressModal
          visible
          title={task.titulo}
          actionLabel={
            pendingProgress.subtask.completada
              ? tr('Reabrir subtarea: {value0}', { value0: pendingProgress.subtask.titulo })
              : tr('Completar subtarea: {value0}', { value0: pendingProgress.subtask.titulo })
          }
          onClose={() => {
            if (!saving) setPendingProgress(null);
          }}
          onConfirm={confirmProgress}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1, backgroundColor: '#FFFFFF',
  },
  center: {
    flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', gap: Spacing.md,
  },
  emptyText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 15,
    color: Colors.textSecondary,
  },
  headerWrapper: {
    backgroundColor: '#FFFFFF',
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    height: 56,
    gap: Spacing.sm,
  },
  backButton: {
    width: 44, height: 44, justifyContent: 'center', alignItems: 'center',
  },
  headerInfo: {
    flex: 1,
  },
  taskId: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    color: Colors.primary,
    letterSpacing: 0.8,
  },
  headerTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    color: Colors.text,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xl,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
    gap: 14,
  },
  heroBlock: {
    gap: 8,
    paddingVertical: 4,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  chipDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  chipText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  heroLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  category: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13.5,
    color: Colors.brandSlate,
  },
  title: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 22,
    lineHeight: 29,
    color: '#0F172A',
  },
  gcalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
  },
  gcalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 4,
  },
  gcalIconBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  gcalRowContent: {
    flex: 1,
    gap: 2,
  },
  gcalRowLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#64748B',
  },
  gcalRowValue: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14.5,
    color: '#0F172A',
    lineHeight: 20,
  },
  gcalDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 12,
  },
  sectionHeaderNoMargin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  checklistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sectionTitle: {
    flexShrink: 1,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    color: '#0F172A',
  },
  progressPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  scopeText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: '#334155',
    lineHeight: 21,
  },
  checklistContainer: {
    paddingTop: 4,
  },
  subtareaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    paddingVertical: 10,
  },
  subtareaRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
  },
  gcalCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  gcalCheckboxChecked: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primary,
  },
  progressCount: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#475569',
  },
  subtareaText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
    color: '#0F172A',
    flex: 1,
  },
  subtareaTextCompleted: {
    textDecorationLine: 'line-through',
    color: '#94A3B8',
  },
  footer: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
});
