# CARE — Static Website

A fully static rebuild of the CARE (CARE Aid & Rehabilitation in Emergency) site:
plain **HTML + CSS + vanilla JS**. No Node.js, no npm, no framework, **no build step**
required to host or view it. Every page is a flat `.html` file that works when opened
directly (`file://`) or served by any static host (Netlify, GitHub Pages, S3, Amplify,
Vercel static, a plain web server, etc.).

## How to view

- **Double-click `index.html`** — it just opens, no server needed.
- Or serve the folder over HTTP, e.g.:
  ```bash
  python -m http.server 8099
  ```
  then visit `http://localhost:8099/`.

## Structure

```
static-site/
├── index.html              Home
├── about.html              About (Mission/Vision, Story + milestones, Leadership,
│                           Governance, Policies, Annual Reports)
├── programs.html           Care Programs (Drug Bank, Medical Camps, Health Awareness,
│                           Community Outreach, Emergency Support, Volunteer Initiatives)
├── impact.html             Impact + Impact Dashboard
├── get-involved.html       Volunteer / Partner / Corporate / CSR / Universities / Funders
├── donate.html             Bank details + other ways to give
├── news-events.html        Calendar / Upcoming / Past / Latest News (tabbed, from events.json)
├── board-of-directors.html Board of Directors (from board.json)
├── terms.html              Terms & Conditions (policy page + PDF)
├── resources.html          Dearly Loved (CSR)
├── governance.html         Governance
├── faq.html                FAQ (accordion)
├── privacy-policy.html
├── safeguarding-policy.html
├── volunteer-policy.html
├── testimonials.html        redirect stub → impact (placeholder quotes removed)
├── contact.html
│
├── team.html               ─┐  redirect stubs for old routes so old links
├── what-we-do.html          │  don't 404:  team → about#leadership,
├── events.html              │  what-we-do → programs, events → news-events,
├── join-us.html            ─┘  join-us → get-involved
│
├── assets/
│   ├── logo.png
│   ├── css/styles.css       All styling (design tokens ported from the old Tailwind theme)
│   └── js/
│       ├── main.js          Nav toggle, FAQ accordion, tabs, donate amounts,
│       │                    bank-details download, AJAX form submit (with plain fallback)
│       ├── search.js        Client-side substring search
│       └── search-index.js  Search index (window.CARE_SEARCH_INDEX — works from file://)
│
└── _generator/
    └── build.py             OPTIONAL. See below.
```

## Design

Colors and fonts are carried over verbatim from the original site (defined as CSS
variables at the top of `assets/css/styles.css`):

- Primary red `#D32F2F` (hover `#B71C1C`), dark `#111111`, off-white `#FAFAFA`
- Headings: **Playfair Display**; body: **Inter** (loaded from Google Fonts)

The site is mobile-first responsive; the full horizontal nav collapses to a hamburger
menu below 1152px.

## The generator (`_generator/build.py`) — optional

To avoid hand-editing the shared header/footer in 15+ files, the pages are assembled by
a small Python script. **You do not need it to run the site** — the generated `.html`
files are the real deliverable and are fully self-contained.

Use it only when you want to change something shared (nav, footer, `<head>`) in one place:

```bash
python _generator/build.py     # rewrites every .html with the header/footer inlined
```

