/* Site BURN : lit les infos réelles du launcher (API locale). */

const el = (id) => document.getElementById(id);
const REFRESH_MS = 5000;
const CATALOG_REFRESH_MS = 30000;
const CLOUD_API = 'https://burn.burn-launcher.workers.dev';
const DEVICE = new URLSearchParams(location.search).get('device');

// En local, le site est servi par le launcher : /api suffit (même origine).
// Sur burn.burn-launcher.workers.dev, l'API Cloudflare est sur la même origine.
// Sur GitHub Pages, on utilise l'API Cloudflare publique. Une API distante peut
// être forcée via ?api=https://... ou window.BURN_API avant app.js.
const API_BASE = (() => {
  const fromQuery = new URLSearchParams(location.search).get('api');
  const configured = fromQuery || window.BURN_API || '';
  if (configured) return String(configured).replace(/\/+$/, '');
  const host = location.hostname;
  if (['localhost', '127.0.0.1', '::1', ''].includes(host)) return '';
  // Seul le domaine de l'API est en même origine. burn-site.* est le site
  // statique : son /api n'existe pas, il doit appeler l'API Cloudflare.
  if (host === 'burn.burn-launcher.workers.dev') return '';
  return CLOUD_API;
})();

const IS_LOCAL = API_BASE === '' || API_BASE.includes('127.0.0.1') || API_BASE.includes('localhost');

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

// Le catalogue suit la rotation de la boutique : rafraîchi toutes les 60 s.

const STATE_LABEL = { online: 'Opérationnel', offline: 'Hors ligne', dev: 'En développement' };

function create(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatDuration(seconds) {
  const s = Number(seconds) || 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} h ${String(m).padStart(2, '0')}`;
  return `${m} min`;
}

function formatDate(value) {
  if (!value) return '';
  try {
    return new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

async function getJson(path, fallback = null) {
  try {
    const response = await fetch(apiUrl(path), { cache: 'no-store' });
    if (!response.ok) return fallback;
    return await response.json();
  } catch {
    return fallback;
  }
}

function renderServices(services) {
  const grid = el('services');
  if (!grid) return;
  grid.replaceChildren(
    ...services.map((service, index) => {
      const state = service.state === 'online' ? 'online' : service.state === 'dev' ? 'dev' : 'offline';
      const card = create('article', `service ${state}`);
      card.style.animationDelay = `${index * 40}ms`;
      card.append(create('i', 'service-dot'));
      const body = create('div');
      body.append(create('strong', '', service.name));
      if (service.detail) body.append(create('span', '', service.detail));
      card.append(body);
      card.append(create('span', 'service-state', STATE_LABEL[state] ?? state));
      return card;
    }),
  );
}

function renderNews(items) {
  const list = el('news-list');
  if (!list) return;
  if (!Array.isArray(items) || items.length === 0) {
    list.replaceChildren(create('p', 'muted small', 'Aucune actualité pour le moment.'));
    return;
  }
  list.replaceChildren(
    ...items.slice(0, 6).map((item) => {
      const card = create('article', 'news-card');
      if (item.tag) card.append(create('span', 'tag', item.tag));
      card.append(create('h3', '', item.title || 'Actualité'));
      if (item.body) card.append(create('p', '', item.body));
      card.append(create('time', '', formatDate(item.publishedAt)));
      return card;
    }),
  );
}

/* ------------------------------ classement ------------------------------- */

function liveBadge(sectionId, text, ok = true) {
  const head = document.querySelector(`#${sectionId} .section-head`);
  if (!head) return;
  let badge = head.querySelector('.live-badge');
  if (!badge) {
    badge = create('span', 'live-badge');
    head.append(badge);
  }
  badge.textContent = text;
  badge.classList.toggle('off', !ok);
}

function initialsNode(name = '') {
  const label = String(name).trim().slice(0, 2).toUpperCase() || '?';
  let hash = 0;
  for (const char of String(name)) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  const node = create('span', 'lb-avatar lb-initials', label);
  node.style.background = `linear-gradient(160deg, hsl(${hash} 70% 55%), hsl(${(hash + 45) % 360} 70% 38%))`;
  return node;
}

function avatarNode(entry) {
  const wrap = create('span', 'lb-avatar-wrap');
  const url = entry.avatar_url || entry.avatarUrl;

  if (url) {
    const image = create('img', 'lb-avatar');
    image.src = url;
    image.alt = entry.username || '';
    image.loading = 'lazy';
    image.addEventListener('error', () => image.replaceWith(initialsNode(entry.username)));
    wrap.append(image);
  } else {
    wrap.append(initialsNode(entry.username));
  }

  if (entry.discordLinked) {
    const badge = create('span', 'lb-discord', 'D');
    badge.title = 'Connecté à Discord';
    wrap.append(badge);
  }
  return wrap;
}

