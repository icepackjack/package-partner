// Tracking services Package Partner can use. Each one turns a tracking number into the same simple shape:
// { ref, courier, milestone, statusText, originCC, destCC, recipientPlace, eta, service, weight, deliveredAt, events[] }
// events: newest first, each { time, status, location, milestone }.

const UA = 'PackagePartner/1.2 (personal desktop package tracker)';

const MILESTONES = ['pending', 'info_received', 'in_transit', 'out_for_delivery', 'failed_attempt', 'available_for_pickup', 'delivered', 'exception'];

function cleanKey(k) {
  return String(k || '')
    .replace(/[​-‍﻿ ]/g, '')
    .replace(/^\s*(authorization\s*:\s*)?bearer\s+/i, '')
    .replace(/^["'`\s]+|["'`\s]+$/g, '')
    .replace(/\s+/g, '');
}

// Guess a milestone from status words, for services that don't give a standard one.
function inferMilestone(text) {
  const t = String(text || '').toLowerCase();
  if (!t) return null;
  if (/out for delivery|on (the )?(fedex |ups |usps )?vehicle for delivery|with (the )?courier for delivery|outfordelivery/.test(t)) return 'out_for_delivery';
  if (/delivery (attempt|failed)|attempted|failed attempt|deliveryfailure|undeliverable/.test(t)) return 'failed_attempt';
  if (/available for pick ?up|ready for pick ?up|awaiting collection|availableforpickup/.test(t)) return 'available_for_pickup';
  if (/\bdelivered\b/.test(t)) return 'delivered';
  if (/exception|returned to sender|return to sender|damaged|lost|held|expired/.test(t)) return 'exception';
  if (/label (created|printed)|info(rmation)? received|pre-?shipment|shipment information|electronic notification|inforeceived|order (processed|received)/.test(t)) return 'info_received';
  if (/not ?found|no information|pending/.test(t)) return 'pending';
  if (/transit|depart|arriv|process|picked up|accepted|shipped|in route|en route|customs|sorting|facility|hub|intransit|pickup/.test(t)) return 'in_transit';
  return null;
}

async function httpJson(service, url, opts) {
  let res;
  try {
    res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers || {}) } });
  } catch (e) {
    throw new Error("Couldn't reach " + service + ' (' + ((e.cause && e.cause.code) || e.message) + '). Check your internet, or allow Package Partner through Windows Firewall / antivirus.');
  }
  let json = null;
  const text = await res.text();
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { res, json, text };
}

