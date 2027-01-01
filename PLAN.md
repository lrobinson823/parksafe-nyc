# ParkSafe NYC

**Find a spot. Not a ticket.** An NYC parking app for iPhone and web.

Secondary tagline: Know the rules. Plan ahead. Park with confidence.

## Vision

Prevent tickets, rather than just locate spots. The app answers three questions for NYC drivers:

1. Where can I park?
2. Am I allowed to park here right now?
3. What restrictions will affect my car later?

Principles:

- Official NYC sources first. Show when the data was last updated.
- Clearly separate verified rules from estimates and missing data.
- Never guarantee that a spot is legal.
- Use it before driving or once parked, not while moving.

Look: street-sign yellow, black and white, clean type, map first, simple filters.

## Status

- [x] Project folder, local Postgres, Prisma
- [x] Sign importer: fetch, parse, convert coordinates, store
- [x] Map layer importer: 13 layers (transit, meters and rates, hydrants, EV chargers, bus lanes, closures...)
- [x] All parking signs: No Parking, No Standing, meters, loading and reserved spaces
- [x] Express API: "rules near this location"
- [x] Map screen on the web (Expo)
- [x] Work out which stretch of curb each sign covers (arrows)
- [x] Search for a place or address, and find parking within a walk of it
- [x] First "Can I park here?": tap a curb for its rules right now
- [ ] Map screen on iPhone
- [ ] "I parked here" plus local reminders
- [ ] Accounts, push alerts, paid tier, suspension calendar
- [ ] TestFlight, App Store, website

## Roadmap (proposed)

Each version is useful on its own. The Status list above is mostly version 1; its accounts, push alerts and paid tier belong to version 3.

| Version | Features |
|---|---|
| **1. Street cleaning** | Map of all five boroughs, street-cleaning rules near you, "I parked here", local reminders with adjustable timing, suspension calendar (holidays, snow) |
| **2. Can I park here?** | All parking signs (No Parking, No Standing, No Stopping, bus stops), meter hours and rates, hydrants, map filters, rule explanations with last-updated time |
| **3. Planner and dashboard** | Accounts, several vehicles, favorite streets, planned and recurring parking, restriction calendar, parking history, meter-expiry timer, push alerts, paid tier |
| **4. Scanner and temporary rules** | Photograph a sign for a plain-English explanation, conflicting-rule detection, closure, event and film alerts |
| **Later** | Personalized recommendations, historical restrictions, other cities |

The signature feature, "Can I park here?", must wait for version 2: street-cleaning data alone can't answer it.

## Folders

- `client/`: the app people see (Expo). Web now, iPhone later.
- `server/`: the API, the database and the data imports.

## Running it

```sh
cp server/.env.example server/.env   # first time only
npm install
npm run db:up
(cd server && npx prisma migrate dev)
npm run import:signs
npm run import:layers
npm run import:places
npm test
```

After that, one command starts everything:

```sh
npm run dev   # then open http://localhost:8081
```

The API runs on port 4000 and only answers on this computer. Other devices on the same Wi-Fi can open the page, but its parking data won't load there yet.

Postgres is on port **5433**, because halo-challenges uses 5432.

## Stack (proposed, not final)

- **App:** Expo (React Native), one codebase for iOS and web. Chosen over a wrapped web app (Capacitor) because push notifications, GPS and maps are central.
- **Backend:** Express + Prisma + Postgres. The app calls our API, never NYC's directly.
- **Builds:** EAS, then TestFlight, then the App Store.
- **Payments:** Apple in-app purchase on iOS, Stripe on web, RevenueCat handling both.

```
NYC signs dataset ──► nightly import (parse + convert) ──► Postgres
SweepNYC          ──► periodic import ─────────────────────┘
311 ASP status    ──► daily check ──► "no street cleaning today" banner/alerts
Expo app (iOS + web) ──► Express API ("rules near me") ──► Postgres
```

## Map design

Reference: a walking app that shows only NYC, with plain white land, pale blue water, and nothing outside the city. It uses Mapbox with a custom style.

From the reference screenshots (2026-12-19):

- The city shape includes its water, drawn flat in pale blue. Land is plain white, with no streets or labels when zoomed out.
- Outside the city is one flat, near-white color, with a thin outline and a soft glow around the edge.
- Round floating buttons sit at the bottom right. The map keeps its data credit behind an info button.

We borrow the map treatment, not the app's branding: its purple becomes our yellow and black.

How to get that look:

1. A minimal map style: land, water, streets and labels, with no shops or other clutter.
2. A mask: one polygon covering the world with an NYC-shaped hole, filled with the background color. The shape comes from NYC's Borough Boundaries with water included (wh2p-dxnf). Land alone is gthc-hcne. Merge the five boroughs and simplify the outline so it loads fast.
3. Camera limits: a minimum zoom and maximum bounds, so the user can't leave the city.
4. A "You're outside of NYC" message when GPS is outside the boundary.