function renderLeaderboard(data) {
  const list = el('leaderboard-list');
  if (!list) return;
  const entries = Array.isArray(data?.entries) ? data.entries : [];

  if (!data) {
    list.replaceChildren(
      create(
        'p',
        'muted small',
        IS_LOCAL
          ? "Classement indisponible : le launcher BURN n'est pas ouvert sur ce PC."
          : "Classement indisponible : ouvre le launcher BURN sur ce PC, ou ajoute ?api=https://ton-api à l'adresse du site.",
      ),
    );
    liveBadge('leaderboard', 'HORS LIGNE', false);
    return;
  }

  if (entries.length === 0) {
    list.replaceChildren(create('p', 'muted small', 'Aucun joueur classé pour le moment.'));
    liveBadge('leaderboard', 'EN DIRECT · 0 joueur');
    return;
  }

  list.replaceChildren(
    ...entries.map((entry) => {
      const rank = Number(entry.rank) || 0;
      const row = create('div', `lb-row${rank >= 1 && rank <= 3 ? ` top-${rank}` : ''}`);
      row.append(create('span', 'lb-rank', rank ? `#${rank}` : '#?'));
      row.append(avatarNode(entry));

      const info = create('div', 'lb-info');
      info.append(create('strong', '', entry.username || 'Joueur'));
      info.append(
        create(
          'span',
          'muted small',
          `Niveau ${entry.level ?? 1} · ${formatDuration(entry.seconds)} · ${entry.sessions ?? 0} session(s)`,
        ),
      );
      row.append(info);

      row.append(
        create('span', 'lb-credits', `${Number(entry.credits || 0).toLocaleString('fr-FR')} crédits`),
      );
      return row;
    }),
  );

  const time = data.updatedAt
    ? new Date(data.updatedAt).toLocaleTimeString('fr-FR')
    : new Date().toLocaleTimeString('fr-FR');
  liveBadge('leaderboard', `EN DIRECT · ${entries.length} joueur(s) · maj ${time}`);
}

/* -------------------------------- boutique -------------------------------- */

const SECTION_LABELS = {
  Daily: 'Boutique du jour',
  BRDailyStorefront: 'Boutique du jour',
  Featured: 'À la une',
  BRWeeklyStorefront: 'À la une',
  STWSpecialEventStorefront: 'Événement',
  STWRotationalEventStorefront: 'Rotation',
};

function sectionLabel(name) {
  return SECTION_LABELS[name] || name || 'Boutique';
}

