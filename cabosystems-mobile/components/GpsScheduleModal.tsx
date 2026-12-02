import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { AlertCircle, Calendar, Clock3, Info, Minus, Plus, SlidersHorizontal, X } from 'lucide-react-native';
import { Colors, Spacing } from '@/constants/Theme';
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
      animationType="slide"
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.sheet}>
          <View style={styles.topBar}>
            <View style={styles.handle} />
            <Pressable
              onPress={() => {
                if (!saving) onClose();
              }}
              hitSlop={10}
              style={styles.closeBtn}
            >
              <X size={20} color="#475569" />
            </Pressable>
          </View>

          <View style={styles.titleHeader}>
            <Text style={styles.title}>{tr('Horario de GPS')}</Text>
            <Text style={styles.subtitle}>
              {tr('Solo administradores · Aplica a toda la empresa')}
            </Text>
          </View>

          {errorMsg ? (
            <View style={styles.errorBanner}>
              <AlertCircle size={16} color="#B91C1C" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Fila 1: Interruptor de restricción por horario */}
            <View style={styles.gcalRow}>
              <View style={styles.rowIcon}>
                <SlidersHorizontal size={18} color="#64748B" />
              </View>
              <View style={styles.switchRowContent}>
                <View style={styles.switchTextWrap}>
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
            </View>

            {draft.scheduleEnabled ? (
              <>
                <View style={styles.divider} />

                {/* Fila 2: Días activos */}
                <View style={styles.gcalRow}>
                  <View style={styles.rowIcon}>
                    <Calendar size={18} color="#64748B" />
                  </View>
                  <View style={styles.rowContent}>
                    <View style={styles.rowHeader}>
                      <Text style={styles.rowLabel}>{tr('Días activos')}</Text>
                      <View style={styles.quickDates}>
                        <Pressable
                          style={styles.quickBtn}
                          onPress={() =>
                            setDraft((prev) => ({
                              ...prev,
                              activeDays: normalizeActiveDays([1, 2, 3, 4, 5]),
                            }))
                          }
                        >
                          <Text style={styles.quickBtnText}>{tr('Lun–Vie')}</Text>
                        </Pressable>
                        <Pressable
                          style={styles.quickBtn}
                          onPress={() =>
                            setDraft((prev) => ({
                              ...prev,
                              activeDays: normalizeActiveDays([1, 2, 3, 4, 5, 6]),
                            }))
                          }
                        >
                          <Text style={styles.quickBtnText}>{tr('Lun–Sáb')}</Text>
                        </Pressable>
                        <Pressable
                          style={styles.quickBtn}
                          onPress={() =>
                            setDraft((prev) => ({
                              ...prev,
                              activeDays: normalizeActiveDays([1, 2, 3, 4, 5, 6, 0]),
                            }))
                          }
                        >
                          <Text style={styles.quickBtnText}>{tr('Todos')}</Text>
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
                </View>

                <View style={styles.divider} />

                {/* Fila 3: Horario de inicio y fin */}
                <View style={styles.gcalRow}>
                  <View style={styles.rowIcon}>
                    <Clock3 size={18} color="#64748B" />
                  </View>
                  <View style={styles.rowContent}>
                    <View style={styles.timesRow}>
                      <View style={styles.timeCol}>
                        <Text style={styles.rowLabel}>{tr('Hora inicio')}</Text>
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
                        <Text style={styles.rowLabel}>{tr('Hora fin')}</Text>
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
                      <View style={styles.overnightPill}>
                        <Text style={styles.overnightText}>
                          {tr('Horario nocturno: la ventana termina al día siguiente a las {value0}.', {
                            value0: draft.endTime,
                          })}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </>
            ) : null}

            <View style={styles.divider} />

            {/* Fila 4: Resumen y nota informativa */}
            <View style={styles.gcalRow}>
              <View style={styles.rowIcon}>
                <Info size={18} color="#64748B" />
              </View>
              <View style={styles.rowContent}>
                <View style={styles.summaryPill}>
                  <Text style={styles.summaryTitle}>
                    {formatGpsScheduleBadge(normalizeGpsSchedule(draft), language)}
                  </Text>
                </View>
                <Text style={styles.summarySub}>
                  {tr('Los check-in y check-out siguen registrando GPS puntual al momento de tomarse.')}
                </Text>
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              style={({ pressed }) => [
                styles.cancelBtn,
                pressed && { opacity: 0.7 },
                saving && { opacity: 0.5 },
              ]}
              onPress={onClose}
              disabled={saving}
            >
              <Text style={styles.cancelBtnText}>{tr('Cancelar')}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.saveBtn,
                pressed && { opacity: 0.9 },
                (loading || saving) && { opacity: 0.7 },
              ]}
              onPress={handleSave}
              disabled={loading || saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>{tr('Guardar')}</Text>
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
    paddingTop: 6,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  title: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 19,
    color: '#0F172A',
  },
  subtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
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
    paddingVertical: Spacing.xs,
  },
  gcalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 14,
  },
  rowIcon: {
    width: 22,
    paddingTop: 2,
    alignItems: 'center',
  },
  rowContent: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  switchRowContent: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  switchTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14.5,
    color: '#0F172A',
  },
  switchSub: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 16,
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
    flexWrap: 'wrap',
    gap: 6,
  },
  rowLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#64748B',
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
  daysGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  dayChip: {
    flex: 1,
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipActive: {
    borderColor: '#FED7AA',
    backgroundColor: '#FFF7ED',
  },
  dayText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#475569',
  },
  dayTextActive: {
    fontFamily: 'Outfit_600SemiBold',
    color: '#C2410C',
  },
  timesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  timeCol: {
    flex: 1,
    gap: 6,
  },
  timeControl: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    height: 42,
    paddingHorizontal: 4,
  },
  stepBtn: {
    width: 30,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  timeInput: {
    flex: 1,
    textAlign: 'center',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#0F172A',
    paddingVertical: 0,
  },
  overnightPill: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  overnightText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: '#C2410C',
  },
  summaryPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  summaryTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
    color: '#0F172A',
  },
  summarySub: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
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
