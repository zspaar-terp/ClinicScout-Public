# ClinicScout

Hello friends. ClinicScout is a small web app for finding medical organizations and keeping track of possible leads. It uses the CMS NPI Registry for business information and Supabase for saved leads. It also has some cool user experience nicities like deeplinks for phones.
I decided to make this after my previous employer had me develop a similar medical company and organization marketing tool for the marketing division. I reviewed some old code and program decisions in the making,
but it's overall pretty low to the ground and new. 

AI disclaimer: Basic chatGPT was used on some general organizational aspects, advice, and review, but no code was directly prompted or stolen. Google, my previous work, and reddit helped with fixing code if I needed it.
Thus follows the finals' grading rubric.

Alright, the Home page starts a search. The About page explains the project. On the Prospecting page, I can view results, save leads, and track notes and contact status. There is also a Help page.

Live site: https://clinicscout-woad.vercel.app

## Target browsers

The site is intended for current desktop Chrome, Edge, and Safari, as well as Safari on iOS and Chrome on Android. Full cross-browser testing is still needed. Anything else is up in the air.

## Developer Manual

[Full developer manual](docs/DEVELOPER_MANUAL.md)

### Install and run

Install Node.js 24 and npm. In the project folder, install the dependencies:

```bash
npm ci
```

Create a Supabase project and run [supabase.sql](docs/supabase.sql) in the SQL Editor. Copy `.env.example` to `.env` and fill in the Supabase URL and server-only service role key. Leave `DEMO_MODE` false for the real database. Never commit the real key.

```bash
npm start
```

Open http://localhost:3000. Use `npm run dev` to restart automatically during development.

### Tests

```bash
npm test
```

These tests use temporary storage and mock provider data. Test the real database separately by saving, editing, refreshing, and deleting a test lead on the live site.

### API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/providers` | Search the public CMS NPI Registry using name, category, specialty, city, state, or ZIP. |
| GET | `/api/leads` | Get saved leads from Supabase. |
| POST | `/api/leads` | Save a lead. |
| PATCH | `/api/leads/:id` | Change the contact status or notes. |
| DELETE | `/api/leads/:id` | Remove a lead. |

The browser calls these endpoints with FetchAPI. The Express server talks to CMS and Supabase. Chart.js displays contact status counts; SweetAlert2 displays feedback and confirmations.

### Deployment

The site runs on Vercel using the Week 13 project configuration. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as production environment variables and redeploy after changes. The current deployment was uploaded directly, so GitHub changes require a new deployment unless the repository is connected to Vercel.

### Known limitations and future plans

- Searches return up to 50 records, and some registry information may be incomplete. Should probably expand.
- Leads are tied to a browser cookie, not a real account. Clearing cookies can make leads inaccessible.
- Unsaved notes can be lost when switching filters or refreshing.
- Future work: account login, more search results, better filters, and improved accessibility testing.

The starting layout is based on the [INST 377 Week 13 sample app](https://github.com/anmoldash98/inst377-week13-sampleapp-fa26), commit `0664cf2747bb722648109509bff168d6ef70b8cf`.