function rarityClass(rarity) {
  return `rarity-${String(rarity || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;
}

function renderCatalog(data) {
  const list = el('catalog-list');
  if (!list) return;

  const sections = Array.isArray(data?.sections) ? data.sections : [];
  const seen = new Set();
  const offers = sections
    .flatMap((section) =>
      (section.offers ?? []).map((offer) => ({ ...offer, sectionName: section.name })),
    )
    .filter((offer) => {
      const key = offer.templateId || offer.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  if (offers.length === 0) {
    list.replaceChildren(
      create(
        'p',
        'muted small',
        data === null || data?.connected === false
          ? "Catalogue indisponible : le backend du launcher n'est pas joignable."
          : 'Aucun objet dans le catalogue pour le moment.',
      ),
    );
    liveBadge('store', 'HORS LIGNE', false);
    return;
  }

  list.replaceChildren(
    ...offers.slice(0, 180).map((offer, index) => {
      const card = create('article', 'catalog-card');
      card.style.animationDelay = `${Math.min(index, 20) * 20}ms`;

      if (offer.image) {
        const image = create('img', 'catalog-art');
        image.src = offer.image;
        image.alt = offer.name || '';
        image.loading = 'lazy';
        card.append(image);
      } else {
        card.append(create('div', 'catalog-art catalog-emoji', offer.icon || '🎁'));
      }

      const body = create('div', 'catalog-body');
      body.append(create('strong', '', offer.name || offer.templateId));
      body.append(create('span', 'muted small', sectionLabel(offer.sectionName || offer.section)));
      const meta = create('div', 'catalog-meta');
      if (offer.rarity) {
        meta.append(create('span', `catalog-rarity ${rarityClass(offer.rarity)}`, offer.rarity));
      }
      meta.append(
        create(
          'span',
          'catalog-price',
          Number(offer.price) > 0 ? `${Number(offer.price).toLocaleString('fr-FR')} V-Bucks` : 'Gratuit',
        ),
      );
      body.append(meta);
      card.append(body);
      return card;
    }),
  );

  liveBadge(
    'store',
    `CATALOGUE · ${offers.length} objet(s) · maj ${new Date().toLocaleTimeString('fr-FR')}`,
  );
}

async function loadCatalog() {
  if (!el('catalog-list')) return;
  renderCatalog(await getJson('/api/shop/catalog', null));
}

async function refresh() {
  const [status, stats, news, leaderboard] = await Promise.all([
    getJson('/api/status'),
    getJson('/api/stats'),
    getJson('/api/news', []),
    el('leaderboard-list') ? getJson('/api/leaderboard', null) : null,
  ]);

  const global = el('global');
  if (global) {
    global.classList.remove('loading');
    if (status) {
      const offline = status.services.filter((service) => service.state === 'offline');
      const dev = status.services.filter((service) => service.state === 'dev');
      global.classList.add(offline.length ? 'warn' : 'ok');
      global.textContent = offline.length
        ? `${offline.length} service(s) indisponible(s)`
        : 'Le launcher est opérationnel';
      el('global-sub').textContent = offline.length
        ? `Hors ligne : ${offline.map((s) => s.name).join(', ')}.`
        : dev.length
          ? `Le launcher fonctionne. En développement : ${dev.map((s) => s.name).join(', ')}.`
          : 'Tous les services répondent normalement.';
      renderServices(status.services);
    } else {
      global.classList.add('warn');
      global.textContent = 'Launcher injoignable';
      el('global-sub').textContent = 'Le serveur du launcher ne répond pas pour le moment.';
    }
  }

  if (status) {
    if (el('version')) el('version').textContent = `v${status.version}`;
    if (el('dl-version')) el('dl-version').textContent = `v${status.version}`;
    if (el('servers')) el('servers').textContent = String(status.servers ?? 0);
    if (el('uptime')) el('uptime').textContent = formatDuration(status.uptimeSeconds);
  }

  if (stats && el('online')) el('online').textContent = String(stats.online ?? 0);
  renderNews(news);
  if (el('leaderboard-list')) renderLeaderboard(leaderboard);
  if (el('last-check')) {
    el('last-check').textContent = `Dernière mise à jour : ${new Date().toLocaleTimeString('fr-FR')} · auto 5 s`;
  }
}

/* --------------------------- connexion Discord --------------------------- */
async function connectDiscord(stateOverride) {
  const config = await getJson('/api/auth/discord/config');
  if (!config?.clientId) {
    console.warn('Discord indisponible');
    return;
  }
  const state = stateOverride || crypto.randomUUID();
  sessionStorage.setItem('burn_discord_state', state);
  sessionStorage.setItem('burn_handoff_pending', state);
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: config.redirectUri,
    scope: config.scopes,
    state,
  });
  window.location.href = `https://discord.com/oauth2/authorize?${params.toString()}`;
}

for (const id of ['discord-btn', 'discord-btn-2']) {
  el(id)?.addEventListener('click', () => connectDiscord(DEVICE || undefined));
}

if (el('device-info')) {
  el('device-info').textContent = DEVICE
    ? `Code du launcher : ${DEVICE}`
    : 'Astuce : ouvre cette page depuis le launcher pour le connecter automatiquement.';
}

refresh();
loadCatalog();
setInterval(() => {
  if (!document.hidden) refresh();
}, REFRESH_MS);
setInterval(() => {
  if (!document.hidden) loadCatalog();
}, CATALOG_REFRESH_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  refresh();
  loadCatalog();
});

/* ------------------------- effets visuels 4K ------------------------- */
(function effects() {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;

  // Apparition en fondu au défilement.
  const targets = document.querySelectorAll(
    '.pack-card, .cup-card, .news-card, .catalog-card, .service, .feature, .block',
  );
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.animate(
            [
              { opacity: 0, transform: 'translateY(26px) scale(0.98)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 750, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)', fill: 'both' },
          );
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.08 },
    );
    targets.forEach((node) => observer.observe(node));
  }

  // Inclinaison 3D des cartes au survol.
  for (const card of document.querySelectorAll('.pack-card, .cup-card, .news-card, .catalog-card')) {
    card.classList.add('tilt');
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      card.style.setProperty('--ty', (x * 10).toFixed(2) + 'deg');
      card.style.setProperty('--tx', (-y * 10).toFixed(2) + 'deg');
      card.style.setProperty('--lift', '-4px');
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--ty', '0deg');
      card.style.setProperty('--tx', '0deg');
      card.style.setProperty('--lift', '0px');
    });
  }

  // Transition en fondu entre les pages.
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || /^[a-z]+:/i.test(href) || link.target === '_blank') return;
    if (!/\.html(\?|$)/.test(href)) return;
    event.preventDefault();
    document.body.classList.add('page-leaving');
    setTimeout(() => {
      window.location.href = href;
    }, 220);
  });
})();
