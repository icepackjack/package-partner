// Shared pieces: safe text, theme switching, progress widgets and vehicle icons.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const VEHICLES = {
    jet: 'M-14 -2.5 L5 -2.5 L13 0 L5 2.5 L-14 2.5 Z M-1 -2.5 L-7 -14 L-3 -14 L7 -2.5 Z M-1 2.5 L-7 14 L-3 14 L7 2.5 Z M-14 -1 L-17 -7 L-14 -7 L-10 -1 Z M-14 1 L-17 7 L-14 7 L-10 1 Z',
    prop: 'M-14 -2 L10 -2 C14 -2 16 -1 17 0 C16 1 14 2 10 2 L-14 2 Z M0 -2 L-4 -19 L1 -19 L6 -2 Z M0 2 L-4 19 L1 19 L6 2 Z M-12 -1 L-15 -7 L-12 -7 L-9 -1 Z M-12 1 L-15 7 L-12 7 L-9 1 Z M17 -6 L18.5 -6 L18.5 6 L17 6 Z',
    truck: 'M-16 -5.5 H4 V5.5 H-16 Z M6 -4.8 H11 Q14 -4.8 14 -2 V2 Q14 4.8 11 4.8 H6 Z',
    van: 'M-11 -5 H7 Q12 -5 12 -1.5 V1.5 Q12 5 7 5 H-11 Z',
    box: 'M-7 -7 H7 V7 H-7 Z M-7 -1 H7 V1 H-7 Z M-1 -7 H1 V7 H-1 Z'
  };

  function vehicleKind(est, theme) {
    if (!est || est.delivered) return 'box';
    if (est.pkg.milestone === 'pending' || est.pkg.milestone === 'info_received') return 'box';
    if (est.mode === 'air') return theme.vehicle.plane === 'prop' ? 'prop' : 'jet';
    if (est.mode === 'van') return 'van';
    return 'truck';
  }

  function vehicleSvg(kind, size) {
    const s = size || 22;
    return '<svg width="' + s + '" height="' + s + '" viewBox="-20 -20 40 40" aria-hidden="true"><path d="' + VEHICLES[kind] + '" fill="currentColor"></path></svg>';
  }

  // ---------- progress widgets ----------
  function progressHtml(pct, size, theme, opts) {
    const p = Math.max(0, Math.min(100, pct));
    const style = theme.progress.style;
    const sz = size === 'lg' ? 'lg' : 'sm';
    const label = Math.round(p) + '% of the way';
    const aria = ' role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(p) + '" aria-label="' + label + '"';
    if (style === 'ink-trail' || style === 'dots') {
      const n = sz === 'lg' ? 32 : 12;
      const lit = Math.round((p / 100) * n);
      let h = '<div class="pg ' + style + ' ' + sz + '"' + aria + '>';
      for (let i = 0; i < n; i++) h += '<span class="' + (i < lit ? 'on' : '') + '"></span>';
      if (style === 'ink-trail') h += '<svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"></path></svg>';
      return h + '</div>';
    }
    if (style === 'ruler') {
      const kind = (opts && opts.vehicle) || 'jet';
      return '<div class="pg ruler ' + sz + '"' + aria + '><div class="ticks"></div><div class="fill" style="width:' + p + '%"></div>' +
        '<span class="tip" style="left:' + p + '%">' + vehicleSvg(kind, sz === 'lg' ? 30 : 18) + '</span></div>';
    }
    if (style === 'ring') {
      const c = 2 * Math.PI * 16;
      return '<div class="pg ringwrap ' + sz + '"' + aria + '><svg viewBox="0 0 40 40" aria-hidden="true"><circle class="track" cx="20" cy="20" r="16"></circle>' +
        '<circle class="arc" cx="20" cy="20" r="16" stroke-dasharray="' + ((c * p) / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 20 20)"></circle></svg>' +
        '<span class="ringlabel">' + Math.round(p) + '%</span></div>';
    }
    return '<div class="pg ' + style + ' ' + sz + '"' + aria + '><div class="fill" style="width:' + p + '%"></div></div>';
  }

  // ---------- theme ----------
  let currentFontsHref = '';
  function applyTheme(theme) {
    const r = document.documentElement.style;
    const c = theme.colors;
    for (const k of Object.keys(c)) r.setProperty('--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), c[k]);
    if (!c.chromeText) r.setProperty('--chrome-text', c.text);
    if (!c.chromeMuted) r.setProperty('--chrome-muted', c.muted);
    r.setProperty('--font-body', theme.fonts.body);
    r.setProperty('--font-head', theme.fonts.heading);
    r.setProperty('--font-mono', theme.fonts.mono);
    r.setProperty('--radius', theme.radius + 'px');
    r.setProperty('--route-width', theme.route.width);
    document.body.dataset.bg = theme.background;
    document.body.dataset.upper = theme.uppercaseLabels ? '1' : '0';
    document.body.dataset.markers = theme.mapMarkers;
    const fams = (theme.fonts.googleFonts || []).map((f) => 'family=' + f.trim().replace(/ /g, '+')).join('&');
    const href = fams ? 'https://fonts.googleapis.com/css2?' + fams + '&display=swap' : '';
    if (href !== currentFontsHref) {
      currentFontsHref = href;
      let link = document.getElementById('theme-fonts');
      if (!link) { link = document.createElement('link'); link.id = 'theme-fonts'; link.rel = 'stylesheet'; document.head.appendChild(link); }
      if (href) link.href = href; else link.removeAttribute('href');
    }
    let st = document.getElementById('theme-css');
    if (!st) { st = document.createElement('style'); st.id = 'theme-css'; document.head.appendChild(st); }
    st.textContent = theme.customCss || '';
    if (window.api) window.api.setTitleBar(c.bgDeep, c.chromeMuted || c.muted);
  }

  function pickTheme(state) {
    const list = state.themes || [];
    return list.find((t) => t.id === state.settings.themeId) || list.find((t) => t.id === 'dark') || list[0];
  }

  window.WPWidgets = { esc, progressHtml, vehicleSvg, vehicleKind, VEHICLES, applyTheme, pickTheme };
})();
