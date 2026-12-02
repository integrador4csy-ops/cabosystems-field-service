import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {
  getTaskById,
  getTaskPermissions,
  getTaskProgressHistory,
  type TaskDetail,
  type TaskProgressActivity,
  type TaskWithProject,
} from './api';

const OFFLINE_TASKS_DIR = `${FileSystem.documentDirectory || FileSystem.cacheDirectory || ''}offline-tasks/`;
const OFFLINE_TASK_MEDIA_DIR = `${OFFLINE_TASKS_DIR}media/`;

interface OfflineTaskBundle {
  task: TaskDetail;
  progress: TaskProgressActivity[];
  downloadedAt: number;
}

let syncing = false;

async function ensureDirs(): Promise<void> {
  if (Platform.OS === 'web' || !OFFLINE_TASKS_DIR) return;
  await FileSystem.makeDirectoryAsync(OFFLINE_TASKS_DIR, { intermediates: true }).catch(() => {});
  await FileSystem.makeDirectoryAsync(OFFLINE_TASK_MEDIA_DIR, { intermediates: true }).catch(() => {});
}

function taskBundleUri(taskId: string): string {
  return `${OFFLINE_TASKS_DIR}task-${taskId}.json`;
}

async function cacheRemotePhoto(url: string, taskId: string, idx: number): Promise<string> {
  if (!url || !url.startsWith('http') || !OFFLINE_TASK_MEDIA_DIR) return url;
  try {
    const extMatch = /\.([a-zA-Z0-9]{2,5})(?:$|\?)/.exec(url);
    const ext = extMatch ? extMatch[1] : 'jpg';
    const localUri = `${OFFLINE_TASK_MEDIA_DIR}${taskId}-${idx}.${ext}`;
    const info = await FileSystem.getInfoAsync(localUri);
    if (info.exists && (info.size || 0) > 100) return localUri;
    const res = await FileSystem.downloadAsync(url, localUri);
    return res?.uri || url;
  } catch {
    return url;
  }
}

export async function removeOfflineTask(taskId: string): Promise<void> {
  if (Platform.OS === 'web' || !OFFLINE_TASKS_DIR) return;
  try {
    await FileSystem.deleteAsync(taskBundleUri(taskId), { idempotent: true });
    const mediaFiles = await FileSystem.readDirectoryAsync(OFFLINE_TASK_MEDIA_DIR).catch(() => []);
    for (const file of mediaFiles) {
      if (file.startsWith(`${taskId}-`)) {
        await FileSystem.deleteAsync(`${OFFLINE_TASK_MEDIA_DIR}${file}`, { idempotent: true }).catch(() => {});
      }
    }
  } catch {}
}

export async function saveOfflineTaskBundle(
  task: TaskDetail,
  progress: TaskProgressActivity[]
): Promise<void> {
  if (Platform.OS === 'web' || !OFFLINE_TASKS_DIR) return;
  await ensureDirs();
  const cachedProgress = await Promise.all(
    progress.map(async (entry, idx) => ({
      ...entry,
      evidence_url: entry.evidence_url ? await cacheRemotePhoto(entry.evidence_url, task.id, idx) : null,
    }))
  );
  const bundle: OfflineTaskBundle = {
    task,
    progress: cachedProgress,
    downloadedAt: Date.now(),
  };
  await FileSystem.writeAsStringAsync(taskBundleUri(task.id), JSON.stringify(bundle));
}

export async function readOfflineTaskBundle(taskId: string): Promise<OfflineTaskBundle | null> {
  if (Platform.OS === 'web' || !OFFLINE_TASKS_DIR) return null;
  try {
    const uri = taskBundleUri(taskId);
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return null;
    const raw = await FileSystem.readAsStringAsync(uri);
    const parsed = JSON.parse(raw) as OfflineTaskBundle;
    return parsed?.task?.id === taskId ? parsed : null;
  } catch {
    return null;
  }
}

export async function listOfflineTasks(): Promise<TaskWithProject[]> {
  if (Platform.OS === 'web' || !OFFLINE_TASKS_DIR) return [];
  try {
    await ensureDirs();
    const files = await FileSystem.readDirectoryAsync(OFFLINE_TASKS_DIR).catch(() => []);
    const tasks: TaskWithProject[] = [];
    for (const file of files) {
      if (!file.startsWith('task-') || !file.endsWith('.json')) continue;
      try {
        const raw = await FileSystem.readAsStringAsync(`${OFFLINE_TASKS_DIR}${file}`);
        const bundle = JSON.parse(raw) as OfflineTaskBundle;
        if (bundle?.task?.id) tasks.push(bundle.task);
      } catch {}
    }
    return tasks;
  } catch {
    return [];
  }
}

/**
 * Downloads full details + progress + photos for all tasks currently assigned to `userId`
 * that are not completed, and deletes cached tasks that were completed or reassigned.
 */
export async function syncAssignedTasksOffline(userId: string, allTasks: TaskWithProject[]): Promise<void> {
  if (Platform.OS === 'web' || !userId || !OFFLINE_TASKS_DIR || syncing) return;
  syncing = true;
  try {
    await ensureDirs();
    const assignedActive = allTasks.filter(
      (task) => task.asignado_a === userId && task.estatus !== 'completada'
    );
    const keepIds = new Set(assignedActive.map((t) => t.id));

    // Remove tasks that are no longer assigned to this user or are already completed
    const existingFiles = await FileSystem.readDirectoryAsync(OFFLINE_TASKS_DIR).catch(() => []);
    for (const file of existingFiles) {
      if (!file.startsWith('task-') || !file.endsWith('.json')) continue;
      const taskId = file.slice(5, -5);
      if (!keepIds.has(taskId)) {
        await removeOfflineTask(taskId);
      }
    }

    // Download full task bundle for each assigned active task
    for (const summary of assignedActive) {
      try {
        const [detail, permissions, progress] = await Promise.all([
          getTaskById(summary.id),
          getTaskPermissions(summary.id).catch(() => undefined),
          getTaskProgressHistory(summary.id).catch(() => [] as TaskProgressActivity[]),
        ]);
        await saveOfflineTaskBundle({ ...detail, permissions }, progress);
      } catch {
        // Keep existing cached bundle if individual task fetch fails
      }
    }
  } finally {
    syncing = false;
  }
}
