// Estimates where a package probably is right now, how far along it is, and when it lands.
// Works from the carrier's last scan plus the arrival estimate, so it keeps moving between check-ins.
(function () {
  const R_MI = 3958.8;

  function parseT(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return { date: new Date(+m[1], +m[2] - 1, +m[3], 20, 0), dateOnly: true };
    const d = new Date(s);
    return isNaN(d) ? null : { date: d, dateOnly: false };
  }

  function dist(a, b) {
    if (!a || !b) return null;
    return d3.geoDistance([a.lon, a.lat], [b.lon, b.lat]) * R_MI;
  }

  function prettyLoc(s) {
    if (!s) return '';
    return String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\b(Us|Usa|Uk|Hk|Cn|Jp|De|Ca|Mx|Fr|Nl|Kr|Tw)\b/g, (m) => m.toUpperCase());
  }

  const MILESTONE_TEXT = {
    pending: 'Waiting for first scan', info_received: 'Label created', in_transit: 'In transit',
    out_for_delivery: 'Out for delivery', failed_attempt: 'Delivery attempt failed',
    available_for_pickup: 'Ready for pickup', delivered: 'Delivered', exception: 'Problem with delivery'
  };

  // Packages found in email (like Amazon's own vans) have no live location: they sit at the home pin
  // and move through Ordered → Shipped → Out for delivery → Delivered as new emails arrive.
  const EMAIL_STEP = { info_received: 0, pending: 0, in_transit: 1, exception: 1, out_for_delivery: 2, failed_attempt: 2, available_for_pickup: 2, delivered: 3 };
  const EMAIL_PCT = [0.12, 0.45, 0.88, 1];
  function emailEstimate(p, dest, delivered) {
    const step = EMAIL_STEP[p.milestone] != null ? EMAIL_STEP[p.milestone] : 1;
    const etaP = parseT(p.eta);
    const names = ['Ordered', 'Shipped', 'Out for delivery', 'Delivered'];
    const pos = dest ? { ...dest } : null;
    return {
      id: p.id, pkg: p, origin: null, dest, current: pos, pos, mode: step === 2 ? 'van' : 'ground', intl: false, delivered,
      eta: etaP ? etaP.date : delivered && p.deliveredAt ? new Date(p.deliveredAt) : null, etaGuess: false, etaDateOnly: etaP ? etaP.dateOnly : true,
      milesLeft: null, total: 0, progress: EMAIL_PCT[step], email: true,
      stages: names.map((n, i) => ({ name: n, state: delivered || i < step ? 'done' : i === step ? 'current' : 'todo' })),
      zone: delivered ? 4 : step === 2 ? 3 : step === 1 ? 2 : 1, toHome: delivered ? 0 : step === 2 ? 1 : null, path: pos ? [[pos.lon, pos.lat]] : [],
      where: delivered ? 'Delivered' : step === 2 ? 'Out for delivery near ' + (dest ? dest.label : 'you') : 'Headed to ' + (dest ? dest.label : 'you'),
      statusLabel: MILESTONE_TEXT[p.milestone] || p.milestone
    };
  }

  function estimate(p, home, now) {
    now = now || Date.now();
    const events = p.events || [];
    const located = events.filter((e) => e.geo);
    const last = located[0];
    const lastEv = events[0];
    const origin = p.origin || (last ? last.geo : null);
    const dest = p.dest || home || null;
    const delivered = p.milestone === 'delivered';
    if (p.provider === 'email') return emailEstimate(p, dest, delivered);
    const current = last ? { ...last.geo, label: prettyLoc(last.location) } : origin;
    const lastT = parseT(lastEv && lastEv.time) || parseT(p.addedAt);
    const lastTime = lastT ? lastT.date : null;
    const intl = !!(origin && dest && origin.cc && dest.cc && origin.cc !== dest.cc);

    const etaP = parseT(p.eta);
    let eta = etaP ? etaP.date : null;
    let etaGuess = false;
    let etaDateOnly = etaP ? etaP.dateOnly : true;
    if (!eta && !delivered && lastTime) {
      eta = new Date(lastTime.getTime() + (intl ? 6 : 3) * 864e5);
      etaGuess = true;
      etaDateOnly = true;
    }

    let pos = current ? { ...current } : null;
    let mode = 'ground';
    if (current && dest && !delivered) {
      const curCC = current.cc;
      mode = curCC && dest.cc && curCC !== dest.cc ? 'air' : 'ground';
      const remaining = dist(current, dest);
      if (p.milestone === 'in_transit' && eta && lastTime && remaining > 30 && eta > lastTime) {
        const t = Math.max(0, Math.min(1, (now - lastTime) / (eta - lastTime)));
        const f = mode === 'air' ? Math.min(0.9, t * 1.15) : Math.min(0.6, t * 0.8);
        if (f > 0.01) {
          const ip = d3.geoInterpolate([current.lon, current.lat], [dest.lon, dest.lat])(f);
          pos = { lon: ip[0], lat: ip[1], cc: f > 0.5 ? dest.cc : curCC, label: mode === 'air' ? 'In the air' : 'On the road', estimated: true };
        }
      }
    }
    if (delivered && dest) pos = { ...dest };
    if (p.milestone === 'out_for_delivery' || p.milestone === 'failed_attempt') mode = 'van';

    // Path already travelled, oldest scan first, ending at the estimated spot.
    const path = [];
    if (origin) path.push([origin.lon, origin.lat]);
    for (const e of located.slice().reverse()) {
      const pt = [e.geo.lon, e.geo.lat];
      const prev = path[path.length - 1];
      if (!prev || Math.abs(prev[0] - pt[0]) > 0.01 || Math.abs(prev[1] - pt[1]) > 0.01) path.push(pt);
    }
    if (pos) {
      const prev = path[path.length - 1];
      if (!prev || Math.abs(prev[0] - pos.lon) > 0.01 || Math.abs(prev[1] - pos.lat) > 0.01) path.push([pos.lon, pos.lat]);
    }

    // Progress = how far along the drawn route the vehicle is, so the bar always matches the globe.
    let travelled = 0;
    for (let i = 1; i < path.length; i++) travelled += d3.geoDistance(path[i - 1], path[i]) * R_MI;
    const milesLeft = delivered ? 0 : pos && dest ? dist(pos, dest) : null;
    const total = travelled + (milesLeft || 0);
    const geo = total > 0.5 && milesLeft != null ? travelled / total : 0;
    let progress;
    switch (p.milestone) {
      case 'pending':
      case 'info_received': progress = Math.max(0.02, geo); break;
      case 'delivered': progress = 1; break;
      case 'out_for_delivery':
      case 'failed_attempt':
      case 'available_for_pickup': progress = Math.min(0.99, Math.max(0.9, geo)); break;
      default: progress = Math.min(0.98, Math.max(0.04, geo));
    }

    const names = ['Label created', 'Picked up', 'In transit'].concat(intl ? ['Customs'] : []).concat(['Out for delivery', 'Delivered']);
    const customsIdx = intl ? 3 : -1;
    const ofdIdx = names.indexOf('Out for delivery');
    let stage = 0;
    if (p.milestone === 'in_transit' || p.milestone === 'exception') {
      const hasCustoms = intl && events.some((e) => /custom|clearance|import|export/i.test(e.status || ''));
      const moves = events.filter((e) => e.milestone === 'in_transit').length;
      stage = hasCustoms ? customsIdx : moves >= 2 ? 2 : 1;
    } else if (['out_for_delivery', 'failed_attempt', 'available_for_pickup'].includes(p.milestone)) stage = ofdIdx;
    else if (delivered) stage = names.length - 1;
    const stages = names.map((n, i) => ({ name: n, state: delivered || i < stage ? 'done' : i === stage ? 'current' : 'todo' }));

    const ref = home || dest;
    const toHome = delivered ? 0 : pos && ref ? dist(pos, ref) : null;
    let zone = 0;
    if (delivered) zone = 4;
    else if (pos && ref && pos.cc && ref.cc && pos.cc !== ref.cc) zone = 0;
    else if (toHome == null) zone = 0;
    else if (p.milestone === 'out_for_delivery' || toHome <= 30) zone = 3;
    else if (toHome <= 300) zone = 2;
    else zone = 1;

    return {
      id: p.id, pkg: p, origin, dest, current, pos, mode, intl, delivered, eta, etaGuess, etaDateOnly,
      milesLeft, total, progress, stages, zone, toHome, path,
      where: delivered ? (dest ? dest.label : 'Delivered') : pos && pos.estimated ? (mode === 'air' ? 'In the air toward ' + (dest ? dest.label : 'you') : 'On the road toward ' + (dest ? dest.label : 'you')) : current ? current.label : 'Waiting for first scan',
      statusLabel: MILESTONE_TEXT[p.milestone] || p.milestone
    };
  }

  // ---------- formatting ----------
  const DAY = 864e5;
  function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

  function fmtEta(est) {
    if (est.delivered) {
      const d = parseT(est.pkg.deliveredAt);
      return d ? 'Delivered ' + fmtDay(d.date) : 'Delivered';
    }
    if (!est.eta) return 'No estimate yet';
    const s = fmtDay(est.eta) + (est.etaDateOnly ? '' : ' · ' + est.eta.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    return (est.etaGuess ? '~' : '') + s;
  }

  function fmtDay(d) {
    const now = new Date();
    if (sameDay(d, now)) return 'Today';
    if (sameDay(d, new Date(now.getTime() + DAY))) return 'Tomorrow';
    if (sameDay(d, new Date(now.getTime() - DAY))) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function fmtCountdown(est) {
    if (est.delivered) return 'Arrived';
    if (!est.eta) return '—';
    let ms = est.eta - Date.now();
    if (ms <= 0) return est.etaDateOnly ? 'Today' : 'Any time now';
    const d = Math.floor(ms / DAY); ms -= d * DAY;
    const h = Math.floor(ms / 36e5); ms -= h * 36e5;
    const m = Math.floor(ms / 6e4);
    return (est.etaGuess ? '~' : '') + (d ? d + 'd ' + h + 'h' : h ? h + 'h ' + m + 'm' : m + 'm');
  }

  function fmtMiles(mi) {
    if (mi == null) return '—';
    if (mi < 1) return 'Under 1 mi';
    return Math.round(mi).toLocaleString('en-US') + ' mi';
  }

  function fmtAgo(iso) {
    if (!iso) return 'never';
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return Math.floor(s / 86400) + ' d ago';
  }

  function fmtEventTime(s) {
    const t = parseT(s);
    if (!t) return '';
    return fmtDay(t.date) + (t.dateOnly ? '' : ' · ' + t.date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  }

  window.WPModel = { estimate, fmtEta, fmtCountdown, fmtMiles, fmtAgo, fmtEventTime, prettyLoc, MILESTONE_TEXT, dist };
})();