**Chosen to start: MapLibre** with free OpenFreeMap tiles, because it needs no account or key. The reference app uses Mapbox. Their styles and code are similar, so switching later is a small job. The web version uses `maplibre-gl`. The iPhone version needs `@maplibre/maplibre-react-native` and an Expo **development build** instead of Expo Go.

OpenFreeMap is a free public service with no uptime guarantee. Before launch, choose a paid tile host or host the tiles ourselves.

On the map, "No posted restriction now" never means "you can park here".

## Data sources (NYC Open Data, Socrata API)

Pattern: `https://data.cityofnewyork.us/resource/<id>.json` with `$where`, `$select`, `$limit`. Free; an app token raises the rate limit.

### nfid-uabd: all parking signs

Every current parking sign, updated daily. Replaced the street-cleaning-only dataset (2x64-6f34) on 2026-12-19; it contains all of those signs. Checked against the full dataset on 2026-12-20:

- 441,803 signs. 81,942 aren't parking rules (bus route panels, pay-by-cell numbers) and are skipped. The other 359,861 are stored.
- 7,899 stored signs (2.2%) can't be parsed. They keep their text and the reason, and the app should say "check the sign". Mostly "Description Not Available", bus stop and scooter panels, temporary construction, and stadium events.
- Seasonal signs ("NO PARKING MAY 15 - SEPT 30 SATURDAY SUNDAY & HOLIDAYS") store a `season` and a `holidays` flag. A rule counts if any date of the stay is in season; on holidays in season (the street cleaning calendar in `cleaning-suspensions.ts`) a holidays rule lasts all day. Signs with two seasons ("JUNE-AUG ... SEPT-MAY") stay unparsed.
- Each distinct text is parsed once. The parser never guesses: any word it doesn't know makes the sign unparsed.
- Coordinates are NY State Plane feet (EPSG:2263), not lat/lng, and are per sign, not per block. About 8% of all signs have none: findable by street name, but not on the map.
- One side of a block can have different rules at different points, and several signs can apply to the same spot. Don't assume one rule per side.
- "School days" rules need the school calendar. Until we have it, treat every weekday as a school day.

### From signs to curb

The import also fills `curb_stretches`: the curb between neighboring sign poles, with the rules that cover it. See `server/src/lib/curb.ts`.

- **Arrows can be trusted.** A one-way arrow's listed direction is where the rule extends. Each stretch is described by the poles at both ends. They agree on 87% of the curb between poles; with every arrow reversed on purpose, agreement drops sharply.
- Where the ends disagree, the stretch gets the rules of both, is drawn fainter, and the app says to double-check.
- The curb between a corner and the first pole has only one pole, so it always counts as unconfirmed.
- **Positions come from the street map** (Centerline, inkn-q76z) plus each sign's distance along the block. Compared with 263,744 signs whose own positions are good, that is within 18 ft for half and 35 ft for 90%. About 7,000 block sides have every sign at one identical point, and 5,800 have no positions, so NYC's own coordinates aren't enough.
- **Lines follow the surveyed curb** (Planimetric Curbs, 5xvt-8cbk). From the middle of the street we look sideways every 8 feet for the curb, never past another road. The line follows bends and stops at corners and side streets. See `server/src/lib/curb-line.ts`. The survey was last updated in April 2024, so newer curb changes are missing. About 1% of the curb has no survey and is estimated from the street's width, so it's drawn faint.
- **Divided streets:** `on_street_suffix` names the roadway ("W S/R" = west service road). Without one, "east side" means the far east curb. Signs on a center mall or in a parking area are left out.
- **One curb, one line.** Where blocks overlap, the misplaced one is dropped, or they're merged into one line with the rules of both. See `server/src/lib/curb-overlaps.ts`.
- **When the corners can't be found:** misspelled names match a street spelled almost the same (never another number), and a cross street has to really meet the block's street. With one known corner we measure from there, if a sign's own position agrees. Otherwise we take the signs' own positions, and look for the curb from the middle of the street they name. Tested on 6,516 blocks whose place we know: measuring from one corner gave the same place for 99% of the blocks it could place; looking beside the signs was within 33 feet for 95%.
- No line is better than a wrong one. About 6% of block sides have signs but no line of their own. Some of those curbs are drawn under another block's name; about 2,400 sides are really blank, and 2,200 have no usable position to check. Mostly the corners and the signs' positions contradict each other, or there's no surveyed curb.
- **Most blank streets have no parking signs in NYC's data**, mainly in Queens and Staten Island. That doesn't mean parking is allowed there.

### Planning ahead

