import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Modal, ScrollView, TextInput, useWindowDimensions, Image, Platform, KeyboardAvoidingView } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapPin, X, ChevronDown, Check, Search } from 'lucide-react-native';
import { Colors, Spacing, BorderRadius, Shadow } from '@/constants/Theme';
import { useProjects } from '@/lib/projects';
import type { Project } from '@/types/database';
import { ProfileNavButton } from './ProfileNavButton';
import { NotificationCenter } from './NotificationCenter';

interface HeaderProps {
  seamless?: boolean;
  selectorOnly?: boolean;
  showProjectSelector?: boolean;
  showNotificationCenter?: boolean;
  showProfileButton?: boolean;
  rightAccessory?: React.ReactNode;
  accountAccessory?: React.ReactNode;
  projects?: Project[];
  selectedProjectId?: string;
  onSelectProject?: (project: Project) => void;
  allProjectsSelected?: boolean;
  onSelectAllProjects?: () => void;
}

const LOGO_DARK = require('@/assets/images/Logo-CaboSystems-Field-Service-Dark.png');

export const HEADER_BASE_HEIGHT = 72;

export function useHeaderHeight() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const baseHeight = width >= 768 ? 78 : 72;
  return insets.top + baseHeight;
}

export const CaboSystemsHeaderLogo = React.memo(function CaboSystemsHeaderLogo({
  isTablet = false,
}: {
  isTablet?: boolean;
}) {
  return (
    <View style={styles.logoContainer}>
      <Image
        source={LOGO_DARK}
        style={[styles.logo, isTablet && styles.logoTablet]}
        resizeMode="contain"
      />
    </View>
  );
});

