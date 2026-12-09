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
- **Free, unlimited UPS / USPS / FedEx tracking** with free developer keys from each carrier. Package Partner spots the carrier from the tracking number and asks the carrier directly.
- **Amazon and store emails (optional).** Connect an inbox and packages add themselves: Amazon orders show their arrival day, and any UPS / USPS / FedEx tracking number in a store's shipping email (Nike, Target, Best Buy, Etsy…) is tracked live. Or just paste the email in.
- **Bring your own tracking service.** [Ship24](https://www.ship24.com/tracking-api) (free tier), [17TRACK](https://www.17track.net/en/api), or *any* other tracking API through a custom config that an AI can write for you.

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

1. Create a free account at **[ship24.com](https://www.ship24.com)** and sign in to the [Ship24 dashboard](https://dashboard.ship24.com/).
2. Open the [plans page](https://www.ship24.com/pricing?product=s24-prod-track-api-shipment) and make sure the **Tracking API** tab at the top is selected.
   > ⚠️ This is the step people miss. The page opens on **"All-in-One Tracking Solution"**, and its free plan **does not include an API key**. Make sure the **Tracking API** tab is selected.
3. Under **FREE** (10 shipments per month), click **Get started**. No card needed.
4. In the Ship24 dashboard, go to [**Developers → API keys**](https://dashboard.ship24.com/integrations/api-keys) and click **Copy** next to *Default*. Keys start with `apik_`.
5. In Package Partner, open **Settings**, choose **Ship24**, paste the key and click **Save key**. It's tested right away and should say **"Key works."**
6. Under **Where packages come to**, type your **ZIP code** (or City, State) and click **Save**. That puts a house pin on the map and powers miles-to-go and Closest First.

**Need more than 10 a month?** Upgrade your plan on Ship24's site. Your same key keeps working with the bigger plan.

---

## Free unlimited tracking straight from UPS, USPS and FedEx (optional)

Ship24's free plan covers 10 packages a month. For **UPS, USPS and FedEx** you can skip that limit: each carrier gives out free developer keys, and Package Partner talks to them directly. Paste a tracking number and the app works out the carrier from its format:

| Carrier | Tracking numbers that look like |
|---|---|
| UPS | start with `1Z` |
| USPS | 20–22 digits starting `92`, `93`, `94` or `95`, or ending in `US` |
| FedEx | 12 or 15 digits, or 22 digits starting `96` |

If you've saved that carrier's keys, it goes straight to the carrier, free with no monthly limit. Anything else (DHL, overseas sellers, or a carrier you haven't added) uses Ship24 / 17TRACK / your custom service. If a carrier ever refuses a package, Package Partner quietly falls back to your tracking service.

Add keys in **Settings → Free direct carrier keys**. Each carrier has a fold-out with these same steps, clickable links, and a **Test** button.

<img src="docs/screenshots/carrier-keys.png" alt="Direct carrier keys in Settings" width="520">

### UPS (easiest to start with)
1. Sign in at [developer.ups.com](https://developer.ups.com/) with a free [UPS.com account](https://www.ups.com/lasso/signup).
2. Go to [**Apps → Add App**](https://developer.ups.com/apps), choose *"I want to integrate UPS technology into my business"*, and add the [**Tracking** API](https://developer.ups.com/tag/Tracking).
3. Copy the **Client ID** and **Client Secret** into Package Partner and click **Save UPS keys**.

UPS may ask you to link a UPS account number with a card on file. Tracking itself is free.

### USPS
1. Create a free [USPS Business account](https://cop.usps.com/).
2. Sign in at [developers.usps.com](https://developers.usps.com/), open **Apps** and click **Add App** (see USPS's [getting-started guide](https://developers.usps.com/getting-started)).
3. Open the app, copy the **Consumer Key** and **Consumer Secret** into Package Partner and click **Save USPS keys**.

USPS may return fewer details for packages you didn't mail yourself. When that happens, Package Partner falls back to your tracking service.

### FedEx
1. Create a free account at [developer.fedex.com](https://developer.fedex.com/).
2. Go to [**My Projects → Create API Project**](https://developer.fedex.com/api/en-us/home.html) and pick the [**Track API**](https://developer.fedex.com/api/en-us/catalog/track/docs.html).
3. Copy the **production** API Key and Secret Key into Package Partner and click **Save FedEx keys**.

FedEx's test keys only return sample data. Production keys need a free FedEx account number.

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
1. Sign up for the [17TRACK API](https://www.17track.net/en/api) and copy your **security key** from the [17TRACK API dashboard](https://api.17track.net/) (Settings → Security key).
2. In Settings, choose **17TRACK**, paste the key, **Save key**, then **Test key**.

### Any other service (Custom)
Package Partner can talk to almost any tracking API through a small JSON config, and an AI can write it for you:

1. In Settings, choose **Custom** and click **Copy AI prompt**, or copy it from [PROVIDER-PROMPT.md](PROVIDER-PROMPT.md).
2. Paste it into Claude (or any AI chat), along with the name of your tracking service and a link to its API docs.
3. Paste the AI's reply into the box and click **Use this config**.
4. Paste that service's API key, click **Save key**, then type a real tracking number and click **Test**.

For safety, a custom config must use `https://` and send every request to one website, so your key only ever goes to that service.

---

## Amazon & store emails (optional)

Amazon doesn't offer a tracking API for shoppers, and its own delivery vans (tracking IDs starting `TBA`) aren't on any carrier's system. So Package Partner reads the **shipping emails** instead, the same idea as [Mail and Packages](https://github.com/moralmunky/home-assistant-mail-and-packages).

- **Amazon orders** appear with their item name and arrival day, sitting on your home pin with an orange **AMAZON** badge and an *Ordered → Shipped → Out for delivery → Delivered* bar that moves as new emails arrive.
- **Any store's delivery email** (Nike, Target, Best Buy, Etsy, Shopify shops…): the UPS / USPS / FedEx tracking number inside is picked up and tracked live on the globe, labeled like **AMAZON → UPS**.
- Tracking numbers from email are only tracked automatically with your free [direct carrier keys](#free-unlimited-tracking-straight-from-ups-usps-and-fedex-optional), so email never uses up your Ship24 monthly limit. Without those keys the package still shows from the email, with a **Track live** button.

![Amazon package from email](docs/screenshots/amazon-email.png)

### Three ways to set it up (Settings → *Find packages in your email*)

| Option | What the app can see | Best for |
|---|---|---|
| **Shipping-only inbox** (recommended) | Only a separate Gmail that your real email forwards shipping emails to | Anyone who doesn't want an app near their real inbox |
| **My own inbox** | Shipping and delivery emails in your Gmail, iCloud, Yahoo or AOL, using an app password | People fine with that |
| **Paste only** | Nothing. You paste an email or Amazon's *Track package* page | Zero email access |

**Shipping-only inbox in 5 minutes:**
1. [Create a new Gmail](https://accounts.google.com/signup) just for packages, like `yourname.packages@gmail.com`.
2. In that new account, turn on [2-Step Verification](https://myaccount.google.com/signinoptions/twosv), then make an [app password](https://myaccount.google.com/apppasswords).
3. In your real email, auto-forward shipping emails to it: [Gmail](https://support.google.com/mail/answer/10957) · [Outlook](https://support.microsoft.com/office/turn-on-automatic-forwarding-in-outlook-7f2670a1-7fff-4475-8a3c-5822d63b0c8e) · [iCloud](https://support.apple.com/guide/icloud/set-up-rules-mm6b1a490a/icloud).
4. In Package Partner: **Settings → Find packages in your email → Shipping-only inbox**, paste the address and app password, click **Connect & check**.

App password help for your own inbox: [Gmail](https://myaccount.google.com/apppasswords) · [iCloud](https://support.apple.com/102654) · [Yahoo](https://help.yahoo.com/kb/SLN15241.html) · [AOL](https://help.aol.com/articles/Create-and-manage-app-password).

> **Outlook / Hotmail:** Microsoft [turned off password sign-in for email apps](https://support.microsoft.com/office/modern-authentication-methods-now-needed-to-continue-syncing-outlook-email-in-non-microsoft-email-apps-c5d65390-9676-4763-b41f-d7986499a90d) on Outlook.com, so use the shipping-only Gmail and have Outlook forward to it.

### Is it safe?
Fair question. An app password opens a whole mailbox, which is exactly why the shipping-only inbox exists. Either way, Package Partner:
- ✓ opens only shipping and delivery emails from the last 30 days, and opens the mailbox **read-only**
- ✓ reads on your PC. Emails are never uploaded anywhere
- ✓ stores the app password encrypted, and **Disconnect** deletes it
- ✓ is open source: the whole email reader is [`emailreader.js`](emailreader.js), about 200 lines
- ✕ never sends, deletes, moves or marks emails
- ✕ never asks for your real email password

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
- Tracking numbers go to the tracking service you choose, or straight to UPS / USPS / FedEx when you've added their keys. If you connect an email, it's read on your PC over an encrypted connection straight to your email provider; nothing from it is sent anywhere except tracking numbers to the carrier. Place names from scans (like *"Hong Kong"*) and your home ZIP are looked up on [OpenStreetMap Nominatim](https://nominatim.org/) to put them on the map. Nothing else leaves your PC.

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

Publishing a new Release on GitHub (for example tag `v1.2.1`) makes GitHub Actions build the Windows zip and attach it to that Release automatically (see `.github/workflows/release.yml`).

### Project layout
| Path | What it is |
|---|---|
| `main.js` | App core: windows, saving data, geocoding, themes |
| `emailreader.js` | Reads shipping emails (read-only) and pulls out Amazon orders and tracking numbers |
| `providers.js` | Ship24, 17TRACK, custom services, and direct UPS / USPS / FedEx tracking |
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
- Demanding an Indiana Jones map, getting one, and immediately shelving it as a "theme pack."
- Getting lost on Ship24's website for a solid ten minutes because he couldn't find a button. The button was labeled. It said **"Get started."**
- Reporting bugs with the precision of a fortune cookie: *"my api key did not work."* *"not working still."* *"the map on closest first is all messed up."* No screenshot. No error message. Just vibes.
- Saying **"looks great"** and then listing four things that did not, in fact, look great.
- Renaming the whole app at the end, after everything was finished, because "Waypoint" apparently wasn't giving.

The globe, the plane, the trucks, the progress bars, the radar he rejected, the map he called messed up, the themes, the providers, this README you're reading right now: written by an AI while Jack watched, offered opinions, and took credit.

If you find a bug, please open an issue. Jack will read it, nod thoughtfully, and paste it into a chat window.

## Thanks & inspiration

Package Partner's code is its own, but its ideas came from studying these open-source projects. Huge thanks to their authors. Go give them a star:

| Project | By | What we learned from it |
|---|---|---|
| [PackageMate](https://github.com/jat255/PackageMate) | [@jat255](https://github.com/jat255) | Self-hosted tracking straight from carrier APIs (USPS, UPS, FedEx), the idea behind our free direct carrier keys |
| [PackageTrackr](https://github.com/DriftSolutions/PackageTrackr) | [DriftSolutions](https://github.com/DriftSolutions) | Using 17TRACK as a tracking source, matching tracking-number formats to carriers, and reading Amazon order emails |
| [LibreTrack](https://github.com/proninyaroslav/libretrack) | [@proninyaroslav](https://github.com/proninyaroslav) | A private tracker that talks to carriers from your own device, no middleman |
| [packagetracker](https://github.com/alertedsnake/packagetracker) | [@alertedsnake](https://github.com/alertedsnake) | One interface for FedEx, UPS and USPS accounts |
| [shipment-tracker](https://github.com/sauladam/shipment-tracker) | [@sauladam](https://github.com/sauladam) | How carrier status wording maps to "in transit / delivered", and why reading carrier websites directly is fragile |
| [Mail and Packages](https://github.com/moralmunky/home-assistant-mail-and-packages) | [@moralmunky](https://github.com/moralmunky) and [@firstof9](https://github.com/firstof9) | Finding deliveries by reading shipping emails locally, including Amazon |

Also browsed: GitHub's [package-tracking](https://github.com/topics/package-tracking), [parcel-tracking](https://github.com/topics/parcel-tracking) and [courier-tracking](https://github.com/topics/courier-tracking) topics.

## Credits

- [Electron](https://www.electronjs.org/), [D3](https://d3js.org/) and [TopoJSON](https://github.com/topojson/topojson-client)
- Map shapes: [world-atlas](https://github.com/topojson/world-atlas) (from Natural Earth, public domain) and [us-atlas](https://github.com/topojson/us-atlas) (from the U.S. Census Bureau)
- Place lookups: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors via Nominatim
- Package Partner isn't affiliated with Ship24, 17TRACK, UPS, USPS, FedEx or any other carrier.

## License

[MIT](LICENSE) © icepackjack
