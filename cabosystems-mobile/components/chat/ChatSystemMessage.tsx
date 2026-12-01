import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import {
  CheckCircle2,
  Play,
  Clock,
  RotateCcw,
  Camera,
  ExternalLink,
  CornerDownRight,
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { ChatPalette as P } from '@/constants/Theme';
import { useTranslation, useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import type { ChatMessage } from '@/types/database';

export function ChatSystemMessage({
  message,
  onImage,
}: {
  message: ChatMessage;
  onImage?: (url: string) => void;
}) {
  const router = useRouter();
  const { t: tr } = useInterfaceTranslation();
  const { language } = useTranslation();
  const meta = message.media_meta;
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);

  useEffect(() => {
    const evidencePath =
      meta?.evidencia_path ||
      (message.media_url?.includes('/') ? message.media_url : null);
    if (!evidencePath) return;

    let isMounted = true;
    supabase.storage
      .from('task-evidence')
      .createSignedUrl(evidencePath, 3600)
      .then(({ data }) => {
        if (isMounted && data?.signedUrl) {
          setEvidenceUrl(data.signedUrl);
        }
      })
      .catch((err) => {
        console.error('Error fetching signed evidence url in mobile:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [meta?.evidencia_path, message.media_url]);

  // Extract task and subtask titles from meta, with fallback to parsing content
  let taskTitle = meta?.task_title;
  let subtaskTitle = meta?.subtask_title;
  let actorName = message.profiles?.nombre
    ? `${message.profiles.nombre} ${message.profiles.apellidos || ''}`.trim()
    : null;

  if (!taskTitle && message.contenido) {
    const subtaskMatch = message.contenido.match(/«([^»]+)»\s+en\s+«([^»]+)»/);
    if (subtaskMatch) {
      subtaskTitle = subtaskMatch[1];
      taskTitle = subtaskMatch[2];
    } else {
      const taskMatch = message.contenido.match(/cambió\s+«([^»]+)»/);
      if (taskMatch) {
        taskTitle = taskMatch[1];
      }
    }
  }

  if (!actorName && message.contenido) {
    const parts = message.contenido.split(/\s+(?:completó|reabrió|cambió|inició)\s+/);
    if (parts.length > 1) {
      actorName = parts[0].trim();
    }
  }

  // Strip accidental enclosing quotes
  taskTitle = taskTitle ? taskTitle.replace(/^[«"']+|[»"']+$/g, '').trim() : '';
  subtaskTitle = subtaskTitle ? subtaskTitle.replace(/^[«"']+|[»"']+$/g, '').trim() : '';

  // Non-task generic system message fallback
  if (!taskTitle && !subtaskTitle && !meta?.task_id) {
    return (
      <View style={styles.container}>
        <View style={styles.genericBadge}>
          <Text style={styles.genericText}>{message.contenido}</Text>
        </View>
      </View>
    );
  }

  const isPhase = meta?.action === 'fase';
  const isSubtask = meta?.action === 'subtarea' || Boolean(subtaskTitle);
  const isSubtaskReopened =
    isSubtask &&
    (meta?.siguiente === 'false' || Boolean(message.contenido?.includes('reabrió')));
  const isSubtaskCompleted = isSubtask && !isSubtaskReopened;

  const isTaskCompleted =
    !isSubtask &&
    (meta?.siguiente === 'completada' ||
      meta?.estado === 'completada' ||
      meta?.siguiente === 'true' ||
      Boolean(message.contenido?.includes('Completada')));

  const isTaskInProgress =
    !isSubtask &&
    (meta?.siguiente === 'en_proceso' ||
      meta?.estado === 'en_proceso' ||
      Boolean(message.contenido?.includes('En Proceso')) ||
      Boolean(message.contenido?.includes('en proceso')));

  let statusConfig = {
    label: tr('Pendiente'),
    icon: <Clock size={12} color="#64748B" />,
    badgeBg: '#F1F5F9',
    badgeColor: '#475569',
  };

  if (isSubtaskReopened) {
    statusConfig = {
      label: tr('Subtarea reabierta'),
      icon: <RotateCcw size={11.5} color="#B45309" />,
      badgeBg: '#FEF3C7',
      badgeColor: '#B45309',
    };
  } else if (isSubtaskCompleted) {
    statusConfig = {
      label: tr('Subtarea completada'),
      icon: <CheckCircle2 size={12} color="#047857" />,
      badgeBg: '#ECFDF5',
      badgeColor: '#047857',
    };
  } else if (isTaskCompleted) {
    statusConfig = {
      label: isPhase
        ? language === 'en'
          ? 'Phase completed'
          : 'Fase completada'
        : tr('Completada'),
      icon: <CheckCircle2 size={12} color="#047857" />,
      badgeBg: '#ECFDF5',
      badgeColor: '#047857',
    };
  } else if (isTaskInProgress) {
    statusConfig = {
      label: tr('En Proceso'),
      icon: <Play size={10} color="#C2410C" fill="#C2410C" />,
      badgeBg: '#FFF7ED',
      badgeColor: '#C2410C',
    };
  }

  const dateFormatted = new Date(message.created_at).toLocaleDateString(
    language === 'es' ? 'es-MX' : 'en-US',
    { day: 'numeric', month: 'short' }
  );

  const timeFormatted = new Date(message.created_at).toLocaleTimeString(
    language === 'es' ? 'es-MX' : 'en-US',
    { hour: '2-digit', minute: '2-digit' }
  );

  const cleanComment = meta?.comentario
    ? meta.comentario.replace(/^[“"']+|[”"']+$/g, '').trim()
    : null;

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        {/* Header: Google-style pill status & timestamp */}
        <View style={styles.header}>
          <View style={[styles.statusBadge, { backgroundColor: statusConfig.badgeBg }]}>
            {statusConfig.icon}
            <Text style={[styles.statusBadgeText, { color: statusConfig.badgeColor }]}>
              {statusConfig.label}
            </Text>
          </View>
          <Text style={styles.timeText}>{timeFormatted}</Text>
        </View>

        {/* Task / Phase & Subtask */}
        <View style={styles.contentBlock}>
          {taskTitle ? (
            <Text style={styles.taskTitle} numberOfLines={2}>
              {taskTitle}
            </Text>
          ) : !subtaskTitle ? (
            <Text style={styles.taskTitle} numberOfLines={3}>
              {message.contenido}
            </Text>
          ) : null}

          {subtaskTitle ? (
            <View style={styles.subtaskRow}>
              <CornerDownRight size={13} color="#64748B" style={styles.subtaskIcon} />
              <Text style={styles.subtaskTitle} numberOfLines={2}>
                {subtaskTitle}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Assignee & date stacked */}
        <View style={styles.metaStack}>
          <Text style={styles.metaText} numberOfLines={1}>
            {actorName || tr('Colaborador')}
          </Text>
          <Text style={styles.dateMetaText} numberOfLines={1}>
            {dateFormatted}
          </Text>
        </View>

        {/* Optional Comment (flat surface without heavy side stripe) */}
        {cleanComment ? (
          <View style={styles.commentBox}>
            <Text style={styles.commentText}>{cleanComment}</Text>
          </View>
        ) : null}

        {/* Optional Evidence Photo */}
        {evidenceUrl ? (
          <Pressable
            onPress={() => onImage?.(evidenceUrl)}
            style={({ pressed }) => [
              styles.evidenceButton,
              pressed && { backgroundColor: '#F1F5F9' },
            ]}
          >
            <Image source={{ uri: evidenceUrl }} style={styles.evidenceImage} />
            <View style={styles.evidenceInfo}>
              <View style={styles.evidenceLabelRow}>
                <Camera size={13} color={P.accent} />
                <Text style={styles.evidenceLabel}>{tr('Ver foto de evidencia')}</Text>
              </View>
            </View>
          </Pressable>
        ) : null}

        {/* Clean borderless text action */}
        {meta?.task_id ? (
          <View style={styles.footerRow}>
            <Pressable
              onPress={() => router.push(`/task/${meta.task_id}`)}
              style={({ pressed }) => [
                styles.taskLinkButton,
                pressed && { backgroundColor: '#FFF7ED' },
              ]}
            >
              <Text style={styles.taskLinkText}>{tr('Ver tarea')}</Text>
              <ExternalLink size={11.5} color={P.accent} />
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    marginVertical: 6,
    paddingHorizontal: 12,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 9999,
  },
  statusBadgeText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    letterSpacing: 0.1,
  },
  timeText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11,
    color: '#94A3B8',
  },
  contentBlock: {
    gap: 3,
  },
  taskTitle: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14.5,
    lineHeight: 20,
    color: '#0F172A',
  },
  subtaskRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 1,
  },
  subtaskIcon: {
    marginTop: 2.5,
  },
  subtaskTitle: {
    flex: 1,
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  metaStack: {
    gap: 1,
  },
  metaText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#475569',
  },
  dateMetaText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11,
    color: '#94A3B8',
  },
  commentBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  commentText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 12.5,
    lineHeight: 17.5,
    color: '#334155',
  },
  evidenceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 6,
    gap: 10,
  },
  evidenceImage: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  evidenceInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  evidenceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  evidenceLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
    color: P.accent,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 1,
  },
  taskLinkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 9999,
  },
  taskLinkText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: P.accent,
  },
  genericBadge: {
    backgroundColor: '#F1F5F9',
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    maxWidth: '90%',
  },
  genericText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
  },
});
