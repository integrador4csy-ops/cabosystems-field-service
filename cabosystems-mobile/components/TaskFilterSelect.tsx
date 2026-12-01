import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native';
import { Check, ChevronDown, Search, X } from 'lucide-react-native';
import { useLanguage } from '@/lib/i18n';

export interface TaskFilterOption {
  value: string;
  label: string;
  selectedLabel?: string;
  group?: string;
  keywords?: string;
}

interface Props {
  anchored?: boolean;
  label: string;
  value: string;
  options: TaskFilterOption[];
  onChange: (value: string) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  icon?: React.ReactNode;
}

type FlatRow =
  | { type: 'header'; key: string; title: string }
  | { type: 'option'; key: string; option: TaskFilterOption };

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function TaskFilterSelect({
  label,
  value,
  options,
  onChange,
  anchored = false,
  searchable,
  searchPlaceholder,
  emptyText,
  icon,
}: Props) {
  const { t: tr } = useInterfaceTranslation();
  const { language } = useLanguage();
  const closeLabel = language === 'en' ? 'Close' : tr('Cerrar');
  const trigger = useRef<ViewInstance>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const { width, height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => setOpen(false), [width, height]);
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const showSearch = !anchored && (searchable ?? options.length > 8);

  const filteredOptions = useMemo(() => {
    if (!showSearch) return options;
    const q = normalizeSearch(query);
    if (!q) return options;
    return options.filter((option) => {
      const haystack = option.keywords ? `${option.label} ${option.keywords}` : option.label;
      return normalizeSearch(haystack).includes(q);
    });
  }, [options, query, showSearch]);

  const rows = useMemo<FlatRow[]>(() => {
    const list: FlatRow[] = [];
    let currentGroup: string | undefined;
    for (const option of filteredOptions) {
      if (option.group && option.group !== currentGroup) {
        currentGroup = option.group;
        list.push({ type: 'header', key: `hdr:${option.group}`, title: option.group });
      } else if (!option.group) {
        currentGroup = undefined;
      }
      list.push({ type: 'option', key: option.value, option });
    }
    return list;
  }, [filteredOptions]);

  const selectedOption = options.find((option) => option.value === value);
  const displayValue = selectedOption?.selectedLabel || selectedOption?.label;
  const sheetHeight = showSearch
    ? Math.min(Math.round(height * 0.72), Math.max(360, 148 + rows.length * 46))
    : Math.min(Math.round(height * 0.68), 84 + rows.length * 46);

  return (
    <View style={s.root}>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${displayValue || ''}`}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          if (anchored) {
            trigger.current?.measureInWindow((x, y, w, h) => {
              setAnchor({ x, y, width: w, height: h });
              setOpen(true);
            });
          } else {
            setOpen(true);
          }
        }}
        style={({ pressed }) => [s.trigger, pressed && s.triggerPressed]}
      >
        {icon ? <View style={s.triggerIcon}>{icon}</View> : null}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={s.value}>
          {displayValue}
        </Text>
        <ChevronDown size={14} color="#f78c26" />
      </Pressable>

      <Modal
        visible={open}
        statusBarTranslucent={anchored}
        transparent
        animationType={anchored ? 'fade' : 'slide'}
        onRequestClose={() => setOpen(false)}
      >
        <KeyboardAvoidingView
          style={anchored ? StyleSheet.absoluteFill : s.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel={closeLabel}
            onPress={() => setOpen(false)}
          />
          <View
            style={[
              s.sheet,
              { height: sheetHeight },
              anchored && anchor
                ? (() => {
                    const dropdownWidth = Math.min(width - 24, Math.max(anchor.width, 152));
                    const dropdownLeft = Math.max(12, Math.min(anchor.x, width - dropdownWidth - 12));
                    return [
                      s.dropdown,
                      {
                        left: dropdownLeft,
                        top: anchor.y + anchor.height + 4,
                        width: dropdownWidth,
                        height: Math.min(
                          options.length * 52 + 28,
                          260,
                          height - anchor.y - anchor.height - 24
                        ),
                      },
                    ];
                  })()
                : undefined,
            ]}
            accessibilityViewIsModal
          >
            {!anchored ? (
              <>
                <View style={s.sheetHandleContainer}>
                  <View style={s.sheetHandle} />
                </View>
                <View style={s.heading}>
                  <Text accessibilityRole="header" style={s.title}>
                    {label}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={closeLabel}
                    onPress={() => setOpen(false)}
                    style={({ pressed }) => [s.close, pressed && s.closePressed]}
                  >
                    <X size={18} color="#475569" />
                  </Pressable>
                </View>
                {showSearch ? (
                  <View style={s.searchContainer}>
                    <View style={s.searchBox}>
                      <Search size={16} color="#64748B" />
                      <TextInput
                        value={query}
                        onChangeText={setQuery}
                        placeholder={searchPlaceholder || tr('Buscar...')}
                        placeholderTextColor="#94A3B8"
                        style={s.searchInput}
                        returnKeyType="search"
                        autoCorrect={false}
                      />
                      {query.length > 0 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={closeLabel}
                          onPress={() => setQuery('')}
                          hitSlop={8}
                          style={s.clearBtn}
                        >
                          <X size={14} color="#64748B" />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </>
            ) : null}

            <FlatList
              data={rows}
              keyExtractor={(row) => row.key}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.listContent}
              ListEmptyComponent={
                <View style={s.emptyBox}>
                  <Search size={22} color="#94A3B8" />
                  <Text style={s.emptyText}>{emptyText || tr('Sin resultados')}</Text>
                </View>
              }
              renderItem={({ item }) => {
                if (item.type === 'header') {
                  return (
                    <View style={s.sectionHeader}>
                      <Text style={s.sectionHeaderText} numberOfLines={1}>
                        {item.title}
                      </Text>
                    </View>
                  );
                }
                const option = item.option;
                const selected = value === option.value;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    android_ripple={{ color: 'rgba(247, 140, 38, 0.12)' }}
                    onPress={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    style={({ pressed }) => [
                      s.option,
                      option.group ? s.groupedOption : null,
                      selected && s.selected,
                      Platform.OS !== 'android' && pressed && { backgroundColor: '#F8FAFC' },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[s.optionText, selected && s.selectedText]}
                    >
                      {option.label}
                    </Text>
                    {selected ? <Check size={18} color="#f78c26" strokeWidth={2.5} /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  dropdown: {
    position: 'absolute',
    maxWidth: undefined,
    maxHeight: undefined,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
  },
  root: { flex: 1, minWidth: 0 },
  trigger: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  triggerPressed: {
    backgroundColor: '#F8FAFC',
  },
  triggerIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    flex: 1,
    color: '#1E293B',
    fontFamily: 'Outfit_500Medium',
    fontSize: 12.5,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 540,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 24 : 16,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 12,
  },
  sheetHandleContainer: {
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 6,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  title: {
    flex: 1,
    color: '#0F172A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 17,
  },
  close: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closePressed: {
    backgroundColor: '#E2E8F0',
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  searchBox: {
    height: 42,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: '#0F172A',
    paddingVertical: 0,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E2E8F0',
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 12,
  },
  option: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 4,
  },
  groupedOption: {
    paddingLeft: 18,
  },
  sectionHeader: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  sectionHeaderText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: '#64748B',
  },
  selected: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FED7AA',
  },
  optionText: {
    flex: 1,
    fontFamily: 'Outfit_500Medium',
    fontSize: 14.5,
    color: '#334155',
  },
  selectedText: {
    fontFamily: 'Outfit_600SemiBold',
    color: '#C2410C',
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13.5,
    color: '#64748B',
  },
});
