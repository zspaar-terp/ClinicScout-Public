# Developer Manual

disclaimer: basically everything I did to make sure it worked, just iteratively written out for you to read through. Hopefully replicable.

## Setup

ClinicScout uses the [Week 13 Express starter](https://github.com/anmoldash98/inst377-week13-sampleapp-fa26) (commit `0664cf2747bb722648109509bff168d6ef70b8cf`).

### 1. Install

Install Node.js 24 and npm. Open the project folder and run:

```bash
npm ci
```

This installs Express, Supabase, dotenv, Chart.js, SweetAlert2 and the other packages from package.json. The postinstall script copies the browser libraries into public/vendor.

### 2. Set up the database

- Make a project in [Supabase](https://supabase.com/dashboard).
- Open the SQL Editor and run [supabase.sql](supabase.sql) to create the leads table.
- Copy .env.example to .env. Fill in the Supabase project URL and service role key.

```env
SUPABASE_URL=https://MY-PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=MY_SERVER_ONLY_KEY
PORT=3000
DEMO_MODE=false
```

Keep the real key out of GitHub and the public folder. The server uses it to read and write leads. Row Level Security is enabled, and anonymous access is blocked.

### 3. Run

```bash
npm start
```

Go to http://localhost:3000. Use `npm run dev` to restart when server code changes.

For a local preview without Supabase, set DEMO_MODE=true. Leads will only be saved in memory. Demo mode does not work on Vercel.

### 4. Tests

```bash
npm test
```

These use mock CMS results and temporary storage. To test the real app:

1. Search for dentists in College Park, MD.
2. Save a result and check the Supabase leads table.
3. Reload the page. The lead should still be there.
4. Add notes, change the status to Follow Up, and click Update. Check the chart.
5. Remove the test lead and confirm it was removed.
6. Repeat on Vercel and check the layout in different browsers.

## Where everything is

| File/folder | Purpose |
|---|---|
| index.js | Express server and API routes |
| lib/providers.js | NPI Registry search |
| lib/leads.js | Supabase operations |
| public/ | Home, About, Prospecting and Help pages |
| public/css/style.css | Shared styling |
| public/js/search.js | Fetch requests and dashboard updates |
| public/vendor/ | Chart.js and SweetAlert2 |
| scripts/ | Copies the browser libraries |
| tests/ | Automated tests |
| docs/ | Documentation and database setup |
| vercel.json | Vercel configuration |

The browser sends FetchAPI requests to Express. Express requests data from CMS or Supabase and returns JSON. Chart.js displays the lead statuses. SweetAlert2 displays confirmations and notifications.

## API

All paths are relative to the site. Lead requests use a browser workspace cookie to keep saved leads separate.

| Method | Route | What it does |
|---|---|---|
| GET | /api/providers | Search the CMS NPI Registry |
| GET | /api/leads | Load saved leads |
| POST | /api/leads | Save a new lead |
| PATCH | /api/leads/:id | Update notes or status |
| DELETE | /api/leads/:id | Remove a lead |

**Provider search (GET):** Accepts name, category, specialty, city, state and zip. At least one filter is required. Use a two-letter state code and five-digit ZIP. Custom specialty overrides category. Example: `/api/providers?category=Dentist&city=College%20Park&state=MD`. Returns `{ providers, count, limit }` with up to 50 NPI-2 organizations. Records include NPI, name, alternate names, specialty, phone, address, location, registry update and authorized official when available.

**Load leads (GET):** Returns `{ leads, demo }`. Each lead has an id, NPI, business details, status, notes and timestamps.

**Save lead (POST):** Send JSON with the organization's details. A ten-digit NPI and name are required. New leads start as Not Contacted with empty notes.

```json
{"npi":"1234567890","name":"Example Clinic","specialty":"Clinic/Center","phone":"555-0100","address":"Example address"}
```

Returns the saved lead (201). A duplicate in the same workspace returns 409.

**Update (PATCH):** Replace :id with the saved lead's UUID, not its NPI. Send status and/or notes.

```json
{"status":"Follow Up","notes":"Call next week."}
```

Status must be Not Contacted, Contacted or Follow Up. Notes can be up to 2,000 characters. Returns the updated lead.

**Delete (DELETE):** Use the lead's UUID. Returns `{"message":"Lead removed."}`.

Errors return an error message in JSON: 400 for invalid input, 404 for missing records or routes, 409 for duplicate leads, 500 for database errors, 502 for CMS errors, and 503 if Supabase is not set up.

## Database

The leads table stores a record id, workspace owner_id, NPI, name, specialty, phone, address, status, notes and timestamps. The database prevents duplicate NPIs within a workspace. The workspace cookie is not a real login system. Do not enter patient information.

## Deploying

The [live site](https://clinicscout-woad.vercel.app) is on Vercel. The [public repository](https://github.com/zspaar-terp/ClinicScout) contains the source.

To deploy again, use the existing Vercel project or import the repository into Vercel. Keep the Week 13 configuration. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in production environment variables and leave DEMO_MODE off. Redeploy and run the manual test steps above. The current deployment was uploaded directly, so GitHub changes need a new deployment unless Git integration is connected.

## Known issues and future plans

- Search is limited to 50 results. Some CMS records are incomplete or outdated.
- Only organizations (NPI-2) are included. An NPI is not proof of licensure.
- Saved leads are tied to the browser cookie. Clearing cookies or changing browsers can make them inaccessible.
- I genuinely don't know if firefox works.
- Unsaved notes can disappear if the list reloads. Save changes before filtering or refreshing.
- The Call button needs a compatible phone app.
- Future plans: add accounts and proper per-user access, pagination, better filters, lead refresh, and rate limits.

## References

- [CMS NPI Registry API](https://npiregistry.cms.hhs.gov/api-page)
- [Supabase](https://supabase.com/docs)
- [Vercel](https://vercel.com/docs)
- [Chart.js](https://www.chartjs.org/docs/latest/)
- [SweetAlert2](https://sweetalert2.github.io/)
