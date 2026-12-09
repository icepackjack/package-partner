// Package Partner — personal package tracker (main process)
// Talks to the tracking service you pick, looks up places on the map, and keeps everything in one local file.

const { app, BrowserWindow, ipcMain, clipboard, shell, Notification, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const providers = require('./providers');
const mail = require('./emailreader');

const USER_AGENT = 'PackagePartner/1.4 (personal desktop package tracker)';
const THEMES_BUILTIN = path.join(__dirname, 'renderer', 'themes');

// Keep data in "%APPDATA%\Package Partner". If you used the app back when it was called Waypoint, bring that data over once.
(function moveOldData() {
  try {
    const appData = app.getPath('appData');
    const now = path.join(appData, 'Package Partner');
    if (!process.env.PP_TEST_DATA) app.setPath('userData', now);
    const target = app.getPath('userData');
    const old = path.join(appData, 'Waypoint');
    if (!fs.existsSync(path.join(target, 'data.json')) && fs.existsSync(path.join(old, 'waypoint-data.json'))) {
      fs.mkdirSync(target, { recursive: true });
      fs.cpSync(old, target, { recursive: true, force: false, errorOnExist: false });
      fs.copyFileSync(path.join(old, 'waypoint-data.json'), path.join(target, 'data.json'));
    }
  } catch { /* start fresh */ }
})();

let mainWin = null;
let miniWin = null;

// ---------- storage ----------
const dataFile = () => path.join(app.getPath('userData'), 'data.json');
const userThemesDir = () => path.join(app.getPath('userData'), 'themes');

let db = {
  settings: { provider: 'ship24', keys: {}, customConfig: null, homeQuery: '', home: null, themeId: 'dark', notify: true, autoRefresh: true, email: null },
  packages: [],
  geocache: {}
};

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(dataFile(), 'utf8'));
    db = { ...db, ...raw, settings: { ...db.settings, ...(raw.settings || {}) } };
  } catch { /* first run */ }
  const s = db.settings;
  if (!s.keys) s.keys = {};
  // Version 1.0/1.1 kept one Ship24 key.
  if ((s.apiKeyEnc || s.apiKeyPlain) && !s.keys.ship24) {
    s.keys.ship24 = s.apiKeyEnc ? { enc: s.apiKeyEnc } : { plain: s.apiKeyPlain };
  }
  delete s.apiKeyEnc;
  delete s.apiKeyPlain;
  for (const p of db.packages) {
    if (!p.provider) p.provider = 'ship24';
    if (!p.ref && p.trackerId) p.ref = p.trackerId;
  }
}

function save() {
  const f = dataFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(db, null, 1));
  fs.renameSync(f + '.tmp', f);
}

function getKey(provider) {
  const k = db.settings.keys[provider || db.settings.provider];
  if (!k) return '';
  if (k.enc && safeStorage.isEncryptionAvailable()) {
    try { return safeStorage.decryptString(Buffer.from(k.enc, 'base64')); } catch { return ''; }
  }
  return k.plain || '';
}

function setKey(provider, raw) {
  const key = providers.cleanKey(raw);
  if (!key) { delete db.settings.keys[provider]; return; }
  db.settings.keys[provider] = safeStorage.isEncryptionAvailable() ? { enc: safeStorage.encryptString(key).toString('base64') } : { plain: key };
}

const CARRIERS = ['usps', 'ups', 'fedex'];
const ALL_PROVIDERS = ['ship24', '17track', 'custom', ...CARRIERS];

function providerFor(id) {
  if (CARRIERS.includes(id)) return providers[id];
  if (id === '17track') return providers.seventeen;
  if (id === 'custom') {
    if (!db.settings.customConfig) throw new Error('Add a custom provider config in Settings first.');
    return providers.makeCustom(db.settings.customConfig);
  }
  return providers.ship24;
}

function publicState() {
  const { keys, ...rest } = db.settings;
  const hasKeys = {};
  for (const id of ALL_PROVIDERS) hasKeys[id] = !!getKey(id);
  return {
    settings: { ...rest, email: rest.email ? { ...rest.email, seen: undefined, hasPass: !!getKey('email') } : null, hasKeys, hasKey: !!getKey(db.settings.provider), customName: db.settings.customConfig ? db.settings.customConfig.name : null },
    packages: db.packages,
    themes: loadThemes()
  };
}

function broadcast() {
  const st = publicState();
  for (const w of [mainWin, miniWin]) if (w && !w.isDestroyed()) w.webContents.send('state', st);
}

