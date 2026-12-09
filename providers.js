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
  if (/transit|depart|arriv|process|picked up|accepted|shipped|in route|en route|customs|sorting|facility|hub|intransit|pickup|possession|acceptance|origin scan|on the way/.test(t)) return 'in_transit';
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

// ---------------- Direct carriers (free developer keys, no monthly limit) ----------------
// Each key is saved as "clientId::clientSecret".
function splitKey(key, name) {
  const [id, secret] = String(key || '').split('::');
  if (!id || !secret) throw new Error('Add both the ' + name + ' and its secret in Settings.');
  return { id, secret };
}

const tokens = {};
async function getToken(carrier, key, fetchToken) {
  const t = tokens[carrier];
  if (t && t.key === key && t.exp > Date.now() + 60000) return t.token;
  const { token, ttl } = await fetchToken();
  tokens[carrier] = { key, token, exp: Date.now() + Math.max(300, ttl || 3000) * 1000 };
  return token;
}

const pad = (n) => String(n).padStart(2, '0');
function upsTime(d, t) {
  if (!d || d.length !== 8) return null;
  const tt = t && t.length >= 4 ? t.padEnd(6, '0') : '';
  return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8) + (tt ? 'T' + tt.slice(0, 2) + ':' + tt.slice(2, 4) + ':' + tt.slice(4, 6) : '');
}
const place = (city, state, country) => [city, state, country].filter(Boolean).join(', ') || null;

const usps = {
  id: 'usps',
  name: 'USPS',
  async token(key) {
    const { id, secret } = splitKey(key, 'USPS Consumer Key');
    return getToken('usps', key, async () => {
      const { res, json } = await httpJson('USPS', 'https://apis.usps.com/oauth2/v3/token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: id, client_secret: secret, grant_type: 'client_credentials' })
      });
      if (!res.ok || !json || !json.access_token) throw new Error('USPS did not accept the Consumer Key/Secret (' + res.status + (json && (json.error_description || json.error) ? ': ' + (json.error_description || json.error) : '') + ').');
      return { token: json.access_token, ttl: +json.expires_in };
    });
  },
  normalize(j, number) {
    const evs = (j.trackingEvents || []).map((e) => ({
      time: e.eventTimestamp || e.GMTTimestamp || null,
      status: e.eventType || e.event || '',
      location: place(e.eventCity, e.eventState, e.eventCountry && e.eventCountry !== 'US' ? e.eventCountry : 'US'),
      milestone: inferMilestone(e.eventType)
    })).sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
    const milestone = inferMilestone(j.statusCategory) || inferMilestone(j.status) || (evs[0] && evs[0].milestone) || (evs.length ? 'in_transit' : 'pending');
    return {
      ref: number,
      courier: 'USPS',
      milestone,
      statusText: j.statusSummary || j.status || (evs[0] && evs[0].status) || "Waiting for USPS's first scan",
      originCC: 'US',
      destCC: 'US',
      recipientPlace: [j.destinationCity, j.destinationState, j.destinationZIP].filter(Boolean).join(', '),
      eta: j.expectedDeliveryDate || j.expectedDeliveryTimeStamp || j.predictedDeliveryDate || (j.expectedDeliveryTime && j.expectedDeliveryDate) || null,
      service: j.mailClass || null,
      weight: null,
      deliveredAt: milestone === 'delivered' && evs[0] ? evs[0].time : null,
      events: evs
    };
  },
  async get(key, number) {
    const token = await this.token(key);
    const { res, json } = await httpJson('USPS', 'https://apis.usps.com/tracking/v3/tracking/' + encodeURIComponent(number) + '?expand=DETAIL', {
      method: 'GET', headers: { Authorization: 'Bearer ' + token }
    });
    if (res.status === 401 || res.status === 403) { delete tokens.usps; throw new Error('USPS refused the request (' + res.status + '). Make sure your USPS app has Tracking access.'); }
    if (!res.ok || !json) throw new Error('USPS error ' + res.status + (json && json.error ? ': ' + (json.error.message || JSON.stringify(json.error)) : ''));
    return this.normalize(json, number);
  },
  async track(key, number) { return this.get(key, number); },
  async refresh(key, pkg) { return this.get(key, pkg.ref || pkg.trackingNumber); },
  async test(key) { await this.token(key); return 'USPS keys work.'; }
};

