# Website Weather for Odoo 19

[![Odoo](https://img.shields.io/badge/Odoo-19.0-875A7B)](https://www.odoo.com)
[![License: LGPL-3](https://img.shields.io/badge/License-LGPL--3-blue.svg)](https://www.gnu.org/licenses/lgpl-3.0)

A responsive, full-screen **weather website module for Odoo 19 (Community)** powered by [WeatherAPI.com](https://www.weatherapi.com/). It shows current conditions, an hourly strip, a 7-day forecast and city search — all on a photo background that changes with the real weather and time of day.

[**[See Screenshots]**](#screenshots)

---

## Features

- **Current conditions** – condition, city, temperature (°C), humidity, air pressure, chance of rain, wind speed
- **Hourly forecast** – scrollable hour strip with "feels like" and rain/snow chance
- **7-day forecast** – switch between days with prev/next buttons
- **City search** – live suggestions + local search history (stored in the browser's `localStorage`)
- **Auto location** – uses the browser's geolocation, falls back to a configurable default city
- **Dynamic backgrounds** – photos (Pexels) and CSS gradient fallbacks change by weather type (sunny, cloudy, overcast, rainy, thunder, snowy, foggy, hazy, dusty) and time of day (early morning, morning, noon, afternoon, evening, night)
- **Weather effects** – canvas effects for rain, snow and thunder (light / medium / heavy)
- **Standalone Weather website** – module auto-creates a separate `Weather` website record, so `/` on that domain *is* the weather app, without touching your other website(s)
- **Server-side API key** – the WeatherAPI key never reaches the browser; requests are proxied through Odoo
- **Response caching** – 10-minute in-memory cache per location to protect your API quota
- **Mobile-first, responsive** layout with reduced-motion support

---

## Requirements

| Item | Version |
|------|---------|
| Odoo | 19.0 (Community or Enterprise) |
| Odoo dependency | `website` |
| Python package | `requests` |
| External | Free API key from [weatherapi.com](https://www.weatherapi.com/) |

---

## Installation

1. Clone the repo **into your addons path, using the folder name `weather_website`** (important — the module's technical name must match):

> Repository: `weather_website_odoo` · Odoo module (folder) name: `weather_website`

   ```bash
   git clone https://github.com/<your-username>/weather_website_odoo.git weather_website
   ```

   Or, if you already cloned it with the repo name:

   ```bash
   mv weather_website_odoo weather_website
   ```

2. Make sure the parent folder is in your `addons_path` in `odoo.conf`:

   ```ini
   addons_path = /opt/odoo/odoo/addons,/opt/odoo/custom_addons
   ```

3. Install the Python dependency (if missing):

   ```bash
   pip install requests
   ```

4. Restart Odoo, then go to **Apps → Update Apps List**, search for **Website Weather** and click **Install**.

   Or from the command line:

   ```bash
   ./odoo-bin -c odoo.conf -d <your_db> -i weather_website
   ```

---

## Configuration

1. Create a free account at [weatherapi.com](https://www.weatherapi.com/) and copy your API key.
2. In Odoo go to **Settings → Weather** (admin only).
3. Paste your **API Key** and optionally set a **Default Location** (default: `Dhaka`) — used when the visitor blocks location access.
4. Save.

### Opening the weather page

On install, the module creates a website named **Weather**:

| Environment | Domain assigned automatically |
|-------------|-------------------------------|
| `http://localhost:8069` | `http://127.0.0.1:8069` |
| `http://127.0.0.1:8069` | `http://localhost:8069` |
| `https://example.com` | `https://weather.example.com` |

- Visit that domain → `/` shows the weather app.
- `/weather` also works on the Weather website (returns 404 on other websites).
- You can change the domain anytime in **Website → Configuration → Websites**.

> For `weather.<your-domain>` you need a DNS record pointing to your server (and a reverse-proxy / SSL entry if you use one).

---

## Module Structure

```
weather_website/
├── __init__.py
├── __manifest__.py
├── controllers/
│   ├── __init__.py
│   └── main.py                  # /weather, /weather/data, /weather/search + website index override
├── models/
│   ├── __init__.py
│   ├── res_config_settings.py   # API key + default location settings
│   ├── website.py               # is_weather_site flag + auto-creates the Weather website
│   └── ir_http.py               # serves "/" on the Weather website
├── data/
│   └── weather_site.xml         # creates the Weather website on install/upgrade
├── views/
│   ├── res_config_settings_views.xml
│   └── weather_templates.xml    # QWeb page template
└── static/src/
    ├── css/weather.css
    └── js/weather.js
```

---

## Endpoints

| Route | Method | Auth | Description |
|-------|--------|------|-------------|
| `/weather` | GET | public | Weather page (Weather website only) |
| `/weather/data?q=<location>` | GET | public | 7-day forecast JSON (cached 10 min) |
| `/weather/search?q=<text>` | GET | public | City autocomplete suggestions |

`q` can be a city name or `lat,lon` coordinates.

---

## Customization

- **Background photos** – edit the `PHOTOS` and `TIME_PHOTOS` lists in `static/src/js/weather.js`. Use a Pexels photo ID (number) or any full image URL (string). If one fails to load, the next one is tried automatically.
- **Colors / layout** – all styling lives in `static/src/css/weather.css` (gradient fallbacks per theme and period are at the top).
- **Cache time** – change `CACHE_TTL` (seconds) in `controllers/main.py`.
- **Forecast days** – change `'days': 7` in `weather_data()` (free WeatherAPI plans may limit this).

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "Weather API key is not configured" | Add the key in **Settings → Weather** |
| "Could not reach the weather service" | Check server internet access / firewall |
| `/` doesn't show weather | Make sure you're opening the **Weather website's domain**, and that the domain matches the one in Website → Websites |
| Page shows Odoo header/footer | Update the module (`-u weather_website`) and clear browser cache / assets |
| Background photo not loading | Browser/network may block `images.pexels.com`; the gradient fallback is shown instead |

After code changes:

```bash
./odoo-bin -c odoo.conf -d <your_db> -u weather_website
```

---

## Screenshots

<img src="module screenshots/1.png" width="700"/>

<img src="module screenshots/2.png" width="700"/>

<img src="module screenshots/3.png" width="700"/>

---

## Credits

- Weather data: [WeatherAPI.com](https://www.weatherapi.com/)
- Background photos: [Pexels](https://www.pexels.com/)
- Font: [Poppins](https://fonts.google.com/specimen/Poppins)

---

## License

Licensed under the **LGPL-3.0** — see the [LICENSE](LICENSE) file.
