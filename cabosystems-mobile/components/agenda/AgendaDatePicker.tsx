import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewInstance } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgendaPalette as P } from '@/constants/Theme';
import { dateKey, parseDateKey, shiftDate, shiftMonth, weekDates } from '@/lib/agenda';

export function AgendaDatePicker({ date, today, locale, onSelect, compact = false, field = false, label, onClear, onBeforeOpen, onAfterClose }: { date: string; today: string; locale: string; onSelect: (date: string) => void; compact?: boolean; field?: boolean; label?: string; onClear?: () => void; onBeforeOpen?: (scrollBy: number) => Promise<void>; onAfterClose?: () => void }) {
  const button = useRef<ViewInstance>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const { width, height } = useWindowDimensions();
  useEffect(() => { setOpen(false); setAnchor(null); }, [width, height]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(date);
  const [months, setMonths] = useState(false);
  const insets = useSafeAreaInsets();
  const es = locale.startsWith('es');
  const fullDate = useMemo(() => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }), [locale]);
  const monthName = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'long' }), [locale]);
  const weekday = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: 'narrow' }), [locale]);
  const days = useMemo(() => {
    const first = `${draft.slice(0, 7)}-01`;
    const start = weekDates(first)[0];
    const last = dateKey(new Date(parseDateKey(draft).getFullYear(), parseDateKey(draft).getMonth() + 1, 0, 12));
    const count = (Math.round((parseDateKey(last).getTime() - parseDateKey(start).getTime()) / 86400000) + 1);
    return Array.from({ length: Math.ceil(count / 7) * 7 }, (_, i) => shiftDate(start, i));
  }, [draft]);
  const popupWidth = Math.min(340, width - 32);
  const popupTop = anchor ? anchor.y + anchor.height + 4 : 0;
  const popupHeight = Math.max(120, Math.min(420, height - popupTop - insets.bottom - 12));
  const close = () => { setOpen(false); onAfterClose?.(); };
  const apply = (value: string) => { onSelect(value); close(); };
  const openPicker = () => {
    setDraft(date);
    setMonths(false);
    if (field) {
      button.current?.measureInWindow(async (x, y, buttonWidth, buttonHeight) => {
        const scrollBy = Math.max(0, 390 - (height - y - buttonHeight - insets.bottom));
        if (scrollBy > 0 && onBeforeOpen) await onBeforeOpen(scrollBy);
        button.current?.measureInWindow((x, y, width, height) => {
          setAnchor({ x, y, width, height });
          setOpen(true);
        });
      });
    } else {
      setOpen(true);
    }
  };
  return <>
    <View ref={button} collapsable={false} style={[styles.dateButton, compact && styles.compactButton, field && styles.fieldButton]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${es ? 'Elegir fecha' : 'Choose date'}: ${fullDate.format(parseDateKey(date))}`} accessibilityState={{ expanded: open }} onPress={openPicker} style={styles.dateTrigger}>
        <Text numberOfLines={compact || field ? 1 : undefined} adjustsFontSizeToFit={compact || field} minimumFontScale={0.75} style={[styles.dateText, compact && styles.compactText, field && styles.fieldText]}>{label ? label.charAt(0).toLocaleUpperCase(locale) + label.slice(1) : date.split('-').reverse().join('/')}</Text>
        {!compact && !onClear ? <CalendarDays size={field ? 16 : 18} color={P.ink} /> : null}
      </Pressable>
      {onClear ? (
        <Pressable accessibilityRole="button" accessibilityLabel={es ? 'Limpiar fecha' : 'Clear date'} onPress={onClear} hitSlop={8} style={styles.clearInline}>
          <X size={15} color={P.slate} />
        </Pressable>
      ) : null}
    </View>
    {open && <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={field ? StyleSheet.absoluteFill : [styles.backdrop, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={es ? 'Cerrar' : 'Close'} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={[styles.sheet, field && anchor ? [styles.anchoredSheet, { left: Math.max(16, Math.min(anchor.x, width - popupWidth - 16)), top: popupTop, width: popupWidth, maxHeight: popupHeight }] : undefined]} accessibilityViewIsModal>
          <View style={styles.row}><Text style={styles.heading}>{es ? 'Elegir fecha' : 'Choose date'}</Text><Pressable accessibilityRole="button" accessibilityLabel={es ? 'Cerrar' : 'Close'} onPress={close} style={styles.icon}><X size={22} color={P.ink} /></Pressable></View>
          <ScrollView>
            <View style={styles.row}>
              <Pressable accessibilityRole="button" accessibilityLabel={es ? 'Periodo anterior' : 'Previous period'} onPress={() => setDraft(shiftMonth(draft, months ? -12 : -1))} style={styles.icon}><ChevronLeft size={22} color={P.ink} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={es ? 'Elegir mes' : 'Choose month'} onPress={() => setMonths(!months)} style={styles.monthButton}><Text style={styles.monthText}>{months ? draft.slice(0, 4) : `${monthName.format(parseDateKey(draft))} ${draft.slice(0, 4)}`}</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={es ? 'Periodo siguiente' : 'Next period'} onPress={() => setDraft(shiftMonth(draft, months ? 12 : 1))} style={styles.icon}><ChevronRight size={22} color={P.ink} /></Pressable>
            </View>
            {months ? <View style={styles.grid}>{Array.from({ length: 12 }, (_, i) => <Pressable key={i} accessibilityRole="button" onPress={() => { setDraft(shiftMonth(draft, i - parseDateKey(draft).getMonth())); setMonths(false); }} style={styles.monthCell}><Text style={styles.dayText}>{monthName.format(new Date(2026, i, 1, 12))}</Text></Pressable>)}</View> : <>
              <View style={styles.row}>{weekDates(draft).map(day => <Text key={day} style={styles.weekday}>{weekday.format(parseDateKey(day))}</Text>)}</View>
              <View style={styles.grid}>{days.map(day => <Pressable key={day} accessibilityRole="button" accessibilityLabel={fullDate.format(parseDateKey(day))} accessibilityState={{ selected: day === draft }} onPress={() => setDraft(day)} style={[styles.cell, day === today && styles.today, day === draft && styles.selected]}><Text style={[styles.dayText, day.slice(0, 7) !== draft.slice(0, 7) && styles.outside, day === draft && styles.selectedText]}>{parseDateKey(day).getDate()}</Text></Pressable>)}</View>
            </>}
          </ScrollView>
          <View style={styles.actions}><Pressable accessibilityRole="button" onPress={() => apply(today)} style={styles.action}><Text style={styles.dayText}>{es ? 'Hoy' : 'Today'}</Text></Pressable><Pressable accessibilityRole="button" onPress={() => apply(draft)} style={[styles.action, styles.apply]}><Text style={styles.selectedText}>{es ? 'Aplicar' : 'Apply'}</Text></Pressable></View>
        </View>
      </View>
    </Modal>}
  </>;
}
const styles = StyleSheet.create({
  anchoredSheet: { position: 'absolute', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: P.line, elevation: 6, shadowColor: P.ink, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.12, shadowRadius: 8 },
  fieldButton: { alignSelf: 'stretch', gap: 6, paddingHorizontal: 8, paddingVertical: 8, marginBottom: 0 },
  fieldText: { flexShrink: 1, fontSize: 13 },
  compactButton: { flex: 1, alignSelf: 'stretch', borderWidth: 0, paddingHorizontal: 0, marginBottom: 0, gap: 0 }, compactText: { fontFamily: 'Outfit_600SemiBold', fontSize: 22, lineHeight: 28, flexShrink: 1 },
  dateButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 12, borderWidth: 1, borderColor: P.line, borderRadius: 8 },
  dateTrigger: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  clearInline: { paddingLeft: 4, alignItems: 'center', justifyContent: 'center' },
  dateText: { fontFamily: 'Outfit_400Regular', fontSize: 15, color: P.ink },
  backdrop: { flex: 1, backgroundColor: P.overlay, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 }, sheet: { width: '100%', maxWidth: 480, maxHeight: '90%', padding: 16, borderRadius: 12, backgroundColor: P.white },
  row: { flexDirection: 'row', alignItems: 'center' }, heading: { flex: 1, fontFamily: 'Outfit_600SemiBold', fontSize: 18, color: P.ink }, icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, monthButton: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center' }, monthText: { fontFamily: 'Outfit_500Medium', fontSize: 16, color: P.ink, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 8 }, weekday: { width: '14.285714%', textAlign: 'center', paddingVertical: 8, fontFamily: 'Outfit_400Regular', color: P.slate }, cell: { width: '14.285714%', minHeight: 44, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: 6 }, dayText: { fontFamily: 'Outfit_400Regular', fontSize: 14, color: P.ink }, outside: { color: P.muted }, today: { borderColor: P.accent }, selected: { backgroundColor: P.accent }, selectedText: { fontFamily: 'Outfit_500Medium', color: P.white, fontSize: 14 }, monthCell: { width: '33.333333%', minHeight: 48, justifyContent: 'center', alignItems: 'center' }, actions: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingTop: 12 }, action: { minHeight: 44, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 8 }, apply: { backgroundColor: P.accent },
});
