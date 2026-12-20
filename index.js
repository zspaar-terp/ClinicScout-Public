// some var
require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const { isValidStateAbbreviation } = require('usa-state-validator');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { searchProviders } = require('./lib/providers');
const { makeLeadStore } = require('./lib/leads');

const statuses = ['Not Contacted', 'Contacted', 'Follow Up'];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanText(value, max = 200) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

//I keep the routes in one file so I can find them without digging around.
function createApp(leadStore = makeLeadStore(), providerSearch = searchProviders) {
    const app = express();
    app.use(bodyParser.json({ limit: '16kb' }));
    app.use(express.static(path.join(__dirname, 'public')));

    // I make a workspace ID for each browser. Keeping leads separate is better than letting everybody edit the same list, yfm.
    app.use('/api/leads', (req, res, next) => {
        let owner = '';
        const cookies = (req.headers.cookie || '').split(';');
        for (const cookie of cookies) {
            const value = cookie.trim();
            if (value.startsWith('clinic_workspace=')) owner = value.slice('clinic_workspace='.length);
        }
        if (!uuidPattern.test(owner)) {
            owner = randomUUID();
            res.cookie('clinic_workspace', owner, {
                httpOnly: true, sameSite: 'lax', secure: Boolean(process.env.VERCEL || req.secure),
                maxAge: 1000 * 60 * 60 * 24 * 365, path: '/'
            });
        }
        req.owner = owner;
        res.set('Cache-Control', 'no-store');
        next();
    });

    // 1. I get medical organizations from the public NPI Registry.
    app.get('/api/providers', async (req, res) => {
        const filters = {};
        for (const field of ['name', 'category', 'specialty', 'city', 'state', 'zip']) {
            filters[field] = cleanText(req.query[field]);
        }
        if (!Object.values(filters).some(Boolean)) {
            return res.status(400).json({ error: 'Enter at least one search filter.' });
        }
        if (filters.state && !isValidStateAbbreviation(filters.state.toUpperCase())) {
            return res.status(400).json({ error: 'Use a two-letter state code like MD.' });
        }
        if (filters.zip && !/^\d{5}$/.test(filters.zip)) {
            return res.status(400).json({ error: 'Use a five-digit ZIP code.' });
        }
        try {
            const providers = await providerSearch(filters);
            res.json({ providers, count: providers.length, limit: 50 });
        } catch (error) { // make sure to catch
            console.error('Provider search:', error.message);
            res.status(error.status === 400 ? 400 : 502).json({
                error: error.status === 400 ? error.message : 'The NPI Registry could not be reached. Try again in a minute.'
            });
        }
    });

    // 2. I load saved leads from Supabase.
    app.get('/api/leads', async (req, res) => {
        try {
            const leads = await leadStore.list(req.owner);
            res.json({ leads, demo: leadStore.demo });
        } catch (error) {
            databaseError(res, error);
        }
    });

    // 3. add a new lead.
    app.post('/api/leads', async (req, res) => {
        const body = req.body || {};
        const lead = {
            npi: cleanText(body.npi, 11),
            name: cleanText(body.name, 300),
            specialty: cleanText(body.specialty, 300),
            phone: cleanText(body.phone, 50),
            address: cleanText(body.address, 500),
            status: 'Not Contacted',
            notes: ''
        };
        if (!/^\d{10}$/.test(lead.npi) || !lead.name) {
            return res.status(400).json({ error: 'A valid NPI and organization name are required.' });
        }
        try {
            const saved = await leadStore.save(req.owner, lead);
            res.status(201).json(saved);
        } catch (error) {
            if (error.code === '23505') return res.status(409).json({ error: 'This lead is already saved.' });
            databaseError(res, error);
        }
    });

    // 4. updating outreach status and notes.
    app.patch('/api/leads/:id', async (req, res) => {
        if (!uuidPattern.test(req.params.id)) return res.status(400).json({ error: 'Invalid lead ID.' });
        const body = req.body || {};
        const changes = {};
        if ('status' in body) {
            if (!statuses.includes(body.status)) return res.status(400).json({ error: 'Invalid contact status.' });
            changes.status = body.status;
        }
        if ('notes' in body) {
            if (typeof body.notes !== 'string' || body.notes.length > 2000) return res.status(400).json({ error: 'Notes must be text, up to 2,000 characters.' });
            changes.notes = body.notes.trim();
        }
        if (!Object.keys(changes).length) return res.status(400).json({ error: 'Include status or notes.' });
        try {
            const updated = await leadStore.update(req.owner, req.params.id, changes);
            if (!updated) return res.status(404).json({ error: 'Lead not found.' });
            res.json(updated);
        } catch (error) {
            databaseError(res, error);
        }
    });

    // 5. I delete a lead when I no longer need it.
    app.delete('/api/leads/:id', async (req, res) => {
        if (!uuidPattern.test(req.params.id)) return res.status(400).json({ error: 'Invalid lead ID.' });
        try {
            const removed = await leadStore.remove(req.owner, req.params.id);
            if (!removed) return res.status(404).json({ error: 'Lead not found.' });
            res.json({ message: 'Lead removed.' });
        } catch (error) {
            databaseError(res, error);
        }
    });

    app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
    app.use((error, req, res, next) => {
        console.error(error.message);
        res.status(error.status || 500).json({ error: 'Invalid request or server error.' });
    });
    return app;
}
// more catching
function databaseError(res, error) {
    console.error('Lead database:', error.message || error);
    if (error.status === 503) return res.status(503).json({ error: error.message });
    res.status(500).json({ error: 'I could not access the lead database. Check the Supabase setup and try again.' });
}

const app = createApp();
if (require.main === module) {
    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log('ClinicScout is running on http://localhost:' + port));
}

module.exports = app;
module.exports.createApp = createApp;
