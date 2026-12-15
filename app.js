/* Site BURN : lit les infos réelles du launcher (API locale). */

const el = (id) => document.getElementById(id);
const REFRESH_MS = 15000;
const DEVICE = new URLSearchParams(location.search).get('device');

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
    const response = await fetch(path, { cache: 'no-store' });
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

async function refresh() {
  const [status, stats, news] = await Promise.all([
    getJson('/api/status'),
    getJson('/api/stats'),
    getJson('/api/news', []),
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
  if (el('last-check')) el('last-check').textContent = `Dernière vérification : ${new Date().toLocaleTimeString('fr-FR')}`;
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
setInterval(refresh, REFRESH_MS);
