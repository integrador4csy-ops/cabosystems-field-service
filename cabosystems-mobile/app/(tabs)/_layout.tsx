import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  BackHandler,
  Pressable,
  StyleSheet,
  View,
  Text,
  useWindowDimensions,
} from 'react-native';
import {
  ClipboardList,
  Folder,
  Camera,
  MapPinned,
  MessageSquare,
  Users,
} from 'lucide-react-native';
import { Tabs, useRouter, useSegments, usePathname, useFocusEffect } from 'expo-router';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { orderTabBarState } from '@/lib/tabBarOrder';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Animation } from '@/constants/Theme';
import { BOTTOM_BAR_HEIGHT, BOTTOM_BAR_MIN_INSET } from '@/constants/NavigationLayout';
import { useAuth } from '@/lib/auth';
import { useProjects } from '@/lib/projects';
import { getLatestOfflineFieldRecord as getLatestFieldRecord, isFieldRecordFromToday, subscribeFieldSync } from '@/lib/fieldSync';
import { startForegroundPolling } from '@/lib/foregroundPolling';
import { useTranslation } from '@/lib/i18n';
import { afterTabPaint, prepareTabs } from '@/lib/tabPreparation';
import { TabStartupProvider, useTabStartup } from '@/lib/tabStartup';
import { startChatBackgroundSync } from '@/lib/chatBackgroundSync';
import { restoreChatRooms } from '@/lib/chatRoomCache';
import { preloadAgendaData } from '@/lib/agendaWindowService';
import { preloadUsersData } from './users';
import { preloadMainTasks } from './index';
import { TrackingMapLayer } from './maps';
import { ConnectedTabBarProvider, ConnectedTabBackground, ConnectedTabButton, ConnectedTabIcon, ConnectedTabLabel, useTabSelect } from '@/components/ConnectedTabBar';



const renderTabBarBackground = () => <ConnectedTabBackground />;

const TabBarIcon = React.memo(function TabBarIcon({
  Icon,
  color,
  focused,
  tab,
}: {
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  color: any;
  focused: boolean;
  tab: string;
}) {
  return (
    <ConnectedTabIcon tab={tab} Icon={Icon} />
  );
});

const TabButton = ({ tab, ...props }: { tab: string } & React.ComponentProps<typeof ConnectedTabButton>) => {
  const selectTab = useTabSelect();
  return (
    <ConnectedTabButton
      {...props}
      onPress={(event) => {
        // Mueve la cápsula en el mismo toque; la navegación llega ~80 ms después.
        selectTab(tab);
        props.onPress?.(event);
      }}
    />
  );
};

const renderTasksButton = (props: any) => <TabButton {...props} tab="index" />;
const renderChatButton = (props: any) => <TabButton {...props} tab="chat" />;
const renderTrackingButton = (props: any) => <TabButton {...props} tab="maps" />;
const renderScheduleButton = (props: any) => <TabButton {...props} tab="schedule" />;

const TasksLabel = ({ children }: any) => <ConnectedTabLabel tab="index">{children}</ConnectedTabLabel>;
const ScheduleLabel = ({ children }: any) => <ConnectedTabLabel tab="schedule">{children}</ConnectedTabLabel>;
const UsersLabel = ({ children }: any) => <ConnectedTabLabel tab="users">{children}</ConnectedTabLabel>;
const ChatLabel = ({ children }: any) => <ConnectedTabLabel tab="chat">{children}</ConnectedTabLabel>;
const MapsLabel = ({ children }: any) => <ConnectedTabLabel tab="maps">{children}</ConnectedTabLabel>;

const renderTabBarLabel = ({ color, children, focused }: any) => (
  <Text
    numberOfLines={1}
    adjustsFontSizeToFit
    minimumFontScale={0.8}
    allowFontScaling={false}
    maxFontSizeMultiplier={1.1}
    style={[styles.tabLabel, { color }, focused && styles.tabLabelActive]}
  >
    {children}
  </Text>
);

const TasksIcon = ({ color, focused }: { color: any; focused: boolean }) => (
  <TabBarIcon tab="index" Icon={ClipboardList} color={color} focused={focused} />
);
const ScheduleIcon = ({ color, focused }: { color: any; focused: boolean }) => (
  <TabBarIcon tab="schedule" Icon={Folder} color={color} focused={focused} />
);
const UsersIcon = ({ color, focused }: { color: any; focused: boolean }) => (
  <TabBarIcon tab="users" Icon={Users} color={color} focused={focused} />
);
const ChatIcon = ({ color, focused }: { color: any; focused: boolean }) => (
  <TabBarIcon tab="chat" Icon={MessageSquare} color={color} focused={focused} />
);
const MapsIcon = ({ color, focused }: { color: any; focused: boolean }) => (
  <TabBarIcon tab="maps" Icon={MapPinned} color={color} focused={focused} />
);