// ---------------- Ship24 ----------------
const ship24 = {
  id: 'ship24',
  name: 'Ship24',
  keyHelp: 'Ship24 dashboard > Developers > API keys > Copy. Needs the free "Tracking API" plan (10 packages a month).',
  signupUrl: 'https://www.ship24.com/tracking-api',
  async call(key, method, p, body) {
    if (!key) throw new Error('Add your Ship24 API key in Settings first.');
    const { res, json } = await httpJson('Ship24', 'https://api.ship24.com/public/v1' + p, {
      method,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json; charset=utf-8' },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) {
      const e0 = json && json.errors && json.errors[0];
      const msg = e0 ? [e0.code, e0.message].filter(Boolean).join(': ') : '';
      if (res.status === 401) throw new Error('Ship24 did not accept the API key (401' + (msg ? ', ' + msg : '') + '). Copy it again from Ship24 > Developers > API keys.');
      if (res.status === 429) throw new Error('Ship24 says too many requests (429). Try again in a minute.');
      throw new Error('Ship24 error ' + res.status + (msg ? ': ' + msg : ''));
    }
    return json;
  },
  normalize(tr) {
    const t = tr.tracker || {};
    const s = tr.shipment || {};
    const d = s.delivery || {};
    const ev = (tr.events || []).slice().sort((a, b) => String(b.occurrenceDatetime || '').localeCompare(String(a.occurrenceDatetime || '')));
    const courier = (ev.find((e) => e.courierCode) || {}).courierCode || (Array.isArray(t.courierCode) ? t.courierCode[0] : t.courierCode) || '';
    const r = s.recipient || {};
    return {
      ref: t.trackerId,
      courier,
      milestone: s.statusMilestone || (ev[0] && ev[0].statusMilestone) || 'pending',
      statusText: (ev[0] && ev[0].status) || "Waiting for the carrier's first scan",
      originCC: s.originCountryCode || null,
      destCC: s.destinationCountryCode || null,
      recipientPlace: [r.city, r.subdivision, r.postCode].filter(Boolean).join(', '),
      eta: d.estimatedDeliveryDate || (d.courierEstimatedDeliveryDate && (d.courierEstimatedDeliveryDate.to || d.courierEstimatedDeliveryDate.from)) || null,
      service: d.service || null,
      weight: s.weight && s.weight.value ? s.weight.value + ' ' + (s.weight.unit || '') : null,
      deliveredAt: (tr.statistics && tr.statistics.timestamps && tr.statistics.timestamps.deliveredDatetime) || null,
      events: ev.map((e) => ({ time: e.occurrenceDatetime, status: e.status, location: e.location || null, milestone: e.statusMilestone || null }))
    };
  },
  async track(key, number) {
    const json = await this.call(key, 'POST', '/trackers/track', { trackingNumber: number });
    const tr = json && json.data && json.data.trackings && json.data.trackings[0];
    if (!tr) throw new Error('Ship24 did not return any tracking info.');
    return this.normalize(tr);
  },
  async refresh(key, pkg) {
    const id = pkg.ref || pkg.trackerId;
    const json = await this.call(key, 'GET', '/trackers/' + encodeURIComponent(id) + '/results');
    const tr = json && json.data && json.data.trackings && json.data.trackings[0];
    return tr ? this.normalize(tr) : null;
  },
  async test(key) {
    await this.call(key, 'GET', '/trackers?page=1&limit=1');
    return 'Key works. Ship24 answered OK.';
  }
};

// ---------------- 17TRACK ----------------
const ST_STATUS = {
  notfound: 'pending', inforeceived: 'info_received', intransit: 'in_transit', expired: 'exception',
  availableforpickup: 'available_for_pickup', outfordelivery: 'out_for_delivery', deliveryfailure: 'failed_attempt',
  delivered: 'delivered', exception: 'exception'
};
const seventeen = {
  id: '17track',
  name: '17TRACK',
  keyHelp: '17TRACK API dashboard > Settings > Security key. Paid plans add more tracking quota.',
  signupUrl: 'https://www.17track.net/en/api',
  async call(key, p, body) {
    if (!key) throw new Error('Add your 17TRACK security key in Settings first.');
    const { res, json } = await httpJson('17TRACK', 'https://api.17track.net/track/v2.4' + p, {
      method: 'POST',
      headers: { '17token': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (res.status === 401) throw new Error('17TRACK did not accept the security key (401).');
    if (res.status === 429) throw new Error('17TRACK says too many requests (429). Try again in a minute.');
    if (!res.ok || !json) throw new Error('17TRACK error ' + res.status);
    if (json.code !== 0) throw new Error('17TRACK error ' + json.code + (json.data && json.data.errors && json.data.errors[0] ? ': ' + json.data.errors[0].message : ''));
    return json;
  },
  normalize(item) {
    const ti = (item && item.track_info) || {};
    const ls = ti.latest_status || {};
    const ship = ti.shipping_info || {};
    const prov = ((ti.tracking && ti.tracking.providers) || []);
    const evs = [];
    for (const pv of prov) for (const e of pv.events || []) evs.push(e);
    evs.sort((a, b) => String(b.time_iso || b.time_utc || '').localeCompare(String(a.time_iso || a.time_utc || '')));
    const loc = (e) => e.location || (e.address ? [e.address.city, e.address.state, e.address.country].filter(Boolean).join(', ') : '') || null;
    const ra = ship.recipient_address || {};
    const sa = ship.shipper_address || {};
    const edd = (ti.time_metrics && ti.time_metrics.estimated_delivery_date) || {};
    const milestone = ST_STATUS[String(ls.status || '').toLowerCase()] || inferMilestone(evs[0] && evs[0].description) || (evs.length ? 'in_transit' : 'pending');
    const misc = ti.misc_info || {};
    return {
      ref: item.number,
      carrierKey: item.carrier || null,
      courier: (prov[0] && prov[0].provider && prov[0].provider.name) || '',
      milestone,
      statusText: (ti.latest_event && ti.latest_event.description) || (evs[0] && evs[0].description) || "Waiting for the carrier's first scan",
      originCC: sa.country || null,
      destCC: ra.country || null,
      recipientPlace: [ra.city, ra.state, ra.postal_code].filter(Boolean).join(', '),
      eta: edd.to || edd.from || null,
      service: misc.service_type || null,
      weight: misc.weight_kg ? misc.weight_kg + ' kg' : null,
      deliveredAt: milestone === 'delivered' ? (ti.latest_event && (ti.latest_event.time_iso || ti.latest_event.time_utc)) || null : null,
      events: evs.map((e) => ({ time: e.time_iso || e.time_utc, status: e.description, location: loc(e), milestone: ST_STATUS[String(e.stage || '').toLowerCase()] || inferMilestone(e.stage) || inferMilestone(e.description) }))
    };
  },
  async get(key, number) {
    const json = await this.call(key, '/gettrackinfo', [{ number }]);
    const acc = json.data && json.data.accepted && json.data.accepted[0];
    if (acc) return this.normalize(acc);
    const rej = json.data && json.data.rejected && json.data.rejected[0];
    if (rej && rej.error) throw new Error('17TRACK: ' + rej.error.message);
    return null;
  },
  async track(key, number) {
    const json = await this.call(key, '/register', [{ number }]);
    const rej = json.data && json.data.rejected && json.data.rejected[0];
    if (rej && rej.error && !/already|registered/i.test(rej.error.message || '')) throw new Error('17TRACK: ' + rej.error.message);
    let n = null;
    try { n = await this.get(key, number); } catch { n = null; }
    return n || { ref: number, courier: '', milestone: 'pending', statusText: '17TRACK is fetching the first scan…', events: [] };
  },
  async refresh(key, pkg) { return this.get(key, pkg.ref || pkg.trackingNumber); },
  async test(key) {
    const json = await this.call(key, '/getquota', {});
    const d = json.data || {};
    const left = d.quota_remain != null ? d.quota_remain : null;
    return 'Key works.' + (left != null ? ' ' + left + ' tracking credits left.' : '');
  }
};

// ---------------- Custom (any service, described with a JSON config) ----------------
function getPath(obj, p) {
  if (!p) return undefined;
  let cur = obj;
  for (const part of String(p).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

function fill(tpl, vars) {
  if (typeof tpl === 'string') return tpl.replace(/\{(number|key)\}/g, (_, k) => vars[k]);
  if (Array.isArray(tpl)) return tpl.map((x) => fill(x, vars));
  if (tpl && typeof tpl === 'object') { const o = {}; for (const k of Object.keys(tpl)) o[k] = fill(tpl[k], vars); return o; }
  return tpl;
}

function validateRequest(r, label) {
  if (!r || typeof r !== 'object') throw new Error('"' + label + '" is missing.');
  const method = String(r.method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(method)) throw new Error('"' + label + '.method" must be GET or POST.');
  const url = String(r.url || '');
  let u;
  try { u = new URL(url.replace(/\{(number|key)\}/g, 'x')); } catch { throw new Error('"' + label + '.url" is not a valid web address.'); }
  if (u.protocol !== 'https:') throw new Error('"' + label + '.url" must start with https:// so your key stays private.');
  const headers = {};
  for (const [k, v] of Object.entries(r.headers || {})) {
    if (!/^[A-Za-z0-9-]{1,60}$/.test(k)) throw new Error('Header name "' + k + '" is not allowed.');
    headers[k] = String(v).slice(0, 300);
  }
  return { method, url, headers, body: r.body == null ? null : r.body };
}

function validateCustom(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('That is not a provider config (it should be JSON starting with {).');
  const c = {
    name: String(raw.name || '').trim().slice(0, 40),
    docsUrl: /^https:\/\//.test(raw.docsUrl || '') ? String(raw.docsUrl).slice(0, 300) : '',
    add: raw.add ? validateRequest(raw.add, 'add') : null,
    get: validateRequest(raw.get, 'get'),
    test: raw.test ? validateRequest(raw.test, 'test') : null,
    fields: {},
    statusMap: {}
  };
  if (!c.name) throw new Error('The config needs a "name".');
  const hosts = [c.add, c.get, c.test].filter(Boolean).map((r) => new URL(r.url.replace(/\{(number|key)\}/g, 'x')).host);
  if (new Set(hosts).size > 1) throw new Error('All requests must go to the same website, so your key is only ever sent to that service.');
  const F = ['shipment', 'status', 'statusText', 'eta', 'courier', 'originCountry', 'destinationCountry', 'destinationCity', 'events', 'eventTime', 'eventText', 'eventLocation', 'eventStatus', 'errorMessage'];
  const f = raw.fields || {};
  for (const k of F) if (typeof f[k] === 'string' && f[k].length <= 120) c.fields[k] = f[k];
  if (!c.fields.events) throw new Error('"fields.events" is required: the path to the list of scans.');
  for (const [k, v] of Object.entries(raw.statusMap || {})) if (MILESTONES.includes(v)) c.statusMap[String(k).toLowerCase()] = v;
  return c;
}

function makeCustom(cfg) {
  const run = async (key, req, number) => {
    const vars = { number: encodeURIComponent(number || ''), key };
    const url = req.url.replace(/\{(number|key)\}/g, (_, k) => (k === 'key' ? encodeURIComponent(key) : vars.number));
    const headers = fill(req.headers, { number: number || '', key });
    const body = req.body == null ? undefined : JSON.stringify(fill(req.body, { number: number || '', key }));
    if (body) headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    const { res, json, text } = await httpJson(cfg.name, url, { method: req.method, headers, body });
    if (!res.ok) {
      const em = (cfg.fields.errorMessage && getPath(json, cfg.fields.errorMessage)) || (json && (json.message || json.error)) || text.slice(0, 160);
      throw new Error(cfg.name + ' error ' + res.status + (em ? ': ' + (typeof em === 'string' ? em : JSON.stringify(em)) : ''));
    }
    return json;
  };
  const normalize = (json, number) => {
    const f = cfg.fields;
    const s = f.shipment ? getPath(json, f.shipment) : json;
    if (s == null) return null;
    let evs = getPath(s, f.events);
    if (!Array.isArray(evs)) evs = [];
    const map = (v) => (v == null ? null : cfg.statusMap[String(v).toLowerCase()] || inferMilestone(v));
    const events = evs.map((e) => ({
      time: f.eventTime ? getPath(e, f.eventTime) : null,
      status: f.eventText ? String(getPath(e, f.eventText) || '') : '',
      location: f.eventLocation ? (getPath(e, f.eventLocation) || null) : null,
      milestone: map(f.eventStatus ? getPath(e, f.eventStatus) : null) || map(f.eventText ? getPath(e, f.eventText) : null)
    })).sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
    const rawStatus = f.status ? getPath(s, f.status) : null;
    const milestone = map(rawStatus) || (events[0] && events[0].milestone) || (events.length ? 'in_transit' : 'pending');
    const loc = (v) => (v && typeof v === 'object' ? [v.city, v.state, v.country].filter(Boolean).join(', ') : v);
    events.forEach((e) => { e.location = loc(e.location) || null; });
    return {
      ref: number,
      courier: f.courier ? String(getPath(s, f.courier) || '') : '',
      milestone,
      statusText: (f.statusText && getPath(s, f.statusText)) || (events[0] && events[0].status) || String(rawStatus || "Waiting for the carrier's first scan"),
      originCC: f.originCountry ? (getPath(s, f.originCountry) || null) : null,
      destCC: f.destinationCountry ? (getPath(s, f.destinationCountry) || null) : null,
      recipientPlace: f.destinationCity ? String(getPath(s, f.destinationCity) || '') : '',
      eta: f.eta ? (getPath(s, f.eta) || null) : null,
      service: null,
      weight: null,
      deliveredAt: milestone === 'delivered' && events[0] ? events[0].time : null,
      events
    };
  };
  return {
    id: 'custom',
    name: cfg.name,
    keyHelp: 'The API key from ' + cfg.name + (cfg.docsUrl ? ' (' + cfg.docsUrl + ')' : '') + '.',
    signupUrl: cfg.docsUrl,
    async track(key, number) {
      if (cfg.add) await run(key, cfg.add, number);
      let n = null;
      try { n = normalize(await run(key, cfg.get, number), number); } catch (e) { if (!cfg.add) throw e; }
      return n || { ref: number, courier: '', milestone: 'pending', statusText: cfg.name + ' is fetching the first scan…', events: [] };
    },
    async refresh(key, pkg) { return normalize(await run(key, cfg.get, pkg.ref || pkg.trackingNumber), pkg.ref || pkg.trackingNumber); },
    async test(key, number) {
      if (cfg.test && !number) { await run(key, cfg.test, ''); return 'Key works. ' + cfg.name + ' answered OK.'; }
      if (!number) throw new Error('Type a tracking number in the test box to try this config.');
      const n = normalize(await run(key, cfg.get, number), number);
      if (!n) return 'Connected, but no shipment was found at "fields.shipment". Check that path.';
      return 'Works. Status: ' + n.milestone + ', ' + n.events.length + ' scans' + (n.events[0] ? ', latest: "' + String(n.events[0].status).slice(0, 60) + '"' : '') + '.';
    }
  };
}

module.exports = { ship24, seventeen, makeCustom, validateCustom, cleanKey, inferMilestone, MILESTONES };
