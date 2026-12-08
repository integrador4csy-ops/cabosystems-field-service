import type { LiveWorker } from '../types/fleet';
import { translateUiText, getLocale, type Translator } from '../lib/uiTranslations';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvg(
  width: number,
  height: number,
  viewBox: string,
  attrs: Record<string, string>,
  children: Array<{ tag: string; attrs: Record<string, string> }>,
  styleText?: string
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  if (styleText) svg.setAttribute('style', styleText);
  for (const child of children) {
    const node = document.createElementNS(SVG_NS, child.tag);
    for (const [key, value] of Object.entries(child.attrs)) node.setAttribute(key, value);
    svg.appendChild(node);
  }
  return svg;
}

function isSafeImageUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function createAvatarWithFallback(
  avatarUrl: string | null | undefined,
  imgClass: string,
  fallbackClass: string,
  initials: string,
  alt: string
): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const fallback = document.createElement('div');
  fallback.className = fallbackClass;
  fallback.textContent = initials;

  if (isSafeImageUrl(avatarUrl)) {
    const img = document.createElement('img');
    img.className = imgClass;
    img.src = avatarUrl;
    img.alt = alt;
    img.decoding = 'async';
    fallback.style.display = 'none';
    img.addEventListener('error', () => {
      img.style.display = 'none';
      fallback.style.display = 'flex';
    });
    fragment.append(img, fallback);
  } else {
    fragment.append(fallback);
  }
  return fragment;
}

function getInitials(displayName: string): string {
  return (
    displayName
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .substring(0, 2)
      .toUpperCase() || 'CS'
  );
}

export function getLife360MarkerSignature(
  worker: LiveWorker,
  heading?: number | null,
  placeName?: string | null,
  dwellTime?: string | null,
  language: 'es' | 'en' = 'es'
): string {
  const { profile, location, isOffline } = worker;
  return JSON.stringify([
    language,
    isOffline,
    profile.nombre ?? '',
    profile.full_name ?? '',
    profile.email ?? '',
    profile.avatar_url ?? '',
    location.velocidad ?? null,
    location.actividad ?? '',
    heading ?? location.rumbo ?? null,
    location.bateria ?? null,
    Boolean(location.esta_cargando),
    placeName ?? '',
    dwellTime ?? '',
  ]);
}

/**
 * Builds the DOM element for the Google Maps marker representing the technician
 * without innerHTML or inline event handlers.
 */
