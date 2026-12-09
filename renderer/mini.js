// Package Partner Mini: small always-on-top window.
(function () {
  const { esc, progressHtml, vehicleKind, applyTheme, pickTheme } = window.WPWidgets;
  const M = window.WPModel;
  const $ = (s) => document.querySelector(s);
  let S = { settings: {}, packages: [], themes: [] };
  let themeKey = '';
  let theme = null;
  // Mini globe always shows a 3D globe, whatever the theme's main style.
  const globe = new window.WPGlobe.GlobeView($('#mini-globe'), { interactive: false, intro: false, padding: 6, small: true });

  function render() {
    const t = pickTheme(S);
    if (!t) return;
    const key = JSON.stringify(t);
    if (key !== themeKey) {
      themeKey = key;
      theme = t;
      applyTheme(t);
      globe.setTheme({ ...t, globe: { ...t.globe, style: 'globe' }, vehicle: { ...t.vehicle, size: t.vehicle.size * 0.9 } });
    }
    const ests = S.packages.map((p) => M.estimate(p, S.settings.home)).filter((e) => !e.delivered);
    ests.sort((a, b) => (a.eta ? a.eta.getTime() : 9e15) - (b.eta ? b.eta.getTime() : 9e15));
    const next = ests[0];
    $('#next').hidden = !next;
    if (next) {
      $('#next-name').textContent = next.pkg.name;
      $('#next-cd').textContent = M.fmtCountdown(next);
      $('#next-where').textContent = next.where;
      globe.setData(ests, next.id, S.settings.home);
    }
    $('#list').innerHTML = ests.length ? ests.map((e) =>
      '<button class="mini-item" data-id="' + esc(e.id) + '"><span class="top"><b>' + esc(e.pkg.name) + '</b><span>' + Math.round(e.progress * 100) + '%</span></span>' +
      progressHtml(Math.round(e.progress * 100), 'sm', theme, { vehicle: vehicleKind(e, theme) }) +
      '<span class="muted small">' + esc(e.statusLabel) + ' · ETA ' + esc(M.fmtEta(e)) + '</span></button>').join('')
      : '<p class="muted small" style="margin:0">Nothing on the way. Paste a tracking link below.</p>';
  }

  $('#btn-open').addEventListener('click', () => window.api.showMain());
  $('#list').addEventListener('click', () => window.api.showMain());
  $('#add').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const v = $('#link').value.trim();
    if (!v) return;
    const msg = $('#msg');
    msg.className = 'mini-msg';
    msg.textContent = 'Looking it up…';
    const r = await window.api.addPackage(v, '');
    if (r.ok) { $('#link').value = ''; msg.textContent = 'Added. Name it in the full app.'; }
    else { msg.className = 'mini-msg err'; msg.textContent = r.error; }
  });

  window.api.onState((st) => { S = st; render(); });
  window.api.getState().then((r) => { if (r.ok) S = r.value; render(); globe.start(); });
  setInterval(render, 30000);
})();
