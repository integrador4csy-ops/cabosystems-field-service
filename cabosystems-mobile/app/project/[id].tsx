import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import {
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  Flag,
  Link2,
  LocateFixed,
  Lock,
  MapPin,
  Navigation,
  Paperclip,
  Play,
  User,
} from 'lucide-react-native';
import { EqualSegmentedTabs } from '@/components/EqualSegmentedTabs';
import { BorderRadius, Colors, Spacing } from '@/constants/Theme';
import { useProjects } from '@/lib/projects';
import { useAuth } from '@/lib/auth';
import { useTranslation } from '@/lib/i18n';
import {
  getProjectResources,
  getProjectTasks,
  type TaskWithProject,
} from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { isDocumentFile, openDocumentWithChooser } from '@/lib/openDocumentWithChooser';
import {
  distanceBetweenCoordinatesMeters,
  isInsideVillaGeofence,
  villaGeofenceRadius,
} from '@/lib/villaGeofence';
import type { ProyectoRecurso } from '@/types/database';

type ProjectTab = 'tasks' | 'location' | 'resources';

function formatDistance(distanceMeters: number): string {
  return distanceMeters >= 1000
    ? `${(distanceMeters / 1000).toFixed(1)} km`
    : `${Math.round(distanceMeters)} m`;
}

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  if (/^www\.\S+$/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

function isPdfUrl(url: string): boolean {
  return /\.pdf($|[?#])/i.test(url);
}

const STATUS_META: Record<string, { labelEs: string; labelEn: string; color: string; bg: string }> = {
  pendiente: { labelEs: 'Pendiente', labelEn: 'Pending', color: '#475569', bg: '#F1F5F9' },
  en_proceso: { labelEs: 'En proceso', labelEn: 'In progress', color: '#EA580C', bg: '#FFF7ED' },
  completada: { labelEs: 'Completada', labelEn: 'Completed', color: '#15803D', bg: '#F0FDF4' },
};

export default function ProjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { projects } = useProjects();
  const { user, profile } = useAuth();
  const isAdmin = Boolean(profile?.activo && profile?.rol === 'admin');
  const { t, language } = useTranslation();
  const es = language === 'es';

  const project = useMemo(() => projects.find((p) => p.id === id) ?? null, [projects, id]);

  const [activeTab, setActiveTab] = useState<ProjectTab>('tasks');
  const [tasks, setTasks] = useState<TaskWithProject[]>([]);
  const [resources, setResources] = useState<ProyectoRecurso[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [loadingResources, setLoadingResources] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Location check state
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);

  const loadData = useCallback(async (manual = false) => {
    if (!id) return;
    if (manual) setRefreshing(true);
    try {
      const [tasksRes, resourcesRes] = await Promise.all([
        getProjectTasks(id).catch(() => [] as TaskWithProject[]),
        getProjectResources(id).catch(() => [] as ProyectoRecurso[]),
      ]);
      setTasks(tasksRes);
      setResources(resourcesRes);
    } finally {
      setLoadingTasks(false);
      setLoadingResources(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    setLoadingTasks(true);
    setLoadingResources(true);
    setDistanceMeters(null);
    void loadData();
  }, [loadData]);

  const hasCoordinates = project?.latitud != null && project?.longitud != null;

  const handleCheckLocation = useCallback(async () => {
    if (!project || project.latitud == null || project.longitud == null) return;
    setCheckingLocation(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert(t('locations.permissionTitle'), t('locations.permissionMessage'));
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const distance = distanceBetweenCoordinatesMeters(
        { latitude: position.coords.latitude, longitude: position.coords.longitude },
        { latitude: project.latitud, longitude: project.longitud },
      );
      setDistanceMeters(distance);
    } catch {
      Alert.alert(t('locations.errorTitle'), t('locations.locationError'));
    } finally {
      setCheckingLocation(false);
    }
  }, [project, t]);

  const handleOpenMaps = useCallback(async () => {
    if (!project || project.latitud == null || project.longitud == null) return;
    const label = encodeURIComponent(`${project.desarrollo} - ${project.villa || project.unidad || ''}`);
    const url = Platform.select({
      ios: `https://maps.apple.com/?daddr=${project.latitud},${project.longitud}&q=${label}`,
      default: `https://www.google.com/maps/search/?api=1&query=${project.latitud},${project.longitud}`,
    })!;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t('locations.errorTitle'), t('locations.mapsError'));
    }
  }, [project, t]);

  const handleOpenResourceUrl = useCallback(async (url: string, title?: string) => {
    try {
      if (isDocumentFile(title, url)) {
        await openDocumentWithChooser({ url, fileName: title });
      } else {
        await Linking.openURL(url);
      }
    } catch {
      Alert.alert(t('Error'), t('projects.resourceOpenError'));
    }
  }, [t]);

  const handleOpenAttachment = useCallback(async (item: ProyectoRecurso) => {
    try {
      let targetUrl = item.archivo_url ?? null;
      if (!targetUrl && item.archivo_path) {
        const { data: signed, error } = await supabase.storage
          .from('project-resources')
          .createSignedUrl(item.archivo_path, 3600);
        if (error) {
          Alert.alert(t('Error'), error.message || t('projects.resourceOpenError'));
          return;
        }
        targetUrl = signed?.signedUrl ?? null;
      }
      if (!targetUrl) {
        Alert.alert(t('Error'), t('projects.resourceOpenError'));
        return;
      }
      await openDocumentWithChooser({
        url: targetUrl,
        fileName: item.archivo_nombre || item.titulo,
        mimeType: item.archivo_tipo,
      });
    } catch {
      Alert.alert(t('Error'), t('projects.resourceOpenError'));
    }
  }, [t]);

  const geofenceTarget = project && hasCoordinates
    ? {
        latitud: project.latitud!,
        longitud: project.longitud!,
        radio_geocerca_m: project.radio_geocerca_m ?? null,
      }
    : null;

  const isInside = geofenceTarget && distanceMeters !== null
    ? isInsideVillaGeofence(geofenceTarget, distanceMeters)
    : null;

  const projectTabs = useMemo(
    () =>
      [
        { id: 'tasks' as const, label: t('projects.tabTasks'), icon: ClipboardList },
        { id: 'location' as const, label: t('projects.tabLocation'), icon: MapPin },
        { id: 'resources' as const, label: t('projects.tabResources'), icon: Link2 },
      ] as const,
    [t],
  );

  return (
    <View style={styles.container}>
      {/* Clean Hero Header + EqualSegmentedTabs (no back arrow, phone gestures used) */}
      <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
        <View style={styles.headerTextBlock}>
          <Text numberOfLines={1} style={styles.headerDev}>
            {project?.desarrollo || t('projects.title')}
          </Text>
          <Text numberOfLines={1} style={styles.headerTitle}>
            {project?.villa || project?.unidad || '—'}
          </Text>
        </View>

        <View style={styles.tabsWrapper}>
          <EqualSegmentedTabs
            accessibilityLabel={project?.villa || t('projects.title')}
            value={activeTab}
            tabs={projectTabs}
            onChange={setActiveTab}
          />
        </View>
      </View>

      {/* Body */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          padding: Spacing.md,
          paddingBottom: insets.bottom + Spacing.xl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
      >
        {activeTab === 'tasks' && (
          loadingTasks ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="small" color={Colors.primary} />
            </View>
          ) : tasks.length === 0 ? (
            <View style={styles.centerState}>
              <ClipboardList size={32} color={Colors.textDisabled} />
              <Text style={styles.emptyText}>{t('projects.noTasks')}</Text>
            </View>
          ) : (
            <View style={styles.listGap}>
              {tasks.map((task) => {
                const isAssignedToMe = Boolean(user?.id && task.asignado_a === user.id);
                const canProgressTask = isAssignedToMe || isAdmin;
                const meta = STATUS_META[task.estatus] || STATUS_META.pendiente;
                const StatusIcon =
                  task.estatus === 'completada'
                    ? CheckCircle2
                    : task.estatus === 'en_proceso'
                    ? Play
                    : Clock;

                  const priorityLabel =
                    task.prioridad === 'alta'
                      ? es ? 'Alta' : 'High'
                      : task.prioridad === 'baja'
                      ? es ? 'Baja' : 'Low'
                      : es ? 'Media' : 'Medium';
                  const priorityColor =
                    task.prioridad === 'alta' ? '#DC2626' : task.prioridad === 'baja' ? '#475569' : '#D97706';
                  const priorityBg =
                    task.prioridad === 'alta' ? '#FEF2F2' : task.prioridad === 'baja' ? '#F1F5F9' : '#FFFBEB';

                  return (
                  <Pressable
                    key={task.id}
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({
                        pathname: '/task/[id]',
                        params: canProgressTask ? { id: task.id } : { id: task.id, readOnly: '1' },
                      })
                    }
                    style={({ pressed }) => [
                      styles.taskCard,
                      pressed && styles.cardPressed,
                    ]}
                  >
                    <View style={styles.taskTopRow}>
                      <View style={styles.taskLeftChips}>
                        <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
                          <StatusIcon size={12} color={meta.color} />
                          <Text style={[styles.statusText, { color: meta.color }]}>
                            {es ? meta.labelEs : meta.labelEn}
                          </Text>
                        </View>
                        <View style={[styles.statusBadge, { backgroundColor: priorityBg }]}>
                          <Flag size={10} color={priorityColor} />
                          <Text style={[styles.statusText, { color: priorityColor }]}>
                            {priorityLabel}
                          </Text>
                        </View>
                      </View>
                      {!canProgressTask ? (
                        <View style={styles.readOnlyBadge}>
                          <Lock size={11} color={Colors.textSecondary} />
                          <Text style={styles.readOnlyText}>{t('projects.readOnlyTask')}</Text>
                        </View>
                      ) : isAssignedToMe ? (
                        <View style={styles.assignedBadge}>
                          <Text style={styles.assignedText}>{t('projects.assignedToYou')}</Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.taskTitleRow}>
                      <Text style={styles.taskTitle}>{task.titulo}</Text>
                      <ChevronRight size={17} color="#94A3B8" />
                    </View>

                    {task.profiles?.nombre ? (
                      <View style={styles.assigneeRow}>
                        <User size={13} color={Colors.textSecondary} />
                        <Text style={styles.assigneeName}>{task.profiles.nombre}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )
        )}

        {activeTab === 'location' && (
          !hasCoordinates || !geofenceTarget ? (
            <View style={styles.locationCard}>
              <View style={styles.pinRow}>
                <View style={styles.pinBox}>
                  <MapPin size={22} color={Colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.locationTitle}>{t('locations.notConfigured')}</Text>
                  <Text style={styles.locationHelp}>{t('locations.notConfiguredHelp')}</Text>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.locationCard}>
              <View style={styles.pinRow}>
                <View style={styles.pinBox}>
                  <MapPin size={22} color={Colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.locationTitle}>{project?.villa || project?.unidad}</Text>
                  <Text style={styles.locationSubtitle}>{project?.desarrollo}</Text>
                </View>
              </View>

              <View style={styles.geofenceSummary}>
                <View>
                  <Text style={styles.summaryLabel}>{t('locations.geofenceRadius')}</Text>
                  <Text style={styles.summaryValue}>{villaGeofenceRadius(geofenceTarget)} m</Text>
                </View>
                {distanceMeters !== null ? (
                  <View style={styles.distanceBlock}>
                    <Text style={styles.summaryLabel}>{t('locations.distance')}</Text>
                    <Text style={styles.summaryValue}>{formatDistance(distanceMeters)}</Text>
                  </View>
                ) : null}
              </View>

              {isInside !== null ? (
                <View style={[styles.statusBox, isInside ? styles.statusInside : styles.statusOutside]}>
                  <Text style={[styles.statusBoxTitle, isInside ? styles.statusBoxTitleInside : null]}>
                    {isInside ? t('locations.inside') : t('locations.outside')}
                  </Text>
                  <Text style={[styles.statusBoxText, isInside ? styles.statusBoxTextInside : null]}>
                    {isInside ? t('locations.insideHelp') : t('locations.outsideHelp')}
                  </Text>
                </View>
              ) : null}

              <View style={styles.locationActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={checkingLocation}
                  onPress={() => void handleCheckLocation()}
                  style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
                >
                  {checkingLocation ? (
                    <ActivityIndicator size="small" color={Colors.brandSlate} />
                  ) : (
                    <LocateFixed size={18} color={Colors.brandSlate} />
                  )}
                  <Text style={styles.secondaryButtonText}>
                    {checkingLocation ? t('locations.checking') : t('locations.check')}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleOpenMaps()}
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
                >
                  <Navigation size={18} color="#FFFFFF" />
                  <Text style={styles.primaryButtonText}>{t('locations.openMaps')}</Text>
                </Pressable>
              </View>
            </View>
          )
        )}

        {activeTab === 'resources' && (
          loadingResources ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="small" color={Colors.primary} />
            </View>
          ) : resources.length === 0 ? (
            <View style={styles.centerState}>
              <Link2 size={32} color={Colors.textDisabled} />
              <Text style={styles.emptyText}>{t('projects.noResources')}</Text>
            </View>
          ) : (
            <View style={styles.listGap}>
              {resources.map((item) => {
                const url = item.contenido ? normalizeUrl(item.contenido) : null;
                const pdf = (url ? isPdfUrl(url) : false) || (item.archivo_nombre ? isPdfUrl(item.archivo_nombre) : false);

                return (
                  <View key={item.id} style={styles.resourceCard}>
                    <View style={styles.resourceHeader}>
                      {pdf ? (
                        <FileText size={16} color={Colors.primary} />
                      ) : (
                        <Link2 size={16} color={Colors.brandSlate} />
                      )}
                      <Text style={styles.resourceTitle}>{item.titulo}</Text>
                    </View>

                    {url ? (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => void handleOpenResourceUrl(url, item.titulo)}
                        style={({ pressed }) => [
                          styles.resourceLinkBtn,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text numberOfLines={2} style={styles.resourceLinkText}>
                          {item.contenido}
                        </Text>
                        <ExternalLink size={15} color={Colors.primary} />
                      </Pressable>
                    ) : item.contenido ? (
                      <Text style={styles.resourceContent}>{item.contenido}</Text>
                    ) : null}

                    {(item.archivo_path || item.archivo_url) ? (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => void handleOpenAttachment(item)}
                        style={({ pressed }) => [
                          styles.resourceLinkBtn,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Paperclip size={14} color={Colors.primary} />
                        <Text numberOfLines={1} style={styles.resourceLinkText}>
                          {item.archivo_nombre || t('projects.openResource')}
                        </Text>
                        <ExternalLink size={15} color={Colors.primary} />
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
    gap: 12,
  },
  headerTextBlock: {
    gap: 2,
  },
  headerDev: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    color: Colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  headerTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 22,
    color: '#0F172A',
  },
  tabsWrapper: {
    width: '100%',
  },
  scroll: {
    flex: 1,
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 10,
  },
  emptyText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  listGap: {
    gap: 10,
  },
  taskCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 15,
    gap: 8,
  },
  cardPressed: {
    backgroundColor: '#F8FAFC',
  },
  taskTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  taskLeftChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  taskTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  statusText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
  },
  readOnlyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    backgroundColor: Colors.backgroundGray,
  },
  readOnlyText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    color: Colors.textSecondary,
  },
  assignedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    backgroundColor: Colors.primaryLight,
  },
  assignedText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    color: Colors.primary,
  },
  taskTitle: {
    flex: 1,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    color: '#0F172A',
  },
  assigneeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  assigneeName: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: Colors.textSecondary,
  },
  locationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    gap: 14,
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pinBox: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: Colors.text,
  },
  locationSubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  locationHelp: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  geofenceSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: Colors.backgroundGray,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  distanceBlock: {
    alignItems: 'flex-end',
  },
  summaryLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    color: Colors.textSecondary,
  },
  summaryValue: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: Colors.text,
    marginTop: 2,
  },
  statusBox: {
    borderRadius: BorderRadius.md,
    padding: 12,
    borderWidth: 1,
  },
  statusInside: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  statusOutside: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FED7AA',
  },
  statusBoxTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
    color: '#9A3412',
  },
  statusBoxTitleInside: {
    color: '#166534',
  },
  statusBoxText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: '#9A3412',
    marginTop: 2,
  },
  statusBoxTextInside: {
    color: '#166534',
  },
  locationActions: {
    gap: 10,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#FFFFFF',
  },
  secondaryButtonText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: Colors.brandSlate,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.primary,
  },
  primaryButtonText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#FFFFFF',
  },
  buttonPressed: {
    opacity: 0.8,
  },
  resourceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 15,
    gap: 8,
  },
  resourceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resourceTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    color: Colors.text,
    flex: 1,
  },
  resourceLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: Colors.primaryLight,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  resourceLinkText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
    color: Colors.primary,
    flex: 1,
  },
  resourceContent: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
});