export const HeaderCaboSystems = React.memo(function HeaderCaboSystems({
  seamless = false,
  selectorOnly = false,
  showProjectSelector = true,
  showNotificationCenter = true,
  showProfileButton = true,
  rightAccessory,
  accountAccessory,
  projects: propProjects,
  selectedProjectId: propSelectedProjectId,
  onSelectProject: propOnSelectProject,
  allProjectsSelected = false,
  onSelectAllProjects,
}: HeaderProps = {}) {
  const { t: tr } = useInterfaceTranslation();
  const insets = useSafeAreaInsets();
  const context = useProjects();
  const projects = propProjects ?? context.projects;
  const selectedProjectId = propSelectedProjectId ?? context.selectedProjectId;
  const onSelectProject = propOnSelectProject ?? context.setSelectedProject;

  const [visible, setVisible] = useState(false);
  const [villaQuery, setVillaQuery] = useState('');
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;

  useEffect(() => {
    if (!visible) setVillaQuery('');
  }, [visible]);

  const grouped = useMemo(() => {
    if (!visible) return [];
    const normalizedQuery = villaQuery
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const map = new Map<string, Project[]>();
    for (const project of projects) {
      if (normalizedQuery) {
        const hay = `${project.desarrollo || ''} ${project.villa || ''} ${project.unidad || ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (!hay.includes(normalizedQuery)) continue;
      }
      const key = project.desarrollo;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(project);
    }
    return Array.from(map.entries());
  }, [projects, visible, villaQuery]);

  const selected = allProjectsSelected ? undefined : projects.find((p) => p.id === selectedProjectId) ?? projects[0];
  const displayCode = allProjectsSelected ? tr("Todas las villas") : selected?.villa || selected?.unidad || tr("Sin villa");

  return (
    <View style={selectorOnly ? styles.selectorOnlyWrapper : [styles.headerWrapper, seamless && styles.headerSeamless]}>
      <View style={[selectorOnly ? styles.selectorOnlySafeArea : styles.safeArea, { paddingTop: selectorOnly ? 0 : insets.top }]}>
        <View style={[styles.container, isTablet && styles.containerTablet, selectorOnly && styles.selectorOnlyContainer]}>
          {/* Logo Minimalista CSY en Modo Claro */}
          {!selectorOnly && <CaboSystemsHeaderLogo isTablet={isTablet} />}

          {/* Selector de Villa Minimalista */}
          {showProjectSelector && projects.length > 0 && (
            <Pressable
              style={({ pressed }) => [
                styles.selector,
                allProjectsSelected && styles.selectorAll,
                isTablet && styles.selectorTablet,
                selected && styles.selectorActive,
                selectorOnly && styles.selectorOnlyButton,
                pressed && (selected ? styles.selectorActivePressed : styles.selectorPressed),
              ]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={tr('Filtrar por villa: {value0}', {value0: displayCode})}
              accessibilityState={{ expanded: visible }}
              onPress={() => setVisible(true)}
            >
              {!selectorOnly && <View style={[styles.selectorPinBox, selected && styles.selectorPinBoxActive]}>
                <MapPin color={Colors.brandSlate} size={14} strokeWidth={2.5} />
              </View>}
              <Text
                style={[
                  styles.selectorText,
                  isTablet && styles.selectorTextTablet,
                  selected && styles.selectorTextActive,
                  selectorOnly && styles.selectorOnlyText,
                ]}
                numberOfLines={selectorOnly ? 1 : allProjectsSelected ? 2 : 1}
                adjustsFontSizeToFit={selectorOnly}
                minimumFontScale={0.8}
              >
                {displayCode}
              </Text>
              <ChevronDown color={Colors.primary} size={14} strokeWidth={2.2} />
            </Pressable>
          )}
          {!selectorOnly && (
            <View style={styles.accountActions}>
              {rightAccessory}
              {accountAccessory ? accountAccessory : showNotificationCenter ? <NotificationCenter /> : null}
              {showProfileButton ? <ProfileNavButton /> : null}
            </View>
          )}
        </View>
      </View>

      {/* Google-style Bottom Sheet for Villa Selection */}
      {showProjectSelector && visible && (
        <Modal
          visible={visible}
          transparent
          animationType="slide"
          onRequestClose={() => setVisible(false)}
        >
          <KeyboardAvoidingView
            style={styles.modalBackdrop}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} />
            <View style={styles.modalContent} accessibilityViewIsModal>
              <View style={styles.sheetHandleContainer}>
                <View style={styles.sheetHandle} />
              </View>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{tr("Ubicación Activa")}</Text>
                  <Text style={styles.modalSubtitle}>{tr("Selecciona el desarrollo o villa a operar")}</Text>
                </View>
                <Pressable
                  onPress={() => setVisible(false)}
                  style={({ pressed }) => [styles.modalClose, pressed && { opacity: 0.7 }]}
                  hitSlop={10}
                >
                  <X color="#475569" size={18} />
                </Pressable>
              </View>

              <View style={styles.modalSearchWrap}>
                <View style={styles.modalSearchBox}>
                  <Search size={16} color="#64748B" />
                  <TextInput
                    value={villaQuery}
                    onChangeText={setVillaQuery}
                    placeholder={tr('Buscar villa o desarrollo...')}
                    placeholderTextColor="#94A3B8"
                    style={styles.modalSearchInput}
                    returnKeyType="search"
                    autoCorrect={false}
                  />
                  {villaQuery.length > 0 ? (
                    <Pressable onPress={() => setVillaQuery('')} hitSlop={8} style={styles.modalSearchClear}>
                      <X size={14} color="#64748B" />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.modalList}>
                {onSelectAllProjects && !villaQuery.trim() ? <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: allProjectsSelected }}
                  android_ripple={{ color: 'rgba(247, 140, 38, 0.12)' }}
                  style={({ pressed }) => [
                    styles.unitRow,
                    allProjectsSelected && styles.unitRowSelected,
                    Platform.OS !== 'android' && pressed && { opacity: 0.85 },
                  ]}
                  onPress={() => { onSelectAllProjects(); setVisible(false); }}
                >
                  <Text style={[styles.unitCode, allProjectsSelected && styles.unitCodeSelected]}>{tr("Todas las villas")}</Text>
                  {allProjectsSelected ? <Check color="#f78c26" size={18} strokeWidth={2.5} /> : null}
                </Pressable> : null}
                {grouped.length === 0 ? (
                  <View style={styles.emptySearchState}>
                    <Search size={22} color="#94A3B8" />
                    <Text style={styles.emptySearchText}>{tr('Sin resultados')}</Text>
                  </View>
                ) : grouped.map(([desarrollo, units]) => (
                  <View key={desarrollo} style={styles.devSection}>
                    <Text style={styles.devName}>{desarrollo}</Text>
                    {units.map((unit) => {
                      const isSelected = unit.id === selected?.id;
                      const unitName = unit.villa || unit.unidad;
                      return (
                        <Pressable
                          key={unit.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          android_ripple={{ color: 'rgba(247, 140, 38, 0.12)' }}
                          style={({ pressed }) => [
                            styles.unitRow,
                            isSelected && styles.unitRowSelected,
                            Platform.OS !== 'android' && pressed && { opacity: 0.85 },
                          ]}
                          onPress={() => {
                            onSelectProject?.(unit);
                            setVisible(false);
                          }}
                        >
                          <Text style={[styles.unitCode, isSelected && styles.unitCodeSelected]}>
                            {unitName}
                          </Text>
                          {isSelected && <Check color="#f78c26" size={18} strokeWidth={2.5} />}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  selectorOnlyWrapper: { flex: 1, minWidth: 0 },
  selectorOnlySafeArea: { backgroundColor: 'transparent' },
  selectorOnlyContainer: { height: 44, minHeight: 44, paddingLeft: 0, paddingRight: 0 },
  selectorOnlyButton: { flex: 1, width: '100%', maxWidth: '100%', minHeight: 44, paddingHorizontal: 8, borderRadius: 10, gap: 4 },
  selectorOnlyText: { flex: 1, maxWidth: '100%', fontFamily: 'Outfit_500Medium', fontSize: 12 },
  headerWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 50,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    ...Shadow.xs,
  },
  headerSeamless: {
    borderBottomWidth: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    boxShadow: 'none',
  },
  safeArea: {
    backgroundColor: '#FFFFFF',
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 10,
    paddingRight: Spacing.md,
    height: 72,
    minHeight: 72,
  },
  containerTablet: {
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xl,
    height: 78,
    minHeight: 78,
  },
  logoContainer: {
    width: 54,
    height: 54,
    justifyContent: 'center',
    alignItems: 'flex-start',
    marginLeft: 8,
    marginTop: -7,
  },
  logo: {
    width: 54,
    height: 54,
  },
  logoTablet: {
    width: 60,
    height: 60,
  },
  selector: {
    flexShrink: 1,
    maxWidth: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.xs,
  },
  selectorTablet: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 8,
  },
  selectorAll: {
    width: '48%',
    minHeight: 44,
  },
  selectorPressed: {
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderColor: Colors.brandSlate,
    opacity: 0.9,
  },
  selectorActive: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(0,0,0,0.12)',
    ...Shadow.xs,
  },
  selectorActivePressed: {
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderColor: Colors.brandSlate,
    opacity: 0.9,
  },
  selectorPinBox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.04)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectorPinBoxActive: {
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  selectorText: {
    flexShrink: 1,
    fontFamily: 'Outfit_700Bold',
    fontSize: 13.5,
    color: Colors.text,
    letterSpacing: 0.2,
    maxWidth: 140,
  },
  selectorTextActive: {
    color: Colors.brandSlate,
  },
  selectorTextTablet: {
    fontSize: 14,
    maxWidth: 220,
  },
  accountActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 40, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    padding: 0,
  },
  modalContent: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '82%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    paddingBottom: 20,
    ...Shadow.lg,
  },
  sheetHandleContainer: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  modalTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: Colors.text,
  },
  modalSubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalSearchWrap: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 12,
    paddingBottom: 6,
  },
  modalSearchBox: {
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
  modalSearchInput: {
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: '#0F172A',
    paddingVertical: 0,
  },
  modalSearchClear: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalList: {
    paddingVertical: Spacing.xs,
  },
  emptySearchState: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptySearchText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13.5,
    color: '#64748B',
  },
  devSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xs,
  },
  devName: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
    color: Colors.textSecondary,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: Spacing.xs,
  },
  unitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  unitRowSelected: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FED7AA',
  },
  unitCode: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
    color: '#334155',
  },
  unitCodeSelected: {
    color: '#C2410C',
    fontFamily: 'Outfit_600SemiBold',
  },
});
