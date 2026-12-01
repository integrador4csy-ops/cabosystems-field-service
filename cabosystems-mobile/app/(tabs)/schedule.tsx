import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderKanban,
  FolderOpen,
  MapPin,
  Search,
  X,
} from 'lucide-react-native';
import { HeaderCaboSystems, useHeaderHeight } from '@/components/HeaderCaboSystems';
import { BorderRadius, Colors, Spacing } from '@/constants/Theme';
import { BOTTOM_BAR_HEIGHT, BOTTOM_BAR_MIN_INSET } from '@/constants/NavigationLayout';
import { useProjects } from '@/lib/projects';
import { useTranslation } from '@/lib/i18n';
import type { Project } from '@/types/database';

const villaLabel = (project: Project) => project.villa || project.unidad || '';

function ProjectRow({
  project,
  divided,
  onPress,
}: {
  project: Project;
  divided: boolean;
  onPress: () => void;
}) {
  const hasLocation = project.latitud != null && project.longitud != null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={villaLabel(project)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.projectRow,
        divided && styles.projectRowBorder,
        pressed && styles.projectRowPressed,
      ]}
    >
      <View style={styles.projectInfo}>
        <Text numberOfLines={1} style={styles.villaName}>
          {villaLabel(project)}
        </Text>
        {(project.cliente || project.numero_proyecto) ? (
          <Text numberOfLines={1} style={styles.villaMeta}>
            {[project.numero_proyecto, project.cliente].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      <View style={styles.rowRight}>
        {hasLocation && (
          <View style={styles.pinBadge}>
            <MapPin size={13} color={Colors.primary} />
          </View>
        )}
        <ChevronRight size={18} color={Colors.textDisabled} />
      </View>
    </Pressable>
  );
}

/**
 * Carpeta de un desarrollo: la cabecera es la carpeta y las villas viven dentro.
 * Cerrada muestra un adelanto de las villas para no tener que abrirla a ciegas.
 */
function FolderSection({
  title,
  villas,
  open,
  onToggle,
  onOpenProject,
}: {
  title: string;
  villas: Project[];
  open: boolean;
  onToggle: () => void;
  onOpenProject: (project: Project) => void;
}) {
  const turn = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    turn.value = withTiming(open ? 1 : 0, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [open, turn]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.value * 180}deg` }],
  }));

  const preview = villas.map(villaLabel).filter(Boolean).join(' · ');

  return (
    <View style={[styles.folder, open && styles.folderOpen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => [
          styles.folderHeader,
          pressed && styles.folderHeaderPressed,
        ]}
      >
        <View style={[styles.folderIcon, open && styles.folderIconOpen]}>
          {open ? (
            <FolderOpen size={19} color={Colors.primary} strokeWidth={2} />
          ) : (
            <Folder size={19} color={Colors.brandSlate} strokeWidth={2} />
          )}
        </View>
        <View style={styles.folderInfo}>
          <Text numberOfLines={1} style={styles.folderTitle}>{title}</Text>
          {!open && preview ? (
            <Text numberOfLines={1} style={styles.folderPreview}>{preview}</Text>
          ) : null}
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{villas.length}</Text>
        </View>
        <Animated.View style={chevronStyle}>
          <ChevronDown size={18} color={Colors.textSecondary} />
        </Animated.View>
      </Pressable>

      {open && (
        <View style={styles.folderBody}>
          {villas.map((project, idx) => (
            <ProjectRow
              key={project.id}
              project={project}
              divided={idx > 0}
              onPress={() => onOpenProject(project)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

export default function ProjectsTabScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { projects, loading, refreshProjects } = useProjects();
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  // Sin entrada = carpeta cerrada; durante la búsqueda se abren salvo que el
  // usuario las cierre a mano.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const isSearching = search.trim().length > 0;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshProjects();
    } finally {
      setRefreshing(false);
    }
  }, [refreshProjects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        (p.villa || '').toLowerCase().includes(q) ||
        (p.desarrollo || '').toLowerCase().includes(q) ||
        (p.cliente || '').toLowerCase().includes(q) ||
        (p.numero_proyecto || '').toLowerCase().includes(q),
    );
  }, [projects, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, Project[]>();
    for (const p of filtered) {
      const key = p.desarrollo || 'General';
      const list = map.get(key);
      if (list) list.push(p);
      else map.set(key, [p]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const isOpen = useCallback(
    (desarrollo: string) => (isSearching ? expanded[desarrollo] !== false : expanded[desarrollo] === true),
    [expanded, isSearching]
  );

  const toggleFolder = useCallback(
    (desarrollo: string) => {
      const next = !isOpen(desarrollo);
      setExpanded(prev => ({ ...prev, [desarrollo]: next }));
    },
    [isOpen]
  );

  const openProject = useCallback(
    (project: Project) => {
      router.push({ pathname: '/project/[id]' as any, params: { id: project.id } });
    },
    [router]
  );

  return (
    <View style={styles.container}>
      <HeaderCaboSystems seamless showProjectSelector={false} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingTop: headerHeight + Spacing.sm,
          paddingBottom: Math.max(insets.bottom, BOTTOM_BAR_MIN_INSET) + BOTTOM_BAR_HEIGHT + Spacing.lg,
          paddingHorizontal: Spacing.md,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
      >
        <View style={styles.searchBox}>
          <Search size={17} color={Colors.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('projects.searchPlaceholder')}
            placeholderTextColor={Colors.textDisabled}
            style={styles.searchInput}
          />
          {search.length > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setSearch('')}
              hitSlop={8}
            >
              <X size={16} color={Colors.textSecondary} />
            </Pressable>
          )}
        </View>

        {loading && projects.length === 0 ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator size="small" color={Colors.primary} />
          </View>
        ) : grouped.length === 0 ? (
          <View style={styles.emptyBox}>
            <FolderKanban size={32} color={Colors.textDisabled} />
            <Text style={styles.emptyText}>{t('projects.empty')}</Text>
          </View>
        ) : (
          <View style={styles.groupsContainer}>
            {grouped.map(([desarrollo, villas]) => (
              <FolderSection
                key={desarrollo}
                title={desarrollo}
                villas={villas}
                open={isOpen(desarrollo)}
                onToggle={() => toggleFolder(desarrollo)}
                onOpenProject={openProject}
              />
            ))}
          </View>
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
  scroll: {
    flex: 1,
  },
  headerBlock: {
    marginBottom: Spacing.md,
  },
  title: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 22,
    color: Colors.text,
  },
  subtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(52,62,72,0.04)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(52,62,72,0.12)',
    paddingHorizontal: 14,
    height: 44,
    marginBottom: Spacing.lg,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: '#000000',
    paddingVertical: 0,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 10,
  },
  emptyText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
    color: 'rgba(52,62,72,0.7)',
  },
  groupsContainer: {
    gap: 10,
  },
  folder: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(52,62,72,0.12)',
    overflow: 'hidden',
  },
  folderOpen: {
    borderColor: 'rgba(52,62,72,0.18)',
  },
  folderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  folderHeaderPressed: {
    backgroundColor: 'rgba(52,62,72,0.04)',
  },
  folderIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(52,62,72,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderIconOpen: {
    backgroundColor: 'rgba(247,140,38,0.14)',
  },
  folderInfo: {
    flex: 1,
    gap: 2,
  },
  folderTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15.5,
    color: '#000000',
    letterSpacing: -0.2,
  },
  folderPreview: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12.5,
    color: 'rgba(52,62,72,0.62)',
  },
  countBadge: {
    backgroundColor: 'rgba(52,62,72,0.06)',
    borderRadius: 999,
    minWidth: 26,
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  countText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    color: '#343e48',
  },
  folderBody: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(52,62,72,0.10)',
    backgroundColor: '#FFFFFF',
  },
  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  projectRowBorder: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(52,62,72,0.08)',
  },
  projectRowPressed: {
    backgroundColor: 'rgba(52,62,72,0.04)',
  },
  projectInfo: {
    flex: 1,
    gap: 2,
  },
  villaName: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    color: '#000000',
  },
  villaMeta: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12.5,
    color: 'rgba(52,62,72,0.7)',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pinBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(247,140,38,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
