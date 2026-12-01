import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import { getLocale } from '@/lib/localization';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Keyboard,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  X,
  Zap,
  ZapOff,
  Camera as CameraIcon,
  RotateCcw,
  MapPin,
  Check,
  RefreshCw,
  Send,
  Upload,
  Sparkles,
  Server,
  Cable,
  Building,
  Briefcase,
  ChevronDown,
  Layers,
  AlertCircle,
  Maximize2,
} from 'lucide-react-native';
import { Colors, Spacing, BorderRadius, Shadow } from '@/constants/Theme';
import { BOTTOM_BAR_HEIGHT, BOTTOM_BAR_MIN_INSET } from '@/constants/NavigationLayout';
import { useAuth } from '@/lib/auth';
import { useProjects } from '@/lib/projects';
import {
  uploadEvidencePhoto,
  createFieldRecord,
  getTaskById,
  registerMissingVillaGeofence,
} from '@/lib/api';
import { getLatestOfflineFieldRecord as getLatestFieldRecord, isFieldRecordFromToday, queueFieldRecord } from '@/lib/fieldSync';
import { optimizeEvidencePhoto } from '@/lib/evidencePhoto';
import type { Project } from '@/types/database';
import { HeaderCaboSystems, useHeaderHeight } from '@/components/HeaderCaboSystems';
import { VillaGeofenceRegistrationModal, type GeofenceDraft } from '@/components/VillaGeofenceRegistrationModal';
import { DEFAULT_VILLA_GEOFENCE_RADIUS_METERS, hasVillaCoordinates } from '@/lib/villaGeofence';
import { afterTabPaint } from '@/lib/tabPreparation';

function checkNativeModule(moduleName: string): boolean {
  if (Platform.OS === 'web') return false;
  try {
    if (typeof requireOptionalNativeModule === 'function') {
      return requireOptionalNativeModule(moduleName) != null;
    }
  } catch {
    // ignore
  }
  try {
    return !!((globalThis as any)?.expo?.modules?.[moduleName]);
  } catch {
    return false;
  }
}

const PRESET_EVIDENCES = [
  {
    id: 'rack',
    label: 'Rack / Conmutador',
    icon: Server,
    uri: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?q=80&w=800&auto=format&fit=crop',
  },
  {
    id: 'cable',
    label: 'Cableado y Nodos',
    icon: Cable,
    uri: 'https://images.unsplash.com/photo-1544717305-2782549b5136?q=80&w=800&auto=format&fit=crop',
  },
  {
    id: 'site',
    label: 'Acceso a Sitio',
    icon: Building,
    uri: 'https://images.unsplash.com/photo-1581092335397-9583fe92d232?q=80&w=800&auto=format&fit=crop',
  },
];

interface CameraSectionProps {
  onCapture: (uri: string) => void;
  flash: 'off' | 'on';
  onToggleFlash: () => void;
  fullscreen?: boolean;
  onExpand?: () => void;
}