// ---------- tracking number from a link ----------
const PARAM_HINTS = ['tracknum', 'tracknumbers', 'trackingnumber', 'tracking_number', 'trackingnumbers', 'tracknumber',
  'inquirynumber1', 'tlabels', 'trknbr', 'awb', 'shipmentnumber', 'piece-code', 'tracking', 'track', 'tn', 'number', 'id', 'q', 'query', 'code'];

function looksLikeTracking(s) {
  return /^[A-Z0-9-]{8,40}$/i.test(s) && /\d/.test(s) && (s.match(/\d/g) || []).length >= 4;
}

function extractTracking(input) {
  const text = String(input || '').trim();
  let url = null;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : (text.includes('/') && text.includes('.') ? 'https://' + text : '')); } catch { url = null; }
  if (!url) {
    const plain = text.replace(/\s+/g, '').toUpperCase();
    return looksLikeTracking(plain) ? plain : null;
  }
  const cands = [];
  for (const [k, v] of url.searchParams) {
    const rank = PARAM_HINTS.indexOf(k.toLowerCase());
    for (const part of v.split(/[,\s;|]+/)) if (looksLikeTracking(part)) cands.push({ v: part, score: rank >= 0 ? 100 - rank : 10 });
  }
  const hashAndPath = (url.pathname + '/' + url.hash.replace('#', '/')).split('/');
  for (const seg of hashAndPath) {
    const s = decodeURIComponent(seg || '');
    if (looksLikeTracking(s)) cands.push({ v: s, score: 20 + s.length / 10 });
  }
  cands.sort((a, b) => b.score - a.score);
  return cands[0] ? cands[0].v.toUpperCase() : null;
}

// ---------- geocoding (OpenStreetMap Nominatim, 1 request/second, cached) ----------
let geoChain = Promise.resolve();
let lastGeo = 0;
const regionName = new Intl.DisplayNames(['en'], { type: 'region' });

function prettyPlace(s) {
  return String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Us|Usa|Uk|Hk|Cn|Jp|De|Ca|Mx)\b/g, (m) => m.toUpperCase());
}

// A bare US ZIP (like 90046) is looked up as a US postal code, so it lands on the right neighborhood.
function zipQuery(q) {
  const m = /^\s*(\d{5})(?:-\d{4})?\s*(?:,?\s*(?:us|usa|united states))?\s*$/i.exec(String(q || ''));
  return m ? m[1] : null;
}

function geocode(q) {
  const zip = zipQuery(q);
  const key = zip ? 'zip:us:' + zip : String(q || '').trim().toLowerCase();
  if (!key) return Promise.resolve(null);
  if (Object.prototype.hasOwnProperty.call(db.geocache, key)) return Promise.resolve(db.geocache[key]);
  const run = async () => {
    if (Object.prototype.hasOwnProperty.call(db.geocache, key)) return db.geocache[key];
    const wait = 1100 - (Date.now() - lastGeo);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastGeo = Date.now();
    try {
      const qs = zip ? 'postalcode=' + zip + '&countrycodes=us' : 'q=' + encodeURIComponent(q);
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&' + qs, {
        headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' }
      });
      if (!r.ok) return null;
      const j = await r.json();
      const ad = (j[0] && j[0].address) || {};
      const place = ad.suburb || ad.neighbourhood || ad.city || ad.town || ad.village || ad.county;
      const label = zip ? (place ? place + ' ' + zip : zip) : prettyPlace(q);
      const hit = j[0] ? { lat: +j[0].lat, lon: +j[0].lon, cc: (ad.country_code || (zip ? 'us' : '')).toUpperCase(), label } : null;
      db.geocache[key] = hit;
      return hit;
    } catch { return null; }
  };
  geoChain = geoChain.then(run, run);
  return geoChain;
}

async function countryPoint(cc) {
  if (!cc) return null;
  let name = cc;
  try { name = regionName.of(cc.toUpperCase()) || cc; } catch { /* keep code */ }
  const g = await geocode(name);
  return g ? { ...g, label: name } : null;
}

async function geolocate(pkg) {
  for (const e of pkg.events) e.geo = e.location ? await geocode(e.location) : null;
  const located = pkg.events.filter((e) => e.geo);
  const oldest = located[located.length - 1];
  pkg.origin = oldest ? { ...oldest.geo, label: prettyPlace(oldest.location) } : await countryPoint(pkg.originCC);
  const home = db.settings.home;
  let dest = null;
  if (pkg.recipientPlace) {
    const g = await geocode(pkg.recipientPlace + (pkg.destCC ? ', ' + pkg.destCC : ''));
    if (g) dest = { ...g, label: prettyPlace(pkg.recipientPlace) };
  }
  if (!dest && home && (!pkg.destCC || !home.cc || pkg.destCC === home.cc)) dest = { ...home };
  if (!dest) dest = await countryPoint(pkg.destCC);
  if (!dest && home) dest = { ...home };
  pkg.dest = dest;
  return pkg;
}

