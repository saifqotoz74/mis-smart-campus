# MIS Smart Campus: React admin (`/next/`)

Vite + React 18 app that serves the admin panel at `/next/` on the same domain as
the API. It uses the same `/api/v1` routes and the same login session as the
classic app at `/` (session key `mis-session`), so signing in on one signs you in
on the other.

## Requirements

Node 22 (built and tested on 22.23) and npm.

## Build

```
npm ci
npm run build
```

Output goes to `../public/next` with fixed file names: `index.html`, `a/app.js`,
`a/index.css`. The repo serves `public/` as static files, so a commit is what
ships a build.

## The build is verified against the deployed bundle

With the pinned dependencies, a clean build produces exactly these files:

| file | md5 |
| --- | --- |
| `a/app.js` | `ba359227e92080520aae08996ffb78aa` |
| `a/index.css` | `a3a8a3edfabe40bc4c1ddfddf091a76e` |

Those are the two files currently served at
`https://mis-smart-campus.vercel.app/next/`. If your hashes differ, something in
`src/` changed (expected once you start editing) or the font setup below was
altered.

## Fonts

The design uses Inter Variable (Latin body), Fraunces (display) and IBM Plex Sans
Arabic (Arabic body, 400/600/700). All five faces are in `src/fonts` as woff2 and
`src/styles.css` points at them. `vite.config.js` sets `assetsInlineLimit` to
1000000 so Vite inlines them into `index.css` as data URIs, which is how the
deployed CSS ships: one stylesheet, no font requests.

If you swap a font, keep the woff2 format and the inline limit. Dropping the
limit emits the fonts as separate files and changes the CSS output.

One fidelity detail: the `format()` hints on the Fraunces and Plex faces still
say `truetype` in `src/styles.css` even though the files are woff2, and the
deployed CSS carries the same hints. Correcting them to `woff2` is harmless but
it will change the `index.css` hash above.

## The branch script in the deployed `index.html`

The deployed `/next/index.html` carries an extra inline script that is **not** in
this source tree: the mobile branch bar for global roles, plus the branch field
in the Add user form. Vite generates `index.html` from the `index.html` in this
folder, so a build here produces an `index.html` without that script.

Before rebuilding and deploying, port it into `src/` (app shell, and the Add user
form in `src/pages/AdminPanel.jsx`). The deployed page source shows what it does:
it reads `mis-session` and `mis-branch` from sessionStorage, fetches
`/api/v1/branches`, seeds a branch select, and wires that select into the Add user
dialog. Without it, global users lose the branch bar and new users are created
without a branch.

## Tests

```
npm test
```

That runs vitest (`test/nav.test.js`). API tests live in the repo root:
`node --test test/*.test.js`.

## API

`/api/v1`, the same routes and permissions as the classic app. The dev server
proxies `/api` to `http://localhost:3911`.

## Structure

- `src/App.jsx`: shell, login, routing
- `src/ui.jsx`: shared components (Card, Form, Field, Screen states)
- `src/lib/`: `api.js` (fetch + token refresh), `nav.js` (menu and roles),
  `i18n.js` + `ar.json` (English/Arabic dictionary), `icons.jsx`
- `src/pages/`: one file per screen
- `src/styles.css`: the whole design system (tokens, layout, components, RTL)

## Keeping the menu in step with the API

`src/lib/nav.js` lists the menu entries and the roles that see each one. Those
role lists are maintained by hand and are not derived from the API permissions in
the server's `lib/app.js`. When they drift, a page opens and its first request
comes back 403 with "Your role cannot do this". Two examples that shipped that
way: principal on Teaching (`GET /teacher/queue` needs `homework:write`) and
teacher on Purchasing (`GET /orders` and `GET /suppliers` need `procure:read`).

Pages also render their write forms without checking the role, so a visible form
can post to an endpoint the role may not use. Either derive the menu from the
permission each page needs, or check the permission before rendering the form.
