import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft, Bell, CalendarDays, Check, CheckCircle2, ChevronRight, CircleDashed,
  Clock3, Cpu, GripHorizontal, Loader2, MapPin, PackageCheck, Plus, ShieldCheck, Trash2, UserCheck, X,
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useTranslation } from '../../context/LanguageContext';
import { useSidebar } from '../../context/SidebarContext';
import { supabase } from '../../lib/supabase';
import {
  createWarrantyCase, deleteWarrantyCase, getWarrantyCases, getWarrantyProjects, getWarrantyStaff, updateWarrantyCase,
  warrantyFolio, type WarrantyArea, type WarrantyCase, type WarrantyPerson, type WarrantyProject,
  type WarrantyStatus,
} from '../../lib/warrantyApi';
import { allowedWarrantyStatuses, canonicalWarrantyStatus, isClosedWarrantyStatus } from '../../lib/warrantyWorkflow';
import { filterAndSortWarrantyCases } from '../../lib/warrantySearch';
import { AppSelect } from '../ui/AppSelect';
import { WarrantyDatePicker } from './WarrantyDatePicker';
import { WarrantyProjectSelect } from './WarrantyProjectSelect';
import './WarrantyManagementView.css';

type Filter = 'all' | 'open' | 'waiting' | 'closed';

const managementAreas: WarrantyArea[] = ['operations', 'supplier'];
let warrantyChannelSequence = 0;

const labels = {
  es: {
    title: 'Control de garantías', subtitle: 'Casos claros, responsables visibles y seguimiento en un solo lugar.',
    newCase: 'Nueva garantía', search: 'Buscar folio, villa, área, equipo o serie…', all: 'Todos', open: 'Abiertos', waiting: 'En revisión', closed: 'Cerrados',
    registered: 'Abierto', review: 'Abierto', statusWaiting: 'En revisión', resolved: 'Cerrado', rejected: 'Cerrado',
    project: 'Proyecto', laboratory: 'Laboratorio', operations: 'Compras', supplier: 'Operaciones', client: 'Cliente',
    responsible: 'Responsable', noCases: 'No hay casos en esta vista', noCasesHint: 'Crea una garantía o cambia los filtros para ver otros casos.',
    caseData: 'Datos del caso', equipment: 'Equipo', serial: 'UID y/o serial', macAddress: 'MAC address', villa: 'Villa', villaArea: 'Área', villaAreaPlaceholder: 'Ej. Recámara principal, rack o terraza.', issue: 'Falla reportada', issuePlaceholder: 'Ej. El amplificador no enciende.', deadline: 'Fecha de inicio', noDeadline: 'Sin fecha de inicio',
    followUp: 'Actualizar seguimiento', newUpdate: 'Nuevo avance', stage: 'Estatus', managementRoute: 'Gestión por', note: 'Nota del avance', notePlaceholder: 'Describe la situación actual, solicitud enviada o resolución (garantía aceptada o rechazada) para conservar el hilo completo.', save: 'Guardar avance', saving: 'Guardando…',
    closedCase: 'Caso cerrado. El historial queda disponible para consulta.',
    history: 'Historial', createdBy: 'Proceso levantado por', created: 'Caso registrado', cancel: 'Cancelar', create: 'Crear caso', creating: 'Creando…', deleteCase: 'Eliminar garantía', deleting: 'Eliminando…', deleteConfirm: '¿Eliminar {folio}? Esta acción también eliminará su historial y no se puede deshacer.', deleteError: 'No se pudo eliminar la garantía.',
    selectVilla: 'Villa', noVilla: 'Selecciona una villa', optional: 'Opcional', required: 'Completa los campos requeridos.', loadError: 'No se pudieron cargar las garantías.', saveError: 'No se pudo guardar el caso. Intenta de nuevo.',
    currentUser: 'Se asignará automáticamente a', today: 'Hoy', status: 'Estado', updated: 'Actualizado', selectCase: 'Selecciona un caso para consultar su seguimiento.',
    notifyPurchasing: 'Notificar a compras', reassign: 'Reasignar', reassignResponsible: 'Reasignar responsable',
  },
  en: {
    title: 'Warranty control', subtitle: 'Clear cases, visible ownership and follow-up in one place.',
    newCase: 'New warranty', search: 'Search folio, villa, area, equipment or serial…', all: 'All', open: 'Open', waiting: 'In review', closed: 'Closed',
    registered: 'Open', review: 'Open', statusWaiting: 'In review', resolved: 'Closed', rejected: 'Closed',
    project: 'Project', laboratory: 'Laboratory', operations: 'Purchasing', supplier: 'Operations', client: 'Client',
    responsible: 'Responsible', noCases: 'No cases in this view', noCasesHint: 'Create a warranty or change the filters to see other cases.',
    caseData: 'Case details', equipment: 'Equipment', serial: 'UID and/or serial', macAddress: 'MAC address', villa: 'Villa', villaArea: 'Area', villaAreaPlaceholder: 'E.g. Primary bedroom, rack or terrace.', issue: 'Reported issue', issuePlaceholder: 'E.g. The amplifier will not turn on.', deadline: 'Start date', noDeadline: 'No start date',
    followUp: 'Update follow-up', newUpdate: 'New update', stage: 'Status', managementRoute: 'Managed by', note: 'Progress note', notePlaceholder: 'Describe the current situation, request sent or resolution (warranty approved or rejected) to keep the complete thread.', save: 'Save update', saving: 'Saving…',
    closedCase: 'Case closed. The history remains available for reference.',
    history: 'History', createdBy: 'Process opened by', created: 'Case registered', cancel: 'Cancel', create: 'Create case', creating: 'Creating…', deleteCase: 'Delete warranty', deleting: 'Deleting…', deleteConfirm: 'Delete {folio}? This also deletes its history and cannot be undone.', deleteError: 'The warranty could not be deleted.',
    selectVilla: 'Villa', noVilla: 'Select a villa', optional: 'Optional', required: 'Complete the required fields.', loadError: 'Warranties could not be loaded.', saveError: 'The case could not be saved. Try again.',
    currentUser: 'Automatically assigned to', today: 'Today', status: 'Status', updated: 'Updated', selectCase: 'Select a case to review its follow-up.',
    notifyPurchasing: 'Notify purchasing', reassign: 'Reassign', reassignResponsible: 'Reassign responsible',
  },
} as const;