function FloatingActionButton(props: any) {
  const focused = props['aria-selected'] === true || props.accessibilityState?.selected === true;
  const iconColor = focused ? '#FFFFFF' : 'rgba(0,0,0,0.58)';
  const router = useRouter();
  const selectTab = useTabSelect();
  const { user } = useAuth();
  const { selectedProject } = useProjects();
  const { t } = useTranslation();
  const [isHovered, setIsHovered] = useState(false);
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  useEffect(() => {
    let mounted = true;
    setIsCheckedIn(false);
    if (!user?.id) return;
    async function checkStatus() {
      if (!user?.id) return;
      const latest = await getLatestFieldRecord(user.id);
      if (mounted) {
        const isToday = latest ? isFieldRecordFromToday(latest.fecha_hora) : false;
        setIsCheckedIn(latest?.tipo === 'check_in' && isToday);
      }
    }
    const stopPolling = startForegroundPolling(checkStatus, 10000);
    const unsubscribe = subscribeFieldSync(() => {
      void checkStatus().catch(() => {});
    });
    return () => {
      mounted = false;
      stopPolling();
      unsubscribe();
    };
  }, [user?.id]);

  return (
    <View style={[props?.style, styles.fabWrapper]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('profile.checkinCheckout')}
        accessibilityState={{ selected: focused }}
        style={({ pressed }) => [
          styles.fab,
          isHovered && styles.fabHovered,
          pressed && { opacity: 0.85, transform: [{ scale: Animation.pressScale }] },
        ]}
        onHoverIn={() => setIsHovered(true)}
        onHoverOut={() => setIsHovered(false)}
        onPress={() => {
          if (focused) return;
          const targetId = selectedProject?.id || 'villa';
          const checkType = isCheckedIn ? 'check_out' : 'check_in';
          // La cápsula acompaña el toque, no la navegación.
          selectTab('fab');
          router.navigate({ pathname: '/(tabs)/fab', params: { id: targetId, type: checkType } });
        }}
      >
        <ConnectedTabIcon tab="fab" Icon={Camera} size={23} />
        <ConnectedTabLabel tab="fab">{t('nav.checkins')}</ConnectedTabLabel>
        {isCheckedIn && <View style={styles.fabActiveBadge} />}
      </Pressable>
    </View>
  );
}

export default function TabLayout() {
  const { profile } = useAuth();
  return <TabStartupProvider owner={profile?.id || 'anonymous'}><PreparedTabLayout /></TabStartupProvider>;
}