const UPS_TYPE = { D: 'delivered', X: 'exception', M: 'info_received', P: 'in_transit', I: 'in_transit', O: 'out_for_delivery' };
const ups = {
  id: 'ups',
  name: 'UPS',
  async token(key) {
    const { id, secret } = splitKey(key, 'UPS Client ID');
    return getToken('ups', key, async () => {
      const { res, json } = await httpJson('UPS', 'https://onlinetools.ups.com/security/v1/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
        body: 'grant_type=client_credentials'
      });
      if (!res.ok || !json || !json.access_token) {
        const m = json && json.response && json.response.errors && json.response.errors[0] && json.response.errors[0].message;
        throw new Error('UPS did not accept the Client ID/Secret (' + res.status + (m ? ': ' + m : '') + ').');
      }
      return { token: json.access_token, ttl: +json.expires_in };
    });
  },
  normalize(j, number) {
    const sh = (j.trackResponse && j.trackResponse.shipment && j.trackResponse.shipment[0]) || {};
    if (sh.warnings && sh.warnings[0] && !sh.package) throw new Error('UPS: ' + (sh.warnings[0].message || 'tracking number not found'));
    const pk = (sh.package && sh.package[0]) || {};
    const evs = (pk.activity || []).map((a) => {
      const ad = (a.location && a.location.address) || {};
      const st = a.status || {};
      return {
        time: upsTime(a.date, a.time),
        status: st.description ? st.description.trim() : '',
        location: place(ad.city, ad.stateProvince, ad.countryCode || ad.country),
        milestone: inferMilestone(st.description) || UPS_TYPE[st.type] || null
      };
    }).sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
    const cur = pk.currentStatus || {};
    const dd = pk.deliveryDate || [];
    const del = dd.find((d) => d.type === 'DEL');
    const est = dd.find((d) => d.type === 'SDD' || d.type === 'RDD' || d.type === 'EDD') || (!del && dd[0]);
    const endT = pk.deliveryTime && pk.deliveryTime.endTime;
    const addr = (type) => ((pk.packageAddress || []).find((x) => x.type === type) || {}).address || {};
    const dest = addr('DESTINATION');
    const orig = addr('ORIGIN');
    const milestone = (del ? 'delivered' : null) || inferMilestone(cur.description) || (evs[0] && evs[0].milestone) || (evs.length ? 'in_transit' : 'pending');
    const w = pk.weight;
    return {
      ref: number,
      courier: 'UPS',
      milestone,
      statusText: (cur.description || (evs[0] && evs[0].status) || "Waiting for UPS's first scan").trim(),
      originCC: orig.countryCode || orig.country || null,
      destCC: dest.countryCode || dest.country || null,
      recipientPlace: [dest.city, dest.stateProvince, dest.postalCode].filter(Boolean).join(', '),
      eta: est ? upsTime(est.date, endT) : null,
      service: (pk.service && pk.service.description) || null,
      weight: w && w.weight ? w.weight + ' ' + (w.unitOfMeasurement || '').toLowerCase() : null,
      deliveredAt: del ? upsTime(del.date, endT) : (milestone === 'delivered' && evs[0] ? evs[0].time : null),
      events: evs
    };
  },
  async get(key, number) {
    const token = await this.token(key);
    const { res, json } = await httpJson('UPS', 'https://onlinetools.ups.com/api/track/v1/details/' + encodeURIComponent(number) + '?locale=en_US&returnSignature=false', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token, transId: Math.random().toString(36).slice(2, 14), transactionSrc: 'PackagePartner' }
    });
    if (res.status === 401) { delete tokens.ups; throw new Error('UPS refused the request (401). Make sure your UPS app has the Tracking API added.'); }
    if (!res.ok || !json) {
      const m = json && json.response && json.response.errors && json.response.errors[0] && json.response.errors[0].message;
      throw new Error('UPS error ' + res.status + (m ? ': ' + m : ''));
    }
    return this.normalize(json, number);
  },
  async track(key, number) { return this.get(key, number); },
  async refresh(key, pkg) { return this.get(key, pkg.ref || pkg.trackingNumber); },
  async test(key) { await this.token(key); return 'UPS keys work.'; }
};

