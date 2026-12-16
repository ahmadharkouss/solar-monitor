# solar-monitor

Read-only monitoring for a home off-grid hybrid solar system. It reads from the same Eybond cloud as the
SmartESS / DessMonitor app and runs **alongside** SmartESS without changing anything.

The dashboard answers first:

- **How long will the battery last?** At the current house load, the last hour's average, your usual load,
  and a projection for "your usual day": what the house usually uses and the sun it usually gets at each hour.
- **When is the grid on or off?** The current state and since when, plus a 24-hour timeline per day
  with every grid cut, how long it lasted, the battery change and the energy the house used.

The dashboard has seven tabs (bookmarkable as `#/battery`, `#/grid`, …):

| Tab | What it shows |
|---|---|
| **Overview** | Animated house scene: power flows from solar, battery and grid, with moving dots that speed up with power. Battery runtime, live tiles, today's grid bar and battery curve with projection, and grid events |
| **Load** | Gauge against the inverter's 5.6 kW limit (green / amber / red zones), AC current and voltage, battery-side current, load history for the last hour / today / 7 days (peak, average, energy, readings above 80% of the limit) |
| **Battery** | Battery graphic (wave while charging, drift while discharging, cut-off line), stored and usable kWh, pack voltage / current / power, the four runtime estimates side by side, battery level today with the projection |
| **Solar** | Production now / today / peak / last output, today's solar curve with the "grid on and battery full, so panels held back" periods shaded, the last 7 days, panel and inverter limits |
| **Grid** | Grid status (grid, motor or neither, with the AC input's voltage and frequency), today's grid / motor / solar-and-battery time and bar, an outage log you can page back day by day, hours with grid over 7 days, with a switch to hours without grid (on the motor vs on solar / battery) |
| **Energy** | A flow diagram for today / 7 / 14 days: solar, grid and motor on the left, the battery in the middle, and on the right the house (everything that ran through the inverter: during cuts and while the grid is on), and what stayed in the battery. Losses branch off where they happen as short grey "lost" stubs (solar: inverter running + conversion; battery: charging, and DC → house AC), so they cross no other flow. Wasted solar (an estimate, never made) is a dashed stub off the solar bar. "Kept in battery" / "Stored charge" come from the change in battery % (first to last reading of each day, × capacity); charging losses = charged in − taken out − that change. Below it, Solar / Battery / House tabs with 14 days of daily bars |
| **Energy: when the house uses the most** | Below the details: house energy per period of the day (morning 06–12, afternoon 12–17, evening 17–22, night 22–06) over 7 / 14 days, with each period's share and average draw (`house_by_period` in day summaries; not while the motor runs) |
| **Config** | The system values from `config.yaml`, plus the inverter's own settings as it reports them to the cloud: which source powers the house and which charges the battery, in order (Grid/Motor = grid or generator; read-only) |

Animations respect the system's "reduce motion" setting, and the dashboard follows the system's light or dark mode.

![Overview tab: house scene with power flows, battery runtime, tiles, today's grid bar and events](docs/dashboard.png)

---

## System

| Part | Model | Notes |
|---|---|---|
| Inverter | Voltronic Axpert MKS II 5.6KW-A (IPI / Invert Power) | 5600 VA/W, 48 V, MPPT 120–430 V, built-in WiFi datalogger |
| Battery | Felicity Solar LPBF48200-M, LiFePO4 | 9.5 kWh, 51.2 V, 200 Ah. The count is set in config (a 2nd battery is one line) |
| PV | 11 panels, one string on PV1 | ~4.2–4.5 kWp (estimate) |
| Monitoring | SmartESS app → DessMonitor cloud | datalogger PN `W0024119787797` |

**Wiring matters for the data.** When the grid is **on**, the house runs on a separate grid line through a changeover
switch, so the inverter's "load" (~0 W) is **not** house consumption. The inverter only charges the battery from the
grid and from solar. When the grid is **off**, the house runs on the inverter and "load" is real house consumption. The app
detects the mode from grid voltage and only uses load figures from off-grid time.

---

## Quick start

Requirements: Python ≥ 3.11, Node ≥ 20, `make`.

```bash
make setup                 # venv + Python deps, npm deps, builds the dashboard, creates backend/.env
$EDITOR backend/.env       # DESS_USERNAME / DESS_PASSWORD = your SmartESS login
make serve                 # http://127.0.0.1:8000
```

On first start, the poller loads the cloud's history for recent days (up to `poller.backfill_days`),
then polls every 5 minutes. Run `make help` for all commands:

| Command | What it does |
|---|---|
| `make setup` | Create `backend/.venv`, install backend (editable, with dev extras) and frontend deps, build the dashboard |
| `make serve` | API + dashboard + embedded poller on `127.0.0.1:8000` |
| `make poll` | One poll (with history backfill), then exit |
| `make sample` | Save redacted raw cloud responses to `backend/samples/` (to check units after a cloud change) |
| `make dev-frontend` | Vite dev server with hot reload on `127.0.0.1:5173`, proxying `/api` to `make serve` |
| `make build` | Build the dashboard into `frontend/dist` (served by the backend at `/`) |
| `make test` | Backend tests (pytest) + frontend type-check and build |
| `make lint` | Frontend lint (oxlint) |

The backend CLI can also be used directly: `backend/.venv/bin/solar-monitor {serve|poll [--once]|sample [--all]} [--config PATH]`.

---

## Project structure

```
solar-monitor/
├── Makefile                      common tasks (setup, serve, test, ...)
├── backend/                      Python package (src layout), FastAPI + SQLite
│   ├── pyproject.toml            dependencies, `solar-monitor` CLI entry point, pytest config
│   ├── config.yaml               system constants + runtime settings (no secrets)
│   ├── .env.example              credentials template → copy to .env (git-ignored)
│   ├── src/solar_monitor/
│   │   ├── config.py             typed Settings loaded from config.yaml
│   │   ├── domain/               pure logic, no I/O
│   │   │   ├── models.py         Reading, Interval, RuntimeEstimate, Projection
│   │   │   ├── battery.py        BatteryModel (runtime, projection), LoadProfile
│   │   │   └── grid.py           detect_mode, GridAnalyzer (on/off intervals)
│   │   ├── sources/              data in (port + adapters)
│   │   │   ├── base.py           DataSource protocol, SourceError / RateLimited
│   │   │   └── dess/             SmartESS / DessMonitor cloud adapter
│   │   │       ├── client.py     signed HTTP client, token cache, read-only allowlist
│   │   │       ├── normalize.py  cloud fields → Reading
│   │   │       └── source.py     DessCloudSource (latest + day history)
│   │   ├── storage/              data at rest (port + adapter)
│   │   │   ├── base.py           Storage protocol
│   │   │   └── sqlite.py         SQLiteStorage
│   │   ├── services/             use cases
│   │   │   ├── poller.py         fetch → store loop with backoff and backfill
│   │   │   └── dashboard.py      live status, history, day / multi-day summaries, system config
│   │   ├── api/                  HTTP layer
│   │   │   ├── app.py            create_app() factory, wires everything, serves frontend/dist
│   │   │   └── routes.py         /api/* endpoints
│   │   ├── tools/fetch_sample.py redacted raw-response dump
│   │   └── __main__.py           CLI: serve | poll | sample
│   ├── tests/                    pytest, one file per layer, fixtures from real responses
│   └── samples/                  redacted raw cloud responses (reference for field mapping)
└── frontend/                     React 19 + TypeScript + Vite + Recharts
    └── src/
        ├── api/                  types.ts (API response shapes), client.ts (fetch calls)
        ├── hooks/                useLiveData (live + 24 h history, 1 min refresh), useDaySummary, useDays,
        │                         useConfig, useHashRoute (tab from the URL hash), useFetch
        ├── pages/                one file per tab: Overview, Load, Battery, Solar, Grid, Energy, Config
        ├── visuals/              animated SVGs: HouseScene (+ house-static.svg drawing), LoadGauge, BatteryGraphic
        ├── components/           RuntimeHero, GridDayBar, PageHead, Icons, ui (Panel, KV, Stat, Segmented, …)
        ├── charts/               BatteryChart, LoadChart, SolarChart, DayBars + shared chart utils
        ├── lib/                  format.ts (time / power formatting, plant timezone), derive.ts (flows, events, load stats)
        ├── styles/index.css      design tokens (light + dark), layout, animations
        └── App.tsx               header, tabs, data loading
```

### Architecture

The backend follows a ports-and-adapters (hexagonal) layout. Dependencies point inward only:

```
api  →  services  →  domain
           │
           ├──→ sources.base.DataSource  ←── sources/dess   (cloud adapter)
           └──→ storage.base.Storage     ←── storage/sqlite (SQLite adapter)
```

- **domain** is plain Python with no I/O, HTTP or framework imports. It is fully unit-tested.
- **sources** and **storage** are interfaces (`Protocol`s) with swappable adapters, chosen by config in
  `sources.make_source()` and `storage.make_storage()`.
- **services** hold the use cases and only depend on the interfaces.
- **api** is thin: it parses input, calls a service, and returns JSON. `create_app()` is the composition root.
  Tests inject a temporary database and no poller.
- **config.py** turns `config.yaml` into frozen dataclasses. Nothing else reads YAML or env vars directly.
  Credentials are only read when building the cloud client.

Planned extensions plug in without touching the API or frontend:

- **Local source:** a Raspberry Pi + `mpp-solar` on the inverter's USB/RS232 port (Voltronic PI30). Add
  `sources/pi30/` implementing `DataSource` and set `source: pi30_local`.
- **InfluxDB:** add `storage/influx.py` implementing `Storage`.
- **Real house consumption while on grid:** an ESP32 + PZEM / CT clamp would be another `DataSource`.

---

## Configuration

`backend/config.yaml` holds everything except credentials. Relative paths are resolved against the file's folder.

| Key | Default | Meaning |
|---|---|---|
| `source` | `dess_cloud` | data source adapter |
| `system.battery.count` / `capacity_kwh_each` | 1 / 9.5 | total capacity = count × each |
| `system.battery.cutoff_soc` | 10 | SOC (%) at which the inverter stops discharging (its low-battery cut-off). Runtime counts only the energy above it |
| `system.pv.typical_v` | 350 | usual array voltage in sun; the Solar tab shows panel voltage as "now / typical" (0 when the panels make no power) |
| `system.battery.cutoff_soc_confirmed` | false | set to `true` once `cutoff_soc` is checked in SmartESS. The dashboard shows "assumed" until then |
| `system.battery.warn_soc` | 20 | the inverter's low-battery alarm (it beeps here). Drawn as a dashed amber line on the battery charts; leave empty to hide |
| `system.inverter.efficiency` | 0.92 | DC → AC efficiency for runtime |
| `system.mode_detection.grid_on_min_v` | 170 | AC input voltage above this = grid or motor on |
| `system.mode_detection.motor_min_hz` | 50.8 | AC input at or above this frequency is the generator (motor); the grid runs at about 49.3 Hz |
| `timezone` | `Asia/Beirut` | the inverter clock's zone; used for days and hours |
| `cloud.base_url`, `ppr_login_url`, `company_key` | DessMonitor defaults | cloud endpoints (public app key) |
| `cloud.device_pn` / `device_sn` | datalogger PN | which device to read if the account has several |
| `cloud.token_cache` | `.cache/dess_token.json` | cached login token (mode 600, git-ignored) |
| `poller.interval_s` | 300 | poll period (minimum 60 s; the cloud updates about every 5 min) |
| `poller.max_backoff_s` | 3600 | longest wait after repeated failures |
| `poller.network_max_backoff_s` | 600 | longest wait when the cloud can't be reached (each request is also retried twice, 15 s and 30 s later) |
| `poller.backfill_days` | 7 | days of cloud history to load when data is missing |
| `poller.embedded` | true | `serve` also runs the poller in a background thread |
| `analytics.max_gap_s` | 1200 | samples further apart than this make a "no data" gap |
| `analytics.typical_load_days` | 7 | window for "usual load" and the hourly profile |
| `analytics.min_load_w` | 30 | below this the load counts as idle (no runtime shown) |
| `analytics.projection_max_h` | 72 | projection horizon |
| `api.host` / `port` | 127.0.0.1 / 8000 | listen address (local only) |
| `api.static_dir` | `../frontend/dist` | built dashboard served at `/` |
| `storage.sqlite_path` | `data/solar.db` | database file |

`backend/.env` (from `.env.example`): `DESS_USERNAME`, `DESS_PASSWORD`. Set `SOLAR_MONITOR_CONFIG` to use a different config file.

---

## API

All endpoints are `GET`, return JSON, and use UTC epoch seconds for times.

| Endpoint | Returns |
|---|---|
| `/api/live` | latest reading; battery `soc`, `stored_kwh`, `usable_kwh` (above the cut-off), `cutoff_soc`, `cutoff_soc_confirmed`, `warn_soc`; load now / last hour / usual; runtime `at_current_load`, `at_recent_load`, `at_typical_load`, `projection` (with SOC points); grid `mode` and `since`; data `age_s` and `stale` |
| `/api/history?from=&to=` | readings in range. `from`/`to` are ISO 8601 (naive = plant time) or epoch seconds. Default is the last 24 h, max 92 days |
| `/api/summary/day?date=YYYY-MM-DD` | PV kWh, SOC min/max, grid on / off / unknown seconds, number of cuts, longest cut, energy used on battery, avg/peak off-grid load, `intervals[]` (state, start, end, SOC change, avg load, kWh), and runtime for today |
| `/api/summary/days?days=7&end=YYYY-MM-DD` | the same per-day totals for several days (oldest first, without `intervals`), up to 92 days |
| `/api/config` | system values from `config.yaml`: battery, inverter, panels, timezone, poll interval |
| `/api/status` | poller health: last success, consecutive failures, last error, newest stored reading |

Interactive docs: http://127.0.0.1:8000/docs

### Reading fields

`ts`, `source`, `fetched_at`, `pv_w`, `pv_v`, `pv_a`, `pv_day_kwh`, `pv_total_kwh`, `load_w`, `load_va`, `load_pct`,
`ac_out_v`, `ac_out_hz`, `batt_soc`, `batt_v`, `batt_a`, `batt_w`, `grid_v`, `grid_hz`, `inverter_mode`, `mode`.

---

## How values are derived

| Value | Source / formula |
|---|---|
| Data source | `queryDeviceLastData` (live) and `queryDeviceDataOneDayPaging` (history). Both use the same field titles |
| `pv_w` | PV1 + PV2 charging power (PV2 is unused and reads `-`) |
| `pv_day_kwh` | the inverter's "Today generation" (Wh ÷ 1000) |
| `batt_a` | charging current − discharging current: **+ charging, − discharging** (whole amps only) |
| `batt_w` | `batt_v × batt_a` |
| `mode` | `grid` if the AC input voltage ≥ 170 V (grid or motor), else `off_grid`. Falls back to the inverter's own mode ("Line Mode" / "Battery Mode") |
| `supply` (API only) | what feeds the AC input: `motor` if its frequency ≥ `motor_min_hz` (the generator runs at about 51.5–52.8 Hz), `grid` otherwise, `off` with no input |
| `ts` | the inverter's `Timestamp`, read as local time in `timezone`. The cloud's `gts` field is off by the UTC+8 offset and is not used |
| Runtime | `(SOC − cut-off) × capacity ÷ (load ÷ 0.92)`. Example with a 10% cut-off: 600 W from full ≈ 13 h |
| Projection | 5-minute steps from now until the battery reaches the cut-off, using the average off-grid load and average solar for each hour of the day over the last 7 days. Each hour's load is blended with the overall average, weighted as if the overall average were 24 extra readings (two days' worth), so an hour seen only once leans on the overall average. Hours with no data use the average load and zero solar. The battery cannot charge past full. The page also shows the lowest point before the sun starts charging again (a long estimate depends on that) and how many days of outage data it rests on |
| Grid intervals | each sample covers the time until the next one. A gap over 20 min is "no data" |
| Day PV | the highest daily generation counter seen that day |
| Day energy (`energy` in day summaries) | each sample's power × the time until the next one (same gap rule as the grid intervals). **Solar kWh** (`energy.solar_kwh`): panel output over the readings, so it covers the same time as the splits (the inverter's own daily counter, `pv_kwh`, also counts time before the first reading). **House kWh**: load while off-grid only. **From solar**: solar power not going into the battery, capped at the load (solar feeds the house first); **from battery**: the rest. **Charged**: battery input; on grid, whatever the panels can't explain counts as **from grid**. All are estimates from 5-minute snapshots |
| Energy split by supply | grid off: solar not going into the battery feeds the house, the battery covers the rest (`house_kwh`, `house_from_solar_kwh`, `house_from_battery_kwh`). Grid or motor on: solar feeds the house first, then the battery; the AC input covers the rest (`house_ac_kwh`, `house_ac_from_solar_kwh`, `house_from_grid_kwh`, `house_from_motor_kwh`, `charged_from_grid_kwh`, `charged_from_motor_kwh`) |
| "Panels held back" | battery at 98% or more and not charging (≤ 100 W): nothing takes the surplus, so the inverter limits the panels |
| Wasted solar (estimate) | while held back: what the panels usually make at that half-hour of the day (median over 7 days of samples when not held back) minus what they made. Daytime only |