function statusLabel(copy: typeof labels.es | typeof labels.en, status: WarrantyStatus) {
  return status === 'waiting' ? copy.statusWaiting : copy[status];
}

function areaLabel(copy: typeof labels.es | typeof labels.en, area: WarrantyArea) {
  return copy[area];
}

function statusStyle(status: WarrantyStatus) {
  const normalized = canonicalWarrantyStatus(status);
  if (normalized === 'resolved') return 'border-slate-900 bg-slate-900 text-white';
  if (normalized === 'waiting') return 'border-orange-300 bg-orange-100 text-orange-800';
  return 'border-slate-200 bg-slate-100 text-slate-700';
}

function formatDate(value: string, locale: string, withTime = false) {
  const formatted = new Intl.DateTimeFormat(locale, withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(new Date(value));
  return formatted.replace(/\s+([ap]\.?\s?m\.?)/i, '\u00A0$1');
}

function todayDateKey() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Mazatlan', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function warrantyLocation(item: WarrantyCase) {
  const location = item.location?.trim();
  if (!location || !item.project) return location || '';
  const projectLabels = [
    `${item.project.desarrollo} - ${item.project.villa}`,
    `${item.project.desarrollo} · ${item.project.villa}`,
  ];
  return projectLabels.includes(location) ? '' : location;
}

function StatusBadge({ status, copy, compact = false }: { status: WarrantyStatus; copy: typeof labels.es | typeof labels.en; compact?: boolean }) {
  return <span className={`inline-flex items-center rounded-full border font-semibold ${compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'} ${statusStyle(status)}`}>{statusLabel(copy, status)}</span>;
}

export function ManagementRouteListbox({ value, onChange, copy, compact = false }: {
  value: WarrantyArea;
  onChange: (area: WarrantyArea) => void;
  copy: typeof labels.es | typeof labels.en;
  compact?: boolean;
}) {
  const height = compact ? 32 : 44;
  return <AppSelect aria-label={copy.managementRoute} value={value} onChange={event => onChange(event.target.value as WarrantyArea)} style={compact ? { height, minHeight: height, fontSize: 12 } : { height, minHeight: height, fontSize: 14 }}>
    {managementAreas.map(area => <option key={area} value={area}>{areaLabel(copy, area)}</option>)}
  </AppSelect>;
}