const FDX_CODE = { DL: 'delivered', OD: 'out_for_delivery', IT: 'in_transit', PU: 'in_transit', AR: 'in_transit', DP: 'in_transit', OC: 'info_received', IN: 'info_received', DE: 'exception', DY: 'exception', CA: 'exception', SE: 'exception', RS: 'exception', HL: 'available_for_pickup', HP: 'available_for_pickup', DF: 'failed_attempt' };
const fedex = {
  id: 'fedex',
  name: 'FedEx',
  async token(key) {
    const { id, secret } = splitKey(key, 'FedEx API Key');
    return getToken('fedex', key, async () => {
      const { res, json } = await httpJson('FedEx', 'https://apis.fedex.com/oauth/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials&client_id=' + encodeURIComponent(id) + '&client_secret=' + encodeURIComponent(secret)
      });
      if (!res.ok || !json || !json.access_token) {
        const m = json && json.errors && json.errors[0] && json.errors[0].message;
        throw new Error('FedEx did not accept the API Key/Secret (' + res.status + (m ? ': ' + m : '') + '). Use your production keys.');
      }
      return { token: json.access_token, ttl: +json.expires_in };
    });
  },
  normalize(j, number) {
    const tr = (((j.output || {}).completeTrackResults || [])[0] || {}).trackResults;
    const r = (tr && tr[0]) || {};
    if (r.error && !r.scanEvents) throw new Error('FedEx: ' + (r.error.message || 'tracking number not found'));
    const map = (code, text) => FDX_CODE[code] || inferMilestone(text);
    const evs = (r.scanEvents || []).map((e) => {
      const a = e.scanLocation || {};
      return { time: e.date || null, status: e.eventDescription || '', location: place(a.city, a.stateOrProvinceCode, a.countryCode), milestone: map(e.derivedStatusCode || e.eventType, e.eventDescription) };
    }).sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
    const ls = r.latestStatusDetail || {};
    const when = (type) => ((r.dateAndTimes || []).find((d) => d.type === type) || {}).dateTime || null;
    const ra = (r.recipientInformation && r.recipientInformation.address) || (r.destinationLocation && r.destinationLocation.locationContactAndAddress && r.destinationLocation.locationContactAndAddress.address) || {};
    const sa = (r.shipperInformation && r.shipperInformation.address) || (r.originLocation && r.originLocation.locationContactAndAddress && r.originLocation.locationContactAndAddress.address) || {};
    const milestone = map(ls.derivedCode || ls.code, ls.description || ls.statusByLocale) || (evs[0] && evs[0].milestone) || (evs.length ? 'in_transit' : 'pending');
    const win = r.estimatedDeliveryTimeWindow && r.estimatedDeliveryTimeWindow.window;
    const w = r.packageDetails && r.packageDetails.weightAndDimensions && r.packageDetails.weightAndDimensions.weight && r.packageDetails.weightAndDimensions.weight[0];
    return {
      ref: number,
      courier: 'FedEx',
      milestone,
      statusText: ls.description || ls.statusByLocale || (evs[0] && evs[0].status) || "Waiting for FedEx's first scan",
      originCC: sa.countryCode || null,
      destCC: ra.countryCode || null,
      recipientPlace: [ra.city, ra.stateOrProvinceCode, ra.postalCode].filter(Boolean).join(', '),
      eta: when('ESTIMATED_DELIVERY') || (win && (win.ends || win.begins)) || null,
      service: (r.serviceDetail && r.serviceDetail.description) || null,
      weight: w ? w.value + ' ' + String(w.unit || '').toLowerCase() : null,
      deliveredAt: when('ACTUAL_DELIVERY'),
      events: evs
    };
  },
  async get(key, number) {
    const token = await this.token(key);
    const { res, json } = await httpJson('FedEx', 'https://apis.fedex.com/track/v1/trackingnumbers', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-locale': 'en_US' },
      body: JSON.stringify({ includeDetailedScans: true, trackingInfo: [{ trackingNumberInfo: { trackingNumber: number } }] })
    });
    if (res.status === 401) { delete tokens.fedex; throw new Error('FedEx refused the request (401). Make sure your FedEx project includes the Track API.'); }
    if (!res.ok || !json) {
      const m = json && json.errors && json.errors[0] && json.errors[0].message;
      throw new Error('FedEx error ' + res.status + (m ? ': ' + m : ''));
    }
    return this.normalize(json, number);
  },
  async track(key, number) { return this.get(key, number); },
  async refresh(key, pkg) { return this.get(key, pkg.ref || pkg.trackingNumber); },
  async test(key) { await this.token(key); return 'FedEx keys work.'; }
};

// Which carrier a tracking number belongs to, from its format. Null when unsure.
function detectCarrier(raw) {
  let n = String(raw || '').toUpperCase().replace(/[\s-]/g, '');
  const m420 = /^420\d{5}(?:\d{4})?(9[1-5]\d{18,24})$/.exec(n);
  if (m420) n = m420[1];
  if (/^1Z[0-9A-Z]{16}$/.test(n)) return { carrier: 'ups', number: n };
  if (/^96\d{20}$/.test(n) || /^\d{12}$/.test(n) || /^\d{15}$/.test(n)) return { carrier: 'fedex', number: n };
  if (/^9[1-5]\d{18,24}$/.test(n) || /^7\d{19}$/.test(n) || /^82\d{8}$/.test(n) || /^[A-Z]{2}\d{9}US$/.test(n)) return { carrier: 'usps', number: n };
  return null;
}

module.exports = { ship24, seventeen, usps, ups, fedex, detectCarrier, makeCustom, validateCustom, cleanKey, inferMilestone, MILESTONES };