// ---------- package actions ----------
function prettyCourier(c) {
  return String(c || '').replace(/[-_]/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()) || 'Carrier';
}

const MILESTONE_TEXT = {
  pending: 'Waiting for first scan', info_received: 'Label created', in_transit: 'In transit',
  out_for_delivery: 'Out for delivery', failed_attempt: 'Delivery attempt failed',
  available_for_pickup: 'Ready for pickup', delivered: 'Delivered', exception: 'Problem with delivery'
};

function scheduleFollowUps(id) {
  for (const ms of [25000, 120000, 600000]) {
    setTimeout(() => {
      const p = db.packages.find((x) => x.id === id);
      if (p && (!p.events || !p.events.length)) refreshOne(id).catch(() => {});
    }, ms);
  }
}

async function addPackage({ input, name, via }) {
  if (/^(https?:\/\/)?([a-z0-9-]+\.)*amazon\./i.test(String(input).trim()) && !/tracking/i.test(String(input))) {
    throw new Error("Amazon order links don't include the carrier's tracking number. On Amazon, click Track package, then copy the Tracking ID and paste that here.");
  }
  const trackingNumber = extractTracking(input);
  if (!trackingNumber) throw new Error("Couldn't find a tracking number in that. Paste the full link or just the number.");
  if (db.packages.some((p) => p.trackingNumber === trackingNumber)) throw new Error('You are already tracking ' + trackingNumber + '.');
  // Go straight to USPS / UPS / FedEx when the number is theirs and their keys are saved (free, no monthly limit).
  // Otherwise use the tracking service picked in Settings.
  const fallbackId = db.settings.provider;
  const det = providers.detectCarrier(trackingNumber);
  let providerId = det && getKey(det.carrier) ? det.carrier : fallbackId;
  let n;
  try {
    const prov = providerFor(providerId);
    const key = getKey(providerId);
    if (!key) {
      throw new Error('Add your ' + prov.name + ' API key in Settings first' +
        (det ? ', or add free ' + providers[det.carrier].name + ' keys under "Direct carrier keys" (this looks like a ' + providers[det.carrier].name + ' number).' : '.'));
    }
    n = await prov.track(key, providerId === (det && det.carrier) ? det.number : trackingNumber);
  } catch (e) {
    if (CARRIERS.includes(providerId) && getKey(fallbackId) && fallbackId !== providerId) {
      providerId = fallbackId;
      n = await providerFor(fallbackId).track(getKey(fallbackId), trackingNumber);
    } else throw e;
  }
  const isUrl = /^https?:\/\//i.test(String(input).trim());
  const pkg = {
    id: crypto.randomUUID(),
    trackingNumber,
    trackingUrl: isUrl ? String(input).trim().slice(0, 500) : null,
    provider: providerId,
    via: via || null,
    name: String(name || '').trim().slice(0, 60) || prettyCourier(n.courier) + ' ••' + trackingNumber.slice(-4),
    addedAt: new Date().toISOString(),
    lastChecked: new Date().toISOString(),
    ...n
  };
  await geolocate(pkg);
  db.packages.unshift(pkg);
  save();
  broadcast();
  if (!pkg.events.length) scheduleFollowUps(pkg.id);
  return pkg.id;
}

async function refreshOne(id) {
  const p = db.packages.find((x) => x.id === id);
  if (!p) return;
  if (p.provider === 'email') { if (emailOn()) await checkEmail(); return; }
  const prov = providerFor(p.provider || 'ship24');
  const key = getKey(p.provider || 'ship24');
  if (!key) throw new Error('No ' + prov.name + ' key saved, so this package can\'t be checked. Add it in Settings.');
  const n = await prov.refresh(key, p);
  if (!n) return;
  const before = p.milestone;
  delete p.error;
  Object.assign(p, n, { lastChecked: new Date().toISOString() });
  await geolocate(p);
  save();
  broadcast();
  if (db.settings.notify && before !== p.milestone && p.events.length && Notification.isSupported()) {
    new Notification({ title: p.name + ': ' + (MILESTONE_TEXT[p.milestone] || p.milestone), body: p.statusText || '' }).show();
  }
}

async function refreshAll(onlyStale) {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const p of db.packages) {
    if (p.milestone === 'delivered' || p.provider === 'email') continue;
    if (onlyStale && new Date(p.lastChecked).getTime() > cutoff) continue;
    if (!getKey(p.provider || 'ship24')) continue;
    try { await refreshOne(p.id); } catch (e) { p.error = String(e.message || e); }
  }
  save();
  broadcast();
}


