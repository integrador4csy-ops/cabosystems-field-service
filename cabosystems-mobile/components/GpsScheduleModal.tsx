import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AlertCircle, Check, Clock3, Minus, Plus, X } from 'lucide-react-native';
import { BorderRadius, Colors, Shadow, Spacing } from '@/constants/Theme';
import { useAuth } from '@/lib/auth';
import { useLanguage, useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import {
  DEFAULT_GPS_SCHEDULE,
  ORDERED_WEEKDAYS,
  formatGpsScheduleBadge,
  getWeekdayShortLabel,
  normalizeActiveDays,
  normalizeGpsSchedule,
  parseTimeMinutes,
  validateGpsSchedule,
  type GpsTrackingSchedule,
} from '@/lib/gpsSchedule';
import {
  readCachedGpsSchedule,
  refreshGpsScheduleFromServer,
  saveGpsScheduleRemote,
} from '@/lib/gpsScheduleStorage';

interface GpsScheduleModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved: (schedule: GpsTrackingSchedule) => void;
}

function stepTime(value: string, deltaMinutes: number): string {
  const mins = parseTimeMinutes(value);
  const base = mins === null ? 8 * 60 : mins;
  const wrapped = ((base + deltaMinutes) % (24 * 60) + 24 * 60) % (24 * 60);
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function GpsScheduleModal({ visible, onClose, onSaved }: GpsScheduleModalProps) {
  const { t: tr } = useInterfaceTranslation();
  const { language } = useLanguage();
  const { user, profile } = useAuth();
  const isAdmin = profile?.rol === 'admin';

  const [draft, setDraft] = useState<GpsTrackingSchedule>(DEFAULT_GPS_SCHEDULE);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setErrorMsg(null);
    setLoading(true);
    readCachedGpsSchedule()
      .then((cached) => {
        if (active) setDraft(cached);
        return refreshGpsScheduleFromServer();
      })
      .then((fresh) => {
        if (active) setDraft(fresh);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible]);

  if (!visible || !isAdmin) return null;

  const startMinutes = parseTimeMinutes(draft.startTime);
  const endMinutes = parseTimeMinutes(draft.endTime);
  const isOvernight =
    draft.scheduleEnabled &&
    startMinutes !== null &&
    endMinutes !== null &&
    startMinutes > endMinutes;

  const toggleDay = (day: number) => {
    const exists = draft.activeDays.includes(day);
    const next = exists
      ? draft.activeDays.filter((item) => item !== day)
      : [...draft.activeDays, day];
    setDraft((prev) => ({ ...prev, activeDays: normalizeActiveDays(next) }));
    if (errorMsg) setErrorMsg(null);
  };

  const handleSave = async () => {
    const validationError = validateGpsSchedule(draft);
    if (validationError) {
      setErrorMsg(tr(validationError));
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const saved = await saveGpsScheduleRemote(draft, user?.id);
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || tr('No se pudo guardar el horario de GPS.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconCircle}>
                <Clock3 size={20} color="#FFFFFF" strokeWidth={2.4} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{tr('Horario de GPS')}</Text>
                <Text style={styles.subtitle}>
                  {tr('Solo administradores · Aplica a toda la empresa')}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => {
                if (!saving) onClose();
              }}
              hitSlop={8}
              style={styles.closeBtn}
            >
              <X size={20} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 460 }}>
            {errorMsg ? (
              <View style={styles.errorBox}>
                <AlertCircle size={15} color="#D92D20" />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <View style={styles.switchCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>{tr('Restringir GPS por horario')}</Text>
                <Text style={styles.switchSub}>
                  {draft.scheduleEnabled
                    ? tr('Solo transmite ubicación en vivo en los días y horas elegidos.')
                    : tr('Sin restricción: el rastreo en vivo funciona las 24 horas.')}
                </Text>
              </View>
              <Switch
                value={draft.scheduleEnabled}
                disabled={loading || saving}
                onValueChange={(value) =>
                  setDraft((prev) => ({ ...prev, scheduleEnabled: value }))
                }
                trackColor={{ false: '#CBD5E1', true: Colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            {draft.scheduleEnabled ? (
              <>
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionTopRow}>
                    <Text style={styles.fieldLabel}>{tr('DÍAS ACTIVOS')}</Text>
                    <View style={styles.presetsRow}>
                      <Pressable
                        style={styles.presetChip}
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            activeDays: normalizeActiveDays([1, 2, 3, 4, 5]),
                          }))
                        }
                      >
                        <Text style={styles.presetText}>{tr('Lun–Vie')}</Text>
                      </Pressable>
                      <Pressable
                        style={styles.presetChip}
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            activeDays: normalizeActiveDays([1, 2, 3, 4, 5, 6]),
                          }))
                        }
                      >
                        <Text style={styles.presetText}>{tr('Lun–Sáb')}</Text>
                      </Pressable>
                      <Pressable
                        style={styles.presetChip}
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            activeDays: normalizeActiveDays([1, 2, 3, 4, 5, 6, 0]),
                          }))
                        }
                      >
                        <Text style={styles.presetText}>{tr('Todos')}</Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.daysGrid}>
                    {ORDERED_WEEKDAYS.map((day) => {
                      const active = draft.activeDays.includes(day);
                      return (
                        <Pressable
                          key={day}
                          onPress={() => toggleDay(day)}
                          style={[styles.dayChip, active && styles.dayChipActive]}
                        >
                          <Text style={[styles.dayText, active && styles.dayTextActive]}>
                            {getWeekdayShortLabel(day, language)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.timesRow}>
                  <View style={styles.timeCol}>
                    <Text style={styles.fieldLabel}>{tr('HORA INICIO')}</Text>
                    <View style={styles.timeControl}>
                      <Pressable
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            startTime: stepTime(prev.startTime, -30),
                          }))
                        }
                        style={styles.stepBtn}
                        accessibilityLabel={tr('Restar 30 minutos')}
                      >
                        <Minus size={14} color="#475569" />
                      </Pressable>
                      <TextInput
                        style={styles.timeInput}
                        value={draft.startTime}
                        maxLength={5}
                        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                        placeholder="08:00"
                        placeholderTextColor={Colors.textMuted}
                        onChangeText={(text) =>
                          setDraft((prev) => ({ ...prev, startTime: text }))
                        }
                      />
                      <Pressable
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            startTime: stepTime(prev.startTime, 30),
                          }))
                        }
                        style={styles.stepBtn}
                        accessibilityLabel={tr('Sumar 30 minutos')}
                      >
                        <Plus size={14} color="#475569" />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.timeCol}>
                    <Text style={styles.fieldLabel}>{tr('HORA FIN')}</Text>
                    <View style={styles.timeControl}>
                      <Pressable
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            endTime: stepTime(prev.endTime, -30),
                          }))
                        }
                        style={styles.stepBtn}
                        accessibilityLabel={tr('Restar 30 minutos')}
                      >
                        <Minus size={14} color="#475569" />
                      </Pressable>
                      <TextInput
                        style={styles.timeInput}
                        value={draft.endTime}
                        maxLength={5}
                        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                        placeholder="18:00"
                        placeholderTextColor={Colors.textMuted}
                        onChangeText={(text) =>
                          setDraft((prev) => ({ ...prev, endTime: text }))
                        }
                      />
                      <Pressable
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            endTime: stepTime(prev.endTime, 30),
                          }))
                        }
                        style={styles.stepBtn}
                        accessibilityLabel={tr('Sumar 30 minutos')}
                      >
                        <Plus size={14} color="#475569" />
                      </Pressable>
                    </View>
                  </View>
                </View>

                {isOvernight ? (
                  <View style={styles.infoBox}>
                    <Text style={styles.infoText}>
                      {tr('Horario nocturno: la ventana termina al día siguiente a las {value0}.', {
                        value0: draft.endTime,
                      })}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}

            <View style={styles.summaryBox}>
              <Text style={styles.summaryTitle}>
                {formatGpsScheduleBadge(normalizeGpsSchedule(draft), language)}
              </Text>
              <Text style={styles.summarySub}>
                {tr('Los check-in y check-out siguen registrando GPS puntual al momento de tomarse.')}
              </Text>
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              style={[styles.cancelBtn, saving && { opacity: 0.5 }]}
              onPress={onClose}
              disabled={saving}
            >
              <Text style={styles.cancelBtnText}>{tr('CANCELAR')}</Text>
            </Pressable>
            <Pressable
              style={[styles.saveBtn, (loading || saving) && { opacity: 0.7 }]}
              onPress={handleSave}
              disabled={loading || saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <View style={styles.saveContent}>
                  <Check size={16} color="#FFFFFF" />
                  <Text style={styles.saveBtnText}>{tr('GUARDAR')}</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 40, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.card,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    ...Shadow.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: Colors.text,
  },
  subtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  closeBtn: {
    padding: 4,
    borderRadius: BorderRadius.sm,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECDCA',
    borderRadius: BorderRadius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: Spacing.sm,
  },
  errorText: {
    flex: 1,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: '#D92D20',
  },
  switchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: BorderRadius.lg,
    padding: 12,
    marginBottom: Spacing.md,
  },
  switchTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#0F172A',
  },
  switchSub: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  sectionBlock: {
    marginBottom: Spacing.md,
  },
  sectionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  fieldLabel: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
    color: Colors.textSecondary,
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  presetChip: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: '#FFFFFF',
  },
  presetText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    color: '#475569',
  },
  daysGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  dayChip: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipActive: {
    borderColor: '#0F172A',
    backgroundColor: '#F1F5F9',
  },
  dayText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#64748B',
  },
  dayTextActive: {
    fontFamily: 'Outfit_700Bold',
    color: '#0F172A',
  },
  timesRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: Spacing.sm,
  },
  timeCol: {
    flex: 1,
  },
  timeControl: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: BorderRadius.md,
    backgroundColor: '#F8FAFC',
    height: 44,
    paddingHorizontal: 4,
  },
  stepBtn: {
    width: 30,
    height: 34,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  timeInput: {
    flex: 1,
    textAlign: 'center',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
    color: '#0F172A',
    paddingVertical: 0,
  },
  infoBox: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: BorderRadius.md,
    backgroundColor: '#F8FAFC',
    padding: 10,
    marginBottom: Spacing.sm,
  },
  infoText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    color: '#475569',
  },
  summaryBox: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: BorderRadius.md,
    backgroundColor: '#F8FAFC',
    padding: 12,
    marginBottom: Spacing.md,
  },
  summaryTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 12.5,
    color: '#0F172A',
  },
  summarySub: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: Colors.textSecondary,
    letterSpacing: 0.5,
  },
  saveBtn: {
    flex: 1,
    height: 44,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saveBtnText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});
