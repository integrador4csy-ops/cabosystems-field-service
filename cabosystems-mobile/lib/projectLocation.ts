export type ProjectLocationInput = {
  desarrollo?: string | null;
  villa?: string | null;
  unidad?: string | null;
} | null | undefined;

export type TaskProjectLocation = {
  villa: string;
  development: string;
  developmentInitials: string;
};

const STOP_WORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'los',
  'el',
  'y',
  'e',
  'en',
  'the',
  'of',
  'and',
]);

/**
 * Generates compact uppercase initials for a development name so villa identifiers stay visible on narrow cards.
 */
export function getDevelopmentInitials(name?: string | null): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return '';

  const normalized = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const words = normalized.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length === 0) return '';

  if (words.length === 1) {
    const word = words[0].toUpperCase();
    return word.length <= 4 ? word : word.slice(0, 3);
  }

  let selectedWords = words;
  if (words.length > 3) {
    const meaningful = words.filter((word) => !STOP_WORDS.has(word.toLowerCase()));
    if (meaningful.length >= 2) {
      selectedWords = meaningful;
    }
  }

  return selectedWords
    .slice(0, 4)
    .map((word) => word[0].toUpperCase())
    .join('');
}

export function getTaskProjectLocation(proyecto: ProjectLocationInput): TaskProjectLocation {
  const villa = (proyecto?.villa || proyecto?.unidad || '').trim();
  const development = (proyecto?.desarrollo || '').trim();
  const developmentInitials = getDevelopmentInitials(development);

  return {
    villa,
    development,
    developmentInitials,
  };
}

export function formatCompactProjectLocation(proyecto: ProjectLocationInput): string {
  const { villa, development, developmentInitials } = getTaskProjectLocation(proyecto);
  if (developmentInitials && villa) return `${developmentInitials} · ${villa}`;
  return villa || development;
}

export type ProjectOptionProject = {
  id: string;
  desarrollo?: string | null;
  villa?: string | null;
  unidad?: string | null;
};

export type GroupedProjectFilterOption = {
  value: string;
  label: string;
  selectedLabel?: string;
  group?: string;
  keywords?: string;
};

export function buildDevelopmentGroupedProjectOptions(
  projects: readonly ProjectOptionProject[],
  labels: {
    allVillas: string;
    generalOnly: string;
    allInDevelopment: string;
  },
  hasGeneralTasks: boolean,
): GroupedProjectFilterOption[] {
  const options: GroupedProjectFilterOption[] = [
    { value: 'all', label: labels.allVillas },
    ...(hasGeneralTasks ? [{ value: 'general', label: labels.generalOnly }] : []),
  ];

  const byDevelopment = new Map<string, ProjectOptionProject[]>();
  for (const project of projects) {
    const dev = (project.desarrollo || '').trim() || 'General';
    const list = byDevelopment.get(dev);
    if (list) list.push(project);
    else byDevelopment.set(dev, [project]);
  }

  const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  const sortedDevelopments = Array.from(byDevelopment.keys()).sort((a, b) => collator.compare(a, b));

  for (const development of sortedDevelopments) {
    const initials = getDevelopmentInitials(development);
    const items = [...(byDevelopment.get(development) || [])].sort((a, b) =>
      collator.compare((a.villa || a.unidad || '').trim(), (b.villa || b.unidad || '').trim()),
    );

    options.push({
      value: `dev:${development}`,
      group: development,
      label: `${development} (${labels.allInDevelopment})`,
      selectedLabel: development,
      keywords: `${development} ${initials} ${labels.allInDevelopment}`,
    });

    for (const item of items) {
      const villaName = (item.villa || item.unidad || '').trim() || development;
      const compact = formatCompactProjectLocation({
        desarrollo: development,
        villa: item.villa,
        unidad: item.unidad,
      });
      options.push({
        value: item.id,
        group: development,
        label: villaName,
        selectedLabel: compact || villaName,
        keywords: `${development} ${initials} ${villaName}`,
      });
    }
  }

  return options;
}
