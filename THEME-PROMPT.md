# Make your own Package Partner theme with AI

Use this with any AI chat (Claude, ChatGPT, Gemini, and so on).

1. Copy everything in the box below.
2. Paste it into your AI chat and change the **MY THEME IDEA** line to your vibe, for example *"80s arcade"*, *"deep sea submarine"*, *"cozy coffee shop"* or *"surprise me"*.
3. Copy the JSON the AI sends back.
4. In Package Partner, click **Themes**, paste it into the box at the bottom and click **Import theme**.

You can also get this same prompt inside the app: **Themes → Copy AI prompt**.

Want to share your theme? In the Themes window click **Copy current theme** and post the JSON anywhere. Anyone can import it the same way.

```text
Make a theme for my desktop app "Package Partner", a package tracker. It has a globe (or flat map) where a plane or truck moves along the route,
progress bars for each package, a "Closest First" list with a world map of glowing markers, and a package detail panel.

MY THEME IDEA: [describe the vibe here, e.g. "80s arcade", "deep sea submarine", "cozy coffee shop", or "surprise me"]

Reply with ONLY one JSON object (no explanation, no code fences) using exactly this shape and these rules:
- "name" (short), "description" (one sentence), "author".
- "colors": give every key shown in the example. Each value is a hex color like "#1A2B3C" or rgba(...).
  Readability rules: "text" and "muted" must be easy to read on "panel" and "panelAlt"; "chromeText" and "chromeMuted" must be easy to read on "bg" and "bgDeep";
  "accentText" must be easy to read on "accent"; "air" (planes) and "ground" (trucks) must look clearly different from each other and from "ocean" and "land".
- "fonts": "body", "heading", "mono" are CSS font stacks ending in a generic family (sans-serif, serif, monospace).
  "googleFonts": up to 4 Google Fonts families that really exist, written like "Inter:wght@400;600" or "Orbitron".
- "globe": "style" is "globe" (3D spinning globe) or "flat" (flat map); "flatProjection" is "naturalEarth", "equirectangular" or "mercator";
  "landTexture" is "solid", "hatched" or "dots"; "graticule", "borders", "atmosphere" are true/false.
- "progress": { "style": one of "segmented", "solid", "stripes", "ink-trail", "dots", "ruler", "ring" } (pick the one that fits the vibe; if I said surprise me, pick at random).
- "vehicle": { "plane": "jet" or "prop", "size": 0.6 to 2 }.
- "route": { "style": "solid", "dashed" or "dotted", "width": 1 to 8 }.
- "background": "none", "grid", "paper", "scanlines" or "stars".
- "mapMarkers": "glow-dots", "pins" or "rings".
- "radius": corner roundness in pixels, 0 to 24. "uppercaseLabels": true or false.
- "customCss": optional extra CSS (under 8000 characters). CSS only: no url(), no @import, no images. Use the theme variables
  (var(--bg), var(--panel), var(--accent), var(--text), var(--muted), var(--air), var(--ground), var(--font-head) ...).
  Elements you can style: .titlebar, .brand, .tabs, .sidebar, .pkg, .card, .journey, .stage-i, .crow, .zones, .panel, .dotmap, .mk-label, .btn, .input, .pg, .drawer, .modal.
  Keep it readable and keep every button at least 44px tall.

Example theme to copy the shape from:
{
  "id": "dark",
  "name": "Waypoint Dark",
  "author": "Waypoint",
  "description": "Midnight navy with gold-framed segmented bars and a spinning globe.",
  "colors": {
    "bg": "#0B1220",
    "bgDeep": "#070C16",
    "panel": "#121B2E",
    "panelAlt": "#0E1628",
    "border": "#22304A",
    "text": "#E6ECF5",
    "muted": "#8B9BB4",
    "chromeText": "#E6ECF5",
    "chromeMuted": "#8B9BB4",
    "accent": "#E0B252",
    "accentText": "#1A1206",
    "air": "#4CC9F0",
    "ground": "#3FB86A",
    "success": "#3FB86A",
    "danger": "#F0775A",
    "ocean": "#0F2A44",
    "land": "#1F4D3A",
    "landStroke": "#2C6A50",
    "graticule": "rgba(76,201,240,0.16)",
    "route": "#4CC9F0",
    "routeDone": "#E0B252",
    "vehicle": "#FFFFFF",
    "home": "#E0B252"
  },
  "fonts": {
    "body": "Inter, 'Segoe UI', system-ui, sans-serif",
    "heading": "'Space Grotesk', 'Segoe UI', sans-serif",
    "mono": "'JetBrains Mono', Consolas, monospace",
    "googleFonts": [
      "Inter:wght@400;500;600;700",
      "Space Grotesk:wght@500;700",
      "JetBrains Mono:wght@500"
    ]
  },
  "globe": {
    "style": "globe",
    "flatProjection": "naturalEarth",
    "landTexture": "solid",
    "graticule": true,
    "borders": true,
    "atmosphere": true
  },
  "progress": {
    "style": "segmented"
  },
  "vehicle": {
    "plane": "jet",
    "size": 1
  },
  "route": {
    "style": "dashed",
    "width": 3
  },
  "background": "none",
  "mapMarkers": "glow-dots",
  "radius": 10,
  "uppercaseLabels": true,
  "customCss": ""
}
```

## Tips

- Not happy with it? Tell the AI what to change ("make the bars ring style", "darker map", "more readable text") and import the new reply.
- Imported themes are saved in `%APPDATA%\Package Partner\themes`. Click **Open themes folder** in the Themes window to find them.
- For safety, Package Partner checks every theme: colors must be real color codes, and custom CSS can't load anything from the internet.