Missing values (`-`, `--`, `N/A`) are stored as null. A reading already stored (same timestamp) is not written twice.

---

## Safety and privacy

- **Read-only.** `client.py` only sends actions on a fixed allowlist (`webQueryDeviceEs`, `queryDeviceLastData`,
  `queryDeviceDataOneDayPaging`, …). Control actions such as `ctrlDevice` are refused before a request is built,
  and a test checks this.
- **Polite polling.** Polls happen every 5 min at most. After errors the poller backs off exponentially (longer when
  rate-limited). History is backfilled at most hourly while data is missing.
- **No local network traffic.** The app never contacts the inverter's WiFi module. It only talks to the cloud, as SmartESS does.
- **Secrets.** Credentials only come from `backend/.env`. Only the SHA-1 of the password is kept in memory, never the
  password itself. The token cache is mode 600. Tokens, signatures and signed URLs are never logged or put in errors.
  Saved samples are redacted. `.env`, `.cache/` and the database are git-ignored.
- **Local only.** The API binds to `127.0.0.1`. For remote access, use Tailscale or a Cloudflare Tunnel later.

## Cloud protocol notes

Based on the community clients [andreas-glaser/ha-dessmonitor](https://github.com/andreas-glaser/ha-dessmonitor) and
[Antoxa1081/home-assistant-dess-monitor](https://github.com/Antoxa1081/home-assistant-dess-monitor).

- **Login:** since Dec 2026 the DESS web app logs in through the PPR / ValueClouds service
  (`POST …/ppr/web/dis/account/pub/authSource`, `sign = sha1(salt + sha1(pwd) + "authSource")`).
  The client tries this first and falls back to the legacy `GET ?action=authSource`.
- **Requests:** `sign = sha1(salt + secret + token + "&action=…&k=v…")`, with values URL-encoded before signing
  (`@` stays literal).
- **Errors:** `err=10` means the token expired, and `err=4` with an older token means a migrated account; both trigger
  one re-login. `err=3/9` means rate-limited. `err=12` means no records. `err=16` means a wrong password.
- **Token lifetime:** about 7 days for legacy logins, and 1 day assumed for PPR. The client renews an hour early.
- **Quirks:** some IDs in `querySPDeviceLastData` are mislabelled (PV1 voltage is `bt_voltage_1`, and "Machine Type"
  says "Grid Tie"). The energy-flow view's `battery_active_power` is always 0. Power is in kW in the device list
  and energy-flow views, but in W in the flat view. Cloud history for this datalogger starts on 2026-12-13.

## Known limitations

- Battery current has whole-amp resolution (±50 W on battery power). Runtime uses the load figure instead.
- Cloud data lags the inverter by about 4–5 minutes. The dashboard shows the data's age and flags it when stale.
- Wiring: with the grid on, an automatic switch keeps the house on the inverter, so its use is measured (solar first, the grid covers the rest). With the motor on, the house moves to the motor's own line and isn't measured; the inverter then only charges the battery. An ESP32 + CT clamp on the motor line would add it.
- "Usual load" and the hourly projection improve as more off-grid history builds up.
- The inverter's low-battery cut-off is not available from the cloud (only by querying the inverter live, which this
  app never does), so it must be copied from SmartESS into `config.yaml`.
