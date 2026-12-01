import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownAZ, ArrowLeft, ArrowUpZA, Check, ChevronDown, ChevronRight, Filter, Folder, FolderOpen, Link2, ListFilter, ListTodo, LocateFixed, Loader2, MapPin, Plus, RefreshCw, Search, Trash2, Users, X } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useTranslation } from '../../context/LanguageContext';
import { getRoleLabel } from '../../lib/uiTranslations';
import { PROJECT_COPY, projectError } from '../../lib/projectAccessCopy';
import type { ProjectCopy } from '../../lib/projectAccessCopy';
import { createDevelopment, createVilla, deleteDevelopment, deleteVilla, getProjectDirectory, grantProjectAccess, revokeProjectAccess, saveProjectTeam, updateVillaDetails, updateVillaGeofence } from '../../lib/projectAccessApi';
import type { Development, ProjectDirectory, ProjectVilla } from '../../types/projectAccess';
import type { Profile } from '../../types/fleet';
import { AppSelect } from '../ui/AppSelect';
import { useDialog } from '../ui/useDialog';
import { useSidebar } from '../../context/SidebarContext';
import { VillaTasksSection } from './VillaTasksSection';
import { VillaResourcesSection } from './VillaResourcesSection';
import { layoutViewport } from '../../lib/layoutViewport';
import { VillaGeofenceMap } from './VillaGeofenceMap';
import './ProjectDirectory.css';
import { useSectionResources, type SectionResources } from '../../context/SectionResources';
import { isEligibleProjectLead } from '../../lib/projectTeamRoles';

export const prefetchDirectory = (resources: SectionResources, admin: boolean) => resources.queries.load(`directory:${admin}`, () => getProjectDirectory(admin));

const EMPTY: ProjectDirectory = { developments: [], villas: [], members: [], staff: [], globalGrants: [], developmentGrants: [] };
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const personName = (person: Profile) => person.nombre || person.full_name || person.id.slice(0, 8);
const personInitials = (person: Profile) => {
  const parts = personName(person).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};
type VillaDetailTab = 'tasks' | 'team' | 'location' | 'resources';
const PROJECT_STATUSES: ProjectVilla['estatus'][] = ['activo', 'pausado', 'en_conciliacion', 'finalizado', 'prospecto'];

function projectStatusLabel(c: ProjectCopy, status: ProjectVilla['estatus']) {
  if (status === 'activo') return c.active;
  if (status === 'pausado') return c.paused;
  if (status === 'en_conciliacion') return c.reconciliation;
  if (status === 'prospecto') return c.prospect;
  return c.completed;
}

function ProjectModal({ title, close, children, c, busy = false, className = '', role = 'dialog', descriptionId }: { title: string; close: () => void; children: ReactNode; c: ProjectCopy; busy?: boolean; className?: string; role?: 'dialog' | 'alertdialog'; descriptionId?: string }) {
  const ref = useDialog<HTMLDivElement>(true, () => { if (!busy) close(); });
  const titleId = 'project-dialog-title';
  return createPortal(<div className="pd-backdrop" onClick={event => { if (event.target === event.currentTarget && !busy) close(); }}>
    <div ref={ref} role={role} aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} tabIndex={-1} className={`pd-modal ${className}`}>
      <header><h2 id={titleId}>{title}</h2><button type="button" className="pd-close-btn" aria-label={c.close} disabled={busy} onClick={close}><X size={18} /></button></header>{children}
    </div>
  </div>, document.body);
}

function DeleteDevelopmentDialog({ development, c, busy, error, close, confirm }: { development: Development; c: ProjectCopy; busy: boolean; error: string; close: () => void; confirm: () => void }) {
  const descriptionId = 'delete-development-description';
  return <ProjectModal title={c.deleteDevelopment} c={c} close={close} busy={busy} className="pd-delete-modal" role="alertdialog" descriptionId={descriptionId}>
    <div className="pd-delete-confirm">
      <div className="pd-delete-intro">
        <div className="pd-delete-symbol" aria-hidden="true"><Trash2 size={21} /></div>
        <div>
          <p className="pd-delete-question">{c.deleteDevelopmentQuestion.replace('{name}', development.nombre)}</p>
          <p id={descriptionId} className="pd-delete-warning">{c.deleteDevelopmentWarning}</p>
        </div>
      </div>
      {error && <p role="alert" className="pd-delete-error">{error}</p>}
      <footer>
        <button type="button" className="pd-button" disabled={busy} onClick={close}>{c.cancel}</button>
        <button type="button" className="pd-delete-button" disabled={busy} onClick={confirm}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
          {busy ? c.deletingDevelopment : c.deleteDevelopment}
        </button>
      </footer>
    </div>
  </ProjectModal>;
}

function DeleteVillaDialog({ villa, c, busy, error, close, confirm }: { villa: ProjectVilla; c: ProjectCopy; busy: boolean; error: string; close: () => void; confirm: () => void }) {
  const descriptionId = 'delete-villa-description';
  return <ProjectModal title={c.deleteVilla} c={c} close={close} busy={busy} className="pd-delete-modal" role="alertdialog" descriptionId={descriptionId}>
    <div className="pd-delete-confirm">
      <div className="pd-delete-intro"><div className="pd-delete-symbol" aria-hidden="true"><Trash2 size={21} /></div><div><p className="pd-delete-question">{c.deleteVillaQuestion.replace('{name}', villa.villa)}</p><p id={descriptionId} className="pd-delete-warning">{c.deleteVillaWarning}</p></div></div>
      {error && <p role="alert" className="pd-delete-error">{error}</p>}
      <footer><button type="button" className="pd-button" disabled={busy} onClick={close}>{c.cancel}</button><button type="button" className="pd-delete-button" disabled={busy} onClick={confirm}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}{busy ? c.deletingVilla : c.deleteVilla}</button></footer>
    </div>
  </ProjectModal>;
}

function CreateLocation({ development, c, close, created, defaultStatus = 'activo' }: { development?: Development; c: ProjectCopy; close: () => void; created: (developmentId: string, villaId?: string) => Promise<void>; defaultStatus?: ProjectVilla['estatus'] }) {
  const [name, setName] = useState(''); const [description, setDescription] = useState('');
  const [projectNumber, setProjectNumber] = useState(''); const [client, setClient] = useState('');
  const [status, setStatus] = useState<ProjectVilla['estatus']>(defaultStatus);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy || !name.trim() || (development && (!projectNumber.trim() || !client.trim()))) return; setBusy(true); setError('');
    try {
      if (development) { const villa = await createVilla(development, { villa: name, numeroProyecto: projectNumber, cliente: client, descripcion: description, estatus: status }); await created(development.id, villa.id); }
      else { const record = await createDevelopment(name); await created(record.id); }
      close();
    } catch (err) { setError(projectError(err, c)); } finally { setBusy(false); }
  };
  return <ProjectModal title={development ? c.newVilla : c.newDevelopment} c={c} close={close} busy={busy}>
    <form onSubmit={event => void submit(event)} className="pd-form">
      {development && <p className="pd-muted">{development.nombre}</p>}
      <label>{development ? c.villaName : c.developmentName}<input autoFocus required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
      {development && <div className="pd-create-grid">
        <label>{c.projectNumber}<input required maxLength={120} value={projectNumber} onChange={event => setProjectNumber(event.target.value)} /></label>
        <label>{c.projectStatus}<AppSelect value={status} onChange={event => setStatus(event.target.value as ProjectVilla['estatus'])}>{(defaultStatus === 'prospecto' ? (['prospecto'] as const) : PROJECT_STATUSES.filter(s => s !== 'prospecto')).map(item => <option key={item} value={item}>{projectStatusLabel(c, item)}</option>)}</AppSelect></label>
        <label className="pd-create-wide">{c.client}<input required maxLength={200} value={client} onChange={event => setClient(event.target.value)} /></label>
      </div>}
      {development && <label>{c.description}<textarea rows={3} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} /></label>}
      {error && <p role="alert" className="pd-error">{error}</p>}
      <footer><button type="button" className="pd-button" disabled={busy} onClick={close}>{c.cancel}</button><button type="submit" className="pd-primary" disabled={busy || !name.trim() || Boolean(development && (!projectNumber.trim() || !client.trim()))}>{busy ? c.saving : c.create}</button></footer>
    </form>
  </ProjectModal>;
}

