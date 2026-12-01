import { useEffect, useRef, useState } from 'react';
import { Users, Clock } from 'lucide-react';
import { useSidebar } from '../../context/SidebarContext';
import { useTranslation } from '../../context/LanguageContext';
import { CollaboratorsSection } from './CollaboratorsSection';
import { InvitationsSection } from './InvitationsSection';
import { InviteUserModal } from './InviteUserModal';
import './TeamManagementView.css';
import type { SectionResources } from '../../context/SectionResources';
import { teamProfiles, teamInvitations } from '../../lib/teamSnapshot';

export const prefetchTeam = (resources: SectionResources, section?: string) => {
  if (section === 'invitaciones') {
    return resources.queries.load('invitations', teamInvitations);
  }
  return Promise.all([
    resources.queries.load('collaborators', teamProfiles),
    resources.queries.load('invitations', teamInvitations),
  ]);
};

interface TeamManagementViewProps {
  onTeamChanged: () => void;
}

export function TeamManagementView({ onTeamChanged }: TeamManagementViewProps) {
  const { activeItem, setActiveItem, teamInviteVersion } = useSidebar();
  const { t } = useTranslation();
  const [currentTab, setCurrentTab] = useState<'colaboradores' | 'invitaciones'>(
    activeItem === 'invitaciones' ? 'invitaciones' : 'colaboradores'
  );
  const [collabCount, setCollabCount] = useState<number | null>(null);
  const [inviteCount, setInviteCount] = useState<number | null>(null);
  const [invitationRevision, setInvitationRevision] = useState(0);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const inviteRequest = useRef(teamInviteVersion);

  useEffect(() => {
    if (activeItem === 'invitaciones' || activeItem === 'colaboradores') {
      setCurrentTab(activeItem);
    }
  }, [activeItem]);

  useEffect(() => {
    if (inviteRequest.current === teamInviteVersion) return;
    inviteRequest.current = teamInviteVersion;
    setIsInviteOpen(true);
  }, [teamInviteVersion]);

  const handleTabChange = (tab: 'colaboradores' | 'invitaciones') => {
    setCurrentTab(tab);
    setActiveItem(tab);
  };

  return (
    <section aria-label={t("Gestión de equipo")} className="team-page mx-auto flex w-full max-w-[1440px] h-full min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      {/* Barra de pestañas y acciones principales */}
      <div className="team-tab-header flex shrink-0 items-center justify-between border-b border-slate-200 px-5 bg-white min-h-[48px]">
        {/* Pestañas de Navegación */}
        <nav aria-label={t("Secciones de equipo")} className="flex items-center gap-5 h-full">
          <button
            type="button"
            onClick={() => handleTabChange('colaboradores')}
            className={`team-tab-btn flex items-center gap-2 min-h-[48px] px-0.5 text-[13.5px] border-b-2 transition-colors ${
              currentTab === 'colaboradores'
                ? 'is-active border-brand-500 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 font-medium hover:text-slate-900'
            }`}
          >
            <Users size={16} className={currentTab === 'colaboradores' ? 'text-brand-500' : 'text-slate-400'} aria-hidden="true" />
            <span>{t("sidebar.collaborators")}</span>
            {typeof collabCount === 'number' && (
              <span className={`team-badge-pill ${
                currentTab === 'colaboradores'
                  ? 'bg-brand-50 text-brand-700 border border-brand-200'
                  : 'bg-slate-100 text-slate-600'
              }`}>
                {collabCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('invitaciones')}
            className={`team-tab-btn flex items-center gap-2 min-h-[48px] px-0.5 text-[13.5px] border-b-2 transition-colors ${
              currentTab === 'invitaciones'
                ? 'is-active border-brand-500 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 font-medium hover:text-slate-900'
            }`}
          >
            <Clock size={16} className={currentTab === 'invitaciones' ? 'text-brand-500' : 'text-slate-400'} aria-hidden="true" />
            <span>{t("sidebar.invitations")}</span>
            {typeof inviteCount === 'number' && (
              <span className={`team-badge-pill ${
                currentTab === 'invitaciones'
                  ? 'bg-brand-50 text-brand-700 border border-brand-200'
                  : 'bg-slate-100 text-slate-600'
              }`}>
                {inviteCount}
              </span>
            )}
          </button>
        </nav>
      </div>

      {/* Contenido en ancho completo según la pestaña activa */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {currentTab === 'colaboradores' ? (
          <CollaboratorsSection
            active={true}
            onUserListChanged={onTeamChanged}
            onCountChange={setCollabCount}
          />
        ) : (
          <InvitationsSection
            active={true}
            refreshVersion={invitationRevision}
            onInviteClick={() => setIsInviteOpen(true)}
            onCountChange={setInviteCount}
          />
        )}
      </div>

      <InviteUserModal
        isOpen={isInviteOpen}
        onClose={() => setIsInviteOpen(false)}
        onInviteCreated={() => {
          setInvitationRevision((previous) => previous + 1);
          onTeamChanged();
          handleTabChange('invitaciones');
        }}
      />
    </section>
  );
}