function FallbackCameraSection({ onCapture }: { onCapture: (uri: string) => void }) {
  const { t: tr } = useInterfaceTranslation();
  const fileInputRef = useRef<any>(null);

  const handleFileChange = (e: any) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      onCapture(url);
    }
  };

  const handleGenerateSamplePhoto = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 640, 480);
        ctx.strokeStyle = '#f78c26';
        ctx.lineWidth = 4;
        ctx.strokeRect(20, 20, 600, 440);
        ctx.strokeStyle = '#343e48';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(320, 20);
        ctx.lineTo(320, 460);
        ctx.moveTo(20, 240);
        ctx.lineTo(620, 240);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('CABOSYSTEMS FIELD EVIDENCE', 40, 60);
        ctx.fillStyle = '#f78c26';
        ctx.font = '14px sans-serif';
        ctx.fillText(tr("FECHA: {value0}", { value0: new Date().toLocaleString() }), 40, 90);
        ctx.fillStyle = '#ffffff';
        ctx.font = '14px sans-serif';
        ctx.fillText(tr("ESTADO: TELEMETRÍA Y COORDENADAS VALID️ADAS"), 40, 120);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        onCapture(dataUrl);
        return;
      }
    }

    // Default remote image for mobile simulator/fallback
    onCapture(PRESET_EVIDENCES[0].uri);
  };

  return (
    <View style={styles.fallbackCaptureContainer}>
      {Platform.OS === 'web' && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
      )}

      <CameraIcon size={38} color={Colors.primary} />
      <Text style={styles.fallbackCaptureTitle}>{tr("Captura de Evidencia Fotográfica")}</Text>
      <Text style={styles.fallbackCaptureSubtitle}>
        {Platform.OS === 'web'
          ? tr("Toma una foto con tu cámara web/móvil o selecciona una evidencia de prueba.")
          : tr("Módulo nativo no disponible en este cliente. Selecciona una evidencia de campo para continuar:")}
      </Text>

      {Platform.OS === 'web' && (
        <Pressable
          style={({ pressed }) => [styles.webButtonPrimary, pressed && { opacity: 0.85 }]}
          onPress={() => {
            if (fileInputRef.current) {
              fileInputRef.current.click();
            }
          }}
        >
          <Upload size={16} color={Colors.textWhite} />
          <Text style={styles.webButtonText}>{tr("Tomar / Subir Foto Local")}</Text>
        </Pressable>
      )}

      <View style={styles.presetsGrid}>
        {PRESET_EVIDENCES.map((preset) => {
          const Icon = preset.icon;
          return (
            <Pressable
              key={preset.id}
              style={({ pressed }) => [styles.presetCard, pressed && { opacity: 0.85 }]}
              onPress={() => onCapture(preset.uri)}
            >
              <Icon size={18} color={Colors.primary} />
              <Text style={styles.presetText} numberOfLines={1}>
                {tr(preset.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        style={({ pressed }) => [styles.sampleButton, pressed && { opacity: 0.85 }]}
        onPress={handleGenerateSamplePhoto}
      >
        <Sparkles size={14} color={Colors.textWhite} />
        <Text style={styles.sampleButtonText}>{tr("Generar Evidencia Telemetría CSY")}</Text>
      </Pressable>
    </View>
  );
}

function NativeCameraViewInner({
  CameraView,
  useCameraPermissions,
  onCapture,
  flash,
  facing,
  setFacing,
  cameraRef,
  fullscreen,
  onExpand,
}: {
  CameraView: any;
  useCameraPermissions: any;
  onCapture: (uri: string) => void;
  flash: 'off' | 'on';
  facing: 'back' | 'front';
  setFacing: (f: 'back' | 'front') => void;
  cameraRef: React.MutableRefObject<any>;
  fullscreen?: boolean;
  onExpand?: () => void;
}) {
  const { t: tr } = useInterfaceTranslation();
  const [permission, requestPermission] = useCameraPermissions ? useCameraPermissions() : [null, null];

  const handleCapture = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
      if (photo?.uri) {
        onCapture(photo.uri);
      }
    } catch (err: any) {
      console.error('Error capturing photo:', err);
      Alert.alert(tr("Error"), tr("No se pudo capturar la fotografía"));
    }
  };

  if (permission && !permission.granted) {
    return (
      <View style={styles.permissionContainer}>
        <CameraIcon size={48} color={Colors.primary} />
        <Text style={styles.permissionTitle}>{tr("Permiso de Cámara Requerido")}</Text>
        <Text style={styles.permissionSubtitle}>{tr("Es necesario capturar evidencia fotográfica para registrar el evento en sitio.")}</Text>
        <Pressable
          style={({ pressed }) => [styles.permissionButton, pressed && { opacity: 0.85 }]}
          onPress={requestPermission}
        >
          <Text style={styles.permissionButtonText}>{tr("Habilitar Cámara")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.cameraContainer, fullscreen && styles.fullscreenCamera]}>
      {permission?.granted ? (
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          enableTorch={flash === 'on'}
        />
      ) : (
        <View style={styles.cameraPlaceholder}>
          <ActivityIndicator color={Colors.primary} size="small" />
        </View>
      )}
      <View style={styles.cameraOverlay} pointerEvents="none">
        <View style={[styles.corner, styles.topLeft]} />
        <View style={[styles.corner, styles.topRight]} />
        <View style={[styles.corner, styles.bottomLeft]} />
        <View style={[styles.corner, styles.bottomRight]} />
      </View>

      <View style={styles.cameraControls}>
        <Pressable
          style={({ pressed }) => [styles.controlButton, pressed && { opacity: 0.7 }]}
          onPress={() => setFacing(facing === 'back' ? 'front' : 'back')}
        >
          <RotateCcw size={22} color={Colors.textWhite} />
          <Text style={styles.controlText}>{tr("GIRAR")}</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.captureButton, pressed && { opacity: 0.8 }]}
          onPress={handleCapture}
          disabled={permission && !permission.granted}
        >
          <View style={styles.captureButtonInner} />
        </Pressable>

        {onExpand ? <Pressable accessibilityRole="button" accessibilityLabel={tr("Abrir cámara a pantalla completa")} onPress={onExpand} style={({ pressed }) => [styles.controlButton, pressed && { opacity: 0.7 }]}>
          <Maximize2 size={22} color={Colors.textWhite} />
          <Text style={styles.controlText} numberOfLines={1}>{tr("AMPLIAR")}</Text>
        </Pressable> : <View style={styles.controlPlaceholder} />}
      </View>
    </View>
  );
}

let cachedCameraModule: { CameraView: any; useCameraPermissions: any } | null | undefined = undefined;

function getCameraModule() {
  if (cachedCameraModule !== undefined) return cachedCameraModule;
  if (!checkNativeModule('ExpoCamera')) {
    cachedCameraModule = null;
    return null;
  }
  try {
    const mod = require('expo-camera');
    if (mod && mod.CameraView && mod.useCameraPermissions) {
      cachedCameraModule = {
        CameraView: mod.CameraView,
        useCameraPermissions: mod.useCameraPermissions,
      };
      return cachedCameraModule;
    }
  } catch {
    // fallback
  }
  cachedCameraModule = null;
  return null;
}

function CameraSection({ onCapture, flash, onToggleFlash, fullscreen, onExpand }: CameraSectionProps) {
  const cameraRef = useRef<any>(null);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const camMod = getCameraModule();

  if (!camMod) {
    return <FallbackCameraSection onCapture={onCapture} />;
  }

  return (
    <NativeCameraViewInner
      CameraView={camMod.CameraView}
      useCameraPermissions={camMod.useCameraPermissions}
      onCapture={onCapture}
      flash={flash}
      facing={facing}
      setFacing={setFacing}
      cameraRef={cameraRef}
      fullscreen={fullscreen}
      onExpand={onExpand}
    />
  );
}

