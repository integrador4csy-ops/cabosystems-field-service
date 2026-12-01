import React, { useEffect } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Modal,
  Platform,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Image as ImageIcon, MapPin, BarChart2, FileText } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from '@/lib/i18n';

export interface ChatAttachmentMenuProps {
  visible: boolean;
  onClose: () => void;
  onPickMedia: () => void;
  onShareLocation: () => void;
  onCreatePoll: () => void;
  onPickDocument: () => void;
  bottomOffset?: number;
}

export const ChatAttachmentMenu = React.memo(function ChatAttachmentMenu({
  visible,
  onClose,
  onPickMedia,
  onShareLocation,
  onCreatePoll,
  onPickDocument,
}: ChatAttachmentMenuProps) {
  const { language } = useTranslation();
  const insets = useSafeAreaInsets();
  const isEn = language === 'en';
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      progress.value = withSpring(1, { damping: 22, stiffness: 280, mass: 0.85 });
    } else {
      progress.value = withTiming(0, { duration: 150 });
    }
  }, [visible, progress]);

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 60 }],
  }));

  if (!visible) return null;

  const items = [
    {
      key: 'gallery',
      label: isEn ? 'Gallery' : 'Galería',
      color: '#f78c26',
      icon: ImageIcon,
      onPress: onPickMedia,
    },
    {
      key: 'location',
      label: isEn ? 'Location' : 'Ubicación',
      color: '#f78c26',
      icon: MapPin,
      onPress: onShareLocation,
    },
    {
      key: 'poll',
      label: isEn ? 'Poll' : 'Encuesta',
      color: '#f78c26',
      icon: BarChart2,
      onPress: onCreatePoll,
    },
    {
      key: 'documents',
      label: isEn ? 'Documents' : 'Documentos',
      color: '#f78c26',
      icon: FileText,
      onPress: onPickDocument,
    },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={isEn ? 'Close' : 'Cerrar'}
          accessibilityRole="button"
        />

        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(20, insets.bottom + 14) },
            sheetAnimatedStyle,
          ]}
          accessibilityRole="menu"
        >
          <View style={styles.handle} />

          <View style={styles.grid}>
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="menuitem"
                  accessibilityLabel={item.label}
                  onPress={() => {
                    onClose();
                    item.onPress();
                  }}
                  style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
                >
                  <View style={styles.pill}>
                    <Icon size={22} color={item.color} strokeWidth={2.2} />
                  </View>
                  <Text style={styles.tileLabel} numberOfLines={1}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingHorizontal: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: -6 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
      },
      android: {
        elevation: 16,
      },
      default: {},
    }),
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(52,62,72,0.25)',
    marginBottom: 18,
  },
  grid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
    paddingVertical: 6,
  },
  tile: {
    alignItems: 'center',
    width: 76,
    gap: 8,
  },
  tilePressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
  pill: {
    width: 64,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#f78c26',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 12.5,
    color: '#343e48',
    textAlign: 'center',
  },
});
