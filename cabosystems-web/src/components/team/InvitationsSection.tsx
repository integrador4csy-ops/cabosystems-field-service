import { useSectionResources } from '../../context/SectionResources';
import { teamInvitations } from '../../lib/teamSnapshot';
import { getRoleLabel } from '../../lib/uiTranslations';
import { useTranslation } from '../../context/LanguageContext';
import { useSidebar } from '../../context/SidebarContext';
import { useDialog } from '../ui/useDialog';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import type { Invitacion } from '../../types/admin';
import {
  Clock,
  Mail,
  Trash2,
  X,
  Check,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import '../AdminUsersModal.css';

interface InvitationsSectionProps {
  active: boolean;
  refreshVersion?: number;
  onInviteClick?: () => void;
  onCountChange?: (count: number) => void;
}

export const InvitationsSection: React.FC<InvitationsSectionProps> = ({
  active,
  refreshVersion = 0,
  onInviteClick,
  onCountChange,
}) => {
  const { t, locale } = useTranslation();
  const { teamSearchQuery } = useSidebar();
  const resources = useSectionResources();
  const cached = resources.queries.read<Invitacion[]>('invitations');
  const [invitaciones, setInvitaciones] = useState<Invitacion[]>(cached || []);
  const [loading, setLoading] = useState(!cached);
  const hasLoaded = useRef(Boolean(cached));
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(null);
  const [globalBanner, setGlobalBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Confirm Modal
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    confirmVariant: 'danger' | 'warning';
    onConfirm: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: '',
    confirmVariant: 'danger',
    onConfirm: () => {},
  });
  const [confirmLoading, setConfirmLoading] = useState(false);

  useEffect(() => {
    if (cached) {
      const pending = cached.filter((inv) => inv.estado === 'pendiente');
      onCountChange?.(pending.length);
    }
  }, []);

  const loadData = useCallback(async (force = true) => {
    if (!hasLoaded.current) setLoading(true);
    try {
      const data = await resources.queries.load('invitations', teamInvitations, force);
      if (data) {
        const list = data as Invitacion[];
        setInvitaciones(list);
        hasLoaded.current = true;
        const pendingCount = list.filter((i) => i.estado === 'pendiente').length;
        onCountChange?.(pendingCount);
      }
    } catch (e: any) {
      console.error('Error fetching invitations:', e);
      setGlobalBanner({
        type: 'error',
        text: t("Error al cargar invitaciones: {value0}", { value0: e?.message || e }),
      });
    } finally {
      setLoading(false);
      resources.markReady();
    }
  }, [t, resources, onCountChange]);

  useEffect(() => {
    if (active) {
      void loadData(refreshVersion > 0);
      setGlobalBanner(null);
      const focus = () => { if (document.visibilityState === 'visible') void loadData(false); };
      window.addEventListener('focus', focus);
      return () => window.removeEventListener('focus', focus);
    }
  }, [active, refreshVersion, loadData]);

  const pendingInvitations = useMemo(() => {
    const pending = invitaciones.filter((inv) => inv.estado === 'pendiente');
    const q = teamSearchQuery.toLowerCase().trim();
    if (!q) return pending;
    return pending.filter(
      (inv) =>
        (inv.email || '').toLowerCase().includes(q) ||
        (inv.rol || '').toLowerCase().includes(q)
    );
  }, [invitaciones, teamSearchQuery]);

  const confirmDialogRef = useDialog(confirmModal.isOpen, () => { if (!confirmLoading) setConfirmModal((previous) => ({ ...previous, isOpen: false })); });


  // Reenviar correo de invitación existente
  const handleResendInvite = async (inv: Invitacion) => {
    setResendingInviteId(inv.id);
    try {
      const { error: fnErr } = await supabase.functions.invoke('invite-colaborador', {
        body: { email: inv.email, rol: inv.rol, token: inv.token, resendOnly: true },
      });

      if (fnErr) {
        let detailedMessage = fnErr.message;
        try {
          const ctx = (fnErr as { context?: Response }).context;
          if (ctx && typeof ctx.json === 'function') {
            const body = await ctx.json();
            if (body?.error) detailedMessage = String(body.error);
          }
        } catch {
          // ignore parse failure
        }
        throw new Error(detailedMessage);
      }

      setGlobalBanner({
        type: 'success',
        text: t("Correo de invitación reenviado automáticamente a {value0}.", { value0: inv.email }),
      });
    } catch (err: any) {
      console.error('Error al reenviar invitación:', err);
      setGlobalBanner({
        type: 'error',
        text: t("Error al reenviar correo: {value0}.", { value0: err?.message || 'No se pudo conectar con el servidor de correo' }),
      });
    } finally {
      setResendingInviteId(null);
    }
  };

  // Revocar invitación
  const handleRevokeInvite = (invite: Invitacion) => {
    setConfirmModal({
      isOpen: true,
      title: t("¿Revocar Invitación y Anular Enlace?"),
      message: t("¿Deseas cancelar la invitación pendiente para {value0}? El enlace enviado quedará invalidado de inmediato y ya no podrá ser utilizado para registrarse.", { value0: invite.email }),
      confirmLabel: t("Sí, Revocar y Anular Enlace"),
      confirmVariant: 'danger',
      onConfirm: async () => {
        try {
          try {
            await supabase.functions.invoke('invite-colaborador', {
              body: { email: invite.email, action: 'revoke' },
            });
          } catch (e) {
            console.warn('Error en función revoke:', e);
          }

          const { data: rpcData, error: rpcErr } = await supabase.rpc('admin_revocar_invitacion', {
            p_invite_id: invite.id,
          });

          if (rpcErr || (rpcData && !rpcData.success)) {
            const { error: directErr } = await supabase
              .from('invitaciones')
              .delete()
              .eq('id', invite.id);

            if (directErr) throw new Error(rpcErr?.message || directErr.message);
          }

          setInvitaciones((prev) => {
            const next = prev.filter((i) => i.id !== invite.id);
            onCountChange?.(next.filter((i) => i.estado === 'pendiente').length);
            return next;
          });
          setGlobalBanner({
            type: 'success',
            text: t("Invitación para {value0} cancelada y enlace invalidado.", { value0: invite.email }),
          });
          loadData();
        } catch (err: any) {
          console.error('Error revocando invitación:', err);
          setGlobalBanner({
            type: 'error',
            text: t("Error al revocar invitación: {value0}", { value0: err?.message || err }),
          });
        }
      },
    });
  };

  return (
    <div className="team-section">
      <div className="team-column-content" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="team-column-header">
          <div className="team-column-title-row">
            <div className="team-column-icon-badge">
              <Clock size={16} />
            </div>
            <div>
              <h2 className="team-column-title flex items-center gap-2">
                <span>{t("Invitaciones Pendientes")}</span>
                <span className="team-count-badge">{pendingInvitations.length}</span>
              </h2>
              <p className="team-column-subtitle">
                {t("Enlaces de acceso emitidos para nuevos colaboradores CaboSystems")}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="team-refresh-button"
            onClick={() => void loadData()}
            disabled={loading}
            title={t("Recargar invitaciones")}
            aria-label={t("Recargar invitaciones")}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="admin-modal-body">
          {globalBanner && (
            <div className={`admin-global-banner ${globalBanner.type}`}>
              {globalBanner.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
              <span className="admin-banner-text">{globalBanner.text}</span>
              <button className="admin-banner-close" onClick={() => setGlobalBanner(null)}>
                <X size={14} />
              </button>
            </div>
          )}

          <div className="admin-tab-pane">
            <div className="admin-users-table-wrapper" tabIndex={0} role="region" aria-label={t("Invitaciones pendientes; desplázate horizontalmente para ver todas las acciones")}>
              <table className="admin-users-table">
                <caption className="sr-only">{t("Invitaciones pendientes")}</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '34%' }}>{t("Correo Invitado")}</th>
                    <th scope="col" style={{ width: '22%' }}>{t("Rol Asignado")}</th>
                    <th scope="col" style={{ width: '16%' }}>{t("Fecha")}</th>
                    <th scope="col" style={{ width: '12%' }}>{t("Estatus")}</th>
                    <th scope="col" style={{ width: '16%', textAlign: 'right' }}>{t("Acciones")}</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="empty-table">
                        <div className="flex flex-col items-center justify-center py-6 gap-2 text-center">
                          <Clock size={28} className="text-slate-300" />
                          <p className="text-sm font-medium text-slate-600">
                            {loading ? t("Cargando invitaciones...") : t("No hay invitaciones pendientes.")}
                          </p>
                          {!loading && onInviteClick && (
                            <button
                              type="button"
                              onClick={onInviteClick}
                              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 transition-colors"
                            >
                              <UserPlus size={14} aria-hidden="true" />
                              {t("Invitar Colaborador")}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    pendingInvitations.map((inv) => {
                      const isPending = inv.estado === 'pendiente';

                      return (
                        <tr key={inv.id}>
                          <td>
                            <div className="invite-email-cell">
                              <div className="invite-email-icon">
                                <Mail size={14} />
                              </div>
                              <span className="user-email-text">{inv.email}</span>
                            </div>
                          </td>
                          <td>
                            <span className="role-tag">{getRoleLabel(inv.rol, t)}</span>
                          </td>
                          <td>
                            <span className="date-tag">
                              {new Date(inv.created_at).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })}
                            </span>
                          </td>
                          <td>
                            <span className={`status-tag ${isPending ? 'pending' : 'accepted'}`}>
                              {isPending ? t("Pendiente") : t("Aceptada")}
                            </span>
                          </td>
                          <td>
                            <div className="actions-cell">
                              {isPending && (
                                <>
                                  <button
                                    className="action-btn email"
                                    onClick={() => handleResendInvite(inv)}
                                    disabled={resendingInviteId === inv.id}
                                    title={t("Reenviar correo automáticamente con el mismo enlace")}
                                  >
                                    <Mail size={13} className={resendingInviteId === inv.id ? 'spin' : ''} />
                                    <span>{resendingInviteId === inv.id ? t("Reenviando...") : t("Reenviar Mail")}</span>
                                  </button>
                                  <button
                                    className="action-btn delete"
                                    onClick={() => handleRevokeInvite(inv)}
                                    title={t("Revocar invitación y anular enlace")}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Modal Confirmación */}
        {confirmModal.isOpen && (
          <div
            className="admin-confirm-backdrop"
            onClick={() => !confirmLoading && setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
          >
            <div ref={confirmDialogRef} role="dialog" aria-modal="true" aria-label={t("Confirmar acción")} tabIndex={-1} className="admin-confirm-card" onClick={(e) => e.stopPropagation()}>
              <div className={`confirm-icon-badge ${confirmModal.confirmVariant}`}>
                <AlertTriangle size={28} />
              </div>
              <h3 className="confirm-title">{confirmModal.title}</h3>
              <p className="confirm-message">{confirmModal.message}</p>

              <div className="confirm-actions-row">
                <button
                  type="button"
                  className="confirm-btn-cancel"
                  disabled={confirmLoading}
                  onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                >
                  {t("Cancelar")}</button>
                <button
                  type="button"
                  className={`confirm-btn-action ${confirmModal.confirmVariant}`}
                  disabled={confirmLoading}
                  onClick={async () => {
                    setConfirmLoading(true);
                    try {
                      await confirmModal.onConfirm();
                      setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                    } finally {
                      setConfirmLoading(false);
                    }
                  }}
                >
                  {confirmLoading ? t("Procesando...") : confirmModal.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
