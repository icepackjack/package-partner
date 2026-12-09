// Package Partner main window.
(function () {
  const { esc, progressHtml, vehicleSvg, vehicleKind, applyTheme, pickTheme } = window.WPWidgets;
  const M = window.WPModel;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  let S = { settings: { hasKey: false }, packages: [], themes: [] };
  let theme = null;
  let themeKey = '';
  let selId = null;
  let view = 'globe';
  let overlay = null; // { type: 'detail'|'settings'|'themes', id }
  let ests = [];
  let removeArmed = null;

  const globe = new window.WPGlobe.GlobeView($('#globe'), { onSelect: (id) => select(id) });
  const dotmap = new window.WPGlobe.DotMap($('#dotmap'), { onSelect: (id) => openOverlay('detail', id) });

  // ---------- helpers ----------
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.remove('show'), 3200);
  }
  const pct = (e) => Math.round(e.progress * 100);
  const routeText = (e) => (e.origin ? e.origin.label : 'Unknown') + ' → ' + (e.dest ? e.dest.label : 'You');
  const findEst = (id) => ests.find((e) => e.id === id);

  function compute() { ests = S.packages.map((p) => M.estimate(p, S.settings.home)); }

  // ---------- render ----------
  function render() {
    const t = pickTheme(S);
    const key = JSON.stringify(t);
    if (t && key !== themeKey) {
      themeKey = key;
      theme = t;
      applyTheme(t);
      globe.setTheme(t);
      dotmap.setTheme(t);
    }
    if (!theme) return;
    compute();
    const active = ests.filter((e) => !e.delivered);
    if (!active.some((e) => e.id === selId)) selId = active[0] ? active[0].id : null;
    $('#key-banner').hidden = !!S.settings.hasKey;
    renderSidebar(active);
    renderGlobe(active);
    renderJourney();
    renderClosest(active);
    renderDelivered();
    if (overlay) renderOverlay(false);
  }

  function renderSidebar(active) {
    $('#count-active').textContent = active.length + (active.length === 1 ? ' package' : ' packages');
    if (!active.length) {
      $('#pkg-list').innerHTML = '<div class="empty-list">' + (S.packages.length
        ? "Everything you're tracking has been delivered. Paste another link above to start a new one."
        : 'Paste a link from any carrier (UPS, FedEx, USPS, DHL, overseas sellers…) or just the tracking number. Give it a name so you know what it is.') + '</div>';
      return;
    }
    $('#pkg-list').innerHTML = active.map((e) => {
      const kind = vehicleKind(e, theme);
      return '<button class="pkg" data-id="' + esc(e.id) + '" aria-current="' + (e.id === selId) + '">' +
        '<span class="top"><span class="name">' + esc(e.pkg.name) + '</span><span class="pct">' + pct(e) + '%</span></span>' +
        '<span class="route">' + esc(routeText(e)) + '</span>' +
        progressHtml(pct(e), 'sm', theme, { vehicle: kind }) +
        '<span class="meta"><span class="mode">' + vehicleSvg(kind, 16) + esc(e.statusLabel) + '</span><span>ETA ' + esc(M.fmtEta(e)) + '</span></span>' +
        (e.pkg.error ? '<span class="err">' + esc(e.pkg.error) + '</span>' : '') +
        '</button>';
    }).join('');
  }

  function renderGlobe(active) {
    const e = findEst(selId);
    globe.setData(ests, selId, S.settings.home);
    const none = !active.length;
    $('#empty-globe').hidden = !none;
    if (none) {
      $('#empty-globe').innerHTML = S.packages.length
        ? '<h2>All delivered</h2><p>Nothing is on its way right now. Delivered packages are in the Delivered tab.</p>'
        : '<h2>Nothing in the air yet</h2><p>Paste a tracking link on the left and Package Partner will put it on the globe.</p>';
    }
    for (const id of ['#card-where', '#card-eta']) $(id).hidden = !e;
    for (const id of ['#btn-refresh-sel', '#btn-details', '#btn-rename', '#checked-label']) $(id).hidden = !e;
    if (!e) return;
    $('#card-where').innerHTML =
      '<span class="eyebrow">' + (e.pos && e.pos.estimated ? 'Estimated location' : 'Last scan') + '</span>' +
      '<span class="big">' + esc(e.where) + '</span>' +
      '<span class="sub">' + esc(e.pkg.name) + ' · ' + esc(e.pkg.statusText || e.statusLabel) + '</span>';
    $('#card-eta').innerHTML =
      '<span class="eyebrow">Estimated arrival</span>' +
      '<span class="big air">' + esc(M.fmtEta(e)) + '</span>' +
      '<span class="sub mono">' + esc(M.fmtMiles(e.milesLeft)) + ' to go</span>' +
      (e.etaGuess ? '<span class="guess">Carrier has no date yet, so this is Package Partner\'s guess.</span>' : '');
    $('#checked-label').textContent = 'Checked ' + M.fmtAgo(e.pkg.lastChecked);
  }

  function stagesHtml(e) {
    return '<div class="stages">' + e.stages.map((s) => '<div class="stage-i ' + s.state + '"><i></i><span>' + esc(s.name) + '</span></div>').join('') + '</div>';
  }

  function renderJourney() {
    const e = findEst(selId);
    const j = $('#journey');
    if (!e) {
      j.innerHTML = '<div class="head"><span class="eyebrow strong">Journey progress</span></div>' + progressHtml(0, 'lg', theme, {}) +
        '<span class="muted small">Pick a package to see its journey.</span>';
      return;
    }
    j.innerHTML = '<div class="head"><span class="eyebrow strong">Journey progress · ' + esc(e.pkg.name) + '</span>' +
      '<span class="status">' + pct(e) + '% · ' + esc(e.statusLabel) + '</span></div>' +
      progressHtml(pct(e), 'lg', theme, { vehicle: vehicleKind(e, theme) }) + stagesHtml(e);
  }

  const ZONES = ['Overseas', 'Country', 'State', 'Town', 'Door'];
  function zonesHtml(e) {
    return '<div class="zones">' + ZONES.map((z, i) => '<span class="' + (i < e.zone ? 'past' : i === e.zone ? 'now' : '') + '">' + z + '</span>').join('') + '</div>';
  }

  function renderClosest(active) {
    const sorted = active.slice().sort((a, b) => (a.toHome == null ? 1e9 : a.toHome) - (b.toHome == null ? 1e9 : b.toHome));
    const oldest = active.reduce((m, e) => (!m || new Date(e.pkg.lastChecked) < new Date(m) ? e.pkg.lastChecked : m), null);
    $('#closest-checked').textContent = active.length ? 'Last checked ' + M.fmtAgo(oldest) : '';
    $('#closest-list').innerHTML = sorted.length ? sorted.map((e, i) =>
      '<button class="crow" data-id="' + esc(e.id) + '">' +
      '<span class="top"><span class="nm"><span class="rank">' + String(i + 1).padStart(2, '0') + '</span><b>' + esc(e.pkg.name) + '</b></span>' +
      '<span class="mi">' + esc(M.fmtMiles(e.toHome)) + '</span></span>' + zonesHtml(e) +
      '<span class="info">' + esc(e.where) + ' · ETA ' + esc(M.fmtEta(e)) + '</span></button>').join('')
      : '<div class="empty-list">Nothing on the way. Add a package from the Globe tab.</div>';
    dotmap.setData(active, S.settings.home);
  }

  function renderDelivered() {
    const done = ests.filter((e) => e.delivered);
    $('#delivered-list').innerHTML = done.length ? done.map((e) =>
      '<div class="dcard"><span class="nm">' + esc(e.pkg.name) + '</span>' +
      '<span class="muted small">' + esc(M.fmtEta(e)) + ' · ' + esc(routeText(e)) + '</span>' +
      '<span class="mono small muted">' + esc(e.pkg.trackingNumber) + '</span>' +
      '<div class="row"><button class="btn small" data-renameid="' + esc(e.id) + '">Rename</button><button class="btn small" data-detail="' + esc(e.id) + '">Details</button>' +
      '<button class="btn small danger" data-remove="' + esc(e.id) + '">' + (removeArmed === e.id ? 'Click again to remove' : 'Remove') + '</button></div></div>').join('')
      : '<div class="empty-list">Nothing delivered yet.</div>';
  }

  // ---------- overlays ----------
  function openOverlay(type, id) {
    overlay = { type, id };
    removeArmed = null;
    renderOverlay(true);
  }

  function closeOverlay() {
    overlay = null;
    $('#overlay').hidden = true;
    $('#overlay').innerHTML = '';
  }

  function renderOverlay(fresh) {
    const ov = $('#overlay');
    if (!fresh && ov.contains(document.activeElement) && document.activeElement.matches('input, textarea')) return;
    if (overlay.type === 'detail') {
      const e = findEst(overlay.id);
      if (!e) return closeOverlay();
      ov.innerHTML = detailHtml(e);
    } else if (overlay.type === 'settings') ov.innerHTML = settingsHtml();
    else if (overlay.type === 'themes') ov.innerHTML = themesHtml();
    else if (overlay.type === 'rename') {
      const e = findEst(overlay.id);
      if (!e) return closeOverlay();
      ov.innerHTML = renameHtml(e);
      if (fresh) setTimeout(() => { const i = $('#rename-input'); if (i) { i.focus(); i.select(); } }, 0);
    }
    ov.hidden = false;
    if (fresh) { const f = ov.querySelector('[data-autofocus]') || ov.querySelector('button'); if (f) f.focus(); }
  }

  function detailHtml(e) {
    const p = e.pkg;
    const events = p.events || [];
    return '<aside class="drawer" role="dialog" aria-modal="true" aria-label="Package details">' +
      '<div class="ov-head"><div class="field" style="flex:1;gap:4px"><label class="eyebrow" for="rename">Name · click to rename</label><input class="input" id="rename" value="' + esc(p.name) + '" maxlength="60" style="font-weight:600"></div>' +
      '<button class="icon-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button></div>' +
      '<div class="ov-body">' +
      '<div class="row" style="justify-content:space-between"><div style="display:flex;flex-direction:column;gap:4px;min-width:0">' +
      '<span class="mono">' + esc(p.trackingNumber) + '</span>' +
      '<span class="muted small">' + esc([p.courier && String(p.courier).replace(/[-_]/g, ' ').toUpperCase(), p.service, p.weight, 'via ' + ((PROVIDERS[p.provider] || PROVIDERS.ship24).name === 'Custom' ? (S.settings.customName || 'custom service') : (PROVIDERS[p.provider] || PROVIDERS.ship24).name)].filter(Boolean).join(' · ')) + '</span></div>' +
      '<button class="btn small" data-copy="' + esc(p.trackingNumber) + '">Copy number</button></div>' +
      '<div class="row" style="flex-wrap:wrap">' +
      '<button class="btn" data-refresh="' + esc(p.id) + '" data-autofocus><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"></path></svg>Check for updates</button>' +
      (p.trackingUrl ? '<button class="btn" data-ext="' + esc(p.trackingUrl) + '">Open carrier page</button>' : '') +
      '<button class="btn danger" data-remove="' + esc(p.id) + '">' + (removeArmed === p.id ? 'Click again to remove' : 'Remove') + '</button></div>' +
      '<div class="stats">' +
      '<div class="stat"><span class="k">Arrives in</span><span class="v" style="color:var(--air)">' + esc(M.fmtCountdown(e)) + '</span></div>' +
      '<div class="stat"><span class="k">Distance left</span><span class="v">' + esc(M.fmtMiles(e.milesLeft)) + '</span></div>' +
      '<div class="stat"><span class="k">Journey</span><span class="v" style="color:var(--accent)">' + pct(e) + '%</span></div>' +
      '<div class="stat"><span class="k">Last checked</span><span class="v" style="font-size:16px">' + esc(M.fmtAgo(p.lastChecked)) + '</span></div></div>' +
      progressHtml(pct(e), 'lg', theme, { vehicle: vehicleKind(e, theme) }) + stagesHtml(e) +
      '<div class="field"><span class="eyebrow strong">Scan history</span>' +
      (events.length ? '<div class="timeline">' + events.map((ev) =>
        '<div class="ev"><div class="rail"><i></i><b></b></div><div class="txt"><span class="s">' + esc(ev.status || M.MILESTONE_TEXT[ev.milestone] || 'Update') + '</span>' +
        '<span class="m">' + esc([M.prettyLoc(ev.location), M.fmtEventTime(ev.time)].filter(Boolean).join(' · ')) + '</span></div></div>').join('') + '</div>'
        : '<p class="muted" style="margin:0;line-height:1.5">No scans yet. Carriers can take up to a day to post the first one. Package Partner checks again on its own.</p>') +
      '</div></div></aside>';
  }

  function renameHtml(e) {
    return '<div class="modal" role="dialog" aria-modal="true" aria-label="Rename package" style="width:460px">' +
      '<div class="ov-head"><h2>Rename package</h2><button class="icon-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button></div>' +
      '<form class="ov-body" id="rename-form" autocomplete="off"><div class="field"><label class="eyebrow" for="rename-input">What is it?</label>' +
      '<input class="input" id="rename-input" maxlength="60" value="' + esc(e.pkg.name) + '"></div>' +
      '<p class="muted small" style="margin:0">' + esc(e.pkg.trackingNumber) + '</p>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="submit">Save name</button></div></form></div>';
  }

  const LINK = (url, text) => '<a href="#" data-ext="' + url + '">' + text + '</a>';
  const PROVIDERS = {
    ship24: { name: 'Ship24', blurb: '10 free packages a month. Paid plans if you need more.', help: 'Pick the free ' + LINK('https://www.ship24.com/pricing?product=s24-prod-track-api-shipment', '<b>Tracking API</b> plan') + ' (not "All-in-One"), then go to ' + LINK('https://dashboard.ship24.com/integrations/api-keys', 'Ship24 dashboard → Developers → API keys') + ' and click Copy.', url: 'https://www.ship24.com/tracking-api' },
    '17track': { name: '17TRACK', blurb: 'Free trial credits, then paid plans. Covers 3,000+ carriers.', help: 'Sign up for the ' + LINK('https://www.17track.net/en/api', '17TRACK API') + ', then copy your security key from the ' + LINK('https://api.17track.net/', '17TRACK API dashboard') + ' (Settings → Security key).', url: 'https://www.17track.net/en/api' },
    custom: { name: 'Custom', blurb: 'Any other tracking service. An AI can write the setup for you.', help: 'The API key from your tracking service.', url: '' },
    usps: { name: 'USPS' }, ups: { name: 'UPS' }, fedex: { name: 'FedEx' }
  };
  const CARRIER_SETUP = {
    ups: { name: 'UPS', fmt: 'Numbers starting 1Z', idLabel: 'Client ID', secretLabel: 'Client Secret', url: 'https://developer.ups.com/',
      steps: ['Sign in at ' + LINK('https://developer.ups.com/', '<b>developer.ups.com</b>') + ' with a free ' + LINK('https://www.ups.com/lasso/signup', 'UPS.com account') + '.', 'Go to ' + LINK('https://developer.ups.com/apps', '<b>Apps → Add App</b>') + ', choose <i>"I want to integrate UPS technology into my business"</i>, and add the ' + LINK('https://developer.ups.com/tag/Tracking', '<b>Tracking</b> API') + '.', 'Copy the <b>Client ID</b> and <b>Client Secret</b> here.'],
      note: 'UPS may ask you to link a UPS account number with a card on file. Tracking itself is free.' },
    usps: { name: 'USPS', fmt: 'Numbers starting 92, 93, 94, 95 or ending in US', idLabel: 'Consumer Key', secretLabel: 'Consumer Secret', url: 'https://developers.usps.com/getting-started',
      steps: ['Create a free ' + LINK('https://cop.usps.com/', '<b>USPS Business account</b>') + '.', 'Sign in at ' + LINK('https://developers.usps.com/', '<b>developers.usps.com</b>') + ', open <b>Apps</b> and click <b>Add App</b> (' + LINK('https://developers.usps.com/getting-started', 'getting-started guide') + ').', 'Open the app and copy the <b>Consumer Key</b> and <b>Consumer Secret</b> here.'],
      note: 'If USPS returns fewer details for packages you didn\'t mail yourself, Package Partner falls back to your tracking service.' },
    fedex: { name: 'FedEx', fmt: '12 or 15 digits, or 22 digits starting 96', idLabel: 'API Key', secretLabel: 'Secret Key', url: 'https://developer.fedex.com/',
      steps: ['Create a free account at ' + LINK('https://developer.fedex.com/', '<b>developer.fedex.com</b>') + '.', 'Go to ' + LINK('https://developer.fedex.com/api/en-us/home.html', '<b>My Projects → Create API Project</b>') + ' and pick the ' + LINK('https://developer.fedex.com/api/en-us/catalog/track/docs.html', '<b>Track API</b>') + '.', 'Copy the <b>production</b> API Key and Secret Key here.'],
      note: 'Test keys only return sample data. Production keys need a free FedEx account number.' }
  };

  function carriersHtml() {
    const hk = S.settings.hasKeys || {};
    return '<div class="field"><span class="eyebrow strong">Free direct carrier keys (optional)</span>' +
      '<p class="help">Add free developer keys from UPS, USPS or FedEx and their packages are tracked straight from the carrier, with no monthly limit. Package Partner spots the carrier from the tracking number. Everything else still uses the tracking service above.</p>' +
      '<div class="carriers">' + Object.keys(CARRIER_SETUP).map((id) => {
        const c = CARRIER_SETUP[id];
        const on = !!hk[id];
        return '<details class="carrier"' + (on ? '' : '') + '><summary><span class="cn">' + c.name + '</span><span class="cf">' + esc(c.fmt) + '</span><span class="pk ' + (on ? 'ok' : '') + '">' + (on ? 'Connected' : 'Not set up') + '</span></summary>' +
          '<div class="carrier-body"><ol class="steps">' + c.steps.map((x) => '<li>' + x + '</li>').join('') + '</ol>' +
          '<p class="help">' + esc(c.note) + ' ' + LINK(c.url, 'Open the ' + c.name + ' developer site') + '.</p>' +
          '<form class="carrier-form" data-carrier="' + id + '" autocomplete="off"><div class="two">' +
          '<label class="field"><span class="eyebrow">' + c.idLabel + '</span><input class="input" name="cid" type="password" placeholder="' + (on ? 'Saved' : 'Paste ' + c.idLabel) + '"></label>' +
          '<label class="field"><span class="eyebrow">' + c.secretLabel + '</span><input class="input" name="csecret" type="password" placeholder="' + (on ? 'Saved' : 'Paste ' + c.secretLabel) + '"></label></div>' +
          '<div class="row"><button class="btn primary" type="submit">Save ' + c.name + ' keys</button>' + (on ? '<button class="btn" type="button" data-testcarrier="' + id + '">Test</button><button class="btn danger" type="button" data-removecarrier="' + id + '">Remove</button>' : '') + '</div>' +
          '<p class="form-msg" data-msg="' + id + '" role="status"></p></form></div></details>';
      }).join('') + '</div></div>';
  }
  const closeX = '<button class="icon-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button>';

  function settingsHtml() {
    const s = S.settings;
    const cur = s.provider || 'ship24';
    const P = PROVIDERS[cur];
    const name = cur === 'custom' ? (s.customName || 'Custom') : P.name;
    const has = (s.hasKeys || {})[cur];
    const cards = ['ship24', '17track', 'custom'].map((id) => {
      const p = PROVIDERS[id];
      const label = id === 'custom' && s.customName ? 'Custom: ' + s.customName : p.name;
      return '<label class="prov' + (id === cur ? ' on' : '') + '"><input type="radio" name="prov" value="' + id + '"' + (id === cur ? ' checked' : '') + '>' +
        '<span class="pn">' + esc(label) + '</span><span class="pb">' + esc(p.blurb) + '</span>' +
        '<span class="pk ' + ((s.hasKeys || {})[id] ? 'ok' : '') + '">' + ((s.hasKeys || {})[id] ? 'Key saved' : 'No key yet') + '</span></label>';
    }).join('');
    let custom = '';
    if (cur === 'custom') {
      custom = '<div class="field custom-box"><span class="eyebrow strong">' + (s.customName ? 'Custom service: ' + esc(s.customName) : 'Set up a custom service') + '</span>' +
        '<ol class="steps"><li>Click <b>Copy AI prompt</b>.</li><li>Paste it into Claude (or any AI chat) with your tracking service\'s name and a link to its API docs.</li><li>Paste the AI\'s reply below and click <b>Use this config</b>.</li></ol>' +
        '<div class="row"><button class="btn" type="button" data-provprompt>Copy AI prompt</button>' + (s.customName ? '<button class="btn danger" type="button" data-clearcustom>Remove custom service</button>' : '') + '</div>' +
        '<label class="sr-only" for="custom-json">Provider config</label><textarea class="input" id="custom-json" rows="6" placeholder="' + (s.customName ? 'Paste a new config to replace the current one' : 'Paste the config the AI gave you here') + '"></textarea>' +
        '<div class="row"><button class="btn primary" type="button" data-importcustom>Use this config</button></div>' +
        '<p class="form-msg" id="custom-msg" role="status"></p></div>';
    }
    const testRow = cur === 'custom'
      ? '<div class="row"><label class="sr-only" for="test-num">Tracking number to test with</label><input class="input" id="test-num" placeholder="A real tracking number to test with"><button class="btn" type="button" data-testkey>Test</button></div>'
      : '';
    return '<div class="modal" role="dialog" aria-modal="true" aria-label="Settings">' +
      '<div class="ov-head"><h2>Settings</h2>' + closeX + '</div>' +
      '<div class="ov-body">' +
      '<div class="field"><span class="eyebrow strong">Tracking service</span><div class="provs" role="radiogroup" aria-label="Tracking service">' + cards + '</div>' +
      '<p class="help">New packages use the service picked here. Packages you already added keep using the service they were added with.</p></div>' +
      custom +
      '<form class="field" id="key-form" autocomplete="off"><label class="eyebrow strong" for="api-key">' + esc(name) + ' API key</label>' +
      '<div class="row"><input class="input" id="api-key" type="password" data-autofocus placeholder="' + (has ? 'Saved. Paste a new key to replace it' : 'Paste your ' + esc(name) + ' API key') + '">' +
      '<button class="btn primary" type="submit">Save key</button>' + (has && cur !== 'custom' ? '<button class="btn" type="button" data-testkey>Test key</button>' : '') + '</div>' +
      testRow +
      '<p class="help">' + P.help + ' Stored encrypted on this PC and only sent to ' + esc(name) + '. Need more packages? Upgrade your plan with them; the same key keeps working.</p>' +
      '<p class="form-msg" id="key-msg" role="status"></p></form>' +
      carriersHtml() +
      '<form class="field" id="home-form" autocomplete="off"><label class="eyebrow strong" for="home-q">Where packages come to</label>' +
      '<div class="row"><input class="input" id="home-q" value="' + esc(s.homeQuery || '') + '" placeholder="ZIP code, or City, State">' +
      '<button class="btn" type="submit">Save</button></div>' +
      '<p class="help">Puts a house pin on the map and powers miles-to-go and Closest First. Only the place name is looked up on ' + LINK('https://www.openstreetmap.org/copyright', 'OpenStreetMap') + '.</p><p class="form-msg" id="home-msg" role="status">' +
      (s.home ? 'Set to ' + esc(s.home.label) + '.' : '') + '</p></form>' +
      '<div class="divider"></div>' +
      '<label class="toggle"><input type="checkbox" id="opt-notify"' + (s.notify ? ' checked' : '') + '>Show a Windows notification when a package changes status</label>' +
      '<label class="toggle"><input type="checkbox" id="opt-auto"' + (s.autoRefresh ? ' checked' : '') + '>Check packages when Package Partner opens and every 2 hours</label>' +
      '<p class="help" style="margin:0;font-size:12px;color:var(--muted);line-height:1.5">Your packages are saved only on this PC.</p>' +
      '</div></div>';
  }

  function themesHtml() {
    const cards = S.themes.map((t) => {
      const c = t.colors;
      return '<div class="tcard" aria-pressed="' + (theme && t.id === theme.id) + '">' +
        '<div class="sw">' + [c.bg, c.panel, c.accent, c.air, c.ground, c.land].map((x) => '<i style="background:' + esc(x) + '"></i>').join('') + '</div>' +
        '<span class="tn">' + esc(t.name) + '</span><span class="td">' + esc(t.description || '') + '</span>' +
        '<span class="tags"><span>' + esc(t.globe.style) + '</span><span>' + esc(t.progress.style) + ' bars</span><span>' + esc(t.mapMarkers) + '</span></span>' +
        '<div class="row"><button class="btn small primary" data-apply="' + esc(t.id) + '">' + (theme && t.id === theme.id ? 'In use' : 'Use this') + '</button>' +
        (t.builtin ? '' : '<button class="btn small danger" data-deltheme="' + esc(t.id) + '">Delete</button>') + '</div></div>';
    }).join('');
    return '<div class="modal" role="dialog" aria-modal="true" aria-label="Themes" style="width:900px">' +
      '<div class="ov-head"><h2>Themes</h2><button class="icon-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button></div>' +
      '<div class="ov-body"><div class="theme-grid">' + cards + '</div>' +
      '<div class="divider"></div>' +
      '<div class="field"><span class="eyebrow strong">Make a new theme with AI</span>' +
      '<ol class="steps"><li>Click <b>Copy AI prompt</b>.</li><li>Paste it into Claude (or any AI chat) and replace the idea line with your vibe.</li><li>Paste the AI\'s reply below and click <b>Import theme</b>.</li></ol>' +
      '<div class="row"><button class="btn primary" data-copyprompt>Copy AI prompt</button><button class="btn" data-export>Copy current theme</button><button class="btn" data-folder>Open themes folder</button></div>' +
      '<label class="sr-only" for="theme-json">Theme from the AI</label>' +
      '<textarea class="input" id="theme-json" rows="7" placeholder="Paste the theme the AI gave you here"></textarea>' +
      '<div class="row"><button class="btn primary" data-import>Import theme</button></div>' +
      '<p class="form-msg" id="theme-msg" role="status"></p></div></div></div>';
  }

  // ---------- actions ----------
  function select(id) {
    selId = id;
    if (view !== 'globe') setView('globe');
    render();
  }

  function setView(v) {
    view = v;
    for (const b of $$('.tabs [role="tab"]')) b.setAttribute('aria-selected', String(b.dataset.view === v));
    $('#view-globe').hidden = v !== 'globe';
    $('#view-closest').hidden = v !== 'closest';
    $('#view-delivered').hidden = v !== 'delivered';
    if (v === 'globe') globe.start(); else globe.stop();
    if (v === 'closest') setTimeout(() => dotmap.draw(), 0);
  }

  async function doRefresh(id) {
    toast('Checking for updates…');
    const r = id ? await window.api.refresh(id) : await window.api.refreshAll();
    toast(r.ok ? 'Up to date.' : r.error);
  }

  async function doRemove(id) {
    if (removeArmed !== id) { removeArmed = id; render(); if (overlay) renderOverlay(false); return; }
    removeArmed = null;
    const r = await window.api.remove(id);
    if (!r.ok) toast(r.error);
    if (overlay && overlay.type === 'detail' && overlay.id === id) closeOverlay();
  }

  // ---------- wiring ----------
  $$('.tabs [role="tab"]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $('#btn-settings').addEventListener('click', () => openOverlay('settings'));
  $('#btn-themes').addEventListener('click', () => openOverlay('themes'));
  $('#btn-mini').addEventListener('click', () => window.api.openMini());
  $('#btn-zin').addEventListener('click', () => globe.setZoom(globe.zoom * 1.25));
  $('#btn-zout').addEventListener('click', () => globe.setZoom(globe.zoom / 1.25));
  $('#btn-follow').addEventListener('click', () => globe.followNow());
  $('#btn-home').addEventListener('click', () => { if (!globe.focusHome()) { toast('Set your city or ZIP in Settings first.'); openOverlay('settings'); } });
  $('#btn-rename').addEventListener('click', () => selId && openOverlay('rename', selId));
  $('#btn-details').addEventListener('click', () => selId && openOverlay('detail', selId));
  $('#btn-refresh-sel').addEventListener('click', () => selId && doRefresh(selId));
  $('#btn-refresh-all').addEventListener('click', () => doRefresh(null));

  $('#add-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const link = $('#add-link').value.trim();
    const name = $('#add-name').value.trim();
    if (!link) return;
    const btn = $('#add-btn');
    const msg = $('#add-msg');
    btn.disabled = true;
    msg.className = 'form-msg';
    msg.textContent = 'Looking it up and finding it on the map…';
    const r = await window.api.addPackage(link, name);
    btn.disabled = false;
    if (r.ok) {
      $('#add-link').value = '';
      $('#add-name').value = '';
      msg.textContent = 'Added.';
      selId = r.value;
      setView('globe');
      render();
      setTimeout(() => { if (msg.textContent === 'Added.') msg.textContent = ''; }, 3000);
    } else {
      msg.className = 'form-msg err';
      msg.textContent = r.error;
    }
  });

  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('button, [data-open], a[data-ext]');
    if (t && t.matches('a[data-ext]')) ev.preventDefault();
    if (!t) { if (ev.target.id === 'overlay') closeOverlay(); return; }
    if (t.matches('.pkg')) { if (ev.detail === 2) return openOverlay('rename', t.dataset.id); return select(t.dataset.id); }
    if (t.matches('.crow')) return openOverlay('detail', t.dataset.id);
    if (t.dataset.open === 'settings') return openOverlay('settings');
    if (t.hasAttribute('data-close')) return closeOverlay();
    if (t.dataset.detail) return openOverlay('detail', t.dataset.detail);
    if (t.dataset.renameid) return openOverlay('rename', t.dataset.renameid);
    if (t.dataset.remove) return doRemove(t.dataset.remove);
    if (t.dataset.refresh) return doRefresh(t.dataset.refresh);
    if (t.dataset.copy) { await window.api.copy(t.dataset.copy); return toast('Copied.'); }
    if (t.dataset.ext) return window.api.openExternal(t.dataset.ext);
    if (t.dataset.apply) { await window.api.saveSettings({ themeId: t.dataset.apply }); return; }
    if (t.dataset.deltheme) { await window.api.deleteTheme(t.dataset.deltheme); return; }
    if (t.hasAttribute('data-copyprompt')) {
      const base = S.themes.find((x) => x.id === 'dark') || theme;
      await window.api.copy(window.WPThemePrompt.buildThemePrompt(base));
      return toast('Prompt copied. Paste it into your AI chat.');
    }
    if (t.hasAttribute('data-export')) {
      const cur = JSON.parse(JSON.stringify(theme));
      delete cur.builtin;
      await window.api.copy(JSON.stringify(cur, null, 2));
      return toast('Current theme copied as JSON.');
    }
    if (t.hasAttribute('data-provprompt')) { await window.api.copy(window.WPProviderPrompt.buildProviderPrompt()); return toast('Prompt copied. Paste it into your AI chat with the service\'s API docs.'); }
    if (t.hasAttribute('data-importcustom')) {
      const msg = $('#custom-msg');
      const r = await window.api.importCustom($('#custom-json').value);
      if (r.ok) { renderOverlay(true); toast('Using ' + r.value + ' for new packages. Now save its API key.'); }
      else { msg.className = 'form-msg err'; msg.textContent = r.error; }
      return;
    }
    if (t.dataset.testcarrier) {
      const id = t.dataset.testcarrier;
      const msg = document.querySelector('[data-msg="' + id + '"]');
      msg.className = 'form-msg'; msg.textContent = 'Checking…';
      const r = await window.api.testKey(id);
      msg.className = r.ok ? 'form-msg ok' : 'form-msg err'; msg.textContent = r.ok ? r.value : r.error;
      return;
    }
    if (t.dataset.removecarrier) { await window.api.saveSettings({ apiKey: '', keyFor: t.dataset.removecarrier }); renderOverlay(true); return; }
    if (t.hasAttribute('data-clearcustom')) { await window.api.clearCustom(); renderOverlay(true); return; }
    if (t.hasAttribute('data-testkey')) {
      const msg = $('#key-msg');
      msg.className = 'form-msg';
      msg.textContent = 'Checking…';
      const num = $('#test-num') ? $('#test-num').value : '';
      const r = await window.api.testKey(null, num);
      msg.className = r.ok ? 'form-msg' : 'form-msg err';
      msg.textContent = r.ok ? r.value : r.error;
      return;
    }
    if (t.hasAttribute('data-folder')) return window.api.openThemesFolder();
    if (t.hasAttribute('data-import')) {
      const msg = $('#theme-msg');
      const r = await window.api.importTheme($('#theme-json').value);
      if (r.ok) { $('#theme-json').value = ''; msg.className = 'form-msg'; msg.textContent = 'Imported and switched to it.'; renderOverlay(true); }
      else { msg.className = 'form-msg err'; msg.textContent = r.error; }
    }
  });

  document.addEventListener('submit', async (ev) => {
    if (ev.target.matches('.carrier-form')) {
      ev.preventDefault();
      const f = ev.target;
      const id = f.dataset.carrier;
      const cid = f.cid.value.trim();
      const sec = f.csecret.value.trim();
      const msg = f.querySelector('[data-msg]');
      if (!cid || !sec) { msg.className = 'form-msg err'; msg.textContent = 'Paste both boxes first.'; return; }
      msg.className = 'form-msg'; msg.textContent = 'Saving and checking with ' + CARRIER_SETUP[id].name + '…';
      const r = await window.api.saveSettings({ apiKey: cid + '::' + sec, keyFor: id });
      if (!r.ok) { msg.className = 'form-msg err'; msg.textContent = r.error; return; }
      const tr = await window.api.testKey(id);
      renderOverlay(true);
      const box = document.querySelector('.carrier-form[data-carrier="' + id + '"]');
      if (box) {
        box.closest('details').open = true;
        const m2 = box.querySelector('[data-msg]');
        m2.className = tr.ok ? 'form-msg ok' : 'form-msg err';
        m2.textContent = tr.ok ? 'Saved. ' + tr.value : tr.error;
      }
      return;
    }
    if (ev.target.id === 'key-form') {
      ev.preventDefault();
      const v = $('#api-key').value.trim();
      const msg = $('#key-msg');
      if (!v) { msg.className = 'form-msg err'; msg.textContent = 'Paste the key first.'; return; }
      const r = await window.api.saveSettings({ apiKey: v });
      $('#api-key').value = '';
      if (!r.ok) { msg.className = 'form-msg err'; msg.textContent = r.error; return; }
      msg.className = 'form-msg';
      msg.textContent = 'Saved. Testing it with Ship24…';
      const tr = (S.settings.provider === 'custom') ? { ok: true, value: 'Type a tracking number and click Test to try it.' } : await window.api.testKey();
      const m2 = $('#key-msg');
      if (m2) { m2.className = tr.ok ? 'form-msg' : 'form-msg err'; m2.textContent = tr.ok ? 'Saved. ' + tr.value : tr.error; }
    }
    if (ev.target.id === 'rename-form') {
      ev.preventDefault();
      const v = $('#rename-input').value.trim();
      if (v) await window.api.rename(overlay.id, v);
      closeOverlay();
      toast('Renamed.');
      return;
    }
    if (ev.target.id === 'home-form') {
      ev.preventDefault();
      const msg = $('#home-msg');
      msg.className = 'form-msg';
      msg.textContent = 'Finding it on the map…';
      const r = await window.api.saveSettings({ homeQuery: $('#home-q').value });
      msg.className = r.ok ? 'form-msg' : 'form-msg err';
      msg.textContent = r.ok ? (S.settings.home ? 'Set to ' + S.settings.home.label + '.' : 'Cleared.') : r.error;
    }
  });

  document.addEventListener('change', async (ev) => {
    if (ev.target.name === 'prov') { await window.api.saveSettings({ provider: ev.target.value }); renderOverlay(true); return; }
    if (ev.target.id === 'opt-notify') window.api.saveSettings({ notify: ev.target.checked });
    if (ev.target.id === 'opt-auto') window.api.saveSettings({ autoRefresh: ev.target.checked });
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && overlay) closeOverlay();
    if (ev.key === 'Enter' && ev.target.id === 'rename') ev.target.blur();
  });
  document.addEventListener('focusout', (ev) => {
    if (ev.target.id === 'rename' && overlay) {
      const v = ev.target.value.trim();
      const e = findEst(overlay.id);
      if (e && v && v !== e.pkg.name) window.api.rename(overlay.id, v);
    }
  });

  // ---------- start ----------
  window.api.onState((st) => { S = st; render(); });
  window.api.getState().then((r) => {
    if (r.ok) S = r.value;
    render();
    setView('globe');
    if (!S.settings.hasKey) openOverlay('settings');
  });
  // Keep the estimates moving between check-ins.
  setInterval(() => { if (!overlay || overlay.type !== 'settings') render(); }, 30000);
})();
