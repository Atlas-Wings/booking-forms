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

## Deploy

Deployed on Vercel, at **book.atlaswings.ma**. Vercel detects Astro, runs
`npm run build` and serves `dist/`. Set the environment variables above in the
Vercel project settings.