"When" in the app picks a day, an arrival time and a length of stay. The API takes them as `day` (0 = Sunday), `minute` (after midnight) and `durationMinutes`; without them it answers for right now. A curb is restricted if a restriction applies at any moment of the stay, or if the stay is longer than a meter or time limit allows. Rules repeat weekly, so holidays and snow days are missing until we have the suspension calendar.

**The app still must never say "you can park here".** The best answer is "No posted restriction right now": temporary signs, driveways, curb markings and crosswalks aren't in the data.

### Parking near a destination

Search for a place, pick how far to walk (3 to 15 minutes), and the app lists the closest curbs where the whole stay fits the rules, with the walk and when the next restriction starts. `/api/spots` does the work: see `server/src/lib/spots.ts`.

- **It counts space the signs allow, not empty spaces.** No city data shows parked cars. Times are compared by the share of nearby curb where the signs allow the stay, without 30 feet around each hydrant. Driveways aren't known.
- **Set time:** the chart compares arrival times from 2 hours earlier to 4 hours later.
- **Set day** or **All week** look for street sweeping, which empties whole blocks. `/api/sweeps` finds every time it ends nearby where the stay fits afterwards, and the app says when to arrive (15 to 60 minutes earlier). `/api/spots?afterCleaning=true` lists those curbs. Nothing that day: the app says so and offers the whole week.
- Holidays that cancel sweeping are in `server/src/lib/cleaning-suspensions.ts`, through 2027. **Add 2028 in fall 2027.** Only this feature uses them so far. Snow days are missing.
- Parking before sweeping ends can get a ticket, also for someone waiting in the car, so the app says not to.
- Only curbs where the signs at both ends agree are suggested.
- Walking time is 200 feet a minute in a straight line, which allows for detours around blocks.

### Week-long spots and easy swaps

Two buttons highlight curbs in the whole city. Both only use curbs where street cleaning is the only posted rule and the signs at both ends agree. `/api/finds/WEEK` and `/api/finds/SWAP` send the whole city at once, kept for an hour: after an import, restart the server to see changes sooner. See `server/src/lib/finds.ts`.

- **Park for a week:** cleaned once a week, so a car can stay from the end of one cleaning to the start of the next. No curb in our data is provably free of rules all week: without signs, we don't know. NYC's limit is 7 days in a row in one spot.
- **Easy swaps:** both sides are cleaned at most twice a week, and one right before the other: later the same day or the next day. Sides are matched by place, because NYC often lists the cross streets in another order on the other side.
- **Filters:** by the day of cleaning and, optionally, by when it starts: night (before 6 AM), 6–9 AM, 9–11 AM or 11 AM–12 PM. Most of NYC is cleaned from 8:30, 9:30 or 11:30 AM, and none starts after noon. Each find carries `when`, a day digit plus a time letter for every cleaning (`1d4m`), so the map and the count use one text search.

### Searching by name

`npm run import:places` fills `search_places` with about 286,000 places: restaurants, shops, museums, offices. `/api/search` looks there, in our subway stations and in NYC Planning's address search (GeoSearch, no key). Better matches and closer places come first, and misspelled words are corrected. A landmark from NYC Planning's list called exactly what was typed ("the" aside) comes first, so "washington square park" finds the park, not shops with that name. Each result says its neighborhood and borough, from NYC Planning's 262 Neighborhood Tabulation Areas (9nt8-h7nd), which the server downloads on the first search and keeps in memory.

