import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  type ScrollViewInstance,
} from 'react-native';
import {
  X,
  Clock,
  AlertCircle,
  Check,
  Building2,
  User,
  Flag,
  AlignLeft,
} from 'lucide-react-native';
import { Colors, Spacing } from '@/constants/Theme';
import { useTranslation } from '@/lib/i18n';
import { createTask, getStaffProfiles } from '@/lib/api';
import { dateKey, parseDateKey } from '@/lib/agenda';
import { TaskFilterSelect } from '@/components/TaskFilterSelect';
import { AgendaDatePicker } from '@/components/agenda/AgendaDatePicker';
import { AgendaTimePicker } from '@/components/agenda/AgendaTimePicker';
import type { Project } from '@/types/database';

interface CreateTaskModalProps {
  visible: boolean;
  onClose: () => void;
  onTaskCreated: () => void;
  projects: Project[];
  initialDate?: string;
  initialProjectId?: string;
}

const GENERAL_PROJECT_VALUE = '__general__';

function addOneHour(time: string): string {
  const match = time.match(/^(\d{2}):(\d{2})$/);
  if (!match) return '10:00';
  const total = Math.min(23 * 60 + 59, Number(match[1]) * 60 + Number(match[2]) + 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function formatDateChip(value: string, locale: string, style: 'short' | 'long' = 'short'): string {
  if (!value) return '';
  const d = parseDateKey(value);
  const weekday = d.toLocaleDateString(locale, { weekday: style }).replace('.', '');
  const dayNum = d.getDate();
  const monthName = d.toLocaleDateString(locale, { month: style }).replace('.', '');
  return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${dayNum} ${monthName}`;
}

export function CreateTaskModal({
  visible,
  onClose,
  onTaskCreated,
  projects,
  initialDate,
  initialProjectId,
}: CreateTaskModalProps) {
  const { t, language } = useTranslation();
  const locale = language === 'en' ? 'en-US' : 'es-MX';
  const today = dateKey(new Date());

  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollOffset = useRef(0);
  const [dateRoom, setDateRoom] = useState(0);
  const makeDateRoom = (scrollBy: number) =>
    new Promise<void>((resolve) => {
      const target = scrollOffset.current + scrollBy;
      setDateRoom(scrollBy + 80);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          scrollRef.current?.scrollTo({ y: target, animated: false });
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        })
      );
    });

  const [projectId, setProjectId] = useState(
    initialProjectId || (projects[0]?.id ?? GENERAL_PROJECT_VALUE)
  );
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [asignadoA, setAsignadoA] = useState('');
  const [prioridad, setPrioridad] = useState<'alta' | 'media' | 'baja'>('media');
  const [allDay, setAllDay] = useState(true);
  const [fecha, setFecha] = useState(initialDate || today);
  const [fechaFin, setFechaFin] = useState(initialDate || today);
  const [hora, setHora] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [staff, setStaff] = useState<Array<{ id: string; nombre: string; rol: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      const initialDay = initialDate || today;
      setProjectId(initialProjectId || (projects[0]?.id ?? GENERAL_PROJECT_VALUE));
      setTitulo('');
      setDescripcion('');
      setAsignadoA('');
      setPrioridad('media');
      setAllDay(true);
      setFecha(initialDay);
      setFechaFin(initialDay);
      setHora('');
      setHoraFin('');
      setDateRoom(0);
      setError(null);

      void getStaffProfiles().then(setStaff).catch(() => {});
    }
  }, [visible, initialDate, initialProjectId, projects, today]);

  const projectOptions = useMemo(
    () => [
      { value: GENERAL_PROJECT_VALUE, label: t('Sin villa (General)') },
      ...projects.map((p) => ({
        value: p.id,
        label: `${p.desarrollo} · ${p.villa || p.unidad}`,
      })),
    ],
    [projects, t]
  );

  const assigneeOptions = useMemo(
    () => [
      { value: '', label: t('Sin asignar') },
      ...staff
        .filter((member) => member.rol !== 'admin')
        .map((member) => ({
          value: member.id,
          label: member.nombre,
        })),
    ],
    [staff, t]
  );

  const handleSave = async () => {
    if (!titulo.trim()) {
      setError(t('Ingresa el título de la tarea'));
      return;
    }
    if (!projectId) {
      setError(t('Selecciona una villa o proyecto'));
      return;
    }
    if (!allDay && (!hora || !horaFin || horaFin <= hora)) {
      setError(t('La hora de fin debe ser posterior a la hora de inicio.'));
      return;
    }

    const isGeneral = projectId === GENERAL_PROJECT_VALUE;

    setSaving(true);
    setError(null);
    try {
      await createTask({
        proyecto_id: isGeneral ? null : projectId,
        es_general: isGeneral,
        titulo: titulo.trim(),
        descripcion: descripcion.trim() || null,
        asignado_a: asignadoA || null,
        prioridad,
        fecha_programada: fecha || null,
        hora_programada: allDay ? null : hora.trim() || null,
      });
      onTaskCreated();
      onClose();
    } catch (err: any) {
      console.error('Error creating task:', err);
      setError(err?.message || t('No se pudo crear la tarea'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          {/* Google Calendar Top Bar */}
          <View style={styles.topBar}>
            <View style={styles.handle} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Cerrar')}
              onPress={() => {
                if (!saving) onClose();
              }}
              style={({ pressed }) => [styles.closeBtn, pressed && { backgroundColor: '#E2E8F0' }]}
            >
              <X size={18} color="#475569" />
            </Pressable>
          </View>

          {/* Google-style Title Header */}
          <View style={styles.titleHeader}>
            <TextInput
              style={styles.titleInput}
              placeholder={t('Añadir título')}
              placeholderTextColor="#94A3B8"
              value={titulo}
              onChangeText={(value) => {
                setTitulo(value);
                if (error) setError(null);
              }}
              returnKeyType="next"
            />
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <AlertCircle size={15} color="#B91C1C" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <ScrollView
            ref={scrollRef}
            onScroll={(event) => {
              scrollOffset.current = event.nativeEvent.contentOffset.y;
            }}
            scrollEventThrottle={16}
            style={styles.body}
            contentContainerStyle={[
              styles.bodyContent,
              dateRoom > 0 && { paddingBottom: Spacing.sm + dateRoom },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Row 1: Villa / Proyecto with searchable picker */}
            <View style={styles.gcalRow}>
              <View style={styles.rowIcon}>
                <Building2 size={18} color="#64748B" />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowLabel}>{t('Villa / Proyecto')}</Text>
                <TaskFilterSelect
                  label={t('Villa / Proyecto')}
                  value={projectId}
                  options={projectOptions}
                  onChange={setProjectId}
                  searchable
                  searchPlaceholder={t('Buscar villa o desarrollo...')}
                />
              </View>
            </View>

            <View style={styles.divider} />

            {/* Row 2: Assignee with searchable picker */}
            <View style={styles.gcalRow}>
              <View style={styles.rowIcon}>
                <User size={18} color="#64748B" />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowLabel}>{t('Asignar a')}</Text>
                <TaskFilterSelect
                  label={t('Asignar a')}
                  value={asignadoA}
                  options={assigneeOptions}
                  onChange={setAsignadoA}
                  searchable
                  searchPlaceholder={t('Buscar responsable...')}
                />
              </View>
            </View>

            <View style={styles.divider} />

            {/* Row 3: Date & Time (Web Google Calendar layout + CSY pickers) */}
            <View style={styles.gcalRow}>
              <View style={styles.rowIcon}>
                <Clock size={18} color="#64748B" />
              </View>
              <View style={styles.rowContent}>
                {allDay ? (
                  <View style={styles.gcalRangeRow}>
                    <View style={styles.pickerFlex}>
                      <AgendaDatePicker
                        date={fecha || today}
                        today={today}
                        locale={locale}
                        field
                        label={formatDateChip(fecha || today, locale, 'short')}
                        onBeforeOpen={makeDateRoom}
                        onAfterClose={() => setDateRoom(0)}
                        onSelect={(next) => {
                          setFecha(next);
                          setFechaFin((prev) => (!prev || prev < next ? next : prev));
                        }}
                      />
                    </View>
                    <Text style={styles.rangeDash}>–</Text>
                    <View style={styles.pickerFlex}>
                      <AgendaDatePicker
                        date={fechaFin || fecha || today}
                        today={today}
                        locale={locale}
                        field
                        label={formatDateChip(fechaFin || fecha || today, locale, 'short')}
                        onBeforeOpen={makeDateRoom}
                        onAfterClose={() => setDateRoom(0)}
                        onSelect={(next) => {
                          const start = fecha || today;
                          setFechaFin(next < start ? start : next);
                        }}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.gcalTimedWrap}>
                    <View style={styles.timedDateWrap}>
                      <AgendaDatePicker
                        date={fecha || today}
                        today={today}
                        locale={locale}
                        field
                        label={formatDateChip(fecha || today, locale, 'long')}
                        onBeforeOpen={makeDateRoom}
                        onAfterClose={() => setDateRoom(0)}
                        onSelect={(next) => {
                          setFecha(next);
                          setFechaFin(next);
                        }}
                      />
                    </View>
                    <View style={styles.timeChipsWrap}>
                      <AgendaTimePicker
                        label={t('Hora de inicio')}
                        hideLabel
                        value={hora || '09:00'}
                        disabled={saving}
                        locale={locale}
                        onChange={(nextHora) => {
                          setHora(nextHora);
                          setHoraFin((prev) => (!prev || prev <= nextHora ? addOneHour(nextHora) : prev));
                        }}
                      />
                      <Text style={styles.rangeDash}>–</Text>
                      <AgendaTimePicker
                        label={t('Hora de fin')}
                        hideLabel
                        value={horaFin || addOneHour(hora || '09:00')}
                        disabled={saving}
                        locale={locale}
                        onChange={setHoraFin}
                      />
                    </View>
                  </View>
                )}

                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: allDay }}
                  accessibilityLabel={t('Todo el día')}
                  disabled={saving}
                  onPress={() => {
                    const next = !allDay;
                    setAllDay(next);
                    if (next) {
                      setHora('');
                      setHoraFin('');
                    } else {
                      const start = hora || '09:00';
                      setHora(start);
                      setHoraFin(horaFin && horaFin > start ? horaFin : addOneHour(start));
                      setFechaFin(fecha || today);
                    }
                  }}
                  style={styles.allDayRow}
                >
                  <View style={[styles.checkboxBox, allDay && styles.checkboxBoxChecked]}>
                    {allDay ? <Check size={12} color="#FFFFFF" strokeWidth={3} /> : null}
                  </View>
                  <Text style={styles.allDayLabel}>{t('Todo el día')}</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Row 4: Priority */}
            <View style={styles.gcalRow}>
              <View style={styles.rowIcon}>
                <Flag size={18} color="#64748B" />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowLabel}>{t('Prioridad')}</Text>
                <View style={styles.priorityRow}>
                  {(['baja', 'media', 'alta'] as const).map((p) => {
                    const active = prioridad === p;
                    const labels = { baja: t('Baja'), media: t('Media'), alta: t('Alta') };
                    return (
                      <Pressable
                        key={p}
                        onPress={() => setPrioridad(p)}
                        style={[styles.priorityBtn, active && styles.priorityBtnActive]}
                      >
                        {active ? (
                          <Check size={13} color="#C2410C" style={{ marginRight: 4 }} />
                        ) : null}
                        <Text
                          style={[
                            styles.priorityBtnText,
                            active && styles.priorityBtnTextActive,
                          ]}
                        >
                          {labels[p]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Row 5: Description */}
            <View style={styles.gcalRow}>
              <View style={styles.rowIcon}>
                <AlignLeft size={18} color="#64748B" />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowLabel}>{t('Descripción (opcional)')}</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder={t('Detalles o instrucciones adicionales...')}
                  placeholderTextColor="#94A3B8"
                  value={descripcion}
                  onChangeText={setDescripcion}
                  multiline
                  numberOfLines={3}
                />
              </View>
            </View>
          </ScrollView>

          {/* Google Pill Footer */}
          <View style={styles.footer}>
            <Pressable
              onPress={onClose}
              disabled={saving}
              style={({ pressed }) => [styles.cancelBtn, pressed && { backgroundColor: '#F1F5F9' }]}
            >
              <Text style={styles.cancelBtnText}>{t('Cancelar')}</Text>
            </Pressable>
            <Pressable
              onPress={handleSave}
              disabled={saving}
              style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.9 }]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>{t('Crear Tarea')}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
    maxHeight: '92%',
    paddingBottom: Platform.OS === 'ios' ? 24 : 14,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: 12,
    paddingBottom: 6,
    position: 'relative',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  closeBtn: {
    position: 'absolute',
    right: Spacing.lg,
    top: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleHeader: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  titleInput: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 18,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#FEE2E2',
  },
  errorText: {
    fontFamily: 'Outfit_500Medium',
    color: '#B91C1C',
    fontSize: 13,
    flex: 1,
  },
  body: {
    paddingHorizontal: Spacing.lg,
  },
  bodyContent: {
    paddingVertical: Spacing.sm,
  },
  gcalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 12,
  },
  rowIcon: {
    width: 22,
    paddingTop: 4,
    alignItems: 'center',
  },
  rowContent: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  rowLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#64748B',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 36,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickDates: {
    flexDirection: 'row',
    gap: 6,
  },
  quickBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
  },
  quickBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    color: Colors.primary,
  },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  pickerFlex: {
    flex: 1,
    minWidth: 0,
  },
  gcalRangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gcalTimedWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  timedDateWrap: {
    flexGrow: 1,
    minWidth: 165,
  },
  timeChipsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexGrow: 1,
    minWidth: 165,
  },
  rangeDash: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
    color: '#64748B',
    paddingHorizontal: 2,
  },
  allDayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 10,
    paddingVertical: 6,
    marginTop: 4,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  allDayLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13.5,
    color: '#334155',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  priorityBtnActive: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FED7AA',
  },
  priorityBtnText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12.5,
    color: '#475569',
  },
  priorityBtnTextActive: {
    fontFamily: 'Outfit_600SemiBold',
    color: '#C2410C',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: Spacing.lg,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cancelBtn: {
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  cancelBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#475569',
  },
  saveBtn: {
    paddingHorizontal: 24,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: Colors.primary,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 2,
  },
  saveBtnText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
    color: '#FFFFFF',
  },
});