// ---------- packages from email ----------
const STAGE_RANK = { info_received: 0, pending: 0, exception: 1, in_transit: 1, failed_attempt: 2, out_for_delivery: 2, available_for_pickup: 2, delivered: 3 };

function emailOn() { const e = db.settings.email; return !!(e && e.enabled && e.address && getKey('email')); }

function storeName(from) {
  const m = /^\s*"?([^"<@]+?)"?\s*</.exec(String(from || ''));
  let n = m ? m[1] : (/@([^.>]+)\./.exec(String(from || '')) || [])[1] || '';
  n = n.replace(/\b(orders?|shipping|shipment|no-?reply|notifications?|updates?|team|store|info)\b/gi, '').replace(/\s+/g, ' ').trim();
  return n ? n.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 30) : '';
}

function genericStatus(msg) {
  const subj = String(msg.subject || '');
  if (/\bdelivered\b/i.test(subj)) return 'delivered';
  if (/out for delivery/i.test(subj)) return 'out_for_delivery';
  if (/shipped|on (its|the) way|in transit|tracking|shipment/i.test(subj)) return 'in_transit';
  return null;
}

function upsertEmailPkg(info) {
  const key = info.key;
  let p = db.packages.find((x) => x.provider === 'email' && x.emailKey === key);
  const ev = { time: info.date, status: info.subject || MILESTONE_TEXT[info.status], location: null, milestone: info.status };
  if (!p) {
    if (info.status === 'delivered' && Date.now() - new Date(info.date).getTime() > 3 * 864e5) return null;
    p = {
      id: crypto.randomUUID(), provider: 'email', emailKey: key, store: info.store, order: info.order || null,
      trackingNumber: info.order || key, name: (info.item || (info.store + ' order')).slice(0, 60),
      addedAt: new Date().toISOString(), lastChecked: new Date().toISOString(),
      courier: info.store, milestone: info.status, statusText: MILESTONE_TEXT[info.status] || info.status,
      eta: info.eta || null, events: [ev], origin: null, dest: db.settings.home ? { ...db.settings.home } : null,
      shopUrl: info.store === 'Amazon' ? 'https://www.amazon.com/gp/css/order-history' : null
    };
    db.packages.unshift(p);
    return { p, changed: true };
  }
  if (!p.events.some((e) => e.status === ev.status && e.time === ev.time)) p.events.unshift(ev);
  p.events.sort((a, b) => String(b.time).localeCompare(String(a.time)));
  if (info.item && /order$/.test(p.name)) p.name = info.item.slice(0, 60);
  if (info.eta) p.eta = info.eta;
  p.lastChecked = new Date().toISOString();
  if ((STAGE_RANK[info.status] ?? 0) >= (STAGE_RANK[p.milestone] ?? 0) && p.milestone !== info.status) {
    p.milestone = info.status;
    p.statusText = MILESTONE_TEXT[info.status] || info.status;
    if (info.status === 'delivered') p.deliveredAt = info.date;
    return { p, changed: true };
  }
  return { p, changed: false };
}

