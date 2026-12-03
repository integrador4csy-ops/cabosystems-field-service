import { layoutViewport } from '../../lib/layoutViewport';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Flag, UserRound, X } from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { getTaskStatusLabel } from '../../lib/uiTranslations';
import { parseDateKey } from '../../lib/taskDates';
import type { Tarea } from '../../types/projects';

let activePreviewCloser: (() => void) | null = null;

export function CalendarTaskPreview({ task, projectLabel, onViewDetails }: { task: Tarea; projectLabel?: string; onViewDetails: () => void }) {
  const { t, locale } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  const cancelOpen = () => { clearTimeout(openTimer.current); };
  const cancelClose = () => { clearTimeout(closeTimer.current); };
  const closeRef = useRef<() => void>(() => {});
  const close = () => {
    cancelOpen();
    cancelClose();
    setOpen(false);
    if (activePreviewCloser === closeRef.current) activePreviewCloser = null;
  };
  closeRef.current = close;
  const show = () => {
    cancelOpen();
    cancelClose();
    if (activePreviewCloser && activePreviewCloser !== closeRef.current) activePreviewCloser();
    activePreviewCloser = closeRef.current;
    setOpen(true);
  };
  const showWithDelay = () => {
    cancelClose();
    if (open) return;
    cancelOpen();
    openTimer.current = setTimeout(show, 90);
  };
  const leave = () => {
    cancelOpen();
    cancelClose();
    closeTimer.current = setTimeout(() => {
      if (!panelRef.current?.contains(document.activeElement) && document.activeElement !== triggerRef.current) close();
    }, 180);
  };
  const closeWithFocus = () => { triggerRef.current?.focus(); close(); };

  useEffect(() => () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    if (activePreviewCloser === closeRef.current) activePreviewCloser = null;
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const layout = layoutViewport(); const anchor = triggerRef.current ? layout.rect(triggerRef.current) : undefined;
      const panel = panelRef.current;
      if (!anchor || !panel) return;
      const width = Math.min(340, layout.width - 24);
      panel.style.width = `${width}px`;
      const height = layout.rect(panel).height;
      const beside = layout.width - anchor.right >= width + 20;
      const left = beside ? anchor.right + 8 : anchor.left >= width + 20 ? anchor.left - width - 8 : anchor.left;
      const top = beside || anchor.left >= width + 20 ? anchor.top : anchor.bottom + 8 + height <= layout.height - 12 ? anchor.bottom + 8 : anchor.top - height - 8;
      panel.style.left = `${Math.max(12, Math.min(left, layout.width - width - 12))}px`;
      panel.style.top = `${Math.max(12, Math.min(top, layout.height - height - 12))}px`;
      panel.style.visibility = 'visible';
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !triggerRef.current?.contains(event.target) && !panelRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); triggerRef.current?.focus(); setOpen(false); }
    };
    const scroll = (event: Event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      const layout = layoutViewport(); const anchor = triggerRef.current ? layout.rect(triggerRef.current) : undefined;
      const scrollViewport = triggerRef.current?.closest('.agenda-month-scroll, .agenda-week-cards, .agenda-columns, .agenda-schedule-col-body, .agenda-schedule-week'); const viewport = scrollViewport ? layout.rect(scrollViewport) : undefined;
      if (anchor && viewport && (anchor.bottom <= viewport.top || anchor.top >= viewport.bottom || anchor.right <= viewport.left || anchor.left >= viewport.right)) setOpen(false);
      else position();
    };
    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const priorityMeta = task.prioridad === 'alta'
    ? { label: t('Alta'), cls: 'bg-red-50 text-red-700 border-red-200' }
    : task.prioridad === 'media'
    ? { label: t('Media'), cls: 'bg-amber-50 text-amber-700 border-amber-200' }
    : { label: t('Baja'), cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  const statusMeta = task.estatus === 'completada'
    ? { badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' }
    : task.estatus === 'en_proceso'
    ? { badgeClass: 'bg-blue-50 text-blue-700 border-blue-200', dotClass: 'bg-blue-500' }
    : { badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400' };
  const assigneeName = task.profiles?.nombre;
  const assigneeInitial = assigneeName ? assigneeName.trim().charAt(0).toUpperCase() : '';

  return <>
    <button ref={triggerRef} type="button" className={`agenda-calendar-task status-${task.estatus}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      onPointerEnter={(event) => { if (event.pointerType !== 'touch') showWithDelay(); }} onPointerLeave={leave} onFocus={show} onBlur={leave} onClick={() => { close(); onViewDetails(); }}
      onKeyDown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); show(); requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true })); } }}>
      <span className="agenda-calendar-status" aria-label={getTaskStatusLabel(task.estatus, t)} />
      <span className="agenda-calendar-task-copy"><strong>{task.titulo}</strong><span>{projectLabel}</span></span>
      <span className="flex items-center gap-1.5 shrink-0 self-center">
        <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9.5px] font-bold uppercase leading-none ${priorityMeta.cls}`}>
          {priorityMeta.label}
        </span>
        {assigneeName && (
          <span
            title={assigneeName}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full overflow-hidden bg-orange-100 text-[9px] font-bold text-[#F78C26] ring-1 ring-slate-200"
          >
            {task.profiles?.avatar_url ? (
              <img src={task.profiles.avatar_url} alt="" className="h-full w-full object-cover" />
            ) : (
              assigneeInitial
            )}
          </span>
        )}
      </span>
    </button>
    {open && createPortal(<div ref={panelRef} id={id} role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} tabIndex={-1} className="agenda-task-preview"
      onPointerEnter={cancelClose} onPointerLeave={leave} onFocus={cancelClose} onBlur={leave}>
      <header><h3 id={`${id}-title`}>{task.titulo}</h3><button type="button" className="workspace-icon" aria-label={t('Cerrar')} onClick={closeWithFocus}><X size={16} aria-hidden="true" /></button></header>
      {projectLabel && <p className="agenda-task-preview-project">{projectLabel}</p>}
      <dl>
        <div>
          <dt>{t('Estado')}</dt>
          <dd>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ${statusMeta.badgeClass}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
              <span>{getTaskStatusLabel(task.estatus, t)}</span>
            </span>
          </dd>
        </div>
        <div><dt><Flag size={14} aria-hidden="true" />{t('Prioridad')}</dt><dd><span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none ${priorityMeta.cls}`}>{priorityMeta.label}</span></dd></div>
        <div><dt><CalendarDays size={14} aria-hidden="true" />{t('Fecha programada')}</dt><dd>{task.fecha_programada ? parseDateKey(task.fecha_programada).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : t('Sin fecha')}</dd></div>
        <div><dt><UserRound size={14} aria-hidden="true" />{t('Responsable')}</dt><dd className="inline-flex items-center gap-1.5">{assigneeName && <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full overflow-hidden bg-orange-100 text-[9px] font-bold text-[#F78C26]">{task.profiles?.avatar_url ? <img src={task.profiles.avatar_url} alt="" className="h-full w-full object-cover" /> : assigneeInitial}</span>}<span>{assigneeName || t('Sin asignar')}</span></dd></div>
      </dl>
      {!!task.subtareas?.length && <ul className="agenda-task-preview-subtasks">{task.subtareas.map((subtask) => <li key={subtask.id}><input type="checkbox" checked={subtask.completada} readOnly tabIndex={-1} aria-label={subtask.titulo} /><span>{subtask.titulo}</span></li>)}</ul>}
    </div>, document.body)}
  </>;
}