export function createLife360MarkerElement(
  worker: LiveWorker,
  heading?: number | null,
  placeName?: string | null,
  dwellTime?: string | null,
  language: 'es' | 'en' = 'es'
): HTMLDivElement {
  const t: Translator = (text, params) => translateUiText(text, language, params);
  const { profile, location, isOffline } = worker;

  const speed = location.velocidad ? Math.round(location.velocidad) : 0;
  const isDriving = location.actividad === 'conduciendo' || speed > 12;
  const isWalking = location.actividad === 'caminando' || (!isDriving && speed >= 2.5 && speed <= 12);
  const isMoving = isDriving || isWalking || speed >= 3;

  const container = document.createElement('div');
  container.className = `life360-marker-container ${isOffline ? 'is-offline' : ''}`.trim();

  const halo = document.createElement('div');
  halo.className = 'life360-accuracy-halo';
  container.appendChild(halo);

  const wrapper = document.createElement('div');
  wrapper.className = 'life360-avatar-wrapper';

  // Life360 Top Place & Dwell Badge (e.g. "Cabo Systems · 45 min")
  if (!isOffline && !isMoving && (placeName || dwellTime)) {
    const badgeText = placeName
      ? (dwellTime ? `${placeName} · ${dwellTime}` : placeName)
      : (dwellTime || t('En sitio'));

    const pill = document.createElement('div');
    pill.className = 'life360-place-pill';
    pill.title = badgeText;
    const textSpan = document.createElement('span');
    textSpan.className = 'life360-place-text';
    textSpan.textContent = badgeText;
    pill.appendChild(textSpan);
    wrapper.appendChild(pill);
  }

  // Heading pointer arrow when moving
  const effectiveHeading = (heading !== undefined && heading !== null) ? heading : location.rumbo;
  if (!isOffline && isMoving && effectiveHeading !== null && effectiveHeading !== undefined && Number.isFinite(effectiveHeading)) {
    const cone = document.createElement('div');
    cone.className = 'life360-heading-cone';
    cone.style.transform = `rotate(${effectiveHeading}deg)`;
    cone.title = `${t('Rumbo')}: ${effectiveHeading}°`;
    cone.appendChild(
      createSvg(22, 22, '0 0 24 24', { fill: 'none' }, [
        {
          tag: 'path',
          attrs: {
            d: 'M12 2L18 18L12 14L6 18L12 2Z',
            fill: '#f78c26',
            stroke: '#ffffff',
            'stroke-width': '1.8',
            'stroke-linejoin': 'round',
          },
        },
      ])
    );
    wrapper.appendChild(cone);
  }

  const bubble = document.createElement('div');
  bubble.className = 'life360-avatar-bubble';

  const displayName = profile.nombre || profile.full_name || profile.email || 'CS';
  const initials = getInitials(displayName);

  const inner = document.createElement('div');
  inner.className = 'life360-avatar-inner';
  inner.appendChild(
    createAvatarWithFallback(profile.avatar_url, 'life360-avatar-img', 'life360-avatar-fallback', initials, displayName)
  );
  bubble.appendChild(inner);

  const statusDot = document.createElement('span');
  statusDot.className = `life360-avatar-status-dot ${isOffline ? 'offline' : 'online'}`;
  bubble.appendChild(statusDot);

  if (isDriving) {
    const badge = document.createElement('div');
    badge.className = 'life360-speed-badge';
    badge.title = t('En vehículo');
    badge.appendChild(
      createSvg(
        10,
        10,
        '0 0 24 24',
        { fill: 'none', stroke: '#f78c26', 'stroke-width': '2.5' },
        [
          { tag: 'path', attrs: { d: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2' } },
          { tag: 'circle', attrs: { cx: '7', cy: '17', r: '2' } },
          { tag: 'circle', attrs: { cx: '17', cy: '17', r: '2' } },
        ]
      )
    );
    bubble.appendChild(badge);
  } else if (isWalking) {
    const badge = document.createElement('div');
    badge.className = 'life360-speed-badge';
    badge.title = t('Caminando');
    badge.appendChild(
      createSvg(
        10,
        10,
        '0 0 24 24',
        { fill: 'none', stroke: '#34d399', 'stroke-width': '2.5' },
        [
          { tag: 'path', attrs: { d: 'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.5-2 8.5V16' } },
          { tag: 'path', attrs: { d: 'M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.5 2 8.5V20' } },
        ]
      )
    );
    bubble.appendChild(badge);
  }

  wrapper.appendChild(bubble);

  const pointer = document.createElement('div');
  pointer.className = 'life360-bubble-pointer';
  wrapper.appendChild(pointer);

  const batteryLevel = location.bateria !== null ? `${location.bateria}%` : '--%';
  const isCharging = Boolean(location.esta_cargando);
  const batteryPill = document.createElement('div');
  batteryPill.className = `life360-battery-pill ${isCharging ? 'is-charging' : ''}`.trim();
  batteryPill.appendChild(
    isCharging
      ? createSvg(11, 11, '0 0 24 24', { fill: '#f78c26', stroke: '#f78c26', 'stroke-width': '1.5' }, [
          { tag: 'polygon', attrs: { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' } },
        ])
      : createSvg(
          12,
          12,
          '0 0 24 24',
          { fill: 'none', stroke: '#64748b', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
          [
            { tag: 'rect', attrs: { x: '2', y: '7', width: '16', height: '10', rx: '2', ry: '2' } },
            { tag: 'line', attrs: { x1: '22', y1: '11', x2: '22', y2: '13' } },
          ]
        )
  );
  const batterySpan = document.createElement('span');
  batterySpan.textContent = batteryLevel;
  batteryPill.appendChild(batterySpan);
  wrapper.appendChild(batteryPill);

  container.appendChild(wrapper);
  return container;
}

function createHoverCardRow(label: string, valueBuilder: (valueEl: HTMLSpanElement) => void): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'hover-card-row';
  const labelEl = document.createElement('span');
  labelEl.className = 'hover-card-label';
  labelEl.textContent = label;
  const valueEl = document.createElement('span');
  valueEl.className = 'hover-card-value';
  valueBuilder(valueEl);
  row.append(labelEl, valueEl);
  return row;
}

/**
 * Builds the DOM element for the CaboSystems Hover Card displayed when hovering a technician pin
 * without innerHTML or inline event handlers.
 */
export function createHoverCardElement(
  worker: LiveWorker,
  placeName?: string | null,
  dwellStartedAt?: number | null,
  language: 'es' | 'en' = 'es'
): HTMLDivElement {
  const t: Translator = (text, params) => translateUiText(text, language, params);
  const locale = getLocale(language);
  const { profile, location, isOffline } = worker;

  const updatedDate = new Date(location.updated_at);
  const dateOptions: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
  const timeOptions: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
  const validUpdate = Number.isFinite(updatedDate.getTime());
  const dateFormatted = validUpdate ? updatedDate.toLocaleDateString(locale, dateOptions) : t('No disponible');
  const timeFormatted = validUpdate ? updatedDate.toLocaleTimeString(locale, timeOptions) : '';
  const sinceDate = dwellStartedAt != null && Number.isFinite(dwellStartedAt) ? new Date(dwellStartedAt) : null;
  const sinceDisplay = sinceDate
    ? sinceDate.toLocaleString(locale, { ...dateOptions, hour: '2-digit', minute: '2-digit' })
    : null;

  const diffSec = Math.max(0, Math.floor((Date.now() - updatedDate.getTime()) / 1000));
  const isRecent = !isOffline && diffSec < 60;

  const displayName = profile.nombre || profile.full_name || profile.email || t('Técnico CaboSystems');
  const initials = getInitials(displayName);

  const root = document.createElement('div');
  root.className = 'hover-card-inner';

  // Cierre propio estilo Google Maps (la X nativa del InfoWindow se oculta en el CSS)
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'hover-card-close';
  closeButton.setAttribute('aria-label', t('Cerrar'));
  closeButton.title = t('Cerrar');
  closeButton.appendChild(
    createSvg(
      14,
      14,
      '0 0 24 24',
      { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      [{ tag: 'path', attrs: { d: 'M18 6 6 18M6 6l12 12' } }]
    )
  );
  root.appendChild(closeButton);

  // Header
  const header = document.createElement('div');
  header.className = 'hover-card-header';
  header.appendChild(
    createAvatarWithFallback(profile.avatar_url, 'hover-card-avatar', 'hover-card-avatar-fallback', initials, '')
  );

  const info = document.createElement('div');
  info.className = 'hover-card-info';

  const title = document.createElement('h4');
  title.className = 'hover-card-title';
  title.textContent = displayName;

  const subtitle = document.createElement('div');
  subtitle.className = 'hover-card-subtitle';
  subtitle.textContent = profile.email || 'CaboSystems';

  const badges = document.createElement('div');
  badges.className = 'hover-card-badges';

  const roleValue = profile.rol || profile.role || 'tecnico';
  const roleBadge = document.createElement('span');
  roleBadge.className = 'hover-card-badge role';
  roleBadge.textContent = roleValue === 'admin' ? t('Administrador') : t('Técnico de Campo');

  const statusBadge = document.createElement('span');
  statusBadge.className = `hover-card-badge ${isOffline ? 'offline' : 'online'}`;
  if (isOffline) {
    statusBadge.textContent = t('Desconectado');
  } else {
    const dot = document.createElement('span');
    dot.setAttribute('style', 'display:inline-block;width:6px;height:6px;border-radius:50%;background:#10b981;margin-right:4px;');
    dot.setAttribute('aria-hidden', 'true');
    statusBadge.append(dot, document.createTextNode(t('En línea')));
  }

  badges.append(roleBadge, statusBadge);
  info.append(title, subtitle, badges);
  header.appendChild(info);
  root.appendChild(header);

  // Location row
  root.appendChild(
    createHoverCardRow(t('Ubicación'), (el) => {
      el.style.color = '#f78c26';
      el.style.fontWeight = '700';
      el.textContent = placeName || 'San José del Cabo';
    })
  );

  // Dwell since row
  if (sinceDisplay) {
    root.appendChild(
      createHoverCardRow(t('Desde:'), (el) => {
        el.style.color = '#0284c7';
        el.style.fontWeight = '600';
        el.textContent = sinceDisplay;
      })
    );
  }

  // Activity / speed row
  const speed = location.velocidad ? Math.round(location.velocidad) : 0;
  const isDrivingCard = location.actividad === 'conduciendo' || speed > 12;
  const isWalkingCard = location.actividad === 'caminando' || (!isDrivingCard && speed >= 2.5 && speed <= 12);

  root.appendChild(
    createHoverCardRow(t('Estado'), (el) => {
      if (isDrivingCard) {
        el.textContent = speed > 0 ? t('Conduciendo ({value0} km/h)', { value0: speed }) : t('En vehículo');
      } else if (isWalkingCard) {
        el.textContent = speed > 0 ? t('Caminando ({value0} km/h)', { value0: speed }) : t('Caminando a pie');
      } else {
        const dot = document.createElement('span');
        dot.setAttribute('style', 'display:inline-block;width:8px;height:8px;border-radius:50%;background:#10b981;margin-right:6px;');
        dot.setAttribute('aria-hidden', 'true');
        el.append(dot, document.createTextNode(t('En sitio / Detenido')));
      }
    })
  );

  // Battery row
  root.appendChild(
    createHoverCardRow(t('Batería'), (el) => {
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      if (location.bateria !== null) {
        el.appendChild(
          location.esta_cargando
            ? createSvg(
                14,
                14,
                '0 0 24 24',
                { fill: '#f78c26', stroke: '#f78c26', 'stroke-width': '1.5' },
                [{ tag: 'polygon', attrs: { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' } }],
                'display:inline-block; vertical-align:middle; margin-right:4px;'
              )
            : createSvg(
                14,
                14,
                '0 0 24 24',
                { fill: 'none', stroke: '#94a3b8', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
                [
                  { tag: 'rect', attrs: { x: '2', y: '7', width: '16', height: '10', rx: '2', ry: '2' } },
                  { tag: 'line', attrs: { x1: '22', y1: '11', x2: '22', y2: '13' } },
                ],
                'display:inline-block; vertical-align:middle; margin-right:4px;'
              )
        );
        const pct = document.createElement('span');
        pct.style.fontWeight = '700';
        pct.textContent = `${location.bateria}%`;
        el.appendChild(pct);
      } else {
        el.textContent = t('No disponible');
      }
    })
  );

  // Footer
  const footer = document.createElement('div');
  footer.className = 'hover-card-footer';
  const footerLabel = document.createElement('span');
  footerLabel.textContent = t('Última actualización:');
  const footerValue = document.createElement('strong');
  footerValue.style.color = isRecent ? '#059669' : '#64748b';
  footerValue.style.fontWeight = '700';
  footerValue.style.textAlign = 'right';
  footerValue.appendChild(document.createTextNode(dateFormatted));
  if (timeFormatted) {
    footerValue.appendChild(document.createElement('br'));
    footerValue.appendChild(document.createTextNode(timeFormatted));
  }
  footer.append(footerLabel, footerValue);
  root.appendChild(footer);

  return root;
}
