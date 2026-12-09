# 📦 Package Partner

**A desktop package tracker that puts your deliveries on a spinning globe.** Paste a tracking link, and Package Partner draws the route, flies a little plane (or drives a truck) to where your package probably is right now, and shows how far along it is with progress bars you can restyle with AI-made themes.

Free to use with a free [Ship24](https://www.ship24.com/tracking-api) account (10 packages a month). Runs on Windows. Everything stays on your PC.

![Package Partner globe view](docs/screenshots/globe.png)

---

## What it does

- **Paste any tracking link or number.** UPS, FedEx, USPS, DHL, overseas sellers and thousands of other carriers. The tracking number is pulled out of the link for you.
- **Globe view.** The route so far, the road (or sky) still ahead, and the plane or truck at its estimated spot. Drag to spin, scroll to zoom, and press **Home** to zoom to your house pin.
- **Progress bars that match the map.** The percentage is how far along the drawn route the package is.
- **Closest First.** Every package sorted by distance to your door, with an Overseas → Country → State → Town → Door strip and a map of glowing dots.
- **Package details.** Countdown, miles to go, and the full scan history.
- **Mini tracker.** A small always-on-top window with your next arrival.
- **Notifications** when a package changes status (in transit, out for delivery, delivered).
- **Themes.** Comes with *Waypoint Dark*, *Vintage Map* and *Neon Night*. Make your own with one copy-paste to any AI chat using [THEME-PROMPT.md](THEME-PROMPT.md).
- **Bring your own tracking service.** Ship24 (free tier), 17TRACK, or *any* other tracking API through a custom config that an AI can write for you.

| Closest First | Zoomed to home |
|---|---|
| ![Closest First](docs/screenshots/closest-first.png) | ![Home zoom](docs/screenshots/home-zoom.png) |

| Vintage Map theme | Neon Night theme |
|---|---|
| ![Vintage Map theme](docs/screenshots/theme-vintage.png) | ![Neon Night theme](docs/screenshots/theme-neon.png) |

---

## Install (Windows)

1. Go to the [**Releases**](../../releases) page and download the latest **`PackagePartner-Windows-….zip`**.
2. Right-click the zip → **Extract All…** Put the folder somewhere you'll keep it, for example `Documents\Package Partner`.
3. Open the folder and double-click **`Package Partner.exe`**.
4. Windows may show **"Windows protected your PC"**, because the app isn't from the Microsoft Store. Click **More info → Run anyway**. You only need to do this once.
5. Optional: right-click `Package Partner.exe` → **Pin to taskbar**.

Package Partner opens **Settings** the first time so you can add a tracking key.

---

## Set up free tracking with Ship24 (10 packages a month)

Package Partner gets tracking data from a tracking service. Ship24's free **Tracking API** plan covers 10 new packages a month, and checking a package again for updates doesn't use more.

1. Create a free account at **[ship24.com](https://www.ship24.com)** and sign in.
2. Open the plans page and switch to the **Tracking API** tab at the top.
   > ⚠️ This is the step people miss. The page opens on **"All-in-One Tracking Solution"**, and its free plan **does not include an API key**. Make sure the **Tracking API** tab is selected.
3. Under **FREE** (10 shipments per month), click **Get started**. No card needed.
4. In the Ship24 dashboard, go to **Developers → API keys** and click **Copy** next to *Default*. Keys start with `apik_`.
5. In Package Partner, open **Settings**, choose **Ship24**, paste the key and click **Save key**. It's tested right away and should say **"Key works."**
6. Under **Where packages come to**, type your **ZIP code** (or City, State) and click **Save**. That puts a house pin on the map and powers miles-to-go and Closest First.

**Need more than 10 a month?** Upgrade your plan on Ship24's site. Your same key keeps working with the bigger plan.

---

## Track a package

1. On the **Globe** tab, paste a tracking link (or just the number) into **Paste a tracking link**.
2. Type what it is (for example *Keyboard*) and click **Track**.
3. The first scan can take a little while to show up. Package Partner checks again on its own.

Tips:
- **Amazon:** order links don't contain the carrier's tracking number. On Amazon click **Track package**, copy the **Tracking ID**, and paste that.
- **Rename** a package with the **Rename** button, by double-clicking it in the list, or in **Details**.
- **Refresh:** packages are checked when the app opens and every 2 hours. You can also hit the refresh button.

---

## Other tracking services (optional)

Open **Settings → Tracking service** to switch. New packages use the service you pick; packages you already added keep the one they were added with.

### 17TRACK
1. Sign up for the [17TRACK API](https://www.17track.net/en/api) and copy your **security key** from its dashboard.
2. In Settings, choose **17TRACK**, paste the key, **Save key**, then **Test key**.

### Any other service (Custom)
Package Partner can talk to almost any tracking API through a small JSON config, and an AI can write it for you:

1. In Settings, choose **Custom** and click **Copy AI prompt**, or copy it from [PROVIDER-PROMPT.md](PROVIDER-PROMPT.md).
2. Paste it into Claude (or any AI chat), along with the name of your tracking service and a link to its API docs.
3. Paste the AI's reply into the box and click **Use this config**.
4. Paste that service's API key, click **Save key**, then type a real tracking number and click **Test**.

For safety, a custom config must use `https://` and send every request to one website, so your key only ever goes to that service.

---

## Make your own theme with AI

📋 **The full prompt is in [THEME-PROMPT.md](THEME-PROMPT.md).** Copy it into your own AI chat (Claude, ChatGPT, Gemini…), no setup needed.

1. Click **Themes → Copy AI prompt**, or copy it from [THEME-PROMPT.md](THEME-PROMPT.md).
2. Paste it into Claude (or any AI chat) and replace the idea line with your vibe, like *"80s arcade"*, *"deep sea submarine"*, or *"surprise me"*.
3. Paste the reply back into the Themes window and click **Import theme**.

Share a theme by clicking **Copy current theme** and posting the JSON. Anyone can import it.

A theme can change colors, fonts, a 3D globe or a flat map, land texture, plane style, route style, map markers, background, corner roundness, and the progress-bar style. There are 7 bar styles: segmented, solid, stripes, ink-trail, dots, ruler and ring.

![Themes window](docs/screenshots/themes.png)

---

## How accurate is it?

Carriers report **scans** (like *"Departed Hong Kong, 9:15 AM"*), not live GPS. Between scans, Package Partner moves the plane or truck along the route based on the carrier's arrival estimate (or its own guess when there isn't one, marked with `~`). So the position is a **best estimate**. It's great for "roughly where is it and when will it land?", not a GPS tracker.

## Privacy

- Your packages, settings and themes are saved only on your PC, in `%APPDATA%\Package Partner`.
- API keys are stored encrypted with Windows' built-in protection and only sent to the tracking service they belong to.
- Tracking numbers go to the tracking service you choose. Place names from scans (like *"Hong Kong"*) and your home ZIP are looked up on [OpenStreetMap Nominatim](https://nominatim.org/) to put them on the map. Nothing else leaves your PC.

---

## Build from source

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/icepackjack/package-partner.git
cd package-partner
npm install
npm start          # run it
npm run pack       # build the Windows app into dist/ (run this on Windows)
```

Pushing a tag like `v1.2.0` makes GitHub Actions build the Windows zip and attach it to a new Release automatically (see `.github/workflows/release.yml`).

### Project layout
| Path | What it is |
|---|---|
| `main.js` | App core: windows, saving data, geocoding, themes |
| `providers.js` | Ship24, 17TRACK and custom tracking services |
| `preload.js` | The safe bridge between the screens and the core |
| `renderer/` | The screens: `index.html` + `app.js` (main window), `mini.html` + `mini.js`, `globe.js` (globe + maps), `model.js` (position/progress estimates), `widgets.js` (progress bars, themes) |
| `renderer/themes/` | Built-in themes (JSON) |
| `renderer/lib/` | Bundled map libraries and map data |
| `THEME-PROMPT.md`, `PROVIDER-PROMPT.md` | Copy-paste AI prompts (regenerate with `node scripts/make-prompts.js`) |

---

## About the "developer"

Let's be clear about who built this, because the name at the top of this repo is doing a lot of heavy lifting.

**icepackjack has never written a line of code in his life.** Not one. Not a `print("hello")`. His entire contribution to Package Partner was:

- Typing *"A Desktop Application that allows you to paste package tracking links"* with roughly four typos, including asking for a "mixer lack tab," which is not a thing.
- Asking for a Warcraft theme, then saying **"no warcraft theme"** about ninety seconds later.
- Demanding an Indiana Jones map, getting one, and immediately shelving it as a "theme pack."
- Getting lost on Ship24's website for a solid ten minutes because he couldn't find a button. The button was labeled. It said **"Get started."**
- Reporting bugs with the precision of a fortune cookie: *"my api key did not work."* *"not working still."* *"the map on closest first is all messed up."* No screenshot. No error message. Just vibes.
- Saying **"looks great"** and then listing four things that did not, in fact, look great.
- Renaming the whole app at the end, after everything was finished, because "Waypoint" apparently wasn't giving.

The globe, the plane, the trucks, the progress bars, the radar he rejected, the map he called messed up, the themes, the providers, this README you're reading right now: written by an AI while Jack watched, offered opinions, and took credit.

If you find a bug, please open an issue. Jack will read it, nod thoughtfully, and paste it into a chat window.

## Credits

- [Electron](https://www.electronjs.org/), [D3](https://d3js.org/) and [TopoJSON](https://github.com/topojson/topojson-client)
- Map shapes: [world-atlas](https://github.com/topojson/world-atlas) (from Natural Earth, public domain) and [us-atlas](https://github.com/topojson/us-atlas) (from the U.S. Census Bureau)
- Place lookups: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors via Nominatim
- Package Partner isn't affiliated with Ship24, 17TRACK or any carrier.

## License

[MIT](LICENSE) © icepackjack
