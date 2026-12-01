import { useTranslation } from '../../context/LanguageContext';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Download, ExternalLink } from 'lucide-react';
import { downloadRemoteFile } from '../../lib/fileDownload';

interface ImageLightboxModalProps {
  imageUrl: string | null;
  caption?: string | null;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  imageUrl,
  caption,
  onClose,
}) => {
  const { t } = useTranslation();

  // Barra de herramientas que se oculta cuando el mouse no está cerca
  // (se revela al mover el mouse, al entrar al toolbar o al enfocarlo con teclado).
  // En pantallas táctiles (sin hover) la barra se queda visible.
  const [toolbarVisible, setToolbarVisible] = useState(true);
  const hideTimer = useRef<number | null>(null);
  const canHover = useRef(true);
  if (typeof window !== 'undefined') {
    canHover.current = window.matchMedia('(hover: hover)').matches;
  }

  const revealToolbar = useCallback(() => {
    setToolbarVisible(true);
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    hideTimer.current = null;
    if (!canHover.current) return;
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setToolbarVisible(false);
    }, 2400);
  }, []);

  const keepToolbarVisible = useCallback(() => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    setToolbarVisible(true);
  }, []);

  useEffect(() => {
    revealToolbar();
    return () => {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    };
  }, [imageUrl, revealToolbar]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-in fade-in duration-200"
      onClick={onClose}
      onMouseMove={revealToolbar}
      onTouchStart={revealToolbar}
    >
      <div
        className="relative max-w-5xl max-h-[92vh] flex flex-col items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div
          className={`absolute top-3 right-3 z-10 flex items-center gap-2 transition-all duration-300 ${
            toolbarVisible
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 -translate-y-2 pointer-events-none'
          }`}
          onMouseEnter={keepToolbarVisible}
          onMouseLeave={revealToolbar}
          onFocusCapture={keepToolbarVisible}
          aria-hidden={!toolbarVisible}
        >
          <button
            type="button"
            onClick={() => void downloadRemoteFile(imageUrl, caption || 'imagen')}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-brand-500 transition-all shadow-md backdrop-blur-xs cursor-pointer"
            aria-label={t("Descargar imagen")}
            title={t("Descargar imagen")}
          >
            <Download size={18} aria-hidden="true" />
          </button>
          <a
            href={imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-brand-500 transition-all shadow-md backdrop-blur-xs"
            aria-label={t("Abrir en pestaña nueva")}
            title={t("Abrir en pestaña nueva")}
          >
            <ExternalLink size={18} aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-rose-600 transition-all shadow-md backdrop-blur-xs"
            aria-label={t("Cerrar")}
            title={t("Cerrar (Esc)")}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* The Image */}
        <div className="overflow-hidden rounded-2xl border border-white/10 shadow-2xl bg-black/40 flex items-center justify-center max-h-[82vh]">
          <img
            src={imageUrl}
            alt={caption || t("Evidencia técnica")}
            className="max-h-[82vh] max-w-full object-contain rounded-2xl select-none"
          />
        </div>

        {/* Optional Caption */}
        {caption && (
          <div className="mt-3 px-4 py-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/10 text-white text-xs font-medium max-w-xl text-center shadow-lg">
            {caption}
          </div>
        )}
      </div>
    </div>
  );
};
