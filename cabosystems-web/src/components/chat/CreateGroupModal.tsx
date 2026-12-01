import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Users,
  Camera,
  Search,
  Check,
  Video,
  Loader2,
  GripHorizontal,
  MapPin,
} from 'lucide-react';
import { getRoleLabel } from '../../lib/uiTranslations';
import { useTranslation } from '../../context/LanguageContext';
import { useDialog } from '../ui/useDialog';
import { createChatGroup, getAllProfilesForInvite } from '../../lib/chatApi';
import { getProjects } from '../../lib/projectsApi';
import type { Profile } from '../../types/fleet';
import type { ChatGroup } from '../../types/chat';
import type { Proyecto } from '../../types/projects';
import './CreateGroupModal.css';

interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  creatorId: string;
  onGroupCreated: (group: ChatGroup) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  isOpen,
  onClose,
  creatorId,
  onGroupCreated,
}) => {
  const { t } = useTranslation();
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [soloMultimedia, setSoloMultimedia] = useState(false);
  const [fotoFile, setFotoFile] = useState<File | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [availableProjects, setAvailableProjects] = useState<Proyecto[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setNombre('');
      setDescripcion('');
      setSoloMultimedia(false);
      setFotoFile(null);
      setFotoPreview(null);
      setSelectedProjectId('');
      setSelectedMemberIds([]);
      setSearchQuery('');
      setErrorMsg(null);
      loadProfiles();
    }
  }, [isOpen]);

  const loadProfiles = async () => {
    try {
      setLoadingProfiles(true);
      const [profilesData, projectsData] = await Promise.all([
        getAllProfilesForInvite(),
        getProjects().catch(() => []),
      ]);
      // Filter out creator from selection list since creator is auto-added
      setProfiles(profilesData.filter((p) => p.id !== creatorId));
      setAvailableProjects(projectsData);
    } catch (err) {
      console.error('Error loading profiles:', err);
    } finally {
      setLoadingProfiles(false);
    }
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFotoFile(file);
      setFotoPreview(URL.createObjectURL(file));
    }
  };

  const toggleMember = (profileId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(profileId)
        ? prev.filter((id) => id !== profileId)
        : [...prev, profileId]
    );
  };

  const handleSelectAll = () => {
    if (selectedMemberIds.length === filteredProfiles.length) {
      setSelectedMemberIds([]);
    } else {
      setSelectedMemberIds(filteredProfiles.map((p) => p.id));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      setErrorMsg(t("Por favor ingresa un nombre para el grupo."));
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);

      const newGroup = await createChatGroup({
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || undefined,
        fotoFile,
        solo_multimedia: soloMultimedia,
        proyecto_id: selectedProjectId || null,
        creatorId,
        memberIds: selectedMemberIds,
      });

      onGroupCreated(newGroup);
      onClose();
    } catch (err: any) {
      console.error('Error creating group:', err);
      setErrorMsg(err?.message || t("Error al crear el grupo de trabajo."));
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProfiles = profiles.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const name = (p.nombre || p.full_name || '').toLowerCase();
    const role = (p.rol || '').toLowerCase();
    return name.includes(q) || role.includes(q);
  });

  const dialogRef = useDialog(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      className="creategroup-gcal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="creategroup-modal-title"
        tabIndex={-1}
        className="creategroup-gcal-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Topbar: Drag Handle & Close */}
        <header className="creategroup-gcal-topbar">
          <div className="creategroup-gcal-drag-handle" aria-hidden="true" title="CaboSystems">
            <GripHorizontal size={18} />
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={t("Cancelar")}
            className="creategroup-gcal-close-btn"
          >
            <X size={18} />
          </button>
        </header>

        {/* Form */}
        <form onSubmit={handleSubmit} className="creategroup-gcal-form">
          {/* Header: Photo Picker + Group Name & Description */}
          <div className="creategroup-gcal-header">
            <div className="flex items-start gap-4">
              {/* Photo Uploader */}
              <div className="relative group shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-orange-50/40 hover:border-brand-500 text-slate-400 hover:text-brand-500 transition-all overflow-hidden cursor-pointer"
                  title={fotoPreview ? t("Cambiar foto") : t("Agregar foto del grupo")}
                >
                  {fotoPreview ? (
                    <img
                      src={fotoPreview}
                      alt={t("Preview")}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1">
                      <Camera size={22} />
                      <span className="text-[10px] font-medium">{t("Foto")}</span>
                    </div>
                  )}
                </button>
              </div>

              {/* Title & Description Inputs */}
              <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                <input
                  id="creategroup-modal-title"
                  type="text"
                  required
                  maxLength={100}
                  placeholder={t("Nombre del Grupo * (ej. Instalaciones Villa 402)")}
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className="creategroup-gcal-input font-semibold text-slate-900"
                />
                <input
                  type="text"
                  maxLength={250}
                  placeholder={t("Descripción (Opcional - objetivo o instrucciones)...")}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  className="creategroup-gcal-input text-xs text-slate-600"
                />
              </div>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="creategroup-gcal-body">
            {errorMsg && (
              <div role="alert" className="rounded-lg bg-orange-50 border border-orange-200 px-3.5 py-2 text-xs font-medium text-orange-700">
                {t(errorMsg)}
              </div>
            )}

            {/* Row 1: Villa vinculada (MapPin) */}
            <div className="creategroup-gcal-row is-centered">
              <MapPin className="creategroup-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="creategroup-gcal-row-content">
                <select
                  aria-label={t("Villa vinculada (opcional)")}
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="creategroup-gcal-input cursor-pointer"
                >
                  <option value="">{t("Ninguna (Chat general)")}</option>
                  {availableProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.desarrollo} · {p.villa}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 2: Modo Solo Multimedia (Video) */}
            <div className="creategroup-gcal-row is-centered">
              <Video className="creategroup-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="creategroup-gcal-row-content">
                <label className="flex h-11 items-center justify-between w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 hover:border-slate-300 hover:bg-slate-50/60 transition-colors">
                  <span className="text-xs font-semibold text-slate-800">
                    {t("Modo \"Solo Multimedia\" (Fotos y Videos de Evidencia)")}
                  </span>
                  <span
                    className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                      soloMultimedia
                        ? 'border-brand-500 bg-brand-500 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                    aria-hidden="true"
                  >
                    {soloMultimedia && <Check size={11} strokeWidth={3} className="text-white" />}
                  </span>
                  <input
                    type="checkbox"
                    checked={soloMultimedia}
                    onChange={(e) => setSoloMultimedia(e.target.checked)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {/* Row 3: Agregar Colaboradores (Users) */}
            <div className="creategroup-gcal-row is-top">
              <Users className="creategroup-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="creategroup-gcal-row-content">
                <div className="flex items-center justify-between w-full pb-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800">{t("Agregar Colaboradores")}</span>
                    <span className="rounded-full bg-orange-50 border border-orange-200/70 text-brand-700 px-2 py-0.5 text-[10px] font-bold">
                      {selectedMemberIds.length} {t("seleccionados")}
                    </span>
                  </div>
                  {filteredProfiles.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="text-[11px] font-semibold text-brand-600 hover:text-brand-700 hover:underline cursor-pointer"
                    >
                      {selectedMemberIds.length === filteredProfiles.length
                        ? t("Deseleccionar todos")
                        : t("Seleccionar todos")}
                    </button>
                  )}
                </div>

                {/* Member Search Bar */}
                <div className="relative w-full">
                  <Search
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder={t("Buscar colaboradores por nombre o rol...")}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3.5 py-2 text-xs font-medium text-slate-800 placeholder-slate-400 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/15 outline-none transition-all"
                  />
                </div>

                {/* Collaborators List */}
                <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white w-full">
                  {loadingProfiles ? (
                    <div className="flex items-center justify-center p-6 text-xs text-slate-400 gap-2">
                      <Loader2 size={16} className="animate-spin text-brand-500" />
                      <span>{t("Cargando colaboradores...")}</span>
                    </div>
                  ) : filteredProfiles.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      {searchQuery
                        ? t("No se encontraron colaboradores con esa búsqueda")
                        : t("No hay colaboradores registrados")}
                    </div>
                  ) : (
                    filteredProfiles.map((p) => {
                      const isSelected = selectedMemberIds.includes(p.id);
                      const name = p.nombre || p.full_name || t("Técnico");
                      const initials = name
                        .split(' ')
                        .filter(Boolean)
                        .map((n) => n[0])
                        .join('')
                        .substring(0, 2)
                        .toUpperCase();

                      return (
                        <div
                          key={p.id}
                          onClick={() => toggleMember(p.id)}
                          className={`flex items-center justify-between p-2.5 px-3 hover:bg-slate-50 cursor-pointer transition-colors ${
                            isSelected ? 'bg-orange-50/30' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold shrink-0 overflow-hidden">
                              {p.avatar_url ? (
                                <img
                                  src={p.avatar_url}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span>{initials}</span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-800">{name}</p>
                              <p className="truncate text-[10px] font-medium text-slate-400 capitalize">
                                {getRoleLabel(p.rol, t)}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                              isSelected
                                ? 'bg-brand-500 border-brand-500 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                            aria-hidden="true"
                          >
                            {isSelected && <Check size={11} strokeWidth={3} className="text-white" />}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <footer className="creategroup-gcal-footer">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="creategroup-gcal-btn-cancel"
            >
              {t("Cancelar")}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="creategroup-gcal-btn-primary"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>{t("Creando...")}</span>
                </>
              ) : (
                <span>{t("Crear Grupo")}</span>
              )}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
