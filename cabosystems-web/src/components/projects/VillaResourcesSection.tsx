import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  createProjectResource,
  deleteProjectResource,
  getProjectResources,
  updateProjectResource,
} from '../../lib/projectsApi';
import type { ProyectoRecurso } from '../../types/projects';
import { useTranslation } from '../../context/LanguageContext';

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  if (/^www\.\S+$/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

function isPdfUrl(url: string): boolean {
  return /\.pdf($|[?#])/i.test(url);
}

interface VillaResourcesSectionProps {
  villaId: string;
  admin: boolean;
}

export function VillaResourcesSection({ villaId, admin }: VillaResourcesSectionProps) {
  const { language } = useTranslation();
  const es = language === 'es';

  const [resources, setResources] = useState<ProyectoRecurso[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Create form state (admin only)
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newFile, setNewFile] = useState<File | null>(null);
  const newFileInputRef = useRef<HTMLInputElement>(null);

  // Inline edit state (admin only)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editRemoveExistingFile, setEditRemoveExistingFile] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getProjectResources(villaId);
      setResources(list);
    } catch {
      setError(es ? 'No se pudieron cargar los recursos del proyecto.' : 'Could not load project resources.');
    } finally {
      setLoading(false);
    }
  }, [villaId, es]);

  useEffect(() => {
    setAdding(false);
    setEditingId(null);
    setNewTitle('');
    setNewContent('');
    setNewFile(null);
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || busy) return;
    const titulo = newTitle.trim();
    const contenido = newContent.trim();
    if (!titulo || (!contenido && !newFile)) {
      setError(
        es
          ? 'Indica un título y agrega un enlace/texto o adjunta un archivo.'
          : 'Provide a title and either add a link/text or attach a file.'
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await createProjectResource({
        proyecto_id: villaId,
        titulo,
        contenido,
        file: newFile,
        orden: resources.length,
      });
      setResources(prev => [...prev, created]);
      setNewTitle('');
      setNewContent('');
      setNewFile(null);
      if (newFileInputRef.current) newFileInputRef.current.value = '';
      setAdding(false);
    } catch {
      setError(es ? 'No se pudo guardar el recurso.' : 'Could not save the resource.');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: ProyectoRecurso) => {
    setEditingId(item.id);
    setEditTitle(item.titulo);
    setEditContent(item.contenido || '');
    setEditFile(null);
    setEditRemoveExistingFile(false);
    setError('');
  };

  const handleUpdate = async (item: ProyectoRecurso) => {
    if (!admin || busy) return;
    const titulo = editTitle.trim();
    const contenido = editContent.trim();
    const hasFileAfterEdit = Boolean(editFile) || (Boolean(item.archivo_path) && !editRemoveExistingFile);
    if (!titulo || (!contenido && !hasFileAfterEdit)) {
      setError(
        es
          ? 'Indica un título y agrega un enlace/texto o adjunta un archivo.'
          : 'Provide a title and either add a link/text or attach a file.'
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await updateProjectResource(item.id, {
        proyecto_id: villaId,
        titulo,
        contenido,
        file: editFile,
        removeFile: editRemoveExistingFile,
        previousArchivoPath: item.archivo_path,
      });
      setResources(prev => prev.map(r => (r.id === item.id ? updated : r)));
      setEditingId(null);
      setEditFile(null);
      setEditRemoveExistingFile(false);
    } catch {
      setError(es ? 'No se pudo actualizar el recurso.' : 'Could not update the resource.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (item: ProyectoRecurso) => {
    if (!admin || busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteProjectResource(item.id, item.archivo_path);
      setResources(prev => prev.filter(r => r.id !== item.id));
      if (editingId === item.id) setEditingId(null);
    } catch {
      setError(es ? 'No se pudo eliminar el recurso.' : 'Could not delete the resource.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      id="villa-panel-resources"
      role="tabpanel"
      aria-labelledby="villa-tab-resources"
      className="pd-tab-panel space-y-4 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {es ? 'Recursos del proyecto' : 'Project resources'}
          </h3>
          <p className="text-xs text-slate-500">
            {es
              ? 'Enlaces, documentos PDF, planos, archivos adjuntos y notas de referencia para esta villa.'
              : 'Links, PDFs, blueprints, attached files, and reference notes for this villa.'}
          </p>
        </div>
        {admin && !adding && (
          <button
            type="button"
            className="pd-primary"
            disabled={busy}
            onClick={() => {
              setAdding(true);
              setError('');
            }}
          >
            <Plus size={15} />
            <span>{es ? 'Agregar recurso' : 'Add resource'}</span>
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="pd-error">
          {error}
        </p>
      )}

      {admin && adding && (
        <form
          onSubmit={e => void handleCreate(e)}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
        >
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              {es ? 'Título o nombre' : 'Title or name'}
            </label>
            <input
              type="text"
              maxLength={200}
              required
              disabled={busy}
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              placeholder={es ? 'Ej. Planos PDF, Carpeta Drive, Manual...' : 'E.g. Blueprints PDF, Drive folder...'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#f78c26] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              {es ? 'Link, PDF o texto' : 'Link, PDF, or text'}
            </label>
            <textarea
              rows={2}
              maxLength={4000}
              disabled={busy}
              value={newContent}
              onChange={e => setNewContent(e.target.value)}
              placeholder={es ? 'https://... o notas del recurso' : 'https://... or resource notes'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#f78c26] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              {es ? 'Archivo adjunto (opcional)' : 'Attachment (optional)'}
            </label>
            <input
              ref={newFileInputRef}
              type="file"
              disabled={busy}
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0] ?? null;
                setNewFile(file);
                if (file && !newTitle.trim()) {
                  setNewTitle(file.name.replace(/\.[^/.]+$/, ''));
                }
              }}
            />
            {newFile ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2 text-slate-700">
                  <Paperclip size={14} className="shrink-0 text-[#f78c26]" />
                  <span className="truncate font-medium">{newFile.name}</span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={es ? 'Quitar archivo' : 'Remove file'}
                  onClick={() => {
                    setNewFile(null);
                    if (newFileInputRef.current) newFileInputRef.current.value = '';
                  }}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => newFileInputRef.current?.click()}
                className="pd-button"
              >
                <Paperclip size={14} />
                <span>{es ? 'Adjuntar archivo (PDF, imagen, doc...)' : 'Attach file (PDF, image, doc...)'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              className="pd-button"
              disabled={busy}
              onClick={() => {
                setAdding(false);
                setNewTitle('');
                setNewContent('');
                setNewFile(null);
                if (newFileInputRef.current) newFileInputRef.current.value = '';
              }}
            >
              {es ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="pd-primary"
              disabled={busy || !newTitle.trim() || (!newContent.trim() && !newFile)}
            >
              {busy ? (es ? 'Guardando...' : 'Saving...') : (es ? 'Guardar recurso' : 'Save resource')}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" />
          <span>{es ? 'Cargando recursos...' : 'Loading resources...'}</span>
        </div>
      ) : resources.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-8 text-center text-sm text-slate-500">
          {es ? 'No hay recursos registrados para este proyecto.' : 'No resources registered for this project.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {resources.map(item => {
            const url = item.contenido ? normalizeUrl(item.contenido) : null;
            const isEditing = editingId === item.id;
            const hasExistingAttachment = Boolean(item.archivo_path) && !editRemoveExistingFile;

            if (isEditing && admin) {
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                >
                  <input
                    type="text"
                    maxLength={200}
                    disabled={busy}
                    value={editTitle}
                    onChange={e => setEditTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-[#f78c26] focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    maxLength={4000}
                    disabled={busy}
                    value={editContent}
                    onChange={e => setEditContent(e.target.value)}
                    placeholder={es ? 'https://... o notas del recurso' : 'https://... or resource notes'}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-[#f78c26] focus:outline-none"
                  />

                  <input
                    ref={editFileInputRef}
                    type="file"
                    disabled={busy}
                    className="hidden"
                    onChange={e => {
                      const file = e.target.files?.[0] ?? null;
                      setEditFile(file);
                    }}
                  />

                  {editFile ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2 text-slate-700">
                        <Paperclip size={13} className="shrink-0 text-[#f78c26]" />
                        <span className="truncate font-medium">{editFile.name}</span>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditFile(null);
                          if (editFileInputRef.current) editFileInputRef.current.value = '';
                        }}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : hasExistingAttachment ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2 text-slate-700">
                        <Paperclip size={13} className="shrink-0 text-slate-400" />
                        <span className="truncate font-medium">{item.archivo_nombre || (es ? 'Archivo adjunto' : 'Attached file')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => editFileInputRef.current?.click()}
                          className="text-xs font-medium text-[#f78c26] hover:underline"
                        >
                          {es ? 'Reemplazar' : 'Replace'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditRemoveExistingFile(true)}
                          className="text-slate-400 hover:text-red-600"
                          aria-label={es ? 'Quitar archivo' : 'Remove file'}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => editFileInputRef.current?.click()}
                      className="pd-button"
                    >
                      <Paperclip size={14} />
                      <span>{es ? 'Adjuntar archivo' : 'Attach file'}</span>
                    </button>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      className="pd-button"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(null);
                        setEditFile(null);
                        setEditRemoveExistingFile(false);
                      }}
                    >
                      <X size={14} />
                      <span>{es ? 'Cancelar' : 'Cancel'}</span>
                    </button>
                    <button
                      type="button"
                      className="pd-primary"
                      disabled={
                        busy ||
                        !editTitle.trim() ||
                        (!editContent.trim() && !editFile && !hasExistingAttachment)
                      }
                      onClick={() => void handleUpdate(item)}
                    >
                      <Check size={14} />
                      <span>{es ? 'Guardar' : 'Save'}</span>
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:border-slate-300"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    {(url && isPdfUrl(url)) || (item.archivo_nombre && isPdfUrl(item.archivo_nombre)) ? (
                      <FileText size={15} className="shrink-0 text-[#f78c26]" />
                    ) : (
                      <Link2 size={15} className="shrink-0 text-slate-400" />
                    )}
                    <strong className="truncate text-sm font-semibold text-slate-900">
                      {item.titulo}
                    </strong>
                  </div>

                  {url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-[#f78c26] hover:underline break-all"
                    >
                      <span className="truncate">{item.contenido}</span>
                      <ExternalLink size={12} className="shrink-0" />
                    </a>
                  ) : item.contenido ? (
                    <p className="whitespace-pre-wrap break-words text-xs text-slate-600">
                      {item.contenido}
                    </p>
                  ) : null}

                  {item.archivo_url ? (
                    <div>
                      <a
                        href={item.archivo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 py-1 text-xs font-medium text-[#d96d0f] hover:bg-orange-100/70"
                      >
                        <Paperclip size={12} className="shrink-0" />
                        <span className="truncate">{item.archivo_nombre || (es ? 'Ver archivo adjunto' : 'View attachment')}</span>
                        <ExternalLink size={12} className="shrink-0" />
                      </a>
                    </div>
                  ) : null}
                </div>

                {admin && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="pd-icon"
                      aria-label={es ? `Editar ${item.titulo}` : `Edit ${item.titulo}`}
                      title={es ? 'Editar' : 'Edit'}
                      disabled={busy}
                      onClick={() => startEdit(item)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="pd-icon pd-danger-icon"
                      aria-label={es ? `Eliminar ${item.titulo}` : `Delete ${item.titulo}`}
                      title={es ? 'Eliminar' : 'Delete'}
                      disabled={busy}
                      onClick={() => void handleDelete(item)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
