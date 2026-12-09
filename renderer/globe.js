// The globe (or flat map, depending on the theme) with the route and the moving vehicle,
// plus the flat "Closest First" map with glowing dots.
(function () {
  const { VEHICLES, vehicleKind } = window.WPWidgets;
  const LAND = topojson.feature(window.WORLD_LAND, window.WORLD_LAND.objects.land);
  const LAND50 = window.WORLD_LAND_50 ? topojson.feature(window.WORLD_LAND_50, window.WORLD_LAND_50.objects.land) : LAND;
  const BORDERS = topojson.mesh(window.WORLD_COUNTRIES, window.WORLD_COUNTRIES.objects.countries, (a, b) => a !== b);
  // Detailed borders (countries + US states) for when you zoom in.
  const DETAIL_BORDERS = (() => {
    const lines = [];
    if (window.WORLD_COUNTRIES_50) lines.push(...topojson.mesh(window.WORLD_COUNTRIES_50, window.WORLD_COUNTRIES_50.objects.countries, (a, b) => a !== b).coordinates);
    if (window.US_STATES) lines.push(...topojson.mesh(window.US_STATES, window.US_STATES.objects.states, (a, b) => a !== b).coordinates);
    return lines.length ? { type: 'MultiLineString', coordinates: lines } : BORDERS;
  })();
  const SPHERE = { type: 'Sphere' };
  const GRAT = d3.geoGraticule10();
  const ease = d3.easeCubicInOut;
  let uid = 0;

  function flatProjection(name) {
    if (name === 'equirectangular') return d3.geoEquirectangular();
    if (name === 'mercator') return d3.geoMercator();
    return d3.geoNaturalEarth1();
  }

  function addPatterns(defs, theme, id) {
    defs.selectAll('*').remove();
    const c = theme.colors;
    const h = defs.append('pattern').attr('id', 'hatch' + id).attr('patternUnits', 'userSpaceOnUse').attr('width', 7).attr('height', 7).attr('patternTransform', 'rotate(45)');
    h.append('rect').attr('width', 7).attr('height', 7).attr('fill', c.land);
    h.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 7).attr('stroke', c.landStroke).attr('stroke-opacity', 0.35).attr('stroke-width', 1.5);
    const d = defs.append('pattern').attr('id', 'dots' + id).attr('patternUnits', 'userSpaceOnUse').attr('width', 6).attr('height', 6);
    d.append('circle').attr('cx', 3).attr('cy', 3).attr('r', 1.6).attr('fill', c.landStroke);
  }

  function landFill(theme, id) {
    if (theme.globe.landTexture === 'hatched') return 'url(#hatch' + id + ')';
    if (theme.globe.landTexture === 'dots') return 'url(#dots' + id + ')';
    return theme.colors.land;
  }

  function dashFor(theme) {
    if (theme.route.style === 'dashed') return '7 8';
    if (theme.route.style === 'dotted') return '1 8';
    return null;
  }

  // Point a fraction f along a path of [lon,lat] points, following great circles.
  function along(path, f) {
    if (path.length < 2) return path[0] ? { pt: path[0], idx: 0 } : null;
    const seg = [];
    let total = 0;
    for (let i = 1; i < path.length; i++) { const d = d3.geoDistance(path[i - 1], path[i]); seg.push(d); total += d; }
    let target = total * Math.max(0, Math.min(1, f));
    for (let i = 0; i < seg.length; i++) {
      if (target <= seg[i] || i === seg.length - 1) {
        const t = seg[i] ? Math.min(1, target / seg[i]) : 1;
        return { pt: d3.geoInterpolate(path[i], path[i + 1])(t), idx: i, t };
      }
      target -= seg[i];
    }
    return { pt: path[path.length - 1], idx: path.length - 2, t: 1 };
  }

  function partialPath(path, f) {
    const a = along(path, f);
    if (!a) return [];
    return path.slice(0, a.idx + 1).concat([a.pt]);
  }

  class GlobeView {
    constructor(el, opts) {
      this.el = el;
      this.opts = Object.assign({ interactive: true, intro: true, onSelect: null, padding: 22 }, opts || {});
      this.id = ++uid;
      this.rot = [100, -20, 0];
      this.zoom = 1;
      this.follow = true;
      this.ests = [];
      this.sel = null;
      this.introStart = 0;
      this.running = false;
      this.lastDraw = 0;
      this.svg = d3.select(el).append('svg').attr('class', 'globe-svg').attr('role', 'img').attr('aria-label', 'Map showing where your packages are');
      this.defs = this.svg.append('defs');
      this.gAtmo = this.svg.append('circle').attr('class', 'atmo');
      this.gSphere = this.svg.append('path').attr('class', 'sphere');
      this.gGrat = this.svg.append('path').attr('class', 'grat');
      this.gLand = this.svg.append('path').attr('class', 'land');
      this.gBorders = this.svg.append('path').attr('class', 'borders');
      this.gOthers = this.svg.append('g').attr('class', 'others');
      this.gLeft = this.svg.append('path').attr('class', 'route-left');
      this.gDone = this.svg.append('path').attr('class', 'route-done');
      this.gEnds = this.svg.append('g').attr('class', 'ends');
      this.gHome = this.svg.append('g').attr('class', 'home-pin').style('display', 'none');
      this.gHome.append('circle').attr('r', 11);
      this.gHome.append('path').attr('d', 'M-5.5 0.5 L0 -4.5 L5.5 0.5 V5 H-5.5 Z');
      this.gHome.append('text').attr('y', 26).attr('text-anchor', 'middle').attr('class', 'end-label');
      this.gVeh = this.svg.append('g').attr('class', 'vehicle');
      this.gVehPath = this.gVeh.append('path');
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(el);
      if (this.opts.interactive) this.bindInput();
      this.resize();
    }

    bindInput() {
      const drag = d3.drag()
        .on('start', () => { this.dragging = true; this.follow = false; this.flatCenter = null; this.el.classList.add('grabbing'); })
        .on('drag', (e) => {
          const k = 0.3 / this.zoom;
          if (this.theme && this.theme.globe.style === 'flat') { this.rot[0] += e.dx * k; }
          else { this.rot[0] += e.dx * k; this.rot[1] = Math.max(-80, Math.min(80, this.rot[1] - e.dy * k)); }
          this.kick();
        })
        .on('end', () => { this.dragging = false; this.el.classList.remove('grabbing'); });
      this.svg.call(drag);
      this.svg.on('wheel', (e) => { e.preventDefault(); this.setZoom(this.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); }, { passive: false });
    }

    setZoom(z) { this.zoom = Math.max(0.7, Math.min(40, z)); this.kick(); }
    followNow() { this.follow = true; this.flatCenter = null; this.kick(); }
    focusHome() {
      if (!this.home) return false;
      this.follow = false;
      this.rot[0] = -this.home.lon;
      this.rot[1] = this.theme && this.theme.globe.style === 'flat' ? 0 : Math.max(-80, Math.min(80, -this.home.lat));
      this.flatCenter = [this.home.lon, this.home.lat];
      this.setZoom(Math.max(this.zoom, 8));
      return true;
    }

    setTheme(theme) {
      this.theme = theme;
      addPatterns(this.defs, theme, this.id);
      this.kick();
    }

    setData(ests, selId, home) {
      this.ests = ests;
      this.home = home || null;
      const changed = selId !== (this.sel && this.sel.id);
      this.sel = ests.find((e) => e.id === selId) || null;
      if (changed) { this.introStart = this.opts.intro ? performance.now() : 0; this.follow = true; }
      this.kick();
    }

    resize() {
      const r = this.el.getBoundingClientRect();
      this.w = Math.max(50, r.width);
      this.h = Math.max(50, r.height);
      this.svg.attr('width', this.w).attr('height', this.h);
      this.kick();
    }

    start() { if (!this.running) { this.running = true; this.loop(); } }
    stop() { this.running = false; }
    kick() { this.dirty = true; if (!this.running) this.draw(performance.now()); }

    loop() {
      if (!this.running) return;
      const now = performance.now();
      const animating = this.dirty || this.dragging || (this.introStart && now - this.introStart < 3800) || this.rotating;
      if (animating || now - this.lastDraw > 1500) this.draw(now);
      requestAnimationFrame(() => this.loop());
    }

    projection() {
      const t = this.theme;
      const pad = this.opts.padding;
      if (t.globe.style === 'flat') {
        const p = flatProjection(t.globe.flatProjection).rotate([this.rot[0], 0]);
        p.fitExtent([[pad, pad], [this.w - pad, this.h - pad]], SPHERE);
        if (this.zoom !== 1) {
          p.scale(p.scale() * this.zoom);
          const c = this.flatCenter || (this.sel && this.sel.pos ? [this.sel.pos.lon, this.sel.pos.lat] : [-this.rot[0], 0]);
          const at = p(c);
          if (at) { const tr = p.translate(); p.translate([tr[0] + this.w / 2 - at[0], tr[1] + this.h / 2 - at[1]]); }
        }
        if (t.globe.flatProjection === 'mercator') p.clipExtent([[0, 0], [this.w, this.h]]);
        return p;
      }
      const s = (Math.min(this.w, this.h) / 2 - pad) * this.zoom;
      return d3.geoOrthographic().clipAngle(90).rotate(this.rot).scale(s).translate([this.w / 2, this.h / 2]);
    }

    drawHome(proj, visible, c) {
      const h = this.home;
      const pt = h ? [h.lon, h.lat] : null;
      const p = pt && visible(pt) ? proj(pt) : null;
      if (!p) { this.gHome.style('display', 'none'); return; }
      this.gHome.style('display', null).attr('transform', 'translate(' + p[0] + ',' + p[1] + ')');
      this.gHome.select('circle').attr('fill', c.home).attr('stroke', c.bgDeep).attr('stroke-width', 2.5);
      this.gHome.select('path').attr('fill', c.accentText);
      this.gHome.select('text').text(this.opts.small ? '' : 'Home');
    }

    focusPoint(now) {
      const e = this.sel;
      if (!e) return null;
      if (this.introStart && now - this.introStart < 3500 && e.path.length > 1) {
        const a = along(e.path, ease((now - this.introStart) / 3500));
        if (a) return a.pt;
      }
      if (e.pos) return [e.pos.lon, e.pos.lat];
      if (e.dest) return [e.dest.lon, e.dest.lat];
      return null;
    }

    draw(now) {
      if (!this.theme) return;
      this.dirty = false;
      this.lastDraw = now;
      const t = this.theme;
      const flat = t.globe.style === 'flat';
      const fp = this.focusPoint(now);
      this.rotating = false;
      if (this.follow && fp && !this.dragging) {
        const target = [-fp[0], flat ? 0 : Math.max(-60, Math.min(60, -fp[1] * 0.85))];
        let dl = target[0] - this.rot[0];
        dl = ((dl + 540) % 360) - 180;
        const dp = target[1] - this.rot[1];
        if (Math.abs(dl) > 0.05 || Math.abs(dp) > 0.05) {
          this.rot[0] += dl * 0.07;
          this.rot[1] += dp * 0.07;
          this.rotating = true;
        }
      } else if (!fp && !this.dragging && !flat && this.opts.interactive) {
        this.rot[0] += 0.05;
        this.rotating = true;
      }
      const proj = this.projection();
      const path = d3.geoPath(proj);
      const c = t.colors;
      const center = [-this.rot[0], -this.rot[1]];
      const visible = (pt) => flat || d3.geoDistance(pt, center) < Math.PI / 2 - 0.03;

      if (!flat && t.globe.atmosphere && !this.opts.small) {
        this.gAtmo.attr('cx', this.w / 2).attr('cy', this.h / 2).attr('r', proj.scale() + 7).attr('fill', 'none')
          .attr('stroke', c.air).attr('stroke-opacity', 0.16).attr('stroke-width', 14).style('display', null);
      } else this.gAtmo.style('display', 'none');
      this.gSphere.attr('d', path(SPHERE)).attr('fill', c.ocean).attr('stroke', flat ? c.border : 'none');
      this.gGrat.attr('d', t.globe.graticule ? path(GRAT) : null).attr('fill', 'none').attr('stroke', c.graticule);
      this.gLand.attr('d', path(this.zoom > 2.5 ? LAND50 : LAND)).attr('fill', landFill(t, this.id)).attr('stroke', c.landStroke).attr('stroke-width', 0.8);
      this.gBorders.attr('d', t.globe.borders || this.zoom > 2.5 ? path(this.zoom > 2.5 ? DETAIL_BORDERS : BORDERS) : null).attr('fill', 'none').attr('stroke', c.landStroke).attr('stroke-opacity', 0.5).attr('stroke-width', 0.6);

      // Other packages: small dots.
      const others = this.opts.small ? [] : this.ests.filter((e) => e !== this.sel && e.pos && !e.delivered);
      const od = this.gOthers.selectAll('circle').data(others, (e) => e.id);
      od.exit().remove();
      od.enter().append('circle').attr('r', 5).attr('stroke-width', 2).style('cursor', 'pointer')
        .on('click', (ev, e) => this.opts.onSelect && this.opts.onSelect(e.id))
        .append('title');
      this.gOthers.selectAll('circle')
        .attr('fill', (e) => (e.mode === 'air' ? c.air : c.ground)).attr('stroke', c.bgDeep)
        .attr('cx', (e) => (proj([e.pos.lon, e.pos.lat]) || [-99])[0]).attr('cy', (e) => (proj([e.pos.lon, e.pos.lat]) || [0, -99])[1])
        .style('display', (e) => (visible([e.pos.lon, e.pos.lat]) ? null : 'none'))
        .select('title').text((e) => e.pkg.name);

      const e = this.sel;
      const w = t.route.width;
      if (!e || !e.path.length) {
        this.gDone.attr('d', null); this.gLeft.attr('d', null); this.gEnds.selectAll('*').remove(); this.gVeh.style('display', 'none');
        this.drawHome(proj, visible, c);
        return;
      }
      const introF = this.introStart ? ease(Math.min(1, (now - this.introStart) / 3500)) : 1;
      const done = partialPath(e.path, introF);
      this.gDone.attr('d', done.length > 1 ? path({ type: 'LineString', coordinates: done }) : null)
        .attr('fill', 'none').attr('stroke', c.routeDone).attr('stroke-width', w + 0.5).attr('stroke-linecap', 'round');
      const vpt = done[done.length - 1];
      if (e.dest && !e.delivered && vpt) {
        this.gLeft.attr('d', path({ type: 'LineString', coordinates: [vpt, [e.dest.lon, e.dest.lat]] }))
          .attr('fill', 'none').attr('stroke', c.route).attr('stroke-opacity', 0.75).attr('stroke-width', Math.max(1.5, w - 0.5))
          .attr('stroke-dasharray', dashFor(t)).attr('stroke-linecap', 'round');
      } else this.gLeft.attr('d', null);

      // Origin, destination and home markers.
      const ends = [];
      if (e.origin) ends.push({ k: 'origin', pt: [e.origin.lon, e.origin.lat], label: e.origin.label });
      const destIsHome = e.dest && this.home && Math.abs(e.dest.lat - this.home.lat) < 0.01 && Math.abs(e.dest.lon - this.home.lon) < 0.01;
      if (e.dest && !destIsHome) ends.push({ k: 'dest', pt: [e.dest.lon, e.dest.lat], label: e.dest.label });
      const g = this.gEnds.selectAll('g.end').data(ends, (d) => d.k);
      g.exit().remove();
      const ge = g.enter().append('g').attr('class', (d) => 'end ' + d.k);
      ge.append('circle').attr('class', 'pulse');
      ge.append('circle').attr('class', 'dot');
      ge.append('text');
      const small = !!this.opts.small;
      this.gEnds.selectAll('g.end').each(function (d) {
        const p = proj(d.pt);
        const sel = d3.select(this);
        if (!p || !visible(d.pt)) { sel.style('display', 'none'); return; }
        sel.style('display', null).attr('transform', 'translate(' + p[0] + ',' + p[1] + ')');
        const col = d.k === 'dest' ? c.air : c.routeDone;
        sel.select('.dot').attr('r', d.k === 'dest' ? 5.5 : 6).attr('fill', col).attr('stroke', c.bgDeep).attr('stroke-width', 2);
        sel.select('.pulse').attr('r', 9).attr('fill', 'none').attr('stroke', col).attr('stroke-width', 2).style('display', d.k === 'dest' ? null : 'none');
        sel.select('text').attr('y', 22).attr('text-anchor', 'middle').attr('class', 'end-label').text(small ? '' : d.label || '');
      });

      this.drawHome(proj, visible, c);
      // Vehicle
      if (!vpt || !visible(vpt)) { this.gVeh.style('display', 'none'); return; }
      const p = proj(vpt);
      let ahead = null;
      if (introF < 1) ahead = along(e.path, Math.min(1, introF + 0.01));
      const nextPt = ahead && ahead.pt ? ahead.pt : e.dest && !e.delivered ? d3.geoInterpolate(vpt, [e.dest.lon, e.dest.lat])(0.02) : null;
      let ang = 0;
      if (nextPt) { const q = proj(nextPt); if (q && (Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) > 0.01)) ang = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI; }
      const kind = introF < 1 && e.mode !== 'air' ? 'truck' : vehicleKind(e, t);
      const size = t.vehicle.size * (this.opts.small ? 0.8 : 1.1);
      this.gVeh.style('display', null).attr('transform', 'translate(' + p[0] + ',' + p[1] + ') rotate(' + (kind === 'box' ? 0 : ang) + ') scale(' + size + ')');
      this.gVehPath.attr('d', VEHICLES[kind]).attr('fill', c.vehicle).attr('stroke', c.bgDeep).attr('stroke-width', 1.2).attr('paint-order', 'stroke');
    }
  }

  // ---------- Closest First map ----------
  class DotMap {
    constructor(el, opts) {
      this.el = el;
      this.opts = Object.assign({ onSelect: null }, opts || {});
      this.id = ++uid;
      this.svg = d3.select(el).append('svg').attr('class', 'dotmap-svg').attr('aria-hidden', 'true');
      this.defs = this.svg.append('defs');
      this.gSphere = this.svg.append('path');
      this.gGrat = this.svg.append('path');
      this.gLand = this.svg.append('path');
      this.gBorders = this.svg.append('path');
      this.layer = d3.select(el).append('div').attr('class', 'dot-layer');
      this.ro = new ResizeObserver(() => this.draw());
      this.ro.observe(el);
    }

    setTheme(t) { this.theme = t; addPatterns(this.defs, t, this.id); this.draw(); }
    setData(ests, home) { this.ests = ests; this.home = home; this.draw(); }

    draw() {
      if (!this.theme) return;
      const r = this.el.getBoundingClientRect();
      const w = Math.max(50, r.width);
      const h = Math.max(50, r.height);
      const t = this.theme;
      const c = t.colors;
      this.svg.attr('width', w).attr('height', h);
      const pts = (this.ests || []).filter((e) => e.pos && !e.delivered);
      // Frame the map around the packages and home, with room to breathe.
      const feats = pts.map((e) => ({ type: 'Point', coordinates: [e.pos.lon, e.pos.lat] }));
      if (this.home) feats.push({ type: 'Point', coordinates: [this.home.lon, this.home.lat] });
      // Center the map on the side of the world where the packages are (opposite the biggest empty gap).
      const lons = feats.map((f) => f.coordinates[0]).sort((a, b) => a - b);
      let centerLon = this.home ? this.home.lon : 0;
      if (lons.length > 1) {
        let gap = -1;
        for (let i = 0; i < lons.length; i++) {
          const a = lons[i];
          const b = i + 1 < lons.length ? lons[i + 1] : lons[0] + 360;
          if (b - a > gap) { gap = b - a; centerLon = a + (b - a) / 2 + 180; }
        }
        centerLon = ((centerLon + 540) % 360) - 180;
      } else if (lons.length === 1) centerLon = lons[0];
      const world = flatProjection(t.globe.flatProjection).rotate([-centerLon, 0]).fitExtent([[8, 8], [w - 8, h - 8]], SPHERE);
      const worldScale = world.scale();
      let proj = world;
      if (feats.length) {
        // Box around every point (longitudes measured around the center), padded so close-together
        // points still show a city-sized area instead of zooming in forever.
        const rel = (l) => ((l - centerLon + 540) % 360) - 180;
        const xs = feats.map((f) => rel(f.coordinates[0]));
        const ys = feats.map((f) => f.coordinates[1]);
        let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const minSpanX = 14, minSpanY = 8;
        if (x1 - x0 < minSpanX) { const m = (x0 + x1) / 2; x0 = m - minSpanX / 2; x1 = m + minSpanX / 2; }
        if (y1 - y0 < minSpanY) { const m = (y0 + y1) / 2; y0 = m - minSpanY / 2; y1 = m + minSpanY / 2; }
        const padX = (x1 - x0) * 0.18, padY = (y1 - y0) * 0.25;
        x0 = Math.max(-180, x0 - padX); x1 = Math.min(180, x1 + padX);
        y0 = Math.max(-80, y0 - padY); y1 = Math.min(84, y1 + padY);
        const box = { type: 'MultiPoint', coordinates: [] };
        for (let i = 0; i <= 4; i++) {
          const x = x0 + ((x1 - x0) * i) / 4 + centerLon;
          box.coordinates.push([x, y0], [x, y1], [x, (y0 + y1) / 2]);
        }
        const fit = flatProjection(t.globe.flatProjection).rotate([-centerLon, 0]).fitExtent([[20, 20], [w - 20, h - 20]], box);
        const sc = fit.scale();
        const tr = fit.translate();
        if (isFinite(sc) && sc > worldScale && isFinite(tr[0]) && isFinite(tr[1])) proj = fit;
      }
      // Never leave empty space past the edge of the world.
      const bb = d3.geoPath(proj).bounds(SPHERE);
      const tr0 = proj.translate();
      let dx = 0, dy = 0;
      if (bb[1][0] - bb[0][0] >= w) { if (bb[0][0] > 0) dx = -bb[0][0]; else if (bb[1][0] < w) dx = w - bb[1][0]; } else dx = (w - bb[0][0] - bb[1][0]) / 2;
      if (bb[1][1] - bb[0][1] >= h) { if (bb[0][1] > 0) dy = -bb[0][1]; else if (bb[1][1] < h) dy = h - bb[1][1]; } else dy = (h - bb[0][1] - bb[1][1]) / 2;
      proj.translate([tr0[0] + dx, tr0[1] + dy]);
      this.detailed = proj.scale() > worldScale * 2.5;
      const path = d3.geoPath(proj);
      this.gSphere.attr('d', path(SPHERE)).attr('fill', c.ocean);
      this.gGrat.attr('d', t.globe.graticule ? path(GRAT) : null).attr('fill', 'none').attr('stroke', c.graticule);
      this.gLand.attr('d', path(this.detailed ? LAND50 : LAND)).attr('fill', landFill(t, this.id)).attr('stroke', c.landStroke).attr('stroke-width', 0.8);
      this.gBorders.attr('d', this.detailed || t.globe.borders ? path(this.detailed ? DETAIL_BORDERS : BORDERS) : null)
        .attr('fill', 'none').attr('stroke', c.landStroke).attr('stroke-opacity', 0.7).attr('stroke-width', 0.8);

      const esc = window.WPWidgets.esc;
      const marks = pts.map((e) => {
        const p = proj([e.pos.lon, e.pos.lat]);
        return { e, x: p[0], y: p[1] };
      }).filter((m) => m.x >= 0 && m.x <= w && m.y >= 0 && m.y <= h);
      // Place labels so they don't overlap each other.
      const boxes = [];
      const homeP = this.home ? proj([this.home.lon, this.home.lat]) : null;
      if (homeP) boxes.push({ x: homeP[0] - 14, y: homeP[1] - 14, w: 28, h: 28 });
      for (const m of marks) boxes.push({ x: m.x - 9, y: m.y - 9, w: 18, h: 18 });
      const overlaps = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
      let html = '';
      let lines = '';
      for (const m of marks) {
        const lw = Math.min(220, 24 + Math.max(m.e.pkg.name.length * 7, (m.e.where.length + 8) * 6));
        const lh = 40;
        const tries = [[14, -lh / 2], [-14 - lw, -lh / 2], [-lw / 2, -lh - 14], [-lw / 2, 14]];
        for (let k = 1; k <= 3; k++) {
          tries.push([16, -lh / 2 - k * (lh + 6)], [16, -lh / 2 + k * (lh + 6)], [-16 - lw, -lh / 2 - k * (lh + 6)], [-16 - lw, -lh / 2 + k * (lh + 6)]);
        }
        const area = (b) => boxes.reduce((s, o) => s + Math.max(0, Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x)) * Math.max(0, Math.min(b.y + b.h, o.y + o.h) - Math.max(b.y, o.y)), 0);
        let pick = null;
        let best = Infinity;
        for (const tr of tries) {
          const b = { x: Math.max(4, Math.min(w - lw - 4, m.x + tr[0])), y: Math.max(4, Math.min(h - lh - 4, m.y + tr[1])), w: lw, h: lh };
          const score = area(b) + (overlaps(b) ? 1 : 0) + Math.abs(tr[1]) * 0.01;
          if (score < best) { best = score; pick = [b.x - m.x, b.y - m.y]; }
          if (score < 1) break;
        }
        boxes.push({ x: m.x + pick[0], y: m.y + pick[1], w: lw, h: lh });
        const bx = m.x + pick[0], by = m.y + pick[1];
        const nx = Math.max(bx, Math.min(bx + lw, m.x)), ny = Math.max(by, Math.min(by + lh, m.y));
        if (Math.hypot(nx - m.x, ny - m.y) > 18) lines += '<line x1="' + m.x + '" y1="' + m.y + '" x2="' + nx + '" y2="' + ny + '"></line>';
        const col = m.e.mode === 'air' ? 'var(--air)' : 'var(--ground)';
        html += '<button class="mk" data-id="' + esc(m.e.id) + '" style="left:' + m.x + 'px;top:' + m.y + 'px;--mk:' + col + '" aria-label="' + esc(m.e.pkg.name + ', ' + m.e.where) + '">' +
          '<span class="mk-dot"></span></button>' +
          '<div class="mk-label" style="left:' + (m.x + pick[0]) + 'px;top:' + (m.y + pick[1]) + 'px;max-width:' + lw + 'px">' +
          '<b>' + esc(m.e.pkg.name) + '</b><span>' + esc((m.e.mode === 'air' ? 'Plane' : m.e.mode === 'van' ? 'Van' : 'Truck') + ' · ' + m.e.where) + '</span></div>';
      }
      html = '<svg class="leaders" width="' + w + '" height="' + h + '">' + lines + '</svg>' + html;
      if (homeP) html += '<div class="mk-home" style="left:' + homeP[0] + 'px;top:' + homeP[1] + 'px" title="Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7v9H3z"></path></svg></div>';
      this.layer.html(html);
      this.layer.selectAll('.mk').on('click', (ev) => { const id = ev.currentTarget.dataset.id; if (this.opts.onSelect) this.opts.onSelect(id); });
    }
  }

  window.WPGlobe = { GlobeView, DotMap };
})();