export default function CheckinScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const { t: tr } = useInterfaceTranslation();
  const { id, type } = useLocalSearchParams<{ id: string; type?: string }>();
  const router = useRouter();
  const leaveCheckin = () => {
    if (embedded) router.replace('/(tabs)');
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const [cameraActive, setCameraActive] = useState(false);
  const manualVillaRef = useRef<{ key: string; projectId: string } | null>(null);
  useFocusEffect(useCallback(() => {
    setCameraActive(true);
    return () => { manualVillaRef.current = null; setCameraActive(false); };
  }, []));
  const { user } = useAuth();
  const villaSelectionKey = JSON.stringify([user?.id, id, type]);

  const [isCheckOut, setIsCheckOut] = useState<boolean>(type === 'check_out');
  const { projects, selectedProject, setSelectedProject } = useProjects();
  const [currentProject, setCurrentProject] = useState<Project | null>(() => selectedProject || projects[0] || null);
  const [projectLoading, setProjectLoading] = useState(false);
  const [showVillaModal, setShowVillaModal] = useState(false);

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [cameraFullscreen, setCameraFullscreen] = useState(false);
  useEffect(() => { if (!cameraActive) setCameraFullscreen(false); }, [cameraActive]);
  const [notes, setNotes] = useState('');
  const [flash, setFlash] = useState<'off' | 'on'>('off');

  const [locationCoords, setLocationCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number | null;
  } | null>(null);
  const [locationLoading, setLocationLoading] = useState(true);
  const locationTimestamp = useRef(0);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [geofenceStep, setGeofenceStep] = useState<'closed' | 'prompt' | 'map'>('closed');
  const [pendingSubmissionLocation, setPendingSubmissionLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geofenceDraft, setGeofenceDraft] = useState<GeofenceDraft>({ latitude: 0, longitude: 0, radiusMeters: DEFAULT_VILLA_GEOFENCE_RADIUS_METERS });

  const [feedbackModal, setFeedbackModal] = useState<{
    visible: boolean;
    type: 'success' | 'warning' | 'error';
    title: string;
    message: string;
    onClose?: () => void;
  }>({
    visible: false,
    type: 'success',
    title: '',
    message: '',
  });

  const handleCloseFeedbackModal = () => {
    const callback = feedbackModal.onClose;
    setFeedbackModal((prev) => ({ ...prev, visible: false }));
    if (callback) {
      callback();
    }
  };

  useEffect(() => {
    let mounted = true;
    async function determineTypeAndVilla() {
      if (!cameraActive || !user?.id) return;
      if (!selectedProject && !currentProject) setProjectLoading(true);
      try {
        // 1. Detectar si la siguiente acción es salida o llegada
        if (type) {
          setIsCheckOut(type === 'check_out');
        }

        // 2. Identificar automáticamente el Desarrollo y Villa correspondiente
        const manual = manualVillaRef.current;
        let resolved: Project | null = manual?.key === villaSelectionKey
          ? projects.find(project => project.id === manual.projectId) || null : null;
        if (!resolved && id && id !== 'new' && id !== 'villa') {
          // Buscar si id es directamente el id de un proyecto
          resolved = projects.find((p) => p.id === id) || null;
          // Si no es un id de proyecto, verificar si es un id de tarea
          if (!resolved) {
            try {
              const taskDetail = await getTaskById(String(id));
              if (taskDetail?.proyecto_id) {
                resolved = projects.find((p) => p.id === taskDetail.proyecto_id) || null;
              }
            } catch {
              // no es una tarea
            }
          }
        }

        // Por defecto usar la villa activa de la app (Header / Dashboard) o la primera disponible
        if (!resolved) {
          resolved = selectedProject || projects[0] || null;
        }

        if (mounted) {
          // A user may choose a villa while an earlier route lookup is still pending.
          const latestManual = manualVillaRef.current;
          if (latestManual?.key === villaSelectionKey) {
            resolved = projects.find(project => project.id === latestManual.projectId) || resolved;
          }
          setCurrentProject(resolved);
          if (resolved) {
            setSelectedProject(resolved);
          }
        }

        // 3. Validar estado de check-in / check-out: si llegó otro día se reinicia a check-in
        if (!type || type === 'check_out') {
          const latest = await getLatestFieldRecord(user.id);
          if (mounted && latest) {
            const isToday = typeof isFieldRecordFromToday === 'function' ? isFieldRecordFromToday(latest.fecha_hora) : true;
            if (!isToday || latest.tipo !== 'check_in') {
              setIsCheckOut(false);
            } else if (!type) {
              setIsCheckOut(true);
            }
          } else if (mounted && !type) {
            setIsCheckOut(false);
          }
        }
      } catch (err) {
        console.warn('Error loading checkin context:', err);
      } finally {
        if (mounted) setProjectLoading(false);
      }
    }

    determineTypeAndVilla();
    return () => {
      mounted = false;
    };
  }, [id, type, user?.id, projects, selectedProject?.id, setSelectedProject, cameraActive, villaSelectionKey]);

  const groupedVillas = useMemo(() => {
    const map = new Map<string, Project[]>();
    for (const project of projects) {
      const key = project.desarrollo;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(project);
    }
    return Array.from(map.entries());
  }, [projects]);

  const fetchLocation = useCallback(async () => {
    setLocationLoading(true);
    setLocationError(null);
    try {
      if (Platform.OS === 'web') {
        if (!navigator.geolocation) throw new Error('GPS no disponible en este navegador.');
        const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }));
        locationTimestamp.current = position.timestamp;
        setLocationCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy });
        return position.coords;
      } else {
        if (!checkNativeModule('ExpoLocation')) throw new Error(tr("GPS no disponible. Instala la compilación actual de la app."));
        const Location = require('expo-location') as typeof import('expo-location');
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') throw new Error(tr("Permiso de GPS no concedido."));
        const recent = await Location.getLastKnownPositionAsync({ maxAge: 120000, requiredAccuracy: 150 });
        if (recent && Number.isFinite(recent.coords.latitude) && Number.isFinite(recent.coords.longitude)) {
          locationTimestamp.current = recent.timestamp;
          setLocationCoords(recent.coords);
        }
        const position = recent || await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!Number.isFinite(position.coords.latitude) || !Number.isFinite(position.coords.longitude)) throw new Error(tr("No se pudo obtener una ubicación válida."));
        locationTimestamp.current = position.timestamp;
        setLocationCoords(position.coords);
        return position.coords;
      }
    } catch (error) {
      setLocationError(error instanceof Error ? error.message : tr("No se pudo obtener el GPS. Vuelve a intentarlo."));
      return null;
    } finally { setLocationLoading(false); }
  }, [tr]);

  useEffect(() => {
    if (!cameraActive) return;
    return afterTabPaint(() => {
      void fetchLocation();
    });
  }, [fetchLocation, cameraActive]);

  const handleCapturePhoto = (uri: string) => {
    setPhotoUri(uri);
  };

  const handleRetakePhoto = () => {
    setPhotoUri(null);
  };

  const toggleFlash = () => {
    setFlash((prev) => (prev === 'off' ? 'on' : 'off'));
  };

  const resetCompletedCheck = () => {
    setPhotoUri(null);
    setNotes('');
    setFlash('off');
    setCameraFullscreen(false);
    setPendingSubmissionLocation(null);
    setGeofenceStep('closed');
  };

  const completeSubmission = async (
    submissionLocation: { latitude: number; longitude: number },
    geofence?: GeofenceDraft,
  ) => {
    if (submittingRef.current || !photoUri || !user?.id || !currentProject?.id) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (Platform.OS !== 'web') {
        await queueFieldRecord({
          owner: user.id,
          projectId: currentProject.id,
          photoUri,
          tipo: isCheckOut ? 'check_out' : 'check_in',
          latitude: submissionLocation.latitude,
          longitude: submissionLocation.longitude,
          comments: notes.trim() || null,
          geofence: !isCheckOut ? geofence : undefined,
        });
        resetCompletedCheck();
        setFeedbackModal({
          visible: true,
          type: 'success',
          title: tr('Registro guardado en el dispositivo'),
          message: geofence
            ? tr('El check-in y la geocerca quedaron guardados. Se enviarán automáticamente cuando la app tenga conexión.')
            : tr('La foto, la ubicación y la hora quedaron guardadas. Se enviará automáticamente cuando la app esté abierta y tenga conexión. Puedes consultar los pendientes en el aviso de sincronización.'),
          onClose: leaveCheckin,
        });
        return;
      }

      const timestamp = Date.now();
      const prefix = isCheckOut ? 'checkout' : 'checkin';
      const storagePath = `${prefix}s/${currentProject.id}_${user.id}_${timestamp}.jpg`;
      const optimizedPhoto = await optimizeEvidencePhoto(photoUri);
      let publicUrl: string;
      try {
        publicUrl = await uploadEvidencePhoto(optimizedPhoto, storagePath);
      } finally {
        if (optimizedPhoto && optimizedPhoto !== photoUri && Platform.OS !== 'web') {
          await FileSystem.deleteAsync(optimizedPhoto, { idempotent: true }).catch(() => {});
        }
      }
      const created = await createFieldRecord({
        proyecto_id: currentProject.id,
        tarea_id: null,
        tecnico_id: user.id,
        tipo: isCheckOut ? 'check_out' : 'check_in',
        latitud: submissionLocation.latitude,
        longitud: submissionLocation.longitude,
        foto_url: publicUrl,
        comentarios: notes.trim() ? notes.trim() : null,
      });
      if (!isCheckOut && geofence) {
        await registerMissingVillaGeofence(created.id, currentProject.id, geofence.latitude, geofence.longitude, geofence.radiusMeters);
      }

      const projectVilla = currentProject.villa || currentProject.unidad;
      resetCompletedCheck();
      setFeedbackModal({
        visible: true,
        type: 'success',
        title: isCheckOut ? tr('Check-Out Registrado') : tr('Check-In Registrado'),
        message: isCheckOut
          ? tr('Se registró tu salida de {value0} ({value1}) con éxito.', { value0: projectVilla, value1: currentProject.desarrollo })
          : tr('Se registró tu llegada a {value0} ({value1}) con éxito.', { value0: projectVilla, value1: currentProject.desarrollo }),
        onClose: leaveCheckin,
      });
    } catch (err: any) {
      console.error('Error submitting field record:', err);
      setFeedbackModal({ visible: true, type: 'error', title: tr('Error al Guardar'), message: err?.message || tr('Ocurrió un error al registrar en la base de datos.') });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    if (!photoUri) {
      setFeedbackModal({
        visible: true,
        type: 'warning',
        title: tr("Foto Requerida"),
        message: tr("Debes capturar o seleccionar una evidencia fotográfica."),
      });
      return;
    }

    if (!locationCoords) {
      setFeedbackModal({
        visible: true,
        type: 'warning',
        title: tr("GPS Requerido"),
        message: tr("Se requieren coordenadas GPS válidas para el registro."),
      });
      return;
    }

    if (!user?.id) {
      setFeedbackModal({
        visible: true,
        type: 'error',
        title: tr("Sesión no Válida"),
        message: tr("Sesión no válida o expirada. Por favor vuelve a iniciar sesión."),
      });
      return;
    }

    if (!currentProject?.id) {
      setFeedbackModal({
        visible: true,
        type: 'warning',
        title: tr("Selecciona una Villa"),
        message: tr("No hay una villa seleccionada para asociar el registro."),
      });
      return;
    }

    try {
      const submissionLocation = Date.now() - locationTimestamp.current > 120_000 ? await fetchLocation() : locationCoords;
      if (!submissionLocation) throw new Error(tr("No se pudo validar una ubicación reciente. Comprueba el GPS y vuelve a intentarlo."));
      if (!isCheckOut && !hasVillaCoordinates(currentProject)) {
        const coordinates = { latitude: submissionLocation.latitude, longitude: submissionLocation.longitude };
        setPendingSubmissionLocation(coordinates);
        setGeofenceDraft({ ...coordinates, radiusMeters: DEFAULT_VILLA_GEOFENCE_RADIUS_METERS });
        setGeofenceStep('prompt');
        return;
      }
      await completeSubmission(submissionLocation);
    } catch (err: any) {
      setFeedbackModal({
        visible: true,
        type: 'error',
        title: tr("Error al Guardar"),
        message: err?.message || tr("Ocurrió un error al registrar en la base de datos."),
      });
    }
  };

  const continueWithoutGeofence = () => {
    const location = pendingSubmissionLocation;
    setGeofenceStep('closed');
    setPendingSubmissionLocation(null);
    if (location) void completeSubmission(location);
  };

  const confirmGeofence = () => {
    const location = pendingSubmissionLocation;
    setGeofenceStep('closed');
    setPendingSubmissionLocation(null);
    if (location) void completeSubmission(location, geofenceDraft);
  };

  const submitText = isCheckOut ? tr("Registrar Check-out") : tr("Registrar Check-in");
  const bottomInset = Math.max(insets.bottom, BOTTOM_BAR_MIN_INSET);
  const isReadyToSubmit = Boolean(photoUri && locationCoords && currentProject);
  const showSubmit = isReadyToSubmit || isSubmitting;

  const submitControl = showSubmit ? (
    <Pressable
      style={({ pressed }) => [
        styles.submitButton,
        isSubmitting && styles.submitDisabled,
        pressed && !isSubmitting && { opacity: 0.9 },
      ]}
      onPress={handleSubmit}
      disabled={isSubmitting}
    >
      {isSubmitting ? (
        <>
          <ActivityIndicator size="small" color={Colors.textWhite} />
          <Text style={styles.submitButtonText}>{tr("Guardando registro...")}</Text>
        </>
      ) : (
        <>
          <Send size={18} color={Colors.textWhite} />
          <Text style={styles.submitButtonText}>{submitText}</Text>
        </>
      )}
    </Pressable>
  ) : null;

  return (
    <View style={styles.container}>
      <VillaGeofenceRegistrationModal
        visible={geofenceStep !== 'closed'}
        step={geofenceStep === 'map' ? 'map' : 'prompt'}
        villaName={currentProject ? `${currentProject.villa || currentProject.unidad} · ${currentProject.desarrollo}` : tr('Villa')}
        draft={geofenceDraft}
        onDraftChange={setGeofenceDraft}
        onShowMap={() => setGeofenceStep('map')}
        onUseCurrentLocation={() => pendingSubmissionLocation && setGeofenceDraft((draft) => ({ ...draft, ...pendingSubmissionLocation }))}
        onSkip={continueWithoutGeofence}
        onBack={() => setGeofenceStep('prompt')}
        onConfirm={confirmGeofence}
        saving={isSubmitting}
      />
      <HeaderCaboSystems seamless showProjectSelector={false} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, {
            paddingTop: headerHeight + 8,
            paddingBottom: embedded
              ? (showSubmit ? bottomInset + BOTTOM_BAR_HEIGHT + 92 : bottomInset + BOTTOM_BAR_HEIGHT + 24)
              : Math.max(insets.bottom, Spacing.md),
          }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.cameraWrapper}>
            {photoUri ? (
              <View style={styles.previewContainer}>
                <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={styles.previewBadge}>
                  <Check size={14} color={Colors.textWhite} />
                  <Text style={styles.previewBadgeText}>{tr("EVIDENCIA CAPTURADA")}</Text>
                </View>
                <View style={styles.previewControls}>
                  <Pressable
                    style={({ pressed }) => [styles.retakeButton, pressed && { opacity: 0.8 }]}
                    onPress={handleRetakePhoto}
                  >
                    <RotateCcw size={16} color={Colors.textWhite} />
                    <Text style={styles.retakeText}>{tr("REPETIR / CAMBIAR")}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              cameraActive && !cameraFullscreen ? (
                <CameraSection onCapture={handleCapturePhoto} flash={flash} onToggleFlash={toggleFlash} onExpand={() => setCameraFullscreen(true)} />
              ) : (
                <View style={styles.cameraPlaceholder}>
                  <ActivityIndicator color={Colors.primary} size="small" />
                </View>
              )
            )}
              <Pressable accessibilityRole="button" accessibilityLabel={flash === 'on' ? tr("Apagar flash") : tr("Encender flash")} accessibilityState={{ selected: flash === 'on' }} onPress={toggleFlash} style={[styles.photoToolButton, styles.photoFlashButton]}>
                {flash === 'on' ? <Zap size={21} color="#FFFFFF" /> : <ZapOff size={21} color="#FFFFFF" />}
              </Pressable>
              {photoUri && <Pressable accessibilityRole="button" accessibilityLabel={tr("Abrir cámara a pantalla completa")} onPress={() => setCameraFullscreen(true)} style={[styles.photoToolButton, styles.photoExpandButton]}>
                <Maximize2 size={21} color="#FFFFFF" />
              </Pressable>}
          </View>

          <View style={styles.infoSection}>
            {/* Contexto de la Villa / Proyecto */}
            <View style={styles.taskCard}>
              <View style={styles.taskCardTopRow}>
                <View style={styles.taskCardDevRow}>
                  <View style={styles.taskCardIconBox}>
                    <Building size={16} color={Colors.primary} />
                  </View>
                  <Text style={styles.taskCardHeaderLabel}>
                    {currentProject?.desarrollo || tr("Desarrollo y villa")}
                  </Text>
                </View>

                <View style={styles.taskCardControls}>
                  {locationLoading ? (
                    <View style={styles.gpsStatusIcon} accessibilityLabel={tr("Obteniendo GPS...")}>
                      <ActivityIndicator size="small" color={Colors.primary} />
                    </View>
                  ) : locationCoords ? (
                    <View style={[styles.gpsStatusIcon, styles.gpsStatusIconOk]} accessibilityLabel={tr("GPS listo")}>
                      <MapPin size={15} color="#16A34A" strokeWidth={2.4} />
                    </View>
                  ) : (
                    <Pressable
                      style={({ pressed }) => [
                        styles.gpsStatusIcon,
                        locationError && styles.gpsStatusIconError,
                        pressed && { opacity: 0.7 },
                      ]}
                      onPress={() => { void fetchLocation(); }}
                      accessibilityRole="button"
                      accessibilityLabel={tr("Reintentar GPS")}
                    >
                      <MapPin size={15} color={locationError ? '#DC2626' : '#94A3B8'} strokeWidth={2.2} />
                    </Pressable>
                  )}

                  {projects.length > 1 && (
                    <Pressable
                      style={({ pressed }) => [styles.taskChangeBtn, pressed && { opacity: 0.7 }]}
                      accessibilityRole="button"
                      accessibilityLabel={tr("Cambiar villa")}
                      onPress={() => { Keyboard.dismiss(); setShowVillaModal(true); }}
                    >
                      <Text style={styles.taskChangeBtnText}>{tr("Cambiar")}</Text>
                      <ChevronDown size={13} color="#0F172A" />
                    </Pressable>
                  )}
                </View>
              </View>

              <View style={styles.taskCardDetails}>
                {projectLoading && !currentProject ? (
                  <View style={styles.taskCardLoadingRow}>
                    <ActivityIndicator size="small" color={Colors.primary} />
                    <Text style={styles.taskCardLoadingText}>{tr("Identificando villa...")}</Text>
                  </View>
                ) : currentProject ? (
                  <>
                    <Text style={styles.taskCardTitle}>
                      {currentProject.villa || currentProject.unidad}
                    </Text>
                    <View style={styles.taskCardModeRow}>
                      <View style={styles.taskCardModeDot} />
                      <Text style={styles.taskCardSub}>
                        {isCheckOut ? tr("Check-out de la villa") : tr("Check-in a la villa")}
                      </Text>
                    </View>
                  </>
                ) : (
                  <Text style={styles.taskCardEmptyText}>{tr("Sin villa seleccionada")}</Text>
                )}
              </View>
            </View>

            {projects.length === 0 && !projectLoading && (
              <View style={styles.taskWarningBox}>
                <AlertCircle size={16} color={Colors.primary} />
                <Text style={styles.taskWarningText}>{tr("No se encontraron villas activas registradas en el sistema.")}</Text>
              </View>
            )}

            <View style={styles.notesSection}>
              <Text style={styles.notesLabel}>
                {isCheckOut
                  ? tr("Notas de salida y cierre")
                  : tr("Notas de llegada")}
              </Text>
              <TextInput
                style={styles.notesInput}
                placeholder={
                  isCheckOut
                    ? tr("Villa cerrada, equipos operando y salida del instalador...")
                    : tr('Llegada a la villa, acceso por caseta principal e inicio...')
                }
                placeholderTextColor={Colors.textMuted}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={4}
              />
            </View>
          </View>
          {!embedded && submitControl ? <View style={styles.footer}>{submitControl}</View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
      {embedded && submitControl ? (
        <View style={[styles.embeddedActionDock, { bottom: bottomInset + BOTTOM_BAR_HEIGHT + 8 }]}>
          {submitControl}
        </View>
      ) : null}

      <Modal visible={cameraFullscreen && cameraActive} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setCameraFullscreen(false)}>
        <View style={styles.fullscreenPage}>
          {cameraFullscreen && cameraActive ? <CameraSection fullscreen flash={flash} onToggleFlash={toggleFlash} onCapture={uri => { handleCapturePhoto(uri); setCameraFullscreen(false); }} /> : null}
          <View style={[styles.photoToolbar, { top: insets.top + 12 }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Cerrar cámara completa")} onPress={() => setCameraFullscreen(false)} style={styles.photoToolButton}><X size={23} color="#FFFFFF" /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={flash === 'on' ? tr("Apagar flash") : tr("Encender flash")} onPress={toggleFlash} style={styles.photoToolButton}>{flash === 'on' ? <Zap size={21} color="#FFFFFF" /> : <ZapOff size={21} color="#FFFFFF" />}</Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal de Selección de Desarrollo -> Villa */}
      <Modal
        visible={showVillaModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowVillaModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={tr("Cerrar selección de villa")} onPress={() => setShowVillaModal(false)} />
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalDragPill} />
              <Text style={styles.modalTitle}>{tr("SELECCIONAR VILLA")}</Text>
              <Text style={styles.modalSubtitle}>{tr("Elige la villa donde registrarás tu ")}{isCheckOut ? tr('salida (Check-Out)') : tr('llegada (Check-In)')}:
              </Text>
            </View>

            <ScrollView style={styles.taskListScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {groupedVillas.map(([desarrollo, units]: [string, Project[]]) => (
                <View key={desarrollo} style={styles.devSection}>
                  <Text style={styles.devName}>{desarrollo.toUpperCase()}</Text>
                  {units.map((unit: Project) => {
                    const isSelected = unit.id === currentProject?.id;
                    return (
                      <Pressable
                        key={unit.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        style={({ pressed }) => [
                          styles.taskItemCard,
                          isSelected && styles.taskItemCardSelected,
                          pressed && { opacity: 0.8 },
                        ]}
                        onPress={() => {
                          manualVillaRef.current = { key: villaSelectionKey, projectId: unit.id };
                          setCurrentProject(unit);
                          setSelectedProject(unit);
                          setShowVillaModal(false);
                        }}
                      >
                        <View style={styles.taskItemInfo}>
                          <View style={styles.taskItemRow}>
                            <Building
                              size={15}
                              color={isSelected ? '#FFFFFF' : '#343e48'}
                            />
                            <Text
                              style={[styles.taskItemTitle, isSelected && styles.taskItemTitleSelected]}
                            >
                              {unit.villa || unit.unidad}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.taskItemSubtitle,
                              isSelected && styles.taskItemSubtitleSelected,
                            ]}
                          >
                            {desarrollo}
                          </Text>
                        </View>
                        {isSelected && (
                          <View style={styles.taskItemCheck}>
                            <Check size={16} color="#FFFFFF" strokeWidth={2.5} />
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>

            <Pressable
              style={({ pressed }) => [styles.modalCloseBtn, pressed && { opacity: 0.85 }]}
              onPress={() => setShowVillaModal(false)}
            >
              <Text style={styles.modalCloseBtnText}>{tr("CERRAR")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal de Confirmación / Alerta con Estilo CaboSystems */}
      <Modal
        visible={feedbackModal.visible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseFeedbackModal}
      >
        <View style={styles.feedbackBackdrop}>
          <View style={styles.feedbackCard}>
            <View
              style={[
                styles.feedbackIconCircle,
                feedbackModal.type === 'success' && styles.feedbackIconSuccess,
                feedbackModal.type === 'warning' && styles.feedbackIconWarning,
                feedbackModal.type === 'error' && styles.feedbackIconError,
              ]}
            >
              {feedbackModal.type === 'success' ? (
                <Check size={32} color={Colors.success} strokeWidth={2.8} />
              ) : (
                <AlertCircle
                  size={32}
                  color={feedbackModal.type === 'error' ? Colors.error : Colors.warning}
                  strokeWidth={2.5}
                />
              )}
            </View>

            <Text style={styles.feedbackTitle}>{tr(feedbackModal.title)}</Text>
            <Text style={styles.feedbackMessage}>{tr(feedbackModal.message)}</Text>

            <Pressable
              style={({ pressed }) => [
                styles.feedbackButton,
                pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
              ]}
              onPress={handleCloseFeedbackModal}
            >
              <Text style={styles.feedbackButtonText}>{tr("ENTENDIDO")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fullscreenPage: { flex: 1, backgroundColor: '#000000' },
  fullscreenCamera: { height: '100%' },
  photoToolbar: { position: 'absolute', top: 12, right: 12, left: 12, flexDirection: 'row', justifyContent: 'space-between' },
  photoToolButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  photoFlashButton: { position: 'absolute', top: 12, right: 12 },
  photoExpandButton: { position: 'absolute', bottom: 12, right: 12 },
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  headerWrapper: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    height: 56,
  },
  headerTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: Spacing.xl,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  cameraWrapper: {
    minHeight: 340,
    backgroundColor: '#0F172A',
    marginHorizontal: Spacing.md,
    marginTop: 6,
    marginBottom: 12,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cameraContainer: {
    flex: 1,
    height: 340,
    backgroundColor: '#0F172A',
  },
  cameraPlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFill,
  },
  corner: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderColor: Colors.primary,
  },
  topLeft: {
    top: 20,
    left: 20,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 8,
  },
  topRight: {
    top: 20,
    right: 20,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 8,
  },
  bottomLeft: {
    bottom: 84,
    left: 20,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 8,
  },
  bottomRight: {
    bottom: 84,
    right: 20,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 8,
  },
  cameraControls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.68)',
  },
  controlButton: {
    alignItems: 'center',
    gap: Spacing.xs,
    width: 72,
  },
  controlPlaceholder: {
    width: 72,
  },
  controlText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 10,
    color: Colors.textWhite,
    letterSpacing: 1,
  },
  captureButton: {
    width: 58,
    height: 58,
    borderRadius: BorderRadius.full,
    borderWidth: 4,
    borderColor: Colors.textWhite,
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButtonInner: {
    width: 46,
    height: 46,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.textWhite,
  },
  previewContainer: {
    height: 340,
    position: 'relative',
  },
  previewBadge: {
    position: 'absolute',
    top: Spacing.md,
    left: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 6,
  },
  previewBadgeText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    color: Colors.textWhite,
  },
  previewControls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
  },
  retakeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  retakeText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: Colors.textWhite,
  },
  permissionContainer: {
    height: 340,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
    gap: Spacing.sm,
    backgroundColor: '#0F172A',
  },
  permissionTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: Colors.textWhite,
    textAlign: 'center',
  },
  permissionSubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12.5,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: Spacing.sm,
  },
  permissionButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  permissionButtonText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
    color: Colors.textWhite,
  },
  fallbackCaptureContainer: {
    padding: Spacing.lg,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  fallbackCaptureTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
    color: Colors.textWhite,
    textAlign: 'center',
    marginTop: Spacing.xs,
  },
  fallbackCaptureSubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    maxWidth: 340,
    lineHeight: 17,
  },
  webButtonPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 999,
    marginTop: Spacing.xs,
  },
  webButtonText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: Colors.textWhite,
  },
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
    width: '100%',
  },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 12,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    maxWidth: '48%',
  },
  presetText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    color: Colors.textWhite,
  },
  sampleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(247, 140, 38, 0.5)',
    borderRadius: 999,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    marginTop: Spacing.xs,
  },
  sampleButtonText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    color: Colors.primary,
  },
  infoSection: {
    paddingHorizontal: Spacing.md,
    gap: 12,
  },
  gpsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: Spacing.md,
    borderRadius: 16,
    gap: Spacing.sm,
  },
  gpsIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFF7ED',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gpsIconBoxSuccess: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  gpsDetails: {
    flex: 1,
  },
  gpsHeaderLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    color: '#64748B',
  },
  gpsSuccessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  gpsSuccessText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13.5,
    color: '#0F172A',
  },
  gpsLoadingText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  gpsErrorText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    color: Colors.primary,
    marginTop: 2,
  },
  refreshGpsButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
  },
  notesSection: {
    gap: 6,
  },
  notesLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#64748B',
    marginLeft: 2,
  },
  notesInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: '#0F172A',
    minHeight: 86,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  footer: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  embeddedActionDock: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    zIndex: 20,
    backgroundColor: 'transparent',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    borderRadius: 14,
    minHeight: 52,
    paddingVertical: 12,
    gap: Spacing.sm,
  },
  submitDisabled: {
    opacity: 0.45,
  },
  submitButtonText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
    color: Colors.textWhite,
  },
  taskCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  taskCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  taskCardDevRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  taskCardIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  taskCardDetails: {
    width: '100%',
    gap: 3,
  },
  taskCardHeaderLabel: {
    flex: 1,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
    color: Colors.primary,
  },
  taskCardTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 17,
    lineHeight: 23,
    color: '#0F172A',
  },
  taskCardModeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  taskCardModeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.primary },
  taskCardSub: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
    lineHeight: 18,
    color: '#64748B',
  },
  taskCardLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 4,
  },
  taskCardLoadingText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: '#64748B',
  },
  taskCardEmptyText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: '#64748B',
  },
  taskCardControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  gpsStatusIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsStatusIconOk: {
    backgroundColor: '#F0FDF4',
  },
  gpsStatusIconError: {
    backgroundColor: '#FEF2F2',
  },
  taskChangeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 32,
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  taskChangeBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#0F172A',
  },
  taskWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: Spacing.sm,
  },
  taskWarningText: {
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: 12.5,
    color: '#92400E',
    lineHeight: 17,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    maxHeight: '75%',
  },
  modalHeader: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  modalDragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    marginBottom: Spacing.sm,
  },
  modalTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: '#0F172A',
  },
  modalSubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
    textAlign: 'center',
  },
  taskListScroll: {
    marginVertical: Spacing.sm,
  },
  devSection: {
    marginBottom: Spacing.md,
  },
  devName: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: Spacing.xs,
    paddingLeft: Spacing.xs,
  },
  taskItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: Spacing.sm,
  },
  taskItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  taskItemCardSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primary,
  },
  taskItemInfo: {
    flex: 1,
  },
  taskItemTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#0F172A',
  },
  taskItemTitleSelected: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_700Bold',
  },
  taskItemSubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  taskItemSubtitleSelected: {
    color: 'rgba(255, 255, 255, 0.88)',
  },
  taskItemCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseBtn: {
    paddingVertical: 14,
    alignItems: 'center',
    borderRadius: 14,
    backgroundColor: Colors.primary,
    marginTop: Spacing.xs,
  },
  modalCloseBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#FFFFFF',
  },
  feedbackBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 28,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  feedbackIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  feedbackIconSuccess: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  feedbackIconWarning: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  feedbackIconError: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  feedbackTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 18,
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  feedbackMessage: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 24,
    paddingHorizontal: Spacing.xs,
  },
  feedbackButton: {
    width: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 14,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  feedbackButtonText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
    color: '#FFFFFF',
  },
});