function PreparedTabLayout() {
  const { mainReady, markMainReady } = useTabStartup();

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const pathname = usePathname();
  const { profile } = useAuth();
  const { t } = useTranslation();
  const isAdmin =
    profile?.rol === 'admin' ||
    profile?.rol === 'supervisor_instalacion' ||
    profile?.rol === 'aux_operaciones';
  const tabOrder = useMemo(() => isAdmin ? ['index', 'maps', 'schedule', 'chat'] : ['fab', 'index', 'schedule', 'chat'], [isAdmin]);

  // El mapa de Tracking se monta una sola vez en una capa persistente
  // (TrackingMapLayer) fuera del navegador de pestañas: así el MapView nativo
  // no se destruye al cambiar de pestaña y no hay destello gris al volver.
  // El ref se marca en el mismo render en que la ruta se activa para que la
  // capa aparezca junto con la escena (sin un frame de fondo al descubierto).
  const onMapsRoute = pathname.includes('maps');
  const trackingVisitedRef = useRef(false);
  if (onMapsRoute) trackingVisitedRef.current = true;
  const [trackingWarm, setTrackingWarm] = useState(false);
  const showTrackingLayer = trackingVisitedRef.current || trackingWarm;

  const currentTab = segments[1] || (
    pathname.includes('schedule') ? 'schedule' :
    pathname.includes('chat') ? 'chat' :
    pathname.includes('users') ? 'users' :
    pathname.includes('maps') ? 'maps' :
    pathname.includes('checks') ? 'checks' :
    pathname.includes('fab') ? 'fab' :
    'index'
  );

  const renderScreenLayout = useCallback(({ children }: { children: React.ReactNode }) => (
    <View
      collapsable={false}
      style={styles.tabScene}
    >
      {children}
    </View>
  ), []);


  // SDK 58 queues tab-history reconciliation against stale ancestor keys when
  // opening a stack detail. Keep tab Back behavior explicit and focus-scoped.
  useFocusEffect(useCallback(() => {
    if (currentTab === 'index') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.navigate('/(tabs)');
      return true;
    });
    return () => subscription.remove();
  }, [currentTab, router]));

  useEffect(() => {
    if (!mainReady) return afterTabPaint(markMainReady);
  }, [mainReady, markMainReady]);

  // Precalienta el mapa de Tracking después del primer pintado (solo para
  // roles que ven la pestaña): al entrar la primera vez los tiles ya están
  // cargados en vez del gris del contenedor.
  useEffect(() => {
    if (trackingWarm || !mainReady || !tabOrder.includes('maps')) return;
    const warm = () => setTrackingWarm(true);
    const handle = typeof requestIdleCallback === 'function'
      ? requestIdleCallback(warm, { timeout: 6000 })
      : setTimeout(warm, 4000);
    return () => {
      if (typeof requestIdleCallback === 'function') cancelIdleCallback(handle as any);
      else clearTimeout(handle as any);
    };
  }, [trackingWarm, mainReady, tabOrder]);

  useEffect(() => {
    if (!profile?.activo || !profile.id) return;
    const owner = profile.id;
    const timer = setTimeout(() => {
      void preloadMainTasks(owner);
    }, 1500);
    return () => clearTimeout(timer);
  }, [profile?.id, profile?.activo]);

  useEffect(() => {
    if (!mainReady || !profile?.activo || !profile.id) return;
    const owner = profile.id;
    const stop = prepareTabs([
      async () => { await preloadAgendaData(owner); },
      async () => { await restoreChatRooms(owner); },
      // Preload projects & agenda window data without blocking tab bar
    ], 2);
    return stop;
  }, [mainReady, profile?.id, profile?.activo, isAdmin, router]);

  useEffect(() => {
    if (!mainReady || !profile?.activo || !profile.id) return;
    const owner = profile.id;
    // La sincronización en segundo plano abre 5 canales realtime y sincroniza el
    // histórico completo de cada sala. Se retrasa hasta que el hilo JS queda
    // libre para no competir con los primeros frames de la app.
    let stopSync: void | (() => void);
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      stopSync = startChatBackgroundSync(owner);
    };
    const handle = typeof requestIdleCallback === 'function'
      ? requestIdleCallback(start, { timeout: 4000 })
      : setTimeout(start, 2500);
    return () => {
      cancelled = true;
      if (typeof requestIdleCallback === 'function') cancelIdleCallback(handle as any);
      else clearTimeout(handle as any);
      if (typeof stopSync === 'function') stopSync();
    };
  }, [mainReady, profile?.id, profile?.activo]);
  // The registry follows Expo's seeded order; the bar keeps the product's visual order.
  // La cápsula se alimenta del estado real del navegador (props.state), no de useSegments():
  // useSegments() se actualiza un ciclo tarde y dejaba la cápsula un pestaña por detrás
  // del contenido mostrado.
  const renderOrderedTabBar = useCallback((props: BottomTabBarProps) => {
    const ordered = orderTabBarState(props.state, tabOrder);
    const focusedRoute = ordered.routes[ordered.index]?.name ?? '';
    return (
      <>
        {/* La capa de Tracking se dibuja después de las escenas y antes de la
            barra: el mapa queda tibio entre pestañas sin tapar los botones. */}
        {showTrackingLayer ? <TrackingMapLayer active={onMapsRoute} /> : null}
        <ConnectedTabBarProvider tabs={tabOrder} activeTab={focusedRoute}>
          <BottomTabBar {...props} state={ordered} />
        </ConnectedTabBarProvider>
      </>
    );
  }, [tabOrder, showTrackingLayer, onMapsRoute]);
  const bottomInset = Math.max(insets.bottom, BOTTOM_BAR_MIN_INSET);
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 600;
  const maxBarWidth = isTablet ? 560 : windowWidth;
  const horizontalMargin = isTablet
    ? Math.max(16, Math.round((windowWidth - maxBarWidth) / 2))
    : (isAdmin ? 12 : 16);

  const tabBarStyle = useMemo(
    () => ({
      position: 'absolute' as const,
      start: horizontalMargin,
      end: horizontalMargin,
      marginHorizontal: 0,
      bottom: bottomInset,
      backgroundColor: 'transparent',
      borderTopWidth: 0,
      borderRadius: 36,
      height: BOTTOM_BAR_HEIGHT,
      paddingTop: 6,
      paddingBottom: 6,
      paddingHorizontal: isAdmin && !isTablet ? 5 : 6,
      overflow: 'visible' as const,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.1,
      shadowRadius: 16,
      elevation: 6,
    }),
    [bottomInset, horizontalMargin, isAdmin, isTablet]
  );

  return (
    <View style={styles.scene}>
      <View style={styles.navigatorLayer}>
        <Tabs
        backBehavior="none"
        tabBar={renderOrderedTabBar}
        // Las escenas inactivas se desmontan: mantenerlas adjuntas (con
        // detachInactiveScreens en false) filtraba ~9 MB nativos por cada
        // cambio de pestaña hasta cerrar la app por OutOfMemory en Expo Go
        // (heap Java de 256 MB). Con el desmontaje activo la fuga baja a
        // ~1,5 MB por cambio. Medido en el Xiaomi 2602BPC18G.
        // Tracking es la excepción: su mapa vive en TrackingMapLayer, fuera
        // del navegador, para no parpadear al entrar a la pestaña.
        detachInactiveScreens={true}
        screenLayout={renderScreenLayout}
        screenOptions={{
          lazy: false,
          animation: 'none',
          sceneStyle: styles.scene,
          tabBarActiveTintColor: '#FFFFFF',
          tabBarActiveBackgroundColor: 'transparent',
          tabBarInactiveTintColor: 'rgba(0,0,0,0.58)',
          tabBarLabelPosition: 'below-icon',
          tabBarLabel: renderTabBarLabel,
          tabBarBackground: renderTabBarBackground,
          tabBarStyle,
          tabBarItemStyle: styles.tabBarItem,
          headerShown: false,
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t('nav.tasks'),
            tabBarIcon: TasksIcon,
            tabBarLabel: TasksLabel,
            tabBarButton: renderTasksButton,
          }}
        />
        <Tabs.Screen
          name="fab"
          options={
            isAdmin
              ? { href: null }
              : {
                  title: t('nav.checkins'),
                  tabBarButton: props => <FloatingActionButton {...props} />,
                }
          }
        />
        <Tabs.Screen
          name="chat"
          options={{
            title: t('nav.chat'),
            tabBarIcon: ChatIcon,
            tabBarLabel: ChatLabel,
            tabBarButton: renderChatButton,
          }}
        />
        <Tabs.Screen
          name="maps"
          options={{
            title: t('nav.tracking'),
            tabBarIcon: MapsIcon,
            tabBarLabel: MapsLabel,
            href: isAdmin ? undefined : null,
            // Expo Router no permite href junto con tabBarButton: solo se
            // inyecta cuando la pestaña está visible.
            tabBarButton: isAdmin ? renderTrackingButton : undefined,
          }}
        />
        <Tabs.Screen
          name="users"
          options={{
            title: t('nav.team'),
            tabBarIcon: UsersIcon,
            tabBarLabel: UsersLabel,
            href: null,
          }}
        />
        <Tabs.Screen
          name="checks"
          options={{ href: null }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: t('nav.profile'),
            lazy: false,
            tabBarItemStyle: { display: 'none' },
            tabBarButton: () => null,
          }}
        />
        <Tabs.Screen
          name="schedule"
          options={{
            title: t('nav.projects'),
            tabBarIcon: ScheduleIcon,
            tabBarLabel: ScheduleLabel,
            tabBarButton: renderScheduleButton,
          }}
        />
      </Tabs>
        </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scene: { flex: 1, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  tabScene: { flex: 1, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  navigatorLayer: { flex: 1 },
  slidingSelection: {
    position: 'absolute',
    left: 8,
    top: 6,
    bottom: 6,
    borderRadius: 28,
    backgroundColor: Colors.primary,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  tabBackground: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 36,
    overflow: 'hidden',
    borderWidth: 0.5,
    borderColor: 'rgba(255,255,255,0.40)',
    backgroundColor: 'transparent',
  },
  barTint: { backgroundColor: '#FFFFFF' },
  tabLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.2,
    includeFontPadding: false,
    textAlign: 'center',
    alignSelf: 'stretch',
    marginTop: 2,
    paddingHorizontal: 0,
  },
  tabLabelActive: {
    fontFamily: 'Outfit_700Bold',
    color: '#FFFFFF',
  },
  tabButton: {
    flex: 1,
    borderRadius: 30,
    padding: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  tabButtonActive: {
    backgroundColor: Colors.primary,
    zIndex: 1,
    elevation: 1,
  },
  tabBarItem: {
    borderRadius: 30,
    overflow: 'visible',
    paddingVertical: 0,
    marginHorizontal: 0,
  },
  iconPill: {
    width: 24,
    height: 24,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabWrapper: {
    flex: 1,
    padding: 0,
    borderRadius: 30,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    overflow: 'visible',
  },
  fab: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fabHovered: {
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  fabActiveBadge: {
    position: 'absolute',
    top: 1,
    right: 1,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#343e48',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