- **Overture Maps** (monthly, free, permissive licenses; needs credit, which is in the map's info button). Left out: closed places, anything under 60% confidence (many are made-up names), and entries known only from a register of companies.
- **Restaurant inspections** (43nn-pn8j) add about 8,300 restaurants that Overture misses.
- Some entries are still wrong or out of date, like a place that moved. Intersections ("Flatbush & Atlantic") aren't found yet.

### c23c-uwsm: SweepNYC (optional)

Sweeper GPS visits by street segment, about 10M rows. Possible feature: "The sweeper already passed your block." Needs a join to the Street Centerline (CSCL) map. Newest record was 2026-10-31, so don't rely on it being live.

### Map layers (imported)

`npm run import:layers` fills `places` (points) and `street_segments` (lines). Each layer is replaced separately, so a broken source doesn't affect the others. Places outside the real city border are dropped. Imported on 2026-12-19:

| Kind | Dataset | Rows | Notes |
|---|---|---|---|
| SUBWAY_STATION | 39hk-dx4f (data.ny.gov) | 496 | Includes Staten Island Railway, not LIRR or Metro-North. Big hubs appear once per line |
| SUBWAY_ENTRANCE | i9wp-a4ja (data.ny.gov) | 2,072 | Exit-only doors left out |
| BUS_STOP | 2ucp-7wg5 (data.ny.gov) | 13,562 | MTA stops on the current schedule, with their routes |
| PARKING_METER | 693u-uax6 | 12,798 | Active meters and pay stations |
| METER_RATE | e7yp-wx55 | 11,185 | Price, hours and time limit per block side. Joins to meters by pay-by-cell zone |
| LINKNYC_KIOSK | s4kf-3yrf | 2,240 | Live kiosks. Wi-Fi and calls, not parking payment |
| HYDRANT | 5bgh-vtsn | 109,706 | No parking within 15 ft |
| CARSHARE_SPACE | wkij-g2bh | 257 | Curb spaces other cars can't use |
| EV_CHARGER | US Dept. of Energy | 855 | Public stations: plugs, price, hours. No live status |
| GAS_STATION | Overture Maps | 700 | No prices or hours. 542 of OpenStreetMap's 595 stations are in it |
| RESTROOM | i7jb-7jku | 998 | Operational public restrooms |
| BUS_LANE | ycrg-ses3 | 4,068 | Hours are NYC's text, not parsed. Some contain mistakes |
| STREET_CLOSURE | i6b5-j7bu | 1,662 | Construction permits with dates. A permit doesn't mean the street is closed the whole time |

With this many points, the app should show hydrants, bus stops and meters only when zoomed in, and let users turn layers on and off.

The EV charger source uses a shared demo key until `NLR_API_KEY` is set. Get a free key before launch.

### Google Places (decided: use it where it adds something)

Use it for **live EV plug availability**, looked up when a user taps a charger. It can't replace the NYC data: Google has no parking sign rules. Limits in Google's terms, read on 2026-12-19:

- Only place IDs may be stored long-term, and coordinates for 30 days. Availability must be fetched live, through our server so the key stays private.
- Places data must not be used with a non-Google map. So either the charger details open on a screen without a map, or the whole app uses Google Maps. The plan is the first option, so we keep the MapLibre map.
- EV data is in the most expensive tier (Enterprise + Atmosphere). Set a daily quota and a budget alert.
- If Google fails or the quota runs out, show the government data and "live status unavailable".

Needs a Google Cloud account with billing, and an API key.

### Other datasets for later versions

Found in the NYC Open Data catalog on 2026-12-19. Only the column names were checked, not the quality of the data.

| Dataset | ID | Use | Data updated |
|---|---|---|---|
| Permitted events | tvpp-9vvx | Temporary restrictions | 2026-12-19 |
| Film permits | tg4x-b46p | Not usable now: no upcoming permits, the latest ends 2026-10-04 | 2026-12-19 |

**Kiosks:** LinkNYC kiosks (s4kf-3yrf) offer Wi-Fi and calls, not parking payment. For "where do I pay?", show parking meters and ParkNYC zones instead.

**Gaps:** these feeds won't cover every temporary restriction, such as paper signs or emergency no-parking orders. Legal hydrant distance is measured along the curb, so GPS alone can't confirm it.

### Still needed

The ASP suspension calendar (holidays, snow). NYC 311 may have an API; not confirmed.

## Monetization

Free: map and rule lookup. Paid, about $3–5/month: smart alerts, saved cars, street-cleaning reminders. NYC tickets cost $65 or more.

Costs: Apple Developer account $99/year, hosting about $0–20/month to start. Apple takes 15% with the Small Business Program.

## Risks

- **Competitors:** SpotAngels and others. Stand out by being NYC-only, alerts-first, and easy to read.
- **Name:** check the App Store and search trademarks for "ParkSafe" before launch.
- **Liability:** show a disclaimer that the posted sign always takes priority.

## Running online (Railway)

One Railway service runs the server, which also sends the web app, so both have one address. The commands are set in each Railway service's settings (Railway retired config files): `npm run build` builds the web app into `client/dist`, and `npm start` applies database migrations and starts the server. Healthcheck path: `/api/health`.

- **Settings (variables):** `DATABASE_URL` (from Railway's Postgres), `SOCRATA_APP_TOKEN`, `NLR_API_KEY`. Railway sets `PORT` itself.
- **Data:** copy the local database once with `pg_dump` and `pg_restore` rather than running every import there.
- **Daily refresh:** a second service (nightly-refresh) from the same repository, region US East like the database. Settings: build command `echo skip`, start command `NODE_OPTIONS=--max-old-space-size=6144 npm run refresh`, restart policy Never, no healthcheck, cron schedule in UTC (`0 12 * * *` is 7 AM in New York in winter, after NYC updates its sign data at about 6 AM). It runs and then stops; a run takes about 15 minutes. It imports signs, then map layers, each in one transaction, so the app keeps the old data if an import fails. It needs the same three variables. `SOCRATA_APP_TOKEN` is the App Token, not the Secret Token. Places (`npm run import:places`) change slowly: run it by hand now and then.