// Turns one email (or pasted text) into packages. Returns how many were added or moved forward.
async function processMail(msg) {
  let n = 0;
  const amazon = mail.isAmazon(msg);
  const a = amazon ? mail.parseAmazon(msg) : null;
  const store = amazon ? 'Amazon' : storeName(msg.from) || 'Store';
  const nums = mail.findTrackingNumbers(msg);
  let tracked = false;
  for (const t of nums) {
    if (db.packages.some((p) => p.trackingNumber === t.number)) { tracked = true; continue; }
    // Only use the free carrier keys automatically, so email never eats your Ship24 monthly limit.
    if (!getKey(t.carrier)) continue;
    try {
      await addPackage({ input: t.number, name: (a && a.item) || (store !== 'Store' ? store + ' order' : ''), via: store });
      tracked = true; n++;
    } catch { /* bad or old number: ignore */ }
  }
  if (tracked) {
    if (a && a.order) { const i = db.packages.findIndex((p) => p.provider === 'email' && p.order === a.order); if (i >= 0) db.packages.splice(i, 1); }
    return n;
  }
  let info = null;
  if (a) info = { key: 'amazon:' + (a.order || a.item || msg.id), store, order: a.order, item: a.item, eta: a.eta, status: a.status, date: msg.date, subject: a.subject, number: nums[0] ? nums[0].number : null };
  else {
    const status = genericStatus(msg);
    if (status && (nums.length || /order|package|shipment|deliver/i.test(msg.subject || ''))) {
      const g = /order\s*(?:number|no\.?|#)?\s*:?\s*#?\s*([A-Z0-9-]{5,24})/i.exec(String(msg.subject || '') + ' ' + String(msg.text || '').slice(0, 3000));
      const am = /(?:arriv\w*|expected|estimated delivery|delivers?)\s*:?\s*(?:by\s+|on\s+)?(today|tomorrow|[a-z]{3,9}\.?,?\s+[a-z]{3,9}\.?\s+\d{1,2}|[a-z]{3,9}\.?\s+\d{1,2}|[a-z]{3,9}day)/i.exec(String(msg.subject || '') + '\n' + String(msg.text || ''));
      const num = nums[0] ? nums[0].number : null;
      info = { key: store.toLowerCase() + ':' + (num || (g && g[1]) || msg.id), store, order: (g && g[1]) || null, item: null,
        eta: am ? mail.resolveDay(am[1], msg.date) : null, status, date: msg.date, subject: String(msg.subject || '').slice(0, 160), number: num };
    }
  }
  if (!info) return n;
  const r = upsertEmailPkg(info);
  if (r && info.number) r.p.liveNumber = info.number;
  if (r && r.changed) {
    n++;
    if (db.settings.notify && Notification.isSupported() && STAGE_RANK[info.status] >= 2) {
      new Notification({ title: r.p.name + ': ' + (MILESTONE_TEXT[r.p.milestone] || r.p.milestone), body: 'From your ' + store + ' email' }).show();
    }
  }
  return n;
}

let emailBusy = null;
async function checkEmail() {
  if (emailBusy) return emailBusy;
  emailBusy = (async () => {
    const e = db.settings.email;
    const seen = new Set(e.seen || []);
    try {
      const msgs = await mail.fetchShippingMail(e, getKey('email'), seen, e.seen && e.seen.length ? 30 : 30);
      let n = 0;
      for (const m of msgs) { n += await processMail(m); seen.add(m.id); }
      e.seen = [...seen].slice(-3000);
      e.lastCheck = new Date().toISOString();
      e.lastAdded = n;
      delete e.error;
      return n;
    } catch (err) {
      e.error = String(err.message || err);
      throw err;
    } finally {
      save(); broadcast(); emailBusy = null;
    }
  })();
  return emailBusy;
}

async function pasteEmail(text) {
  const t = String(text || '').slice(0, 200000);
  if (t.trim().length < 20) throw new Error('Paste the whole email or Amazon "Track package" page.');
  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
  const subj = lines.find((l) => /arriving|shipped|delivered|out for delivery|ordered|on its way|on the way/i.test(l)) || lines[0];
  const msg = { id: 'paste:' + crypto.createHash('sha1').update(t).digest('hex'), date: new Date().toISOString(),
    from: /amazon/i.test(t) ? 'Amazon <shipment-tracking@amazon.com>' : '', subject: subj, text: t };
  const before = db.packages.length;
  const n = await processMail(msg);
  save(); broadcast();
  if (!n && db.packages.length === before) throw new Error("Couldn't find a delivery in that. Paste the shipping email or the Amazon Track package page.");
  return n;
}

async function trackLive(id) {
  const p = db.packages.find((x) => x.id === id);
  if (!p || !p.liveNumber) throw new Error('No tracking number found for this one yet.');
  await addPackage({ input: p.liveNumber, name: p.name, via: p.store });
  db.packages = db.packages.filter((x) => x.id !== id);
  save(); broadcast();
}

function anyKey() { return ALL_PROVIDERS.some((id) => getKey(id)); }

// ---------- themes ----------
const ENUMS = {
  globeStyle: ['globe', 'flat'],
  flatProjection: ['naturalEarth', 'equirectangular', 'mercator'],
  landTexture: ['solid', 'hatched', 'dots'],
  progressStyle: ['segmented', 'solid', 'stripes', 'ink-trail', 'dots', 'ruler', 'ring'],
  plane: ['jet', 'prop'],
  routeStyle: ['solid', 'dashed', 'dotted'],
  background: ['none', 'grid', 'paper', 'scanlines', 'stars'],
  mapMarkers: ['glow-dots', 'pins', 'rings']
};
const COLOR_KEYS = ['bg', 'bgDeep', 'panel', 'panelAlt', 'border', 'text', 'muted', 'accent', 'accentText', 'air', 'ground',
  'chromeText', 'chromeMuted', 'success', 'danger', 'ocean', 'land', 'landStroke', 'graticule', 'route', 'routeDone', 'vehicle', 'home'];
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }

