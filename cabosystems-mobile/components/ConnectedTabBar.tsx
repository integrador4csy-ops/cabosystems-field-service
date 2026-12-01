import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Colors } from '@/constants/Theme';

const INK = '#343e48';

/** Reserva lateral de la barra (paddingHorizontal del tab bar). */
const BAR_PADDING = 6;

type Motion = {
  position: SharedValue<number>;
  tabs: readonly string[];
  visible: boolean;
  isTablet: boolean;
  windowWidth: number;
  selectTab: (tab: string) => void;
};

const Context = createContext<Motion | null>(null);

/**
 * Recorrido de la cápsula: duración fija, no muelle. Un muelle tarda más
 * cuanto mayor es la distancia (Tasks -> Chat se sentía lento) y encima
 * acumulaba trabajo con toques rápidos. 240 ms con salida suave se percibe
 * igual de un extremo al otro.
 */
const CAPSULE_TIMING = {
  duration: 240,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
} as const;

const CAPSULE_SPRING = {
  damping: 21,
  stiffness: 170,
  mass: 0.8,
  overshootClamping: true,
  reduceMotion: ReduceMotion.System,
} as const;

export function tabCoverage(position: number, index: number) {
  'worklet';
  if (!Number.isFinite(position)) return 0;
  return Math.max(0, Math.min(1, (0.5 - Math.abs(position - index)) / 0.25));
}

export function ConnectedTabBarProvider({
  activeTab,
  tabs,
  children,
}: {
  activeTab: string;
  tabs: readonly string[];
  children: React.ReactNode;
}) {
  const index = tabs.indexOf(activeTab);
  const position = useSharedValue(Math.max(0, index));
  const target = useRef(Math.max(0, index));
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 600;

  const animateTo = useCallback(
    (next: number) => {
      if (!Number.isFinite(next) || next < 0 || next >= tabs.length) return;
      if (target.current === next) return;
      target.current = next;
      if (typeof cancelAnimation === 'function') cancelAnimation(position);
      position.value = withTiming(next, CAPSULE_TIMING);
    },
    [position, tabs.length]
  );

  // El toque mueve la cápsula de inmediato. Antes solo se movía cuando React ya
  // había procesado la navegación: ~80 ms de espera antes del primer frame.
  const selectTab = useCallback(
    (tab: string) => animateTo(tabs.indexOf(tab)),
    [animateTo, tabs]
  );

  // Sincroniza navegaciones que no vienen de un toque (atrás, enlaces, arranque).
  useLayoutEffect(() => {
    if (index < 0) return;
    animateTo(index);
  }, [index, animateTo]);

  const value = useMemo(
    () => ({ position, tabs, visible: index >= 0, isTablet, windowWidth, selectTab }),
    [position, tabs, index, isTablet, windowWidth, selectTab]
  );
  return <Context value={value}>{children}</Context>;
}

function useMotion() {
  const motion = useContext(Context);
  if (!motion) throw new Error('Connected tab bar requires its provider');
  return motion;
}

/** Mueve la cápsula al instante desde el toque, sin esperar a la navegación. */
export function useTabSelect() {
  return useMotion().selectTab;
}

export function ConnectedTabBackground() {
  const { position, tabs, visible, isTablet, windowWidth } = useMotion();
  const initialWidth = isTablet ? 560 : Math.max(0, windowWidth - 32);
  const [width, setWidth] = useState(initialWidth);

  // Ancho útil disponible para las ranuras de pestañas
  const slot = tabs.length > 0 ? Math.max(0, width - BAR_PADDING * 2) / tabs.length : 0;
  // La cápsula envuelve todo el slot (icono y texto) con un margen horizontal sutil
  const capsuleWidth = Math.max(0, slot - 4);

  const motionStyle = useAnimatedStyle(() => {
    const raw = Number.isFinite(position.value) ? position.value : 0;
    const clamped = Math.max(0, Math.min(tabs.length - 1, raw));
    return {
      transform: [{ translateX: clamped * slot }],
    };
  });

  return (
    <View
      pointerEvents="none"
      style={s.background}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        if (next > 0 && Math.abs(next - width) > 1) setWidth(next);
      }}
    >
      {visible && (
        <Animated.View
          testID="connected-tab-capsule"
          style={[
            s.capsule,
            {
              left: BAR_PADDING + 2,
              width: capsuleWidth,
            },
            motionStyle,
          ]}
        />
      )}
    </View>
  );
}

export function ConnectedTabIcon({
  tab,
  Icon,
  size,
}: {
  tab: string;
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  size?: number;
}) {
  const { position, tabs, visible, isTablet } = useMotion();
  const index = tabs.indexOf(tab);
  const iconSize = size ?? (isTablet ? 24 : (tabs.length >= 5 ? 22 : 23.5));

  const darkStyle = useAnimatedStyle(() => ({
    opacity: visible ? 1 - tabCoverage(position.value, index) : 1,
  }));
  const lightStyle = useAnimatedStyle(() => ({
    opacity: visible ? tabCoverage(position.value, index) : 0,
  }));

  return (
    <View style={s.icon}>
      <Animated.View style={darkStyle}>
        <Icon size={iconSize} color={INK} strokeWidth={2.1} />
      </Animated.View>
      <Animated.View
        testID={`tab-icon-light-${tab}`}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, s.icon, lightStyle]}
      >
        <Icon size={iconSize} color="#FFFFFF" strokeWidth={2.1} />
      </Animated.View>
    </View>
  );
}

export function ConnectedTabLabel({
  tab,
  children,
}: {
  tab: string;
  children: React.ReactNode;
}) {
  const { position, tabs, visible, isTablet } = useMotion();
  const index = tabs.indexOf(tab);
  const isCompact = !isTablet && tabs.length >= 5;

  const motionStyle = useAnimatedStyle(() => {
    const coverage = visible ? tabCoverage(position.value, index) : 0;
    const safeCoverage = Number.isFinite(coverage) ? Math.max(0, Math.min(1, coverage)) : 0;
    return {
      color: interpolateColor(
        safeCoverage,
        [0, 1],
        [INK, '#FFFFFF']
      ),
    };
  });

  const fontStyle = isTablet
    ? (tabs.length >= 5 ? s.labelTabletAdmin : s.labelTabletTechnician)
    : (isCompact ? s.labelCompact : s.labelSpacious);

  return (
    <Animated.Text
      testID={`tab-label-${tab}`}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.8}
      allowFontScaling={false}
      maxFontSizeMultiplier={1.1}
      style={[
        s.label,
        fontStyle,
        motionStyle,
      ]}
    >
      {children}
    </Animated.Text>
  );
}

export function ConnectedTabButton(props: React.ComponentProps<typeof Pressable>) {
  return (
    <Pressable
      android_ripple={{
        color: 'rgba(247, 140, 38, 0.20)',
        borderless: false,
      }}
      {...props}
      style={[
        typeof props.style === 'function' ? undefined : props.style,
        s.button,
      ]}
    />
  );
}

const s = StyleSheet.create({
  background: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 36,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  capsule: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    borderRadius: 26,
    backgroundColor: Colors.primary,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  button: {
    flex: 1,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 4,
  },
  icon: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: 'Outfit_600SemiBold',
    includeFontPadding: false,
    textAlign: 'center',
    marginTop: 2,
    paddingHorizontal: 0,
  },
  labelCompact: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.25,
  },
  labelSpacious: {
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: -0.1,
  },
  labelTabletAdmin: {
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.1,
  },
  labelTabletTechnician: {
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0,
  },
  pressed: {
    opacity: 0.72,
  },
});