function AccessSettings({ development, data, c, close, changed }: { development?: Development; data: ProjectDirectory; c: ProjectCopy; close: () => void; changed: () => Promise<void> }) {
  const { t } = useTranslation();
  const grants = development ? data.developmentGrants.filter(g => g.desarrollo_id === development.id) : data.globalGrants;
  const assigned = new Set(grants.map(g => g.usuario_id));
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);
  const dialogRef = useDialog<HTMLDivElement>(true, () => {
    if (pickerOpen) {
      setPickerOpen(false);
      return;
    }
    if (!busy) close();
  });

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [pickerOpen]);

  const available = data.staff.filter(p => p.activo && p.rol !== 'admin' && !assigned.has(p.id) && normalize(personName(p)).includes(normalize(query)));
  const additionalPeople = data.staff.filter(p => p.rol !== 'admin' && assigned.has(p.id));
  const adminPeople = data.staff.filter(p => p.rol === 'admin');

  const change = async (userId: string, grant: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (grant) await grantProjectAccess(userId, development?.id);
      else await revokeProjectAccess(userId, development?.id);
      await changed();
      if (grant) {
        setQuery('');
        setPickerOpen(false);
      }
      setNotice(grant ? c.granted : c.revoked);
    } catch (err) {
      setError(projectError(err, c));
    } finally {
      setBusy(false);
    }
  };

  const titleId = 'project-access-dialog-title';
  const title = development ? `${c.developmentAccess} · ${development.nombre}` : c.globalAccess;

  return createPortal(
    <div
      className="pd-gcal-backdrop"
      onClick={event => {
        if (event.target === event.currentTarget && !busy) close();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="pd-gcal-modal"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-slate-900 leading-snug">
              {title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              {development ? c.developmentHelp : c.globalHelp}
            </p>
          </div>
          <button
            type="button"
            className="pd-gcal-close"
            aria-label={c.close}
            disabled={busy}
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-5">
          {/* Search & 1-click Grant Picker */}
          <div className="relative" ref={pickerRef}>
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 transition-all focus-within:bg-white focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-orange-500/15">
              <Search size={16} className="text-slate-400 shrink-0" aria-hidden="true" />
              <input
                type="text"
                value={query}
                disabled={busy}
                onFocus={() => setPickerOpen(true)}
                onChange={event => {
                  setQuery(event.target.value);
                  setPickerOpen(true);
                }}
                placeholder={c.peopleSearch}
                aria-label={c.peopleSearch}
                className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors"
                  aria-label={c.clearValues}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {pickerOpen && (
              <div className="mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden">
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                  {available.length === 0 ? (
                    <p className="px-4 py-3.5 text-xs text-slate-500 text-center">
                      {c.noPeople}
                    </p>
                  ) : (
                    available.map(person => (
                      <button
                        key={person.id}
                        type="button"
                        disabled={busy}
                        onClick={() => void change(person.id, true)}
                        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-orange-50/60 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="h-8 w-8 rounded-full bg-orange-100 text-brand-700 font-semibold text-xs flex items-center justify-center shrink-0 overflow-hidden">
                            {person.avatar_url ? (
                              <img src={person.avatar_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              personInitials(person)
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">{personName(person)}</p>
                            <p className="text-xs text-slate-500 truncate">{getRoleLabel(person.rol || '', t)}</p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200/80 px-2.5 py-1 text-xs font-semibold text-brand-700 shrink-0">
                          <Plus size={12} />
                          {c.grant}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Status Feedback */}
          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
              <Check size={14} className="shrink-0" />
              <span>{notice}</span>
            </p>
          )}

          {/* Additional Granted Permissions */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {c.additionalAccess}
            </h3>
            {additionalPeople.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500">
                <Users size={15} className="text-slate-400 shrink-0" />
                <span>{c.noGrants}</span>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/90 bg-white overflow-hidden">
                {additionalPeople.map(person => (
                  <div key={person.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-full bg-orange-50 border border-orange-200/70 text-brand-700 font-semibold text-xs flex items-center justify-center shrink-0 overflow-hidden">
                        {person.avatar_url ? (
                          <img src={person.avatar_url} alt="" className="h-full w-full object-cover" />
                        ) : (
                          personInitials(person)
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{personName(person)}</p>
                        <p className="text-xs text-slate-500 truncate">{getRoleLabel(person.rol || '', t)}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void change(person.id, false)}
                      aria-label={`${c.removeAccess}: ${personName(person)}`}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {c.remove}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Administrators (access included) */}
          {adminPeople.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {c.includedAdmins}
              </h3>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/40 overflow-hidden">
                {adminPeople.map(person => (
                  <div key={person.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-full bg-slate-200/80 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0 overflow-hidden">
                        {person.avatar_url ? (
                          <img src={person.avatar_url} alt="" className="h-full w-full object-cover" />
                        ) : (
                          personInitials(person)
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{personName(person)}</p>
                        <p className="text-xs text-slate-500 truncate">{getRoleLabel(person.rol || '', t)}</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200/70 px-2.5 py-1 text-[11px] font-medium text-slate-600 shrink-0">
                      {c.administrator}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-between gap-4 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5">
          <p className="text-[11.5px] text-slate-500 leading-snug">
            {c.revokeHelp}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={close}
            className="inline-flex h-9 items-center justify-center rounded-xl bg-brand-500 px-5 text-xs font-semibold text-white shadow-xs hover:bg-orange-600 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            {c.close}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}

function VillaTeam({ villa, data, admin, c, close, saved, deleted, onDirty }: { villa: ProjectVilla; data: ProjectDirectory; admin: boolean; c: ProjectCopy; close: () => void; saved: () => Promise<void>; deleted: () => Promise<void>; onDirty: (dirty: boolean) => void }) {
  const { t, language } = useTranslation();
  const initialMembers = data.members.filter(m => m.proyecto_id === villa.id);
  const initial = initialMembers.map(m => m.usuario_id);
  const availableStatuses: ProjectVilla['estatus'][] = villa.estatus === 'prospecto'
    ? ['prospecto', 'activo']
    : PROJECT_STATUSES.filter(s => s !== 'prospecto');
  const [integrator, setIntegrator] = useState(villa.integrador_id || ''); const [technician, setTechnician] = useState(villa.tecnico_id || '');
  const [villaName, setVillaName] = useState(villa.villa); const [projectNumber, setProjectNumber] = useState(villa.numero_proyecto || '');
  const [client, setClient] = useState(villa.cliente || ''); const [description, setDescription] = useState(villa.descripcion || '');
  const [status, setStatus] = useState<ProjectVilla['estatus']>(villa.estatus);
  const [latitude, setLatitude] = useState(villa.latitud == null ? '' : String(villa.latitud));
  const [longitude, setLongitude] = useState(villa.longitud == null ? '' : String(villa.longitud));
  const [radiusMeters, setRadiusMeters] = useState(String(villa.radio_geocerca_m || 150));
  const [gettingLocation, setGettingLocation] = useState(false);
  const [participants, setParticipants] = useState(initial);
  const [participantAccess, setParticipantAccess] = useState<Record<string, 'mis_tareas' | 'todas_las_tareas'>>(() => {
    const acc: Record<string, 'mis_tareas' | 'todas_las_tareas'> = {};
    for (const m of initialMembers) {
      acc[m.usuario_id] = m.tipo_acceso || 'mis_tareas';
    }
    return acc;
  });
  const [personId, setPersonId] = useState('');
  const [activeTab, setActiveTab] = useState<VillaDetailTab>('tasks');
  const [villaTaskCount, setVillaTaskCount] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false); const [deleting, setDeleting] = useState(false); const [deleteError, setDeleteError] = useState('');
  const accessSignature = participants.map(id => `${id}:${participantAccess[id] || 'mis_tareas'}`).sort().join();
  const initialAccessSignature = initialMembers.map(m => `${m.usuario_id}:${m.tipo_acceso || 'mis_tareas'}`).sort().join();
  const geofenceDirty = latitude !== (villa.latitud == null ? '' : String(villa.latitud)) || longitude !== (villa.longitud == null ? '' : String(villa.longitud)) || radiusMeters !== String(villa.radio_geocerca_m || 150);
  const detailsDirty = villaName.trim() !== villa.villa || projectNumber.trim() !== (villa.numero_proyecto || '') || client.trim() !== (villa.cliente || '') || description.trim() !== (villa.descripcion || '') || status !== villa.estatus;
  const teamDirty = integrator !== (villa.integrador_id || '') || technician !== (villa.tecnico_id || '') || accessSignature !== initialAccessSignature;
  const dirty = teamDirty || geofenceDirty || detailsDirty;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  const active = data.staff.filter(p => p.activo);
  const integratorOptions = data.staff.filter(person => isEligibleProjectLead(person, 'integrator'));
  const technicianOptions = data.staff.filter(person => isEligibleProjectLead(person, 'technician'));
  const available = active.filter(p => !participants.includes(p.id) && p.id !== integrator && p.id !== technician);
  const labelFor = (id: string) => { const p = data.staff.find(person => person.id === id); return p ? personName(p) : c.unassigned; };
  const useCurrentLocation = () => {
    if (!navigator.geolocation || gettingLocation) return;
    setGettingLocation(true); setError('');
    navigator.geolocation.getCurrentPosition(
      position => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));
        setGettingLocation(false);
      },
      () => { setError(c.locationReadFailed); setGettingLocation(false); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
    );
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!dirty || busy) return; setBusy(true); setError(''); setNotice('');
    try {
      const parsedLatitude = latitude.trim() === '' ? null : Number(latitude);
      const parsedLongitude = longitude.trim() === '' ? null : Number(longitude);
      const parsedRadius = Number(radiusMeters);
      const coordinatesComplete = parsedLatitude !== null && parsedLongitude !== null;
      if ((parsedLatitude === null) !== (parsedLongitude === null) || (coordinatesComplete && (!Number.isFinite(parsedLatitude) || Math.abs(parsedLatitude) > 90 || !Number.isFinite(parsedLongitude) || Math.abs(parsedLongitude) > 180)) || !Number.isInteger(parsedRadius) || parsedRadius < 25 || parsedRadius > 5000) {
        throw Object.assign(new Error(c.invalidGeofence), { code: 'INVALID_GEOFENCE' });
      }
      const allTasks = participants.filter(id => participantAccess[id] === 'todas_las_tareas');
      if (!villaName.trim()) throw Object.assign(new Error(c.villaName), { code: 'INVALID_VILLA_NAME' });
      if (villa.estatus === 'prospecto' && status !== 'prospecto' && status !== 'activo') {
        throw Object.assign(new Error(language === 'es' ? 'Un prospecto solo puede cambiar a estatus Activo.' : 'A prospect can only change to Active status.'), { code: 'INVALID_STATUS' });
      }
      if (detailsDirty) await updateVillaDetails(villa.id, { villa: villaName, numeroProyecto: projectNumber, cliente: client, descripcion: description, estatus: status });
      if (geofenceDirty) await updateVillaGeofence(villa.id, { latitude: parsedLatitude, longitude: parsedLongitude, radiusMeters: parsedRadius });
      if (teamDirty) await saveProjectTeam(villa, integrator, technician, participants, allTasks);
      onDirty(false); await saved(); setNotice(c.saved);
    }
    catch (err) { setError(projectError(err, c)); } finally { setBusy(false); }
  };
  const removeVilla = async () => {
    if (deleting) return; setDeleting(true); setDeleteError('');
    try { await deleteVilla(villa.id); setDeleteOpen(false); onDirty(false); await deleted(); }
    catch (err) { setDeleteError(projectError(err, c)); }
    finally { setDeleting(false); }
  };
  const tabs: Array<{ id: VillaDetailTab; label: string; icon: typeof Users; count?: number }> = [
    { id: 'tasks', label: language === 'es' ? 'Tareas' : 'Tasks', icon: ListTodo, count: villaTaskCount },
    { id: 'team', label: c.teamTab, icon: Users, count: participants.length },
    { id: 'location', label: c.locationTab, icon: MapPin },
    { id: 'resources', label: language === 'es' ? 'Recursos' : 'Resources', icon: Link2 },
  ];
  return <aside className="pd-detail is-tasks-tab" aria-label={`${c.teamTab}: ${villa.villa}`}>
    <header><div><p className="pd-muted">{villa.desarrollo}</p><h2>{villa.villa}</h2></div><button type="button" className="pd-close-btn" aria-label={c.close} disabled={busy} onClick={close}><X size={18} /></button></header>
    <div className="pd-detail-tabs" role="tablist" aria-label={c.villaSections}>
      {tabs.map(({ id, label, icon: Icon, count }) => <button
        key={id}
        id={`villa-tab-${id}`}
        type="button"
        role="tab"
        aria-selected={activeTab === id}
        aria-controls={`villa-panel-${id}`}
        disabled={busy}
        onClick={() => setActiveTab(id)}
      ><Icon size={15} /><span>{label}</span>{count !== undefined && <small>{count}</small>}</button>)}
    </div>
    {activeTab === 'tasks' ? (
      <VillaTasksSection
        villa={villa}
        staff={data.staff}
        admin={admin}
        onTaskCountChange={setVillaTaskCount}
      />
    ) : activeTab === 'resources' ? (
      <VillaResourcesSection
        villaId={villa.id}
        admin={admin}
      />
    ) : (
    <form className="pd-team pd-form" onSubmit={event => void save(event)}>
      {activeTab === 'team' && <section id="villa-panel-team" role="tabpanel" aria-labelledby="villa-tab-team" className="pd-tab-panel">
        <div className="pd-team-grid">
          <div className="pd-team-col">
            {admin ? <div className="pd-villa-fields"><label className="pd-field-wide">{c.villaName}<input required maxLength={120} value={villaName} onChange={event => setVillaName(event.target.value)} disabled={busy} /></label><label>{c.projectNumber}<input maxLength={120} value={projectNumber} onChange={event => setProjectNumber(event.target.value)} disabled={busy} /></label><label>{c.client}<input maxLength={200} value={client} onChange={event => setClient(event.target.value)} disabled={busy} /></label><label className="pd-field-wide">{c.projectStatus}<AppSelect value={status} disabled={busy} onChange={event => setStatus(event.target.value as ProjectVilla['estatus'])}>{availableStatuses.map(item => <option key={item} value={item}>{projectStatusLabel(c, item)}</option>)}</AppSelect></label><label className="pd-field-wide">{c.description}<textarea rows={3} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} disabled={busy} /></label></div> : <>{(villa.numero_proyecto || villa.cliente) && <dl className="pd-leads pd-project-facts">{villa.numero_proyecto && <><dt>{c.projectNumber}</dt><dd>{villa.numero_proyecto}</dd></>}{villa.cliente && <><dt>{c.client}</dt><dd>{villa.cliente}</dd></>}<dt>{c.projectStatus}</dt><dd>{projectStatusLabel(c, villa.estatus)}</dd></dl>}{villa.descripcion && <p className="pd-description">{villa.descripcion}</p>}</>}

            {admin && <div className="pd-villa-danger"><button type="button" className="pd-delete-link" disabled={busy || deleting} onClick={() => { setDeleteError(''); setDeleteOpen(true); }}><Trash2 size={15} />{c.deleteVilla}</button></div>}
          </div>

          <div className="pd-team-col">
            <div className="pd-team-participants-col">
              <div className="pd-team-leads-section">
                <h4 className="pd-team-section-title">{language === 'es' ? 'Encargados' : 'Leads'}</h4>
                {admin ? <div className="pd-leads-grid">{[{ label: c.integrator, value: integrator, set: setIntegrator, options: integratorOptions }, { label: c.technician, value: technician, set: setTechnician, options: technicianOptions }].map(({ label, value, set, options }) => <label key={label}>{label}<AppSelect aria-label={label} value={value} disabled={busy} onChange={event => set(event.target.value)}><option value="">{c.unassigned}</option>{options.map(p => <option key={p.id} value={p.id}>{personName(p)} · {getRoleLabel(p.rol || '', t)}</option>)}{value && !options.some(p => p.id === value) && <option value={value}>{labelFor(value)}</option>}</AppSelect></label>)}</div>
                  : <dl className="pd-leads pd-leads-grid"><div><dt>{c.integrator}</dt><dd>{labelFor(integrator)}</dd></div><div><dt>{c.technician}</dt><dd>{labelFor(technician)}</dd></div></dl>}
              </div>

              <div className="pd-participants-section">
                <h4 className="pd-team-section-title pd-participants-heading">
                  <span>{c.participants}</span>
                  <span className="pd-participants-badge">{participants.length}</span>
                </h4>
                {participants.length ? participants.map(id => {
                  const person = data.staff.find(p => p.id === id);
                  const isFullAccessRole = person?.rol === 'admin' || person?.rol === 'supervisor_instalacion';
                  return (
                    <div className="pd-person" key={id}>
                      <div className="pd-person-info">
                        <strong>{labelFor(id)}</strong>
                        <span>{getRoleLabel(person?.rol || '', t)}</span>
                      </div>
                      <div className="pd-person-actions">
                        {isFullAccessRole ? (
                          <span className="pd-total-access-badge">{t('Acceso total')}</span>
                        ) : admin ? (
                          <select
                            className="pd-access-select"
                            value={participantAccess[id] || 'mis_tareas'}
                            disabled={busy}
                            onChange={(e) => setParticipantAccess(prev => ({ ...prev, [id]: e.target.value as any }))}
                            aria-label={`${t('Nivel de acceso')} ${labelFor(id)}`}
                          >
                            <option value="mis_tareas">{t('Mis tareas')}</option>
                            <option value="todas_las_tareas">{t('Todas las tareas de la villa')}</option>
                          </select>
                        ) : (
                          <span className="pd-access-badge">
                            {(participantAccess[id] || 'mis_tareas') === 'todas_las_tareas' ? t('Todas las tareas de la villa') : t('Mis tareas')}
                          </span>
                        )}
                        {admin && (
                          <button
                            type="button"
                            className="pd-remove-btn"
                            aria-label={`${c.remove}: ${labelFor(id)}`}
                            disabled={busy}
                            onClick={() => {
                              setParticipants(previous => previous.filter(member => member !== id));
                              setParticipantAccess(prev => { const n = { ...prev }; delete n[id]; return n; });
                            }}
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }) : <p className="pd-muted">{c.noParticipants}</p>}
                {admin && (
                  <div className="pd-add-person">
                    <div className="pd-add-row">
                      <AppSelect aria-label={c.addParticipant} value={personId} disabled={busy} onChange={event => setPersonId(event.target.value)}>
                        <option value="">{c.addParticipant}</option>
                        {available.map(p => <option key={p.id} value={p.id}>{personName(p)}</option>)}
                      </AppSelect>
                      <button
                        type="button"
                        className="pd-primary"
                        disabled={busy || !personId || !available.some(p => p.id === personId)}
                        onClick={() => {
                          setParticipants(previous => [...previous, personId]);
                          setParticipantAccess(prev => ({ ...prev, [personId]: 'mis_tareas' }));
                          setPersonId('');
                        }}
                      >
                        <Plus size={16} aria-hidden="true" />
                        <span>{c.add}</span>
                      </button>
                    </div>
                  </div>
                )}
                <p className="pd-muted pd-help">{c.inheritedHelp}</p>
              </div>
            </div>
            {admin && <div className="pd-team-actions"><button type="submit" className="pd-primary" disabled={!dirty || busy || !villaName.trim()}>{busy ? c.saving : c.save}</button></div>}
          </div>
        </div>
      </section>}
      {activeTab === 'location' && <section id="villa-panel-location" role="tabpanel" aria-labelledby="villa-tab-location" className="pd-tab-panel pd-geofence">
        <VillaGeofenceMap
          latitude={latitude}
          longitude={longitude}
          radiusMeters={radiusMeters}
          editable={admin}
          disabled={busy}
          copy={c}
          onCoordinatesChange={(nextLatitude, nextLongitude) => { setLatitude(nextLatitude); setLongitude(nextLongitude); }}
          onRadiusChange={setRadiusMeters}
        />
        {admin ? <>
          <div className="pd-coordinate-grid">
            <label>{c.latitude}<input type="number" inputMode="decimal" step="any" min="-90" max="90" value={latitude} onChange={event => setLatitude(event.target.value)} disabled={busy} placeholder="22.890533" /></label>
            <label>{c.longitude}<input type="number" inputMode="decimal" step="any" min="-180" max="180" value={longitude} onChange={event => setLongitude(event.target.value)} disabled={busy} placeholder="-109.916737" /></label>
          </div>
          <div className="pd-geofence-actions">
            <button type="button" className="pd-button" disabled={busy || gettingLocation || !navigator.geolocation} onClick={useCurrentLocation}><LocateFixed size={16} />{gettingLocation ? c.locating : c.useCurrentLocation}</button>
            {(latitude || longitude) ? <button type="button" className="pd-text-button" disabled={busy} onClick={() => { setLatitude(''); setLongitude(''); }}>{c.clearLocation}</button> : null}
          </div>
        </> : latitude && longitude ? <dl className="pd-leads"><dt>{c.coordinates}</dt><dd>{latitude}, {longitude}</dd><dt>{c.geofenceRadius}</dt><dd>{radiusMeters} m</dd></dl> : null}
      </section>}
      {error && <p role="alert" className="pd-error">{error}<button type="button" className="pd-text-button" disabled={busy} onClick={() => { if (window.confirm(c.unsaved)) { onDirty(false); void saved(); } }}>{c.reload}</button></p>}
      <p role="status" className="pd-notice">{notice}</p>
      {admin && activeTab !== 'team' && <footer><button type="submit" className="pd-primary" disabled={!dirty || busy || !villaName.trim()}>{busy ? c.saving : c.save}</button></footer>}
    </form>
    )}
    {deleteOpen && <DeleteVillaDialog villa={villa} c={c} busy={deleting} error={deleteError} close={() => { if (!deleting) setDeleteOpen(false); }} confirm={() => void removeVilla()} />}
  </aside>;
}

type DirectoryColumnKey = 'villa' | 'integrador' | 'tecnico' | 'estatus';

function ColumnFilterMenu({
  columnTitle,
  allValues,
  selectedValues,
  sortOrder,
  triggerElement,
  onApplySort,
  onApplyFilter,
  onClose,
  c,
}: {
  columnKey: DirectoryColumnKey;
  columnTitle: string;
  allValues: string[];
  selectedValues: Set<string> | null;
  sortOrder: 'asc' | 'desc' | null;
  triggerElement: HTMLElement;
  onApplySort: (order: 'asc' | 'desc') => void;
  onApplyFilter: (selected: Set<string> | null) => void;
  onClose: () => void;
  c: ProjectCopy;
}) {
  const [draftSelected, setDraftSelected] = useState<Set<string>>(() => {
    return selectedValues !== null ? new Set(selectedValues) : new Set(allValues);
  });
  const [searchValue, setSearchValue] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const position = () => {
      const menu = menuRef.current;
      if (!triggerElement || !menu) return;

      const layout = layoutViewport();
      const anchor = layout.rect(triggerElement);
      const menuWidth = 270;
      const menuHeight = menu.offsetHeight || 350;

      // Available space in zoom-corrected layout pixels
      const spaceLeft = anchor.right - 12;
      const spaceRight = layout.width - anchor.left - 12;

      let left: number;
      let alignSide: 'left' | 'right';

      // Google Sheets positioning:
      // When clicking the filter icon at the right edge of a column header:
      // - If space on the right is sufficient, anchor top-left corner to button's left corner (left = anchor.left).
      // - If space on the right is tight (e.g. "Estatus" at the screen's right edge), anchor top-right corner to button's right corner (left = anchor.right - menuWidth).
      if (spaceRight >= menuWidth) {
        left = anchor.left;
        alignSide = 'left';
      } else if (spaceLeft >= menuWidth) {
        left = anchor.right - menuWidth;
        alignSide = 'right';
      } else {
        if (spaceLeft >= spaceRight) {
          left = anchor.right - menuWidth;
          alignSide = 'right';
        } else {
          left = anchor.left;
          alignSide = 'left';
        }
      }

      // Hard clamp within layout boundaries to prevent clipping on small viewports
      left = Math.max(12, Math.min(left, layout.width - menuWidth - 12));

      // Vertical positioning
      const spaceBelow = layout.height - anchor.bottom - 12;
      const spaceAbove = anchor.top - 12;
      const upwards = spaceBelow < menuHeight && spaceAbove > spaceBelow;
      const top = upwards
        ? Math.max(12, anchor.top - menuHeight - 4)
        : Math.min(anchor.bottom + 4, layout.height - menuHeight - 12);

      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.style.transformOrigin = `${upwards ? 'bottom' : 'top'} ${alignSide}`;
      menu.style.visibility = 'visible';
    };

    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [triggerElement]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node) && !triggerElement.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, triggerElement]);

  const filteredValues = useMemo(() => {
    const q = searchValue.toLowerCase().trim();
    if (!q) return allValues;
    return allValues.filter((v) => v.toLowerCase().includes(q));
  }, [allValues, searchValue]);

  const handleSelectAll = () => {
    setDraftSelected((prev) => {
      const next = new Set(prev);
      for (const val of filteredValues) next.add(val);
      return next;
    });
  };

  const handleClear = () => {
    setDraftSelected((prev) => {
      const next = new Set(prev);
      for (const val of filteredValues) next.delete(val);
      return next;
    });
  };

  const handleToggleValue = (val: string) => {
    setDraftSelected((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  const handleApply = () => {
    if (draftSelected.size >= allValues.length) {
      onApplyFilter(null);
    } else {
      onApplyFilter(new Set(draftSelected));
    }
    onClose();
  };

  return createPortal(
    <div
      ref={menuRef}
      className="pd-sheets-filter-menu"
      style={{
        position: 'fixed',
        zIndex: 9999,
        visibility: 'hidden',
      }}
      role="dialog"
      aria-label={`${c.filterColumn}: ${columnTitle}`}
    >
      {/* 1. Sort Options */}
      <div className="pd-sheets-menu-section">
        <button
          type="button"
          className={`pd-sheets-menu-item ${sortOrder === 'asc' ? 'is-active' : ''}`}
          onClick={() => {
            onApplySort('asc');
            onClose();
          }}
        >
          <ArrowDownAZ size={15} />
          <span>{c.sortAsc}</span>
          {sortOrder === 'asc' && <Check size={14} className="pd-sheets-check-active" />}
        </button>
        <button
          type="button"
          className={`pd-sheets-menu-item ${sortOrder === 'desc' ? 'is-active' : ''}`}
          onClick={() => {
            onApplySort('desc');
            onClose();
          }}
        >
          <ArrowUpZA size={15} />
          <span>{c.sortDesc}</span>
          {sortOrder === 'desc' && <Check size={14} className="pd-sheets-check-active" />}
        </button>
      </div>

      <div className="pd-sheets-menu-divider" />

      {/* 2. Filter by Values */}
      <div className="pd-sheets-filter-section">
        <span className="pd-sheets-section-title">{c.filterByValues}</span>

        <div className="pd-sheets-filter-actions">
          <button
            type="button"
            className="pd-sheets-link-btn"
            onClick={handleSelectAll}
          >
            {c.selectAll}
          </button>
          <span className="pd-sheets-dot">·</span>
          <button
            type="button"
            className="pd-sheets-link-btn"
            onClick={handleClear}
          >
            {c.clearValues}
          </button>
        </div>

        {/* Search Box */}
        <div className="pd-sheets-search-box">
          <Search size={13} className="text-slate-400" />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            placeholder={c.searchValues}
            autoFocus
          />
          {searchValue && (
            <button
              type="button"
              onClick={() => setSearchValue('')}
              className="pd-sheets-search-clear"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Values Checklist */}
        <div className="pd-sheets-values-list">
          {filteredValues.length === 0 ? (
            <div className="pd-sheets-values-empty">{c.emptySearch}</div>
          ) : (
            filteredValues.map((val) => {
              const checked = draftSelected.has(val);
              return (
                <label key={val} className="pd-sheets-value-row">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleValue(val)}
                  />
                  <span className={`pd-sheets-checkbox ${checked ? 'is-checked' : ''}`}>
                    {checked && <Check size={11} />}
                  </span>
                  <span className="pd-sheets-value-text" title={val}>
                    {val}
                  </span>
                </label>
              );
            })
          )}
        </div>
      </div>

      <div className="pd-sheets-menu-divider" />

      {/* 3. Action Buttons */}
      <div className="pd-sheets-footer">
        <button
          type="button"
          className="pd-sheets-btn pd-sheets-btn-cancel"
          onClick={onClose}
        >
          {c.cancel}
        </button>
        <button
          type="button"
          className="pd-sheets-btn pd-sheets-btn-ok"
          onClick={handleApply}
        >
          {c.accept}
        </button>
      </div>
    </div>,
    document.body
  );
}

export function ProjectDirectoryView() {
  const { adminProfile } = useAdminAuth(); const admin = adminProfile?.rol === 'admin' && adminProfile.activo === true;
  const { language } = useTranslation(); const c = PROJECT_COPY[language];
  const { directorySearchQuery, setDirectorySearchQuery } = useSidebar();
  const resources = useSectionResources();
  const cached = resources.queries.read<ProjectDirectory>(`directory:${admin}`);
  const [data, setData] = useState(cached || EMPTY); const [loading, setLoading] = useState(!cached); const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(''); const [developmentId, setDevelopmentId] = useState(''); const [villaId, setVillaId] = useState('');
  const [notice, setNotice] = useState(''); const [actionError, setActionError] = useState(''); const [editorVersion, setEditorVersion] = useState(0);
  const [deletingDevelopmentId, setDeletingDevelopmentId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Development | null>(null); const [deleteError, setDeleteError] = useState('');
  const [creation, setCreation] = useState<'development' | 'villa' | 'prospect' | null>(null); const [access, setAccess] = useState<'global' | 'development' | null>(null);
  const [prospectsFolderOpen, setProspectsFolderOpen] = useState(false);
  const [sortColumn, setSortColumn] = useState<DirectoryColumnKey | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [columnFilters, setColumnFilters] = useState<Partial<Record<DirectoryColumnKey, Set<string>>>>({});
  const [activeMenuCol, setActiveMenuCol] = useState<DirectoryColumnKey | null>(null);
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const request = useRef(0); const dirty = useRef(false); const setDirty = useCallback((value: boolean) => { dirty.current = value; }, []);
  const hasLoaded = useRef(Boolean(cached));
  const canLeave = () => { if (!dirty.current) { setNotice(''); return true; } if (!window.confirm(c.unsaved)) return false; dirty.current = false; setNotice(''); setEditorVersion(previous => previous + 1); return true; };
  const load = useCallback(async (initial = false) => {
    const version = ++request.current; if (initial && !hasLoaded.current) setLoading(true); else setRefreshing(true);
    try { const next = await resources.queries.load(`directory:${admin}`, () => getProjectDirectory(admin), !initial); if (version !== request.current) return; setData(next); hasLoaded.current = true; setError(''); }
    catch { if (version === request.current) setError(c.loadFailed); }
    finally { if (version === request.current) { setLoading(false); setRefreshing(false); resources.markReady(); } }
  }, [admin, c.loadFailed, resources]);
  const invalidateRequests = useCallback(() => { request.current++; }, []);
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled && !dirty.current) void load(true); });
    return () => { cancelled = true; invalidateRequests(); };
  }, [load, invalidateRequests]);
  useEffect(() => {
    const refresh = () => { if (!dirty.current) void load(); };
    const unload = (event: BeforeUnloadEvent) => { if (dirty.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('focus', refresh); window.addEventListener('beforeunload', unload);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('beforeunload', unload); };
  }, [load]);
  useEffect(() => { if (directorySearchQuery) setVillaId(''); }, [directorySearchQuery]);
  useEffect(() => () => setDirectorySearchQuery(''), [setDirectorySearchQuery]);
  useEffect(() => {
    setColumnFilters({});
    setSortColumn(null);
    setActiveMenuCol(null);
    setMenuAnchorEl(null);
    setProspectsFolderOpen(false);
  }, [developmentId]);
  const development = data.developments.find(d => d.id === developmentId);
  const selectedVilla = data.villas.find(v => v.id === villaId && v.desarrollo_id === development?.id);
  const staffNames = useMemo(() => new Map(data.staff.map(person => [person.id, person.nombre])), [data.staff]);
  const normalizedDirectoryQuery = normalize(directorySearchQuery);
  const matchingVillas = useMemo(() => data.villas.filter(villa => !normalizedDirectoryQuery || normalize(`${villa.villa} ${villa.numero_proyecto || ''} ${villa.cliente || ''}`).includes(normalizedDirectoryQuery)), [data.villas, normalizedDirectoryQuery]);
  const matchingDevelopmentIds = useMemo(() => new Set(matchingVillas.map(villa => villa.desarrollo_id)), [matchingVillas]);
  const developments = useMemo(() => data.developments.filter(item => !normalizedDirectoryQuery || matchingDevelopmentIds.has(item.id)), [data.developments, normalizedDirectoryQuery, matchingDevelopmentIds]);
  useEffect(() => {
    if (!normalizedDirectoryQuery || dirty.current) return;
    if (developments.length > 0 && (!developmentId || !matchingDevelopmentIds.has(developmentId))) {
      setDevelopmentId(developments[0].id);
      setVillaId('');
    }
  }, [normalizedDirectoryQuery, matchingDevelopmentIds, developmentId, developments]);

  const developmentVillas = useMemo(() => {
    return data.villas.filter(v => v.desarrollo_id === development?.id);
  }, [data.villas, development?.id]);

  const getColumnValue = useCallback((villa: ProjectVilla, col: DirectoryColumnKey): string => {
    switch (col) {
      case 'villa':
        return villa.villa;
      case 'integrador':
        return staffNames.get(villa.integrador_id || '') || c.unassigned;
      case 'tecnico':
        return staffNames.get(villa.tecnico_id || '') || c.unassigned;
      case 'estatus':
        return projectStatusLabel(c, villa.estatus);
    }
  }, [staffNames, c]);

  const columnDistinctValues = useMemo(() => {
    const result: Record<DirectoryColumnKey, string[]> = {
      villa: [],
      integrador: [],
      tecnico: [],
      estatus: [],
    };
    const keys: DirectoryColumnKey[] = ['villa', 'integrador', 'tecnico', 'estatus'];
    for (const key of keys) {
      const set = new Set<string>();
      for (const v of developmentVillas) {
        set.add(getColumnValue(v, key));
      }
      result[key] = Array.from(set).sort((a, b) => a.localeCompare(b, language, { numeric: true }));
    }
    return result;
  }, [developmentVillas, getColumnValue, language]);

  const villas = useMemo(() => {
    let list = matchingVillas.filter(v => v.desarrollo_id === development?.id);

    for (const col of ['villa', 'integrador', 'tecnico', 'estatus'] as DirectoryColumnKey[]) {
      const allowed = columnFilters[col];
      if (allowed) {
        list = list.filter(v => allowed.has(getColumnValue(v, col)));
      }
    }

    if (sortColumn) {
      list.sort((a, b) => {
        const valA = getColumnValue(a, sortColumn);
        const valB = getColumnValue(b, sortColumn);
        const cmp = valA.localeCompare(valB, language, { numeric: true });
        return sortOrder === 'desc' ? -cmp : cmp;
      });
    } else {
      list.sort((a, b) => a.villa.localeCompare(b.villa, language, { numeric: true }));
    }

    return list;
  }, [matchingVillas, development?.id, columnFilters, sortColumn, sortOrder, getColumnValue, language]);

  const regularVillas = useMemo(() => villas.filter(v => v.estatus !== 'prospecto'), [villas]);
  const prospectVillas = useMemo(() => villas.filter(v => v.estatus === 'prospecto'), [villas]);
  const isProspectsFolderOpen = prospectsFolderOpen;

  const toggleProspectsFolder = () => {
    setProspectsFolderOpen(prev => {
      const next = !prev;
      if (!next && prospectVillas.some(v => v.id === villaId)) {
        if (canLeave()) {
          setVillaId('');
        }
      }
      return next;
    });
  };

  const renderVillaRow = (villa: ProjectVilla, isInsideFolder = false) => (
    <button
      className={`pd-villa ${isInsideFolder ? 'pd-folder-villa' : ''} ${villa.id === villaId ? 'is-selected' : ''}`}
      type="button"
      key={villa.id}
      aria-pressed={villa.id === villaId}
      onClick={() => {
        if (canLeave()) {
          setVillaId(villa.id);
          setDirectorySearchQuery('');
          if (villa.estatus === 'prospecto') {
            setProspectsFolderOpen(true);
          }
        }
      }}
    >
      <span className="pd-villa-identity">
        <strong>{villa.villa}</strong>
        <span className="pd-villa-meta">
          {villa.numero_proyecto && <span>{villa.numero_proyecto}</span>}
          {villa.cliente && <span>{villa.cliente}</span>}
          {!villa.numero_proyecto && !villa.cliente && villa.descripcion && (
            <span>{villa.descripcion}</span>
          )}
        </span>
      </span>
      <span className="pd-villa-assignee">
        <small>{c.integrator}</small>
        <span>{staffNames.get(villa.integrador_id || '') || c.unassigned}</span>
      </span>
      <span className="pd-villa-assignee">
        <small>{c.technician}</small>
        <span>{staffNames.get(villa.tecnico_id || '') || c.unassigned}</span>
      </span>
      <span className="pd-villa-row-end">
        <span className={`pd-status-badge is-${villa.estatus}`}>
          {projectStatusLabel(c, villa.estatus)}
        </span>
        <ChevronRight size={17} />
      </span>
    </button>
  );

  const counts = useMemo(() => { const map = new Map<string, number>(); for (const villa of matchingVillas) map.set(villa.desarrollo_id, (map.get(villa.desarrollo_id) || 0) + 1); return map; }, [matchingVillas]);

  const renderColumnHeader = (colKey: DirectoryColumnKey, title: string) => {
    const isFiltered = Boolean(columnFilters[colKey]);
    const isSorted = sortColumn === colKey;
    const isOpen = activeMenuCol === colKey;

    return (
      <div className="pd-th-cell">
        <span className="pd-th-label">{title}</span>
        <button
          type="button"
          className={`pd-th-filter-btn ${isOpen ? 'is-open' : isFiltered ? 'is-filtered' : isSorted ? 'is-sorted' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            if (activeMenuCol === colKey) {
              setActiveMenuCol(null);
              setMenuAnchorEl(null);
            } else {
              setActiveMenuCol(colKey);
              setMenuAnchorEl(e.currentTarget);
            }
          }}
          aria-label={`${c.filterColumn}: ${title}`}
        >
          {isFiltered ? (
            <Filter size={12} />
          ) : isSorted ? (
            sortOrder === 'asc' ? <ArrowDownAZ size={12} /> : <ArrowUpZA size={12} />
          ) : (
            <ListFilter size={12} />
          )}
        </button>
      </div>
    );
  };
  const changed = async () => { resources.queries.invalidate('tasks'); await load(); };
  const created = async (development: string, villa?: string, isProspect = false) => {
    resources.queries.invalidate('tasks');
    setDevelopmentId(development);
    setVillaId(villa || '');
    setDirectorySearchQuery('');
    setProspectsFolderOpen(isProspect);
    await load();
  };
  const requestDevelopmentDeletion = () => {
    if (!development || deletingDevelopmentId) return;
    setActionError(''); setNotice('');
    const villaCount = data.villas.filter(villa => villa.desarrollo_id === development.id).length;
    if (villaCount > 0) {
      setActionError(villaCount === 1 ? c.developmentNotEmptySingle : c.developmentNotEmpty.replace('{count}', String(villaCount)));
      return;
    }
    setDeleteError(''); setDeleteTarget(development);
  };
  const removeDevelopment = async () => {
    if (!deleteTarget || deletingDevelopmentId) return;
    setDeletingDevelopmentId(deleteTarget.id); setDeleteError('');
    try {
      await deleteDevelopment(deleteTarget.id);
      resources.queries.invalidate('tasks');
      setDevelopmentId(''); setVillaId(''); setDirectorySearchQuery('');
      setDeleteTarget(null); setNotice(c.developmentDeleted);
      await load();
    } catch (error) { setDeleteError(projectError(error, c)); }
    finally { setDeletingDevelopmentId(''); }
  };
  if (loading) return <div className="operational-panel pd-loading" role="status"><Loader2 size={24} className="animate-spin" />{c.loading}</div>;
  return <section className={`project-directory operational-panel ${development ? 'pd-has-development' : ''} ${selectedVilla ? 'pd-has-villa' : ''}`} aria-label={c.projects}>
    {error && <div className="pd-error pd-load-error" role="alert">{error}<button className="pd-button" disabled={refreshing} onClick={() => void load()}>{c.retry}</button></div>}
    {actionError && <div className="pd-error pd-action-error" role="alert">{actionError}<button type="button" className="pd-icon" aria-label={c.close} onClick={() => setActionError('')}><X size={16} /></button></div>}
    {notice && <p className="pd-saved-notice" role="status">{notice}</p>}
    <div className="pd-layout">
      <aside className="pd-developments" aria-label={c.developments}>
        <header><h2>{c.developments}</h2><button type="button" className="pd-icon" aria-label={c.reload} disabled={refreshing} onClick={() => { if (canLeave()) void load(); }}><RefreshCw size={17} className={refreshing ? 'animate-spin' : ''} /></button></header>
        {admin && <div className="pd-development-actions"><button className="pd-primary" type="button" onClick={() => { if (canLeave()) setCreation('development'); }}><Plus size={16} />{c.newDevelopment}</button></div>}
        <div className="pd-development-list">{developments.map(d => <button key={d.id} type="button" aria-pressed={d.id === developmentId} className="pd-development" onClick={() => { if (canLeave()) { setDevelopmentId(d.id); setVillaId(''); setActionError(''); setProspectsFolderOpen(false); } }}>{d.id === developmentId ? <FolderOpen size={17} /> : <Folder size={17} />}<span>{d.nombre}</span><span className="pd-count">{counts.get(d.id) || 0}</span><ChevronRight size={15} /></button>)}{!developments.length && <p className="pd-empty">{data.developments.length ? c.emptySearch : c.emptyDevelopments}</p>}</div>
      </aside>
      <div className="pd-villas">
        {development ? <><header><div><button type="button" className="pd-mobile-back" onClick={() => { if (canLeave()) { setDevelopmentId(''); setVillaId(''); } }}><ArrowLeft size={16} />{c.developments}</button><h2>{development.nombre}</h2><p className="pd-muted">{isProspectsFolderOpen ? `${c.prospectProjects} · ${prospectVillas.length}` : `${c.activeVillas} · ${regularVillas.length}`}</p></div>{admin && <div className="pd-header-actions"><button type="button" className="pd-button" aria-label={c.grantDevelopmentAccess} title={c.grantDevelopmentAccess} disabled={Boolean(deletingDevelopmentId)} onClick={() => setAccess('development')}><Users size={16} /><span>{c.grantDevelopmentAccess}</span></button><button type="button" className="pd-icon pd-danger-icon" aria-label={deletingDevelopmentId === development.id ? c.deletingDevelopment : c.deleteDevelopment} title={c.deleteDevelopment} disabled={Boolean(deletingDevelopmentId)} onClick={requestDevelopmentDeletion}>{deletingDevelopmentId === development.id ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}</button></div>}</header>
          {admin && <div className="pd-villa-tools"><button className="pd-primary" type="button" onClick={() => { if (canLeave()) setCreation('villa'); }}><Plus size={16} />{c.newVilla}</button></div>}
          <div className="pd-villa-list">
            {developmentVillas.length > 0 && (
              <div className="pd-villa-list-head">
                {renderColumnHeader('villa', c.villaName)}
                {renderColumnHeader('integrador', c.integrator)}
                {renderColumnHeader('tecnico', c.technician)}
                {renderColumnHeader('estatus', c.projectStatus)}
              </div>
            )}
            <div className="pd-villa-list-body">
              {/* Carpeta de Proyectos Prospectos */}
              <div className="pd-prospects-folder">
                <div
                  role="button"
                  tabIndex={0}
                  className={`pd-folder-btn ${isProspectsFolderOpen ? 'is-open' : ''} ${prospectVillas.some(v => v.id === villaId) ? 'has-active-villa' : ''}`}
                  onClick={toggleProspectsFolder}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleProspectsFolder();
                    }
                  }}
                  aria-expanded={isProspectsFolderOpen}
                >
                  <div className="pd-folder-left">
                    <span className="pd-folder-icon">
                      {isProspectsFolderOpen ? <FolderOpen size={18} /> : <Folder size={18} />}
                    </span>
                    <span className="pd-folder-name">{c.prospectProjects}</span>
                    <span className="pd-folder-count">{prospectVillas.length}</span>
                  </div>
                  <div className="pd-folder-right">
                    {admin && (
                      <button
                        type="button"
                        className="pd-folder-new-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (canLeave()) setCreation('prospect');
                        }}
                        title={c.newProspect}
                      >
                        <Plus size={13} />
                        <span>{c.newProspect}</span>
                      </button>
                    )}
                    {isProspectsFolderOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </div>
                </div>
                {isProspectsFolderOpen && (
                  <div className="pd-folder-items">
                    {prospectVillas.length === 0 ? (
                      <div className="pd-folder-empty">
                        <p>{c.emptyProspects}</p>
                      </div>
                    ) : (
                      prospectVillas.map(villa => renderVillaRow(villa, true))
                    )}
                  </div>
                )}
              </div>

              {/* Regular Villas: solo se muestran si la carpeta NO está abierta */}
              {!isProspectsFolderOpen && regularVillas.map(villa => renderVillaRow(villa, false))}

              {!isProspectsFolderOpen && !regularVillas.length && (
                <div className="pd-empty">
                  <p>{directorySearchQuery ? c.emptySearch : c.emptyVillas}</p>
                  <p className="pd-muted pd-help">{c.viewInactive}</p>
                </div>
              )}
            </div>
          </div>
          {activeMenuCol && menuAnchorEl && (
            <ColumnFilterMenu
              columnKey={activeMenuCol}
              columnTitle={
                activeMenuCol === 'villa'
                  ? c.villaName
                  : activeMenuCol === 'integrador'
                  ? c.integrator
                  : activeMenuCol === 'tecnico'
                  ? c.technician
                  : c.projectStatus
              }
              allValues={columnDistinctValues[activeMenuCol]}
              selectedValues={columnFilters[activeMenuCol] ?? null}
              sortOrder={sortColumn === activeMenuCol ? sortOrder : null}
              triggerElement={menuAnchorEl}
              onApplySort={(order) => {
                setSortColumn(activeMenuCol);
                setSortOrder(order);
              }}
              onApplyFilter={(selected) => {
                setColumnFilters((prev) => {
                  const next = { ...prev };
                  if (selected === null) {
                    delete next[activeMenuCol];
                  } else {
                    next[activeMenuCol] = selected;
                  }
                  return next;
                });
              }}
              onClose={() => {
                setActiveMenuCol(null);
                setMenuAnchorEl(null);
              }}
              c={c}
            />
          )}
        </> : <div className="pd-empty pd-select-empty"><Folder size={28} /><p>{c.chooseDevelopment}</p></div>}
      </div>
      {selectedVilla && <VillaTeam key={`${selectedVilla.id}:${selectedVilla.equipo_revision}:${editorVersion}`} villa={selectedVilla} data={data} admin={admin} c={c} close={() => { if (canLeave()) setVillaId(''); }} saved={async () => { await changed(); setNotice(c.saved); }} deleted={async () => { setVillaId(''); await changed(); setNotice(c.villaDeleted); }} onDirty={setDirty} />}
    </div>
    {creation && admin && <CreateLocation c={c} development={creation === 'development' ? undefined : development} defaultStatus={creation === 'prospect' ? 'prospecto' : 'activo'} close={() => setCreation(null)} created={(devId, vId) => created(devId, vId, creation === 'prospect')} />}
    {access && admin && <AccessSettings c={c} development={access === 'development' ? development : undefined} data={data} close={() => setAccess(null)} changed={changed} />}
    {deleteTarget && admin && <DeleteDevelopmentDialog development={deleteTarget} c={c} busy={deletingDevelopmentId === deleteTarget.id} error={deleteError} close={() => { if (!deletingDevelopmentId) { setDeleteTarget(null); setDeleteError(''); } }} confirm={() => void removeDevelopment()} />}
  </section>;
}
