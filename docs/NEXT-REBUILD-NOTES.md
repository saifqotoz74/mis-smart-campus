# /next/ (React admin) rebuild notes

Written 4 Dec 2026 at commit `a41f8b7`. Read this before anyone runs `vite build` in `web/`
or replaces anything under `public/next/`.

## Status

`public/next/` is a **committed build artifact**, not something this repo can currently
reproduce. The React sources that produced it are not in this repository.

`web/` is a real Vite + React app, but it is an **older, different design**: different app
shell, different CSS, different fonts. Building it replaces the live design.

Saif decided on 4 Dec 2026 to keep the live artifact and the small inline patch described
below, and to leave the source problem for later. Do not rebuild without reading section 5.

## Live artifact fingerprints

Files as committed at `a41f8b7` (served from https://mis-smart-campus.vercel.app/next/):

| file | bytes | md5 |
| --- | --- | --- |
| `public/next/index.html` | 5450 | `73fdd72467ab7ac187ed1b47141aeb58` |
| `public/next/a/app.js` | 290633 | `ba359227e92080520aae08996ffb78aa` |
| `public/next/a/index.css` | 636391 | `a3a8a3edfabe40bc4c1ddfddf091a76e` |

Check with `curl -s https://mis-smart-campus.vercel.app/next/ | md5sum` and the same for
`/next/a/app.js` and `/next/a/index.css`. If those three match, the live app is the one
described here.

## Why `web/` cannot produce this bundle

Measured by building `web/` with `npx vite build --outDir /tmp/nextbuild` (Vite 5):

| | built from `web/` | live `public/next/` |
| --- | --- | --- |
| CSS bytes | 10348 | 636391 |
| CSS tokens | `--bg --card --ink --brand --r --line --mute --soft --ok --warn --bad` | `--g1..--g8`, `--ink2`, `--ink3`, `--disp`, `--font`, plus the same basics |
| Web fonts | none | 5 inlined Inter Variable woff2 faces, IBM Plex Sans Arabic |
| body font | `system-ui, Segoe UI, Tahoma, Noto Naskh Arabic` | `IBM Plex Sans Arabic, Inter Variable, system-ui` at 15px/1.55 with feature settings |
| h1 | 700 27px | 600 30px, `var(--disp)`, letter-spacing -.02em |
| JS bytes | 272872 | 290633 |

The live stylesheet is written for a shell that `web/src` does not have: `topbar`, `tabbar`,
`sheet`, `navgroup`, `segbtn`, `grip` appear **zero** times in `web/src`. Only 64 of the 97
class names in the live CSS appear anywhere in `web/src`, and several of those are
coincidental (`.item`, `.stat`).

Git history confirms this is not staleness: across all 785 commits on `main`,
`web/src/styles.css` has always been about 12 KB and no commit ever contained `--g8` or the
Inter faces. The design was produced outside this repo.

## What is missing

1. The React source tree for the current design: shell components, page components, and the
   design-system stylesheet.
2. The font files (Inter Variable, IBM Plex Sans Arabic) or the build step that inlined them.
3. Whatever emits `public/next/index.html` with the module preload tags and the hashed
   asset paths.

## The inline patch in `public/next/index.html`

The classic admin got a mobile branch bar and a Branch field in the Add user form in
`public/app.js` + `public/styles.css`. The React admin could not be rebuilt, so the same
behaviour was added to the artifact with a small inline `<script>` at the end of
`public/next/index.html` (commits `66dc901`, `9588994`, `b3e6700`, `a41f8b7`).

What it does, and the contract a real source fix must reproduce:

1. **Branch bar (mobile).** For `super_admin` and `executive` only, appends a row to
   `.topbar` containing a `<select id="mis-branchsel">` sized at least 44 px tall and full
   width, populated from `GET /api/v1/branches` (All branches, then `code name` per branch).
   The topbar is `display:none` above 760 px, so the bar is mobile only, which is what the
   design wants.
2. **Branch selection.** Choosing a branch writes `sessionStorage["mis-branch"]` and fires a
   `change` event on the app's own hidden `.nav select[aria-label="Branch"]`, so React state
   updates and every list refetches with `branch_id`. Reloading keeps the choice.
3. **Add user field.** Inside the form that has `select[name="role"]` and
   `input[name="username"]`, inserts a `.field` with `<select name="branch_id">` before the
   submit button, pre-filled from the bar. The form submits with
   `Object.fromEntries(new FormData(form))`, so `branch_id` reaches `POST /api/v1/users`.
   Without it the API answers `400 Choose a branch (branch_id)`.
4. Everything is wrapped in try/catch, is idempotent, and re-attaches through a
   MutationObserver, so a React re-render that drops the nodes does not break the page.

If you rebuild from real sources, put items 1 to 3 into the components (shell and
`AdminPanel`), delete the inline script, and keep the same sessionStorage key and the same
`branch_id` field name.

## Checklist before replacing the bundle

1. Confirm the design matches the current artifact: same fonts (Inter Variable, IBM Plex
   Sans Arabic), same green scale (`--g8 #0A4A3F`), same 15px/1.55 body.
2. Port the branch bar and the Add user Branch field into the sources first, then build.
   Never ship a bundle that drops them: that is exactly how the phone-sized branch control
   was lost before.
3. Screenshot at 390x844 and at desktop width for every screen the rebuild touches, before
   and after, and compare.
4. Prove `POST /api/v1/users` carries `branch_id` end to end with a throwaway user
   (create, check `branch_id` on the API, then disable it; there is no delete-user route).
5. Record the new md5s in this file.

## Known facts about the API side

- `POST /api/v1/users` calls `branchOf(user, body, true)` for non-global roles and throws
  `Choose a branch (branch_id)` when no branch is given (`lib/app.js`).
- The React API helper already adds `branch_id` to every non-GET body when a global user has
  a branch selected, so a correct source fix only needs the UI to set that state.
- Branches in production: id 2 `MAIN Main Campus`, id 3 `12 Salam`.
