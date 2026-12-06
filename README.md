# booking-forms

The public booking form for Atlas Wings, served at **book.atlaswings.ma**.
A client clicks a product on a brand's website, lands here, fills in one page,
and the request goes to the Atlas Wings back office (`api.atlaswings.ma`).

Built with [Astro](https://astro.build), one React island and [Tailwind CSS](https://tailwindcss.com).

> Status: booking form v2, one page (design `design/booking-form/v2`). The
> back-office API is not built yet, so the form runs on mock data
> (`src/lib/mock-data.ts`, `USE_MOCK = true`).

## Run it

Needs Node.js 22 or newer.

```sh
npm install      # install dependencies
npm run dev      # start the dev server (add --port 3101 to pick a port)
npm run build    # build the site into ./dist
npm run preview  # serve the built site locally
```

## Environment variables

Copy `.env.example` to `.env` and fill it in. Never commit `.env`.

| Name | What it is |
| --- | --- |
| `PUBLIC_BACKOFFICE_API_URL` | Back office API base URL, e.g. `https://api.atlaswings.ma` |
| `PUBLIC_BRAND_ID` | Brand used when the link has no `aw_brand` (empty: the default brand, Atlas Wings) |

Both are `PUBLIC_` variables, so they end up in the browser. Do not put secrets here.

## How it works

One page at the root (`/`): the product header, then **When** (inline calendar +
time), **Tickets** (infant, child, adult), **Your details** (full name, phone,
email + confirm, messaging app, language) and **Payment** (shown, "Coming soon").
A summary with **Send booking request** sits on the right (desktop) or under the
form with a sticky bottom bar (phone). App: `src/components/booking/BookingApp.tsx`.

- **Arrival params** (`src/lib/arrival.ts`): a link like
  `book.atlaswings.ma/?aw_product=prd_RAK_AIRPORT&aw_brand=brd_M4TR81&utm_source=instagram`
  (`p` works too). The product, brand and channel (`utm_*`, `aw_ch`) are saved for
  30 days in localStorage, then removed from the address bar with
  `history.replaceState`. The channel is never shown; it is sent with the request.
- **Back-office calls** (`src/lib/api.ts`): `GET /api/public/form?product=…&brand=…`
  (product with its category and sub-category, brand, form settings) and
  `POST /api/public/requests` (answer: the reference). Shapes: `src/lib/types.ts`.
- **Mock data** (`src/lib/mock-data.ts`): the one file to swap. When the API exists,
  set `USE_MOCK = false` in `src/lib/api.ts`.
- **Validation** (`src/components/booking/model.ts`): each field is checked when you
  leave it, and all of them on Send. The phone is checked as a real number for its
  country (libphonenumber). A draft is kept in sessionStorage, so an error, a failed
  send or a reload loses nothing.
- **Open questions** (`src/config/booking.ts`), one value each: messaging apps,
  whether infants count toward the max, contact languages, paste in "Confirm email",
  payment "Coming soon".
- **Text**: `src/config/copy.ts`. **Style**: `src/styles/booking.css` (light and
  dark; dark follows the device).

### Dev helpers (only with `npm run dev`)

| Param | Shows |
| --- | --- |
| `mock=loading` / `error` / `failed` / `slow` | loader, cannot load, send fails, slow load |
| `mock=filled` | the form filled with sample data |
| `mock_ui=err,sending,failed,success,time,cc` | field errors, sending, send failed, success, time list, country list |
| `mock_app=telegram` / `signal` / `other` | another messaging app |
| `theme=light` / `dark` | force a theme |
| `aw_brand=brd_OLD` (or any unknown id) | "This booking page is not available" |
| `aw_product=prd_OLD` (or unknown, or none) | "This product is not available" |
| `aw_product=prd_RAK_AIRPORT` / `prd_MERZOUGA_3D` / `prd_OURIKA` | mock products |

## Deploy

Deployed on Vercel, at **book.atlaswings.ma**. Vercel detects Astro, runs
`npm run build` and serves `dist/`. Set the environment variables above in the
Vercel project settings.
