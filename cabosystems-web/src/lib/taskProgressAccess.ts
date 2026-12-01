export interface TaskProgressScope {
  userId?: string | null;
  role?: string | null;
  active?: boolean | null;
  fullTaskProjectIds?: ReadonlySet<string> | readonly string[];
}

export interface ProjectScopeCandidate {
  id: string;
  desarrollo_id?: string | null;
  integrador_id?: string | null;
  tecnico_id?: string | null;
}

export interface UserTaskAccessGrants {
  userId: string | null;
  allTaskProjectIds: readonly string[];
  developmentIds: readonly string[];
}

/** Resolve project IDs where the user holds villa-wide progress access (lead, All villa tasks participant, or development grant). */
export function resolveFullTaskProjectIds(
  projects: readonly ProjectScopeCandidate[],
  grants: UserTaskAccessGrants,
): string[] {
  if (!grants.userId) return [];
  const participantProjects = new Set(grants.allTaskProjectIds);
  const developments = new Set(grants.developmentIds);
  return projects
    .filter((project) =>
      project.integrador_id === grants.userId
      || project.tecnico_id === grants.userId
      || participantProjects.has(project.id)
      || Boolean(project.desarrollo_id && developments.has(project.desarrollo_id))
    )
    .map((project) => project.id);
}

/** Build a normalized TaskProgressScope from auth user/profile state and resolved villa-wide IDs. */
export function buildTaskProgressScope(
  userId?: string | null,
  profile?: { rol?: string | null; activo?: boolean | null } | null,
  fullTaskProjectIds?: ReadonlySet<string> | readonly string[],
): TaskProgressScope {
  return {
    userId,
    role: profile?.rol,
    active: profile ? profile.activo === true : undefined,
    fullTaskProjectIds,
  };
}

/** Mirror private.task_progress_allowed: direct assignees, admin/supervisor roles, and villa-wide members may update task progress. */
export function canProgressTask(
  task: { proyecto_id: string | null; asignado_a: string | null },
  scope: TaskProgressScope,
): boolean {
  if (!scope.userId || scope.active === false) return false;
  if (scope.role === 'admin' || scope.role === 'supervisor_instalacion') return true;
  if (task.asignado_a === scope.userId) return true;
  if (!task.proyecto_id) return false;
  const allowed = scope.fullTaskProjectIds;
  if (!allowed) return false;
  return Array.isArray(allowed) ? allowed.includes(task.proyecto_id) : (allowed as ReadonlySet<string>).has(task.proyecto_id);
}

export interface TaskRoleProfile {
  rol?: string | null;
  activo?: boolean | null;
}

/** Admins and installation supervisors retain full create, edit, and delete task capabilities. */
export function isTaskManagerRole(profile?: TaskRoleProfile | null): boolean {
  return Boolean(profile && profile.activo !== false && (profile.rol === 'admin' || profile.rol === 'supervisor_instalacion'));
}

/** Active users with the 'integrador' role may create tasks in Tasks and edit only their own created tasks. */
export function isActiveIntegrator(profile?: TaskRoleProfile | null): boolean {
  return Boolean(profile && profile.activo !== false && profile.rol === 'integrador');
}

/** Determines whether the user may create new tasks in the general Tasks workspace. */
export function canCreateTaskInTasks(profile?: TaskRoleProfile | null): boolean {
  return isTaskManagerRole(profile) || isActiveIntegrator(profile);
}

/** Determines whether the user may edit task metadata/subtasks (full editors, or integrator creator). */
export function canEditTask(
  task: { created_by?: string | null },
  userId?: string | null,
  profile?: TaskRoleProfile | null,
): boolean {
  if (!userId || !profile || profile.activo === false) return false;
  if (isTaskManagerRole(profile)) return true;
  return profile.rol === 'integrador' && Boolean(task.created_by && task.created_by === userId);
}

/** Determines whether the user may delete tasks (only admins and installation supervisors; never integrators). */
export function canDeleteTask(profile?: TaskRoleProfile | null): boolean {
  return isTaskManagerRole(profile);
}
