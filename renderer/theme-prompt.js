// The copy-paste prompt that lets any AI chat make a new Package Partner theme.
(function () {
  function buildThemePrompt(exampleTheme) {
    const ex = JSON.parse(JSON.stringify(exampleTheme));
    delete ex.builtin;
    return [
      'Make a theme for my desktop app "Package Partner", a package tracker. It has a globe (or flat map) where a plane or truck moves along the route,',
      'progress bars for each package, a "Closest First" list with a world map of glowing markers, and a package detail panel.',
      '',
      'MY THEME IDEA: [describe the vibe here, e.g. "80s arcade", "deep sea submarine", "cozy coffee shop", or "surprise me"]',
      '',
      'Reply with ONLY one JSON object (no explanation, no code fences) using exactly this shape and these rules:',
      '- "name" (short), "description" (one sentence), "author".',
      '- "colors": give every key shown in the example. Each value is a hex color like "#1A2B3C" or rgba(...).',
      '  Readability rules: "text" and "muted" must be easy to read on "panel" and "panelAlt"; "chromeText" and "chromeMuted" must be easy to read on "bg" and "bgDeep";',
      '  "accentText" must be easy to read on "accent"; "air" (planes) and "ground" (trucks) must look clearly different from each other and from "ocean" and "land".',
      '- "fonts": "body", "heading", "mono" are CSS font stacks ending in a generic family (sans-serif, serif, monospace).',
      '  "googleFonts": up to 4 Google Fonts families that really exist, written like "Inter:wght@400;600" or "Orbitron".',
      '- "globe": "style" is "globe" (3D spinning globe) or "flat" (flat map); "flatProjection" is "naturalEarth", "equirectangular" or "mercator";',
      '  "landTexture" is "solid", "hatched" or "dots"; "graticule", "borders", "atmosphere" are true/false.',
      '- "progress": { "style": one of "segmented", "solid", "stripes", "ink-trail", "dots", "ruler", "ring" } (pick the one that fits the vibe; if I said surprise me, pick at random).',
      '- "vehicle": { "plane": "jet" or "prop", "size": 0.6 to 2 }.',
      '- "route": { "style": "solid", "dashed" or "dotted", "width": 1 to 8 }.',
      '- "background": "none", "grid", "paper", "scanlines" or "stars".',
      '- "mapMarkers": "glow-dots", "pins" or "rings".',
      '- "radius": corner roundness in pixels, 0 to 24. "uppercaseLabels": true or false.',
      '- "customCss": optional extra CSS (under 8000 characters). CSS only: no url(), no @import, no images. Use the theme variables',
      '  (var(--bg), var(--panel), var(--accent), var(--text), var(--muted), var(--air), var(--ground), var(--font-head) ...).',
      '  Elements you can style: .titlebar, .brand, .tabs, .sidebar, .pkg, .card, .journey, .stage-i, .crow, .zones, .panel, .dotmap, .mk-label, .btn, .input, .pg, .drawer, .modal.',
      '  Keep it readable and keep every button at least 44px tall.',
      '',
      'Example theme to copy the shape from:',
      JSON.stringify(ex, null, 2)
    ].join('\n');
  }
  window.WPThemePrompt = { buildThemePrompt };
})();