function validateTheme(raw, base) {
  if (!raw || typeof raw !== 'object') throw new Error('That is not a theme (it should be JSON starting with {).');
  const t = JSON.parse(JSON.stringify(base));
  const name = String(raw.name || '').trim().slice(0, 60);
  if (!name) throw new Error('The theme needs a "name".');
  t.name = name;
  t.id = (String(raw.id || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'theme').slice(0, 40);
  t.author = String(raw.author || '').slice(0, 60);
  t.description = String(raw.description || '').slice(0, 200);
  const bad = [];
  for (const k of COLOR_KEYS) {
    const v = raw.colors && raw.colors[k];
    if (v == null) continue;
    if (COLOR_RE.test(String(v).trim())) t.colors[k] = String(v).trim(); else bad.push(k);
  }
  if (bad.length) throw new Error('These colors are not valid color codes: ' + bad.join(', '));
  const f = raw.fonts || {};
  const fontOk = (s) => typeof s === 'string' && /^[A-Za-z0-9 ,'"-]{1,120}$/.test(s);
  for (const k of ['body', 'heading', 'mono']) if (fontOk(f[k])) t.fonts[k] = f[k];
  if (Array.isArray(f.googleFonts)) t.fonts.googleFonts = f.googleFonts.filter((s) => typeof s === 'string' && /^[A-Za-z0-9 :;@,.+]{1,80}$/.test(s)).slice(0, 4);
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const g = raw.globe || {};
  t.globe.style = pick(g.style, ENUMS.globeStyle, t.globe.style);
  t.globe.flatProjection = pick(g.flatProjection, ENUMS.flatProjection, t.globe.flatProjection);
  t.globe.landTexture = pick(g.landTexture, ENUMS.landTexture, t.globe.landTexture);
  if (typeof g.graticule === 'boolean') t.globe.graticule = g.graticule;
  if (typeof g.borders === 'boolean') t.globe.borders = g.borders;
  if (typeof g.atmosphere === 'boolean') t.globe.atmosphere = g.atmosphere;
  const p = raw.progress || {};
  t.progress.style = pick(p.style, ENUMS.progressStyle, t.progress.style);
  const v = raw.vehicle || {};
  t.vehicle.plane = pick(v.plane, ENUMS.plane, t.vehicle.plane);
  if (typeof v.size === 'number') t.vehicle.size = Math.min(2, Math.max(0.6, v.size));
  const r = raw.route || {};
  t.route.style = pick(r.style, ENUMS.routeStyle, t.route.style);
  if (typeof r.width === 'number') t.route.width = Math.min(8, Math.max(1, r.width));
  t.background = pick(raw.background, ENUMS.background, t.background);
  t.mapMarkers = pick(raw.mapMarkers, ENUMS.mapMarkers, t.mapMarkers);
  if (typeof raw.radius === 'number') t.radius = Math.min(24, Math.max(0, raw.radius));
  if (typeof raw.uppercaseLabels === 'boolean') t.uppercaseLabels = raw.uppercaseLabels;
  // Custom CSS stays local: no outside files, imports or scripts.
  t.customCss = String(raw.customCss || '').slice(0, 8000).replace(/@import|url\s*\(|expression\s*\(|javascript:|<\/?style/gi, '');
  return t;
}

function loadThemes() {
  const out = [];
  const base = readJson(path.join(THEMES_BUILTIN, 'dark.json'));
  for (const f of fs.readdirSync(THEMES_BUILTIN).filter((x) => x.endsWith('.json'))) {
    const t = readJson(path.join(THEMES_BUILTIN, f));
    if (t) out.push({ ...t, builtin: true });
  }
  try {
    for (const f of fs.readdirSync(userThemesDir()).filter((x) => x.endsWith('.json'))) {
      try {
        const t = validateTheme(readJson(path.join(userThemesDir(), f)), base);
        if (!out.some((o) => o.id === t.id)) out.push({ ...t, builtin: false });
      } catch { /* skip broken theme files */ }
    }
  } catch { /* no user themes yet */ }
  return out;
}

function importTheme(text) {
  let raw;
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  try { raw = JSON.parse(s.slice(start, end + 1)); } catch { throw new Error("Couldn't read that. Paste only the theme JSON the AI gave you."); }
  const base = readJson(path.join(THEMES_BUILTIN, 'dark.json'));
  const t = validateTheme(raw, base);
  if (loadThemes().some((x) => x.builtin && x.id === t.id)) t.id += '-custom';
  fs.mkdirSync(userThemesDir(), { recursive: true });
  fs.writeFileSync(path.join(userThemesDir(), t.id + '.json'), JSON.stringify(t, null, 2));
  db.settings.themeId = t.id;
  save();
  broadcast();
  return t.id;
}

// ---------- windows ----------
function createMain() {
  mainWin = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700,
    title: 'Package Partner', backgroundColor: '#0B1220',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#070C16', symbolColor: '#8B9BB4', height: 40 },
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  mainWin.removeMenu();
  mainWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWin.on('closed', () => { mainWin = null; if (miniWin) miniWin.close(); });
}

function openMini() {
  if (miniWin && !miniWin.isDestroyed()) { miniWin.show(); miniWin.focus(); return; }
  miniWin = new BrowserWindow({
    width: 380, height: 600, resizable: true, minWidth: 320, minHeight: 420,
    alwaysOnTop: true, title: 'Package Partner Mini', backgroundColor: '#0B1220',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#070C16', symbolColor: '#8B9BB4', height: 36 },
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  miniWin.removeMenu();
  miniWin.loadFile(path.join(__dirname, 'renderer', 'mini.html'));
  miniWin.on('closed', () => { miniWin = null; });
}

// Keep every link inside the app from opening new windows; send web links to the normal browser.
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e) => e.preventDefault());
});

// ---------- IPC ----------
const wrap = (fn) => async (_e, arg) => {
  try { return { ok: true, value: await fn(arg) }; } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
};

ipcMain.handle('state:get', wrap(() => publicState()));
ipcMain.handle('pkg:add', wrap(addPackage));
ipcMain.handle('pkg:refresh', wrap((id) => refreshOne(id)));
ipcMain.handle('pkg:refreshAll', wrap(() => refreshAll(false)));
ipcMain.handle('pkg:remove', wrap((id) => { db.packages = db.packages.filter((p) => p.id !== id); save(); broadcast(); }));
ipcMain.handle('pkg:rename', wrap(({ id, name }) => {
  const p = db.packages.find((x) => x.id === id);
  if (p) { p.name = String(name || '').trim().slice(0, 60) || p.name; save(); broadcast(); }
}));
ipcMain.handle('settings:save', wrap(async (s) => {
  if (typeof s.provider === 'string' && ['ship24', '17track', 'custom'].includes(s.provider)) db.settings.provider = s.provider;
  if (typeof s.apiKey === 'string') {
    const target = s.keyFor && ALL_PROVIDERS.includes(s.keyFor) ? s.keyFor : db.settings.provider;
    if (CARRIERS.includes(target)) {
      const [id, secret] = String(s.apiKey).split('::').map((x) => providers.cleanKey(x));
      setKey(target, id && secret ? id + '::' + secret : '');
    } else setKey(target, s.apiKey);
  }
  if (typeof s.notify === 'boolean') db.settings.notify = s.notify;
  if (typeof s.autoRefresh === 'boolean') db.settings.autoRefresh = s.autoRefresh;
  if (typeof s.themeId === 'string') db.settings.themeId = s.themeId.slice(0, 40);
  if (typeof s.homeQuery === 'string') {
    const q = s.homeQuery.trim().slice(0, 120);
    db.settings.homeQuery = q;
    if (q) {
      const g = await geocode(q);
      if (!g) throw new Error("Couldn't find \"" + q + '" on the map. Try "City, State" or a ZIP code.');
      db.settings.home = { ...g, label: zipQuery(q) ? g.label : prettyPlace(q) };
      db.settings.homeV2 = true;
      for (const p of db.packages) await geolocate(p);
    } else db.settings.home = null;
  }
  save();
  broadcast();
}));
ipcMain.handle('key:test', wrap(async (arg) => {
  const id = (arg && arg.provider) || db.settings.provider;
  const prov = providerFor(id);
  const k = getKey(id);
  if (!k) throw new Error('No ' + prov.name + ' key saved yet.');
  const shape = id === 'ship24' && !/^apik_[A-Za-z0-9]{10,}$/.test(k) ? ' (Heads-up: Ship24 keys usually start with "apik_"; the saved one starts with "' + k.slice(0, 5) + '" and is ' + k.length + ' characters.)' : '';
  try { return await prov.test(k, arg && arg.number ? String(arg.number).trim().slice(0, 40) : ''); } catch (e) { throw new Error(e.message + shape); }
}));
ipcMain.handle('email:save', wrap(async (cfg) => {
  const mode = cfg.mode === 'own' ? 'own' : cfg.mode === 'paste' ? 'paste' : 'shipping';
  if (mode === 'paste') { db.settings.email = { ...(db.settings.email || {}), mode, enabled: false }; delete db.settings.keys.email; save(); broadcast(); return 0; }
  const address = String(cfg.address || '').trim().slice(0, 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) throw new Error('Type the full email address.');
  const prev = db.settings.email || {};
  const pass = String(cfg.password || '').replace(/\s+/g, '') || (prev.address === address ? getKey('email') : '');
  if (!pass) throw new Error('Paste the app password.');
  mail.hostFor({ address, provider: cfg.provider });
  const count = await mail.testConnection({ address, provider: cfg.provider }, pass);
  db.settings.email = { mode, provider: cfg.provider || null, address, enabled: true, every15: cfg.every15 !== false,
    seen: prev.address === address ? prev.seen || [] : [], inboxCount: count };
  setKey('email', pass);
  save(); broadcast();
  return checkEmail();
}));
ipcMain.handle('email:check', wrap(() => { if (!emailOn()) throw new Error('Connect an email in Settings first.'); return checkEmail(); }));
ipcMain.handle('email:options', wrap((o) => { if (db.settings.email) { db.settings.email.every15 = !!o.every15; save(); broadcast(); } }));
ipcMain.handle('email:disconnect', wrap(() => { db.settings.email = null; delete db.settings.keys.email; save(); broadcast(); }));
ipcMain.handle('email:paste', wrap(pasteEmail));
ipcMain.handle('pkg:trackLive', wrap(trackLive));
ipcMain.handle('custom:import', wrap((text) => {
  const s = String(text || '');
  let raw;
  try { raw = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); } catch { throw new Error("Couldn't read that. Paste only the JSON config."); }
  const cfg = providers.validateCustom(raw);
  db.settings.customConfig = cfg;
  db.settings.provider = 'custom';
  save();
  broadcast();
  return cfg.name;
}));
ipcMain.handle('custom:clear', wrap(() => {
  db.settings.customConfig = null;
  delete db.settings.keys.custom;
  if (db.settings.provider === 'custom') db.settings.provider = 'ship24';
  save();
  broadcast();
}));
ipcMain.handle('custom:get', wrap(() => db.settings.customConfig));
ipcMain.handle('themes:import', wrap(importTheme));
ipcMain.handle('themes:delete', wrap((id) => {
  const f = path.join(userThemesDir(), String(id).replace(/[^a-z0-9-]/g, '') + '.json');
  if (fs.existsSync(f)) fs.unlinkSync(f);
  if (db.settings.themeId === id) db.settings.themeId = 'dark';
  save();
  broadcast();
}));
ipcMain.handle('themes:openFolder', wrap(() => { fs.mkdirSync(userThemesDir(), { recursive: true }); shell.openPath(userThemesDir()); }));
ipcMain.handle('clipboard:write', wrap((t) => clipboard.writeText(String(t || ''))));
ipcMain.handle('open:external', wrap((u) => { if (/^https?:\/\//i.test(String(u))) shell.openExternal(String(u)); }));
ipcMain.handle('mini:open', wrap(openMini));
ipcMain.handle('main:show', wrap(() => { if (mainWin) { mainWin.show(); mainWin.focus(); } else createMain(); }));
ipcMain.handle('titlebar:set', wrap(({ color, symbolColor }) => {
  for (const w of [mainWin, miniWin]) {
    if (w && !w.isDestroyed() && typeof w.setTitleBarOverlay === 'function') {
      try { w.setTitleBarOverlay({ color, symbolColor }); } catch { /* not supported on this system */ }
    }
  }
}));

// ---------- start ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } });
  app.whenReady().then(() => {
    app.setAppUserModelId('com.packagepartner.app');
    load();
    createMain();
    // One-time fix: re-look-up a home ZIP saved by version 1.0.0, then redo each package's destination.
    if (db.settings.homeQuery && zipQuery(db.settings.homeQuery) && !db.settings.homeV2) {
      geocode(db.settings.homeQuery).then(async (g) => {
        if (!g) return;
        db.settings.home = { ...g };
        db.settings.homeV2 = true;
        for (const p of db.packages) { p.dest = null; await geolocate(p); }
        save();
        broadcast();
      }).catch(() => {});
    }
    if (db.settings.autoRefresh && anyKey()) setTimeout(() => refreshAll(true).catch(() => {}), 4000);
    setInterval(() => { if (db.settings.autoRefresh && anyKey()) refreshAll(true).catch(() => {}); }, 2 * 60 * 60 * 1000);
    if (emailOn()) setTimeout(() => checkEmail().catch(() => {}), 8000);
    setInterval(() => { if (emailOn() && db.settings.email.every15) checkEmail().catch(() => {}); }, 15 * 60 * 1000);
  });
  app.on('window-all-closed', () => app.quit());
}

module.exports = { extractTracking, validateTheme };
