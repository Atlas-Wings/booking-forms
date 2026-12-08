# booking-forms

The public booking form for Atlas Wings, served at **book.atlaswings.ma**.
A client clicks a product on a brand's website, lands here, fills in one page,
and the request goes to the Atlas Wings back office (`api.atlaswings.ma`).

Built with [Astro](https://astro.build), one React island and [Tailwind CSS](https://tailwindcss.com).

> Status: booking form v2, one page (design `design/booking-form/v2`), connected to
> the back office's public API (contract: `design/bookings/public-api-contract.md`).
> Local dev can use mock data instead (`PUBLIC_USE_MOCK=true`).

## Run it

Needs Node.js 22 or newer.

```sh
npm install      # install dependencies
npm run dev      # start the dev server on http://localhost:4321
npm run build    # build the site into ./dist
npm run preview  # serve the built site locally
```

## Environment variables

Copy `.env.example` to `.env` and fill it in. Never commit `.env`.

| Name | What it is |
| --- | --- |
| `PUBLIC_BACKOFFICE_API_URL` | Empty (default): calls `/api` on the same site, which `vercel.json` rewrites to `https://api.atlaswings.ma`. Local dev against a back office: `http://localhost:<port>` (its CORS allows `http://localhost:4321`) |
| `PUBLIC_BRAND_ID` | Brand used when the link has no `aw_brand` (empty: the server answers `brand_required` and the page says it is not available) |
| `PUBLIC_USE_MOCK` | Local dev only. `true` uses the mock (`src/lib/mock-data.ts`) instead of the back office. A production build never uses it |

Both are `PUBLIC_` variables, so they end up in the browser. Do not put secrets here.

## How it works

One page at the root (`/`): the product header, then **When** (inline calendar with
open, closed and full days and the day price, the option when there are 2 or more,
and the option's start times), **Tickets** (one row per people type of the product), **Your details** (full name, phone,
email + confirm, messaging app, language) and **Payment** (shown, "Coming soon").
A summary with **Send booking request** sits on the right (desktop) or under the
form with a sticky bottom bar (phone). App: `src/components/booking/BookingApp.tsx`.

- **Arrival params** (`src/lib/arrival.ts`): the link is
  `book.atlaswings.ma/?aw_brand=<brand publicId>&aw_product=<product id>` (+ optional
  `utm_*`, `aw_ch`; `p` works for `aw_product`). The product, brand and channel are saved for
  30 days in localStorage, then removed from the address bar with
  `history.replaceState`. The channel is never shown; it is sent with the request.
- **Back-office calls** (`src/lib/api.ts`): `GET /api/public/form?brand=…&product=…`
  (brand, form settings, product with options, start times, people types and prices),
  `GET /api/public/availability?product=…&month=YYYY-MM&brand=…` (open, closed and full
  days with the day prices, one month at a time) and `POST /api/public/requests`
  (answer: the reference). Shapes: `src/lib/types.ts`.
- **Prices**: the form shows the prices it gets (the day price per person and an
  estimated total). It never sends a price: the server calculates it.
- **Mock or real API** (`src/lib/api.ts`): the real API by default. Local dev can use
  the mock (`src/lib/mock-data.ts`) with `PUBLIC_USE_MOCK=true`.
- **Server shapes** (`src/lib/api-shapes.ts`): the only place that knows the API's
  field names. It maps the brand, the product, the form settings, the days and the
  server's field errors (`reasons`).
- **Server errors**: brand inactive → "This booking page is not available";
  product unknown or turned off → "This product is not available"; 400 with field errors →
  red fields + "Please check N fields" (a day that became full: "This day is now full",
  and the days load again); 429 → "Too many requests" above Send; anything else →
  "Could not send" (or "We could not load the booking form" on load).
- **Anti-spam**: each request carries the hidden honeypot field `website` and
  `startedAt` (when the form was ready). The server answers spam with a fake 201.
- **Time zone**: the booking rules (notice, days ahead) run in Morocco time
  (Africa/Casablanca), like the server, whatever the visitor's time zone.
- **Form settings** come from the GET (`formSettings.dates`, `tickets`, `contact`,
  `help`): notice, months ahead (today + N months, Morocco time), max people per
  booking, languages, paste in "Confirm email", and the help WhatsApp number. The
  times come from the product option's start times, and the people limits from its
  people types and capacity. Defaults: `DEFAULT_SETTINGS` in `src/config/booking.ts`.
  The WhatsApp note under the phone and the messaging apps are fixed in the form.
- **WhatsApp buttons** ("Help on WhatsApp", "Message us") show only when Form settings
  has a help number.
- **Logo**: `brand.logoUrl` points to `/api/public/brands/{id}/logo`; a 404 shows the initials.
- **Validation** (`src/components/booking/model.ts`): each field is checked when you
  leave it, and all of them on Send. The phone is checked as a real number for its
  country (libphonenumber). A draft is kept in sessionStorage, so an error, a failed
  send or a reload loses nothing.
- **Not in the form yet**: extras and the pickup address (both optional in the API).
- **Flags** (phone country and language lists): SVGs from `country-flag-icons`,
  copied to `public/flags/` by `scripts/copy-flags.mjs` before `dev` and `build`
  (not in git). Each flag loads only when it is shown.
- **Text**: `src/config/copy.ts`. **Style**: `src/styles/booking.css` (light
  mode only, also on a device set to dark).

### Dev helpers (only with `npm run dev` and `PUBLIC_USE_MOCK=true`)

| Param | Shows |
| --- | --- |
| `mock=loading` / `error` / `failed` / `slow` | loader, cannot load, send fails, slow load |
| `mock=ratelimited` / `servererr` / `dayfull` | Send answers 429 / 400 with field errors / 400 "day full" |
| `mock=dayserr` | the open days do not load |
| `mock_wa=1` | a help WhatsApp number |
| `mock=filled` | the form filled with sample data |
| `mock_ui=err,sending,failed,success,time,cc` | field errors, sending, send failed, success, time list, country list |
| `mock_app=telegram` / `signal` / `other` | another messaging app |
| `aw_brand=brd_ATLAS&aw_product=prd_rak_airport` | a product with one option |
| `aw_product=prd_ourika` | a product with 2 options |
| `aw_brand=brand_old` (or any unknown id) | "This booking page is not available" |
| `aw_product=prd_old` (or unknown, or none) | "This product is not available" |
| no `aw_brand` | "This booking page is not available" (`brand_required`) |

## Deploy

Deployed on Vercel, at **book.atlaswings.ma**. Vercel detects Astro, runs
`npm run build` and serves `dist/`. Set the environment variables above in the
Vercel project settings.
