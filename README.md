# booking-forms

Public booking forms for Atlas Wings, served at **book.atlaswings.ma**.
Customers fill in a form (for example a transport request) and the site sends
the request to the Atlas Wings back office (`api.atlaswings.ma`).

Built with [Astro](https://astro.build) and [Tailwind CSS](https://tailwindcss.com).

> Status: scaffold. The forms are static for now and do not send anything yet.

## Run it

Needs Node.js 22 or newer.

```sh
npm install      # install dependencies
npm run dev      # start the dev server at http://localhost:4321
npm run build    # build the site into ./dist
npm run preview  # serve the built site locally
```

## Environment variables

Copy `.env.example` to `.env` and fill it in. Never commit `.env`.

| Name | What it is |
| --- | --- |
| `PUBLIC_BACKOFFICE_API_URL` | Back office API base URL, e.g. `https://api.atlaswings.ma` |
| `PUBLIC_BRAND_ID` | ID of the brand these forms belong to (sent with each request) |

Both are `PUBLIC_` variables, so they end up in the browser. Do not put secrets here.

## Pages

- `/` lists the forms.
- `/transport` is the transport request form.

These two pages are a temporary example. See the plan below.

## Plan

- **One form at the root.** There will be a single booking form at
  `book.atlaswings.ma/`, not one path per form.
- **Everything comes in the link.** The form type, the brand ID (`aw_brand`) and
  the tracking values (`utm_*`) are passed as query params, for example
  `book.atlaswings.ma/?type=transport&aw_brand=...&utm_source=...`.
- **Saved on arrival.** The form reads these params when the visitor lands and
  saves them, so the channel is kept even if the visitor moves around.
- **Clean address bar.** After saving, the params are removed from the address
  bar with `history.replaceState`.
- The brand ID and the tracking values are sent with each request to the back
  office. Form settings will come from the back office (Module 2 Configuration).

## Deploy

Deployed on Vercel, at **book.atlaswings.ma**. Vercel detects Astro, runs
`npm run build` and serves `dist/`. Set the environment variables above in the
Vercel project settings.