Edit page *content* either directly in the `.html` files, or in `build.py` and re-run it.
(Re-running overwrites the `.html` files, so don't mix both approaches on the same page.)

## Data-driven content (edit JSON, then rebuild)

All of these live in `assets/data/` and are read by `_generator/build.py`:

| File | What it drives |
|---|---|
| `events.json` | News & Events: calendar, Upcoming / Past cards, event dialog. Dates are **inclusive**. Upcoming/past is **computed in the browser** against today's date in Asia/Karachi, never stored. |
| `media.json` | Every event photo/video: focal point, watermark corner, alt text, consent status. |
| `media-outputs.json` | Written by `process_media.py` (published outputs and their sizes). Don't edit. |
| `documents.json` | Policy PDFs: title, version, status, pages, size, group, publish flag. |
| `impact.json` | Reported figures, partner names and story milestones (Home, About, Impact). Only numbers traceable to a record. |
| `board.json` | Board of Directors page and the Directors shown on About and Governance. Portraits are cropped by `process_media.py` from `photoSource`. `confirmed: false` = `noindex`, left out of the sitemap and site search. Add a fourth Director here. |
| `student-body.json` | Student Body on About (`about.html#student-body`). **Normally updated through the upload form, not by hand:** see [`google-apps-script/student-body/README.md`](../google-apps-script/student-body/README.md). `feedUrl` is the live Google feed the page reads in the browser; `year`/`members` are the copy baked into the page. Refresh that copy with `python3 _generator/sync_student_body.py`. |

Rebuild order (WSL):

```bash
~/.venvs/care/bin/python _generator/process_media.py   # photos/videos (needs Pillow + ffmpeg)
python3 _generator/documents_meta.py                   # PDF metadata (needs poppler-utils)
python3 _generator/build.py                            # regenerate every .html
python3 _generator/verify.py                           # links, PDFs, consent gate, board checks
```

All four are idempotent: running them twice changes nothing.

### Photos and consent

- Originals stay in `../../Pictures` (read-only). Outputs are WebP with no EXIF: `-card` (3:2, ≤ 900×600) and `-full` (long edge ≤ 1600), never upscaled, with the CARE logo watermark.
- `consent: "required"` media are written to `../../_held-media/` (**outside the repo**) and never into `static-site/`. Their slots show the "Photos coming soon" placeholder. After written consent is on record, set `consent: "confirmed"` and re-run `process_media.py` then `build.py`.
- `docs/media-publication-checklist.md` (repo root) lists every image with its consent status, for review sign-off.

### Policy documents — re-upload flow

The PDFs in `assets/documents/` are published unchanged and marked **"Pending signatures"**. When a signed version arrives:

1. Replace the PDF in `assets/documents/` **with the same filename**, so existing links and search results keep working.
2. Run `python3 _generator/documents_meta.py`. This refreshes version, pages and size, and keeps status, signedOn, publish and group.
3. In `assets/data/documents.json`, set that document's `"status": "signed"` and `"signedOn": "YYYY-MM-DD"`. The badge then reads "Signed {date} · v{version}".
4. Run `python3 _generator/build.py`.

Set `"publish": false` to hide a document everywhere without deleting the file.

### Calendar library

`assets/vendor/fullcalendar/` holds the **FullCalendar Standard Bundle v6.1.22** (MIT, unmodified; see `VERSION.txt` and `LICENSE.md`). There's no CDN at runtime and no premium plugin. It loads only on `news-events.html`, together with `assets/js/events-calendar.js`.

## Before going live — TODOs

Search the source for `TODO` (they're visible in the rendered pages as `[TODO]` tags and
as HTML comments). Nothing was fabricated; every unfinished item is a marked placeholder:

- **Forms:** replace `YOUR_FORM_ID` in the `action="https://formspree.io/f/YOUR_FORM_ID"`
  of every form (6 on Get Involved, plus Contact and the footer newsletter) with a real
  [Formspree](https://formspree.io) form ID — or swap for Netlify Forms / Getform / a
  Mailchimp embed. Forms already degrade gracefully without JS (plain HTML POST).
- **Impact figures:** all six stat categories show "Coming soon" pending verified numbers.
- **Office address:** footer + contact still show the Lahore address pending confirmation
  of the new one.
- **Content pending:** Drug Bank copy, Governance, Resources (Dearly Loved), the 4th FAQ item.
- **Policies:** Privacy / Safeguarding / Volunteer policy text (check with the lawyer first).
- **Photos/videos:** placeholders throughout (patient journey, past events, team, etc.).
- **Milestone dates**, **Annual Reports / Financial Statements** PDFs, **partner logos**,
  and the **Google Maps** embed (needs an API key) are all placeholdered.