export function WarrantyManagementView() {
  const { user, adminProfile } = useAdminAuth();
  const { language, locale } = useTranslation();
  const { warrantySearchQuery, setWarrantySearchQuery, warrantyCreateVersion } = useSidebar();
  const copy = labels[language === 'en' ? 'en' : 'es'];
  const todayKey = todayDateKey();
  const [cases, setCases] = useState<WarrantyCase[]>([]);
  const [projects, setProjects] = useState<WarrantyProject[]>([]);
  const [staff, setStaff] = useState<WarrantyPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');
  const createRequest = useRef(warrantyCreateVersion);
  const [createForm, setCreateForm] = useState(() => ({ project_id: '', location: '', equipment: '', serial_number: '', mac_address: '', issue: '', area: 'supplier' as WarrantyArea, warranty_until: todayDateKey(), last_note: '' }));
  const [showIssue, setShowIssue] = useState(false);
  const [showIdentifiers, setShowIdentifiers] = useState(false);
  const issueRef = useRef<HTMLTextAreaElement>(null);
  const serialRef = useRef<HTMLTextAreaElement>(null);
  const equipmentInputRef = useRef<HTMLInputElement>(null);
  const [updateForm, setUpdateForm] = useState({ status: 'registered' as WarrantyStatus, area: 'supplier' as WarrantyArea, warranty_until: '', last_note: '', responsible_id: '' });

  const load = useCallback(async () => {
    setError('');
    try {
      const [nextCases, nextProjects, nextStaff] = await Promise.all([
        getWarrantyCases(),
        getWarrantyProjects(),
        getWarrantyStaff().catch(() => [] as WarrantyPerson[]),
      ]);
      setCases(nextCases);
      setProjects(nextProjects);
      setStaff(nextStaff);
      setSelectedId((current) => current && nextCases.some(item => item.id === current) ? current : nextCases[0]?.id ?? null);
    } catch (loadError) {
      console.error('Warranty load failed:', loadError);
      setError(copy.loadError);
    } finally { setLoading(false); }
  }, [copy.loadError]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!user?.id) return;
    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => { void load(); }, 400);
    };
    const channel = supabase.channel(`warranty-cases-${user.id}-${++warrantyChannelSequence}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'warranty_cases' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'warranty_case_updates' }, scheduleReload)
      .subscribe();
    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      void supabase.removeChannel(channel);
    };
  }, [user?.id, load]);

  const selected = cases.find(item => item.id === selectedId) ?? null;
  useEffect(() => {
    if (!selected) return;
    setUpdateForm({
      status: canonicalWarrantyStatus(selected.status),
      area: managementAreas.includes(selected.area) ? selected.area : 'operations',
      warranty_until: selected.warranty_until || '',
      last_note: '',
      responsible_id: selected.responsible_id,
    });
    setUpdateOpen(false);
    setFormError('');
  }, [selected?.id, selected?.status, selected?.area, selected?.warranty_until, selected?.responsible_id]);

  useEffect(() => {
    if (!updateOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setUpdateOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [updateOpen, saving]);

  useEffect(() => {
    if (!createOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setCreateOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [createOpen, saving]);

  const counts = useMemo(() => ({
    all: cases.length,
    open: cases.filter(item => ['registered', 'review'].includes(item.status)).length,
    waiting: cases.filter(item => item.status === 'waiting').length,
    closed: cases.filter(item => ['resolved', 'rejected'].includes(item.status)).length,
  }), [cases]);

  const filtered = useMemo(() => {
    return filterAndSortWarrantyCases(cases, warrantySearchQuery, filter);
  }, [cases, filter, warrantySearchQuery]);

  useEffect(() => {
    if (filtered.length > 0) {
      if (!selectedId || !filtered.some(c => c.id === selectedId)) {
        setSelectedId(filtered[0].id);
      }
    } else if (warrantySearchQuery.trim()) {
      if (selectedId) setSelectedId(null);
    }
  }, [filtered, selectedId, warrantySearchQuery]);

  const openCreate = useCallback(() => {
    setCreateForm({ project_id: '', location: '', equipment: '', serial_number: '', mac_address: '', issue: '', area: 'supplier', warranty_until: todayDateKey(), last_note: '' });
    setFormError('');
    setShowIssue(false);
    setShowIdentifiers(false);
    setCreateOpen(true);
    setTimeout(() => equipmentInputRef.current?.focus(), 60);
  }, []);

  useEffect(() => {
    if (createRequest.current === warrantyCreateVersion) return;
    createRequest.current = warrantyCreateVersion;
    openCreate();
  }, [warrantyCreateVersion, openCreate]);
  useEffect(() => () => setWarrantySearchQuery(''), [setWarrantySearchQuery]);

  const chooseProject = (projectId: string) => {
    setCreateForm(current => ({ ...current, project_id: projectId }));
  };

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.id || !createForm.project_id || !createForm.location.trim() || !createForm.equipment.trim() || !createForm.issue.trim()) {
      setFormError(copy.required);
      if (!createForm.issue.trim()) {
        setShowIssue(true);
        setTimeout(() => issueRef.current?.focus(), 60);
      }
      return;
    }
    setSaving(true); setFormError('');
    try {
      const created = await createWarrantyCase({ ...createForm, responsible_id: user.id });
      setCases(current => [created, ...current]); setSelectedId(created.id); setCreateOpen(false);
    } catch (saveError) { console.error('Warranty create failed:', saveError); setFormError(copy.saveError); }
    finally { setSaving(false); }
  };

  const openUpdate = () => {
    if (!selected) return;
    setUpdateForm({
      status: canonicalWarrantyStatus(selected.status),
      area: managementAreas.includes(selected.area) ? selected.area : 'operations',
      warranty_until: selected.warranty_until || '',
      last_note: '',
      responsible_id: selected.responsible_id,
    });
    setFormError('');
    setUpdateOpen(true);
  };

  const manager = Boolean(adminProfile?.rol && ['admin', 'supervisor_instalacion', 'aux_operaciones'].includes(adminProfile.rol));
  const canReassign = Boolean(adminProfile?.rol === 'admin' || manager);
  const hasVillaAccess = Boolean(selected?.project_id && projects.some(project => project.id === selected.project_id));
  const canUpdate = Boolean(selected && !isClosedWarrantyStatus(selected.status) && (selected.responsible_id === user?.id || manager || hasVillaAccess));
  const canDelete = Boolean(selected && (selected.responsible_id === user?.id || manager));

  const staffOptions = useMemo(() => {
    const list = [...staff];
    if (selected?.responsible && !list.some(p => p.id === selected.responsible?.id)) {
      list.unshift(selected.responsible);
    }
    return list;
  }, [staff, selected?.responsible]);

  const submitUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !updateForm.last_note.trim()) { setFormError(copy.required); return; }
    if (!allowedWarrantyStatuses(selected.status).includes(updateForm.status)) { setFormError(copy.saveError); return; }
    setSaving(true); setFormError('');
    try {
      const isReassignment = Boolean(canReassign && updateForm.responsible_id && updateForm.responsible_id !== selected.responsible_id);
      const updated = await updateWarrantyCase(selected.id, {
        status: updateForm.status,
        area: updateForm.area,
        warranty_until: updateForm.warranty_until,
        last_note: updateForm.last_note,
        ...(canReassign && updateForm.responsible_id ? { responsible_id: updateForm.responsible_id, isReassignment } : {}),
      });
      setCases(current => current.map(item => item.id === updated.id ? updated : item));
      setUpdateOpen(false);
    } catch (saveError: any) { console.error('Warranty update failed:', saveError); setFormError(saveError?.message || copy.saveError); }
    finally { setSaving(false); }
  };

  const removeSelected = async () => {
    if (!selected || !canDelete || deleting) return;
    const folio = warrantyFolio(selected.case_number);
    if (!window.confirm(copy.deleteConfirm.replace('{folio}', folio))) return;
    setDeleting(true); setError('');
    try {
      await deleteWarrantyCase(selected.id);
      const remaining = cases.filter(item => item.id !== selected.id);
      setCases(remaining);
      setSelectedId(remaining[0]?.id ?? null);
    } catch (deleteError) {
      console.error('Warranty delete failed:', deleteError);
      setError(copy.deleteError);
    } finally { setDeleting(false); }
  };

  return <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
    <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(320px,.85fr)_minmax(0,1.15fr)]">
      <div className="flex min-h-0 flex-col border-b border-slate-200 lg:border-b-0 lg:border-r">
        <div className="border-b border-slate-100 p-3 sm:p-4">
          <div className="flex w-full items-center gap-[3px] overflow-x-auto rounded-[9px] border border-slate-200 bg-slate-100 p-[3px]" role="tablist" aria-label={copy.title}>
            {(['all','open','waiting','closed'] as Filter[]).map(item => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={filter === item}
                onClick={() => setFilter(item)}
                className={`flex flex-1 min-w-max h-[30px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 text-xs transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
                  filter === item
                    ? 'bg-brand-500 font-semibold text-white shadow-xs'
                    : 'font-medium text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <span>{copy[item]}</span>
                <span className={`text-[11px] tabular-nums ${filter === item ? 'font-semibold text-white/85' : 'text-slate-400'}`}>
                  {counts[item]}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {error ? <div role="alert" className="m-2 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">{error}</div> : null}
          {loading ? <div className="space-y-1.5 p-1.5">{[0,1,2].map(item => <div key={item} className="h-[74px] animate-pulse rounded-xl bg-slate-100" />)}</div> : null}
          {!loading && filtered.length === 0 ? <div className="flex min-h-64 flex-col items-center justify-center px-8 text-center"><PackageCheck size={34} className="text-slate-300" /><h3 className="mt-3 text-sm font-semibold text-slate-700">{copy.noCases}</h3><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">{copy.noCasesHint}</p></div> : null}
          {filtered.map(item => {
            const cardLocation = item.project ? warrantyLocation(item) : '';
            return <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`mb-1 w-full rounded-xl border px-3 py-2 text-left transition-colors ${selectedId === item.id ? 'border-orange-300 bg-orange-50/60' : 'border-transparent hover:border-slate-200 hover:bg-slate-50'}`}>
            <div className="flex items-center gap-2.5">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${item.status === 'waiting' ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-600'}`}><PackageCheck size={16} /></div>
               <div className="min-w-0 flex-1">
                 <div className="flex items-center justify-between gap-2">
                   <div className="flex min-w-0 items-center gap-1.5">
                     <p className="min-w-0 truncate text-[13px] font-semibold leading-tight text-slate-900">{item.equipment}</p>
                     <span className="text-slate-300">·</span>
                     <span className="shrink-0 text-xs text-slate-500">{warrantyFolio(item.case_number)}</span>
                   </div>
                   {cardLocation ? <span title={cardLocation} className="max-w-[40%] shrink-0 truncate text-[11px] font-medium text-slate-400">{cardLocation}</span> : null}
                 </div>
                 <p className="mt-0.5 truncate text-xs leading-tight text-slate-500">{item.project ? `${item.project.desarrollo} - ${item.project.villa}` : item.location}</p>
                 <div className="mt-1.5 flex items-center justify-between gap-2">
                   <StatusBadge compact status={item.status} copy={copy} />
                   <span className="truncate text-[11px] text-slate-500">{item.responsible?.nombre || copy.responsible}</span>
                 </div>
               </div>
              <ChevronRight size={15} className="shrink-0 text-slate-300" />
            </div>
          </button>;
          })}
        </div>
      </div>

      <div className="min-h-0 overflow-y-auto bg-slate-50/45">
        {!selected ? <div className="flex h-full min-h-72 flex-col items-center justify-center px-8 text-center"><ShieldCheck size={38} className="text-slate-300" /><p className="mt-3 max-w-xs text-sm leading-6 text-slate-500">{copy.selectCase}</p></div> : <div className="flex min-h-full flex-col gap-3 p-4 lg:h-full">
          <div className="flex shrink-0 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-base font-bold text-slate-900">{selected.equipment}</h2>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{warrantyFolio(selected.case_number)}</span>
            </div>
            {canReassign && !isClosedWarrantyStatus(selected.status) ? (
              <button
                type="button"
                onClick={openUpdate}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand-500 bg-brand-500 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25 active:scale-95"
              >
                <UserCheck size={14} />
                <span>{copy.reassignResponsible}</span>
              </button>
            ) : null}
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-3">
            <div className="bg-white px-4 py-2.5"><p className="text-[11px] font-medium text-slate-400">{copy.villa}</p><p title={selected.project ? `${selected.project.desarrollo} - ${selected.project.villa}` : undefined} className="mt-0.5 truncate text-sm font-semibold text-slate-800">{selected.project ? `${selected.project.desarrollo} - ${selected.project.villa}` : '—'}</p></div>
            <div className="bg-white px-4 py-2.5"><p className="text-[11px] font-medium text-slate-400">{copy.serial}</p><p title={selected.serial_number || undefined} className="mt-0.5 whitespace-pre-line break-words text-sm font-semibold text-slate-800">{selected.serial_number || '—'}</p></div>
            <div className="bg-white px-4 py-2.5"><p className="text-[11px] font-medium text-slate-400">{copy.macAddress}</p><p className="mt-0.5 truncate text-sm font-semibold text-slate-800">{selected.mac_address || '—'}</p></div>
            <div className="bg-white px-4 py-2.5"><p className="text-[11px] font-medium text-slate-400">{copy.responsible}</p><p title={selected.responsible?.nombre || undefined} className="mt-0.5 truncate text-sm font-semibold text-slate-800">{selected.responsible?.nombre || '—'}</p></div>
            <div className="bg-white px-4 py-2.5"><p className="text-[11px] font-medium text-slate-400">{copy.villaArea}</p><p title={warrantyLocation(selected) || undefined} className="mt-0.5 truncate text-sm font-semibold text-slate-800">{warrantyLocation(selected) || '—'}</p></div>
            <div className="bg-white px-4 py-2.5"><p className="text-[11px] font-medium text-slate-400">{copy.deadline}</p><p className="mt-0.5 text-sm font-semibold text-slate-800">{selected.warranty_until ? formatDate(`${selected.warranty_until}T12:00:00`, locale) : copy.noDeadline}</p></div>
          </div>
          <div className="shrink-0 rounded-xl border border-slate-200 bg-white px-4 py-3"><p className="text-[11px] font-semibold text-slate-400">{copy.issue}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-800">{selected.issue}</p></div>

          <div id="warranty-history-panel" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-semibold text-slate-800">{copy.history}</h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{selected.updates.length}</span>
                <StatusBadge compact status={selected.status} copy={copy} />
              </div>
              <div className="flex items-center gap-2">
                {canUpdate ? <button type="button" onClick={openUpdate} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25"><Plus size={14} />{copy.newUpdate}</button> : null}
                {canDelete ? <button type="button" disabled={deleting} onClick={() => void removeSelected()} aria-label={deleting ? copy.deleting : copy.deleteCase} title={deleting ? copy.deleting : copy.deleteCase} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-200 disabled:opacity-50">{deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}</button> : null}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <ol className="space-y-0">{selected.updates.map((update, index) => <li key={update.id} className="relative flex gap-3 pb-5 last:pb-0"><div className="relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-brand-500">{index === 0 ? <Clock3 size={14} /> : <CircleDashed size={14} />}</div>{index < selected.updates.length - 1 ? <span className="absolute left-[13px] top-7 h-[calc(100%-28px)] w-px bg-slate-200" /> : null}<div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p className="min-w-0 truncate text-xs font-semibold text-slate-700">{statusLabel(copy, update.status)}</p><time className="shrink-0 text-[10px] text-slate-400 whitespace-nowrap">{formatDate(update.created_at, locale, true)}</time></div>{update.note ? <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-600">{update.note}</p> : null}<p className="mt-1 text-[10px] text-slate-400">{update.actor?.nombre || selected.responsible?.nombre}</p></div></li>)}</ol>
            </div>
            {isClosedWarrantyStatus(selected.status) ? <div className="flex shrink-0 items-center gap-2.5 border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-600"><CheckCircle2 size={15} className="shrink-0 text-slate-700" />{copy.closedCase}</div> : null}
          </div>
        </div>}
      </div>
    </div>

    {updateOpen && selected && canUpdate ? (
      <div
        className="warranty-gcal-backdrop"
        onMouseDown={event => {
          if (event.target === event.currentTarget && !saving) setUpdateOpen(false);
        }}
      >
        <div
          className="warranty-gcal-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-warranty-title"
          tabIndex={-1}
        >
          <header className="warranty-gcal-topbar">
            <div className="warranty-gcal-drag-handle" aria-hidden="true" title="CaboSystems">
              <GripHorizontal size={18} />
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => setUpdateOpen(false)}
              aria-label={copy.cancel}
              className="warranty-gcal-close-btn"
            >
              <X size={18} />
            </button>
          </header>

          <form onSubmit={submitUpdate} className="warranty-gcal-form">
            {/* Header: Title, Case info & Stage pills */}
            <div className="warranty-gcal-header">
              <div className="flex items-center gap-2">
                <h3 id="update-warranty-title" className="text-lg font-bold text-slate-900 tracking-tight">
                  {copy.followUp}
                </h3>
                <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs font-semibold text-brand-700 border border-orange-200/70">
                  {warrantyFolio(selected.case_number)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs font-medium text-slate-500">
                {selected.equipment}{selected.project ? ` · ${selected.project.desarrollo} - ${selected.project.villa}` : (selected.location ? ` · ${selected.location}` : '')}
              </p>

              {/* Status / Stage pills (styled like Google Calendar pills) */}
              <div role="radiogroup" aria-label={copy.stage} className="mt-3 flex w-full items-center gap-2">
                {allowedWarrantyStatuses(selected.status).map(status => {
                  const active = updateForm.status === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setUpdateForm(current => ({ ...current, status }))}
                      className={`flex h-8 items-center justify-center rounded-lg px-3.5 text-xs font-semibold transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
                        active
                          ? 'bg-brand-500 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                      }`}
                    >
                      {statusLabel(copy, status)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="warranty-gcal-body">
              {/* Row 1: Reasignar responsable (if canReassign) */}
              {canReassign ? (
                <div className="warranty-gcal-row is-centered">
                  <UserCheck className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                  <div className="warranty-gcal-row-content">
                    <AppSelect
                      aria-label={copy.responsible}
                      value={updateForm.responsible_id}
                      onChange={event => {
                        const nextId = event.target.value;
                        setUpdateForm(current => {
                          const nextPerson = staffOptions.find(p => p.id === nextId);
                          const isDifferent = nextId !== selected.responsible_id;
                          const autoNote = isDifferent && !current.last_note
                            ? `Reasignado a ${nextPerson?.nombre || 'nuevo responsable'}.`
                            : current.last_note;
                          return { ...current, responsible_id: nextId, last_note: autoNote };
                        });
                      }}
                      style={{ height: 44, minHeight: 44, fontSize: 13.5 }}
                      className="w-full"
                    >
                      {staffOptions.map(person => (
                        <option key={person.id} value={person.id}>
                          {person.nombre}{person.rol ? ` (${person.rol})` : ''}
                        </option>
                      ))}
                    </AppSelect>
                  </div>
                </div>
              ) : null}

              {/* Row 2: Fecha de inicio / Deadline */}
              <div className="warranty-gcal-row is-centered">
                <CalendarDays className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  <WarrantyDatePicker
                    value={updateForm.warranty_until}
                    onChange={val => setUpdateForm(current => ({ ...current, warranty_until: val }))}
                    locale={locale}
                    todayKey={todayKey}
                    placeholder={`${copy.deadline} (${copy.optional})`}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Row 3: Notificar a compras */}
              <div className="warranty-gcal-row is-centered">
                <Bell className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  <label className="warranty-gcal-checkbox-label">
                    <input
                      type="checkbox"
                      checked={updateForm.area === 'operations'}
                      onChange={event => setUpdateForm(current => ({ ...current, area: event.target.checked ? 'operations' : 'supplier' }))}
                      className="sr-only"
                    />
                    <span
                      className={`warranty-gcal-checkbox-box ${updateForm.area === 'operations' ? 'is-checked' : ''}`}
                      aria-hidden="true"
                    >
                      {updateForm.area === 'operations' && <Check size={12} strokeWidth={3} className="text-white" />}
                    </span>
                    <span className="warranty-gcal-checkbox-text">{copy.notifyPurchasing}</span>
                  </label>
                </div>
              </div>

              {/* Row 4: Nota de seguimiento */}
              <div className="warranty-gcal-row is-top">
                <AlignLeft className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  <textarea
                    required
                    rows={4}
                    value={updateForm.last_note}
                    onChange={event => setUpdateForm(current => ({ ...current, last_note: event.target.value }))}
                    placeholder={`${copy.note} * (Describe los avances o motivo del cambio)...`}
                    className="warranty-gcal-textarea"
                  />
                </div>
              </div>

              {/* Form Error display */}
              {formError ? (
                <div role="alert" className="rounded-lg bg-orange-50 border border-orange-200 px-3.5 py-2 text-xs font-medium text-orange-700">
                  {formError}
                </div>
              ) : null}
            </div>

            {/* Footer */}
            <footer className="warranty-gcal-footer">
              <button
                type="button"
                disabled={saving}
                onClick={() => setUpdateOpen(false)}
                className="warranty-gcal-btn-cancel"
              >
                {copy.cancel}
              </button>
              <button
                disabled={saving}
                className="warranty-gcal-btn-primary"
              >
                {saving ? copy.saving : copy.save}
              </button>
            </footer>
          </form>
        </div>
      </div>
    ) : null}

    {createOpen ? (
      <div
        className="warranty-gcal-backdrop"
        onMouseDown={event => {
          if (event.target === event.currentTarget && !saving) setCreateOpen(false);
        }}
      >
        <div
          className="warranty-gcal-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-warranty-title"
          tabIndex={-1}
        >
          <header className="warranty-gcal-topbar">
            <div className="warranty-gcal-drag-handle" aria-hidden="true" title="CaboSystems">
              <GripHorizontal size={18} />
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => setCreateOpen(false)}
              aria-label={copy.cancel}
              className="warranty-gcal-close-btn"
            >
              <X size={18} />
            </button>
          </header>

          <form onSubmit={submitCreate} className="warranty-gcal-form">
            {/* Header: Title / Encabezado & Equipment Input */}
            <div className="warranty-gcal-header">
              <div className="flex items-center gap-2 mb-2">
                <h3 id="new-warranty-title" className="text-base font-semibold text-slate-800">
                  {copy.newCase}
                </h3>
              </div>
              <input
                ref={equipmentInputRef}
                required
                maxLength={160}
                className="warranty-gcal-title-input"
                placeholder={copy.equipment + ' (ej. Bocina Sonos, Rack TV, Pantalla)...'}
                value={createForm.equipment}
                disabled={saving}
                onChange={event => setCreateForm(current => ({ ...current, equipment: event.target.value }))}
              />
            </div>

            {/* Scrollable Body */}
            <div className="warranty-gcal-body">
              {/* Row 1: Villa & Area */}
              <div className="warranty-gcal-row is-centered">
                <MapPin className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                    <WarrantyProjectSelect
                      projects={projects}
                      value={createForm.project_id}
                      onChange={projectId => chooseProject(projectId)}
                      locale={locale}
                      placeholder={`${copy.noVilla} *`}
                      required
                      className="w-full"
                    />
                    <input
                      required
                      value={createForm.location}
                      onChange={event => setCreateForm(current => ({ ...current, location: event.target.value }))}
                      placeholder={`${copy.villaArea} * (${copy.villaAreaPlaceholder})`}
                      className="warranty-gcal-input"
                      aria-label={`${copy.villaArea} *`}
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Fecha de inicio */}
              <div className="warranty-gcal-row is-centered">
                <CalendarDays className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  <WarrantyDatePicker
                    value={createForm.warranty_until}
                    onChange={val => setCreateForm(current => ({ ...current, warranty_until: val }))}
                    locale={locale}
                    todayKey={todayKey}
                    placeholder={`${copy.deadline} (${copy.optional})`}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Row 3: Notificar a compras */}
              <div className="warranty-gcal-row is-centered">
                <Bell className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  <label className="warranty-gcal-checkbox-label">
                    <input
                      type="checkbox"
                      checked={createForm.area === 'operations'}
                      onChange={event => setCreateForm(current => ({ ...current, area: event.target.checked ? 'operations' : 'supplier' }))}
                      className="sr-only"
                    />
                    <span
                      className={`warranty-gcal-checkbox-box ${createForm.area === 'operations' ? 'is-checked' : ''}`}
                      aria-hidden="true"
                    >
                      {createForm.area === 'operations' && <Check size={12} strokeWidth={3} className="text-white" />}
                    </span>
                    <span className="warranty-gcal-checkbox-text">{copy.notifyPurchasing}</span>
                  </label>
                </div>
              </div>

              {/* Row 4: Falla reportada / Descripción */}
              <div className={`warranty-gcal-row ${!showIssue && !createForm.issue ? 'is-centered' : 'is-top'}`}>
                <AlignLeft className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  {!showIssue && !createForm.issue ? (
                    <button
                      type="button"
                      className="warranty-gcal-add-btn"
                      onClick={() => {
                        setShowIssue(true);
                        setTimeout(() => issueRef.current?.focus(), 60);
                      }}
                    >
                      {language === 'en' ? 'Add reported issue description...' : 'Agregar descripción de la falla...'}
                    </button>
                  ) : (
                    <textarea
                      ref={issueRef}
                      required
                      rows={3}
                      maxLength={5000}
                      value={createForm.issue}
                      onChange={event => setCreateForm(current => ({ ...current, issue: event.target.value }))}
                      placeholder={`${copy.issue} * (${copy.issuePlaceholder})`}
                      className="warranty-gcal-textarea"
                    />
                  )}
                </div>
              </div>

              {/* Row 5: Serie y MAC Address (Opcional - Misma fila) */}
              <div className="warranty-gcal-row is-centered">
                <Cpu className="warranty-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="warranty-gcal-row-content">
                  {!showIdentifiers && !createForm.serial_number && !createForm.mac_address ? (
                    <button
                      type="button"
                      className="warranty-gcal-add-btn"
                      onClick={() => {
                        setShowIdentifiers(true);
                        setTimeout(() => serialRef.current?.focus(), 60);
                      }}
                    >
                      {language === 'en' ? 'Add serial number and MAC address (optional)...' : 'Agregar número de serie o MAC address (opcional)...'}
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 w-full items-start">
                      <textarea
                        ref={serialRef}
                        rows={2}
                        value={createForm.serial_number}
                        onChange={event => setCreateForm(current => ({ ...current, serial_number: event.target.value }))}
                        placeholder={`${copy.serial} (${copy.optional})`}
                        className="warranty-gcal-serial-textarea"
                        aria-label={copy.serial}
                      />
                      <input
                        value={createForm.mac_address}
                        onChange={event => setCreateForm(current => ({ ...current, mac_address: event.target.value }))}
                        placeholder={`${copy.macAddress} (${copy.optional})`}
                        autoCapitalize="characters"
                        spellCheck={false}
                        className="warranty-gcal-input"
                        style={{ height: '50px' }}
                        aria-label={copy.macAddress}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Error display */}
              {formError ? (
                <div role="alert" className="rounded-lg bg-orange-50 border border-orange-200 px-3.5 py-2 text-xs font-medium text-orange-700">
                  {formError}
                </div>
              ) : null}
            </div>

            {/* Footer: Cancelar y Crear caso */}
            <footer className="warranty-gcal-footer">
              <button
                type="button"
                disabled={saving}
                onClick={() => setCreateOpen(false)}
                className="warranty-gcal-btn-cancel"
              >
                {copy.cancel}
              </button>
              <button
                disabled={saving}
                className="warranty-gcal-btn-primary"
              >
                {saving ? copy.creating : copy.create}
              </button>
            </footer>
          </form>
        </div>
      </div>
    ) : null}
  </section>;
}
