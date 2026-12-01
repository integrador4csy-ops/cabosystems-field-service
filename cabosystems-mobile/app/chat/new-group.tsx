import { getRoleLabel } from '@/lib/localization';
import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { pickImageSafe } from '@/lib/mediaPicker';
import {
  Camera,
  Check,
  MapPin,
  Search,
  Users,
  Video,
  X,
} from 'lucide-react-native';
import { Colors, Spacing } from '@/constants/Theme';
import { useAuth } from '@/lib/auth';
import { createChatGroup, getAllProfilesForInvite } from '@/lib/chatApi';
import { getMyProjects } from '@/lib/api';
import { TaskFilterSelect } from '@/components/TaskFilterSelect';
import type { Profile, Project } from '@/types/database';

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export default function NewGroupScreen() {
  const { t: tr } = useInterfaceTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();

  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fotoUri, setFotoUri] = useState<string | null>(null);
  const [soloMultimedia, setSoloMultimedia] = useState(false);

  const [availableProjects, setAvailableProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [availableProfiles, setAvailableProfiles] = useState<Profile[]>([]);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (profile && profile.rol !== 'admin' && profile.rol !== 'supervisor_instalacion' && !__DEV__) {
      Alert.alert(tr('Acceso Restringido'), tr('Solo los administradores pueden crear grupos de trabajo.'));
      router.back();
    }
  }, [profile]);

  useEffect(() => {
    void loadProfiles();
    getMyProjects()
      .then(setAvailableProjects)
      .catch((err) => console.error('Error loading projects for new group:', err));
  }, []);

  const loadProfiles = async () => {
    try {
      setLoadingProfiles(true);
      const data = await getAllProfilesForInvite();
      setAvailableProfiles(data.filter((p) => p.id !== profile?.id));
    } catch (err) {
      console.error('Error loading profiles for group:', err);
    } finally {
      setLoadingProfiles(false);
    }
  };

  const handlePickPhoto = async () => {
    const uri = await pickImageSafe({
      mediaTypes: 'images',
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (uri) setFotoUri(uri);
  };

  const toggleSelectMember = (id: string) => {
    setSelectedProfileIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateGroup = async () => {
    if (!nombre.trim()) {
      Alert.alert(tr('Nombre requerido'), tr('Por favor ingresa un nombre para el grupo de trabajo.'));
      return;
    }
    if (!profile?.id) return;

    try {
      setCreating(true);
      const newGroup = await createChatGroup({
        nombre,
        descripcion,
        fotoUri,
        solo_multimedia: soloMultimedia,
        proyecto_id: selectedProjectId || null,
        creatorId: profile.id,
        memberIds: selectedProfileIds,
      });

      Alert.alert(tr('Grupo Creado'), tr('El grupo fue creado exitosamente.'), [
        {
          text: tr('Entrar al Chat'),
          onPress: () => router.replace(('/chat/' + newGroup.id) as any),
        },
      ]);
    } catch (err: any) {
      console.error('Error creating group:', err);
      Alert.alert(tr('Error'), tr(err?.message || tr('Ocurrió un error al crear el grupo.')));
    } finally {
      setCreating(false);
    }
  };

  const projectOptions = useMemo(
    () => [
      { value: '', label: tr('Ninguna (Chat general)') },
      ...availableProjects.map((p) => ({
        value: p.id,
        label: `${p.desarrollo} · ${p.villa || p.unidad}`,
      })),
    ],
    [availableProjects, tr]
  );

  const filteredProfiles = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    if (!q) return availableProfiles;
    return availableProfiles.filter((p) => {
      const hay = normalizeSearch(`${p.nombre || ''} ${p.rol || ''} ${getRoleLabel(p.rol, tr)}`);
      return hay.includes(q);
    });
  }, [availableProfiles, searchQuery, tr]);

  return (
    <View style={styles.container}>
      {/* Google Calendar Style Modal Top Bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topRow}>
          <Text style={styles.headerTitle}>{tr('Nuevo grupo')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('Cerrar')}
            onPress={() => {
              if (!creating) router.back();
            }}
            style={({ pressed }) => [styles.closeBtn, pressed && { backgroundColor: '#E2E8F0' }]}
            hitSlop={10}
          >
            <X size={18} color="#475569" />
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header Block: Photo Picker + Name & Description */}
          <View style={styles.identityHeader}>
            <Pressable style={styles.photoBox} onPress={handlePickPhoto}>
              {fotoUri ? (
                <Image source={{ uri: fotoUri }} style={styles.groupAvatar} contentFit="cover" />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Camera size={22} color="#64748B" />
                  <Text style={styles.photoText}>{tr('FOTO')}</Text>
                </View>
              )}
            </Pressable>

            <View style={styles.inputsColumn}>
              <TextInput
                style={styles.nameInput}
                placeholder={tr('Nombre del grupo...')}
                placeholderTextColor="#94A3B8"
                value={nombre}
                onChangeText={setNombre}
                maxLength={50}
              />
              <TextInput
                style={styles.descInput}
                placeholder={tr('Descripción u objetivo del grupo...')}
                placeholderTextColor="#94A3B8"
                value={descripcion}
                onChangeText={setDescripcion}
                maxLength={120}
              />
            </View>
          </View>

          <View style={styles.divider} />

          {/* Row 1: Villa vinculada (searchable) */}
          <View style={styles.gcalRow}>
            <View style={styles.rowIcon}>
              <MapPin size={18} color="#64748B" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowLabel}>{tr('Villa vinculada (opcional)')}</Text>
              <TaskFilterSelect
                label={tr('Villa vinculada')}
                value={selectedProjectId || ''}
                options={projectOptions}
                onChange={(val) => setSelectedProjectId(val ? val : null)}
                searchable
                searchPlaceholder={tr('Buscar villa o desarrollo...')}
              />
              <Text style={styles.rowHint}>
                {tr('Solo puedes vincular villas que tienes permitido consultar.')}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Row 2: Modo Solo Multimedia */}
          <View style={styles.gcalRow}>
            <View style={styles.rowIcon}>
              <Video size={18} color="#64748B" />
            </View>
            <View style={styles.switchRowContent}>
              <View style={styles.switchInfo}>
                <Text style={styles.switchLabel}>{tr('Modo Solo Multimedia')}</Text>
                <Text style={styles.rowHint}>
                  {tr('Los técnicos solo podrán enviar fotos y videos (bloquea mensajes de texto).')}
                </Text>
              </View>
              <Switch
                value={soloMultimedia}
                onValueChange={setSoloMultimedia}
                trackColor={{ false: '#CBD5E1', true: Colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          <View style={styles.divider} />

          {/* Row 3: Invitar Miembros */}
          <View style={styles.gcalRow}>
            <View style={styles.rowIcon}>
              <Users size={18} color="#64748B" />
            </View>
            <View style={styles.rowContent}>
              <View style={styles.membersHeaderRow}>
                <Text style={styles.rowLabel}>{tr('Invitar miembros')}</Text>
                <View style={styles.countPill}>
                  <Text style={styles.countPillText}>{selectedProfileIds.length}</Text>
                </View>
              </View>

              <View style={styles.searchBar}>
                <Search size={16} color="#64748B" />
                <TextInput
                  style={styles.searchInput}
                  placeholder={tr('Buscar por nombre o rol...')}
                  placeholderTextColor="#94A3B8"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  returnKeyType="search"
                  autoCorrect={false}
                />
                {searchQuery.length > 0 ? (
                  <Pressable onPress={() => setSearchQuery('')} hitSlop={8} style={styles.clearBtn}>
                    <X size={13} color="#64748B" />
                  </Pressable>
                ) : null}
              </View>

              {loadingProfiles ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="small" color={Colors.primary} />
                  <Text style={styles.loadingText}>{tr('Cargando equipo técnico...')}</Text>
                </View>
              ) : filteredProfiles.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>{tr('No se encontraron usuarios')}</Text>
                </View>
              ) : (
                <View style={styles.profilesList}>
                  {filteredProfiles.map((p) => {
                    const isSelected = selectedProfileIds.includes(p.id);
                    return (
                      <Pressable
                        key={p.id}
                        style={({ pressed }) => [
                          styles.profileItem,
                          isSelected && styles.profileItemSelected,
                          pressed && { backgroundColor: '#F8FAFC' },
                        ]}
                        onPress={() => toggleSelectMember(p.id)}
                      >
                        <View style={[styles.avatarCircle, isSelected && styles.avatarCircleSelected]}>
                          <Text style={[styles.avatarLetter, isSelected && styles.avatarLetterSelected]}>
                            {p.nombre ? p.nombre.charAt(0).toUpperCase() : 'U'}
                          </Text>
                        </View>

                        <View style={styles.profileDetails}>
                          <Text style={[styles.profileName, isSelected && styles.profileNameSelected]} numberOfLines={1}>
                            {p.nombre || tr('Sin nombre')}
                          </Text>
                          <Text style={styles.profileRole} numberOfLines={1}>
                            {getRoleLabel(p.rol, tr)}
                          </Text>
                        </View>

                        <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
                          {isSelected ? <Check size={14} color="#FFFFFF" strokeWidth={2.8} /> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        </ScrollView>

        {/* Google Pill Footer */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <Pressable
            onPress={() => {
              if (!creating) router.back();
            }}
            disabled={creating}
            style={({ pressed }) => [styles.cancelBtn, pressed && { backgroundColor: '#F1F5F9' }]}
          >
            <Text style={styles.cancelBtnText}>{tr('Cancelar')}</Text>
          </Pressable>
          <Pressable
            onPress={handleCreateGroup}
            disabled={creating || !nombre.trim()}
            style={({ pressed }) => [
              styles.saveBtn,
              (!nombre.trim() || creating) && { opacity: 0.5 },
              pressed && { opacity: 0.9 },
            ]}
          >
            {creating ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.saveBtnText}>{tr('Crear grupo')}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingHorizontal: Spacing.lg,
    paddingBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 18,
    color: '#0F172A',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: 28,
  },
  identityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingBottom: 16,
  },
  photoBox: {
    width: 74,
    height: 74,
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  groupAvatar: {
    width: '100%',
    height: '100%',
  },
  photoPlaceholder: {
    alignItems: 'center',
    gap: 3,
  },
  photoText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    color: '#64748B',
  },
  inputsColumn: {
    flex: 1,
    gap: 8,
  },
  nameInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#0F172A',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  descInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#475569',
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 32,
  },
  gcalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 14,
  },
  rowIcon: {
    width: 20,
    paddingTop: 3,
    alignItems: 'center',
  },
  rowContent: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  rowLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
    color: '#475569',
  },
  rowHint: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16,
  },
  switchRowContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchInfo: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#0F172A',
  },
  membersHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countPill: {
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countPillText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    color: '#334155',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 42,
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 2,
  },
  searchInput: {
    flex: 1,
    color: '#0F172A',
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    paddingVertical: 0,
  },
  clearBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profilesList: {
    gap: 6,
    marginTop: 4,
  },
  profileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  profileItemSelected: {
    borderColor: '#FED7AA',
    backgroundColor: '#FFF7ED',
  },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarCircleSelected: {
    backgroundColor: '#FFEDD5',
  },
  avatarLetter: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
    color: '#334155',
  },
  avatarLetterSelected: {
    color: '#C2410C',
  },
  profileDetails: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13.5,
    color: '#0F172A',
  },
  profileNameSelected: {
    color: '#9A3412',
  },
  profileRole: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  loadingBox: {
    paddingVertical: 24,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: '#64748B',
  },
  emptyBox: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
    color: '#64748B',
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
    backgroundColor: '#FFFFFF',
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
