// I use a fake provider result and temporary lead storage for repeatable tests.
// These tests don't create or delete anything in the real Supabase project.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../index');
const { makeLeadStore } = require('../lib/leads');
const { cleanProvider, makeSearchURL } = require('../lib/providers');

let server;
let base;
let cookie;
let id;
const sample = {
    npi: '1234567890', name: 'Example Clinic', specialty: 'Clinic/Center',
    phone: '555-0100', address: 'Example address'
};

before(async () => {
    const original = process.env.DEMO_MODE;
    process.env.DEMO_MODE = 'true';
    const store = makeLeadStore();
    if (!store.demo) throw new Error('Run these tests in a local development environment.');
    if (original === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = original;
    const app = createApp(store, async () => [sample]);
    await new Promise(resolve => {
        server = app.listen(0, '127.0.0.1', resolve);
    });
    base = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
});

async function api(path, options = {}, useCookie = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (useCookie && cookie) headers.Cookie = cookie;
    const response = await fetch(base + path, { ...options, headers });
    if (!cookie && response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, data: await response.json() };
}

test('I serve the four HTML pages and the two browser libraries', async () => {
    for (const page of ['/', '/search.html', '/about.html', '/help.html', '/vendor/chart.js', '/vendor/sweetalert2.js']) {
        const response = await fetch(base + page);
        assert.equal(response.status, 200, page);
        await response.text();
    }
});

test('I build the external NPI URL using the right parameters', () => {
    const url = new URL(makeSearchURL({ name: 'A & B Clinic', state: 'md', zip: '20740' }));
    assert.equal(url.searchParams.get('organization_name'), 'A & B Clinic*');
    assert.equal(url.searchParams.get('state'), 'MD');
    assert.equal(url.searchParams.get('postal_code'), '20740');
    assert.equal(url.searchParams.get('enumeration_type'), 'NPI-2');
    assert.equal(url.searchParams.get('address_purpose'), 'LOCATION');
});

test('I search common names as medical types instead of company names', () => {
    const url = new URL(makeSearchURL({ name: 'dentists', city: 'College Park', state: 'md' }));
    assert.equal(url.searchParams.get('taxonomy_description'), 'Dentist');
    assert.equal(url.searchParams.get('organization_name'), null);
    assert.equal(url.searchParams.get('city'), 'College Park');
});

test('I use the dropdown type and let a custom specialty override it', () => {
    const url = new URL(makeSearchURL({ category: 'Hospital' }));
    assert.equal(url.searchParams.get('taxonomy_description'), 'General Acute Care Hospital');
    const custom = new URL(makeSearchURL({ category: 'Hospital', specialty: 'Urgent Care', name: 'Example Clinic' }));
    assert.equal(custom.searchParams.get('taxonomy_description'), 'Urgent Care');
    assert.equal(custom.searchParams.get('organization_name'), 'Example Clinic*');
});

test('I show the matching taxonomy when it is not the primary one', () => {
    const result = cleanProvider({ taxonomies: [{ desc: 'Clinic/Center', primary: true },
        { desc: 'Dentist' }] }, 'Dentist');
    assert.equal(result.specialty, 'Dentist');
});

test('I pull the primary taxonomy and location, not the mailing address', () => {
    const result = cleanProvider({
        number: 1234567890,
        basic: { organization_name: 'Example Clinic' },
        addresses: [{ address_purpose: 'MAILING', city: 'Mailing City' },
            { address_purpose: 'LOCATION', city: 'Practice City', state: 'MD' }],
        taxonomies: [{ desc: 'Secondary' }, { desc: 'Primary', primary: true }]
    });
    assert.equal(result.name, 'Example Clinic');
    assert.equal(result.city, 'Practice City');
    assert.equal(result.specialty, 'Primary');
    assert.equal(result.npi, '1234567890');
});

test('I keep registered alternate organization names visible', () => {
    const result = cleanProvider({ basic: { organization_name: 'Legal name' },
        other_names: [{ organization_name: 'Public clinic name' }] });
    assert.equal(result.also_known_as, 'Public clinic name');
});

test('I parse records with missing optional fields safely', () => {
    const result = cleanProvider({ number: '1234567890' });
    assert.equal(result.phone, '');
    assert.equal(result.specialty, 'Not listed');
});

test('I reject an empty search and invalid state or ZIP', async () => {
    for (const query of ['', '?state=ZZ', '?zip=abc']) {
        const result = await api('/api/providers' + query);
        assert.equal(result.status, 400);
    }
});

test('I return search results from my backend route', async () => {
    const result = await api('/api/providers?city=College+Park&state=MD');
    assert.equal(result.status, 200);
    assert.equal(result.data.count, 1);
    assert.equal(result.data.providers[0].name, sample.name);
});

test('I accept popular type searches without another filter', async () => {
    const result = await api('/api/providers?category=Hospital');
    assert.equal(result.status, 200);
    assert.equal(result.data.count, 1);
});

test('I start with an empty workspace', async () => {
    const result = await api('/api/leads');
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.leads, []);
    assert.ok(cookie);
});

test('I reject invalid lead data', async () => {
    const result = await api('/api/leads', { method: 'POST', body: JSON.stringify({ npi: '1' }) });
    assert.equal(result.status, 400);
});

test('I save a lead and retrieve it again', async () => {
    const result = await api('/api/leads', { method: 'POST', body: JSON.stringify(sample) });
    assert.equal(result.status, 201);
    id = result.data.id;
    assert.equal(result.data.status, 'Not Contacted');
    const loaded = await api('/api/leads');
    assert.equal(loaded.data.leads[0].id, id);
    assert.equal(loaded.data.leads[0].owner_id, undefined);
});

test('I prevent saving the same NPI twice', async () => {
    const result = await api('/api/leads', { method: 'POST', body: JSON.stringify(sample) });
    assert.equal(result.status, 409);
});

test('I update the contact status and notes', async () => {
    const result = await api('/api/leads/' + id, { method: 'PATCH',
        body: JSON.stringify({ status: 'Follow Up', notes: 'Call next Monday' }) });
    assert.equal(result.status, 200);
    assert.equal(result.data.notes, 'Call next Monday');
    assert.equal(result.data.status, 'Follow Up');
});

test('I reject an unrecognized contact status', async () => {
    const result = await api('/api/leads/' + id, { method: 'PATCH', body: JSON.stringify({ status: 'Unknown' }) });
    assert.equal(result.status, 400);
});

test('I keep leads separate across browser workspaces', async () => {
    const result = await api('/api/leads', {}, false);
    assert.deepEqual(result.data.leads, []);
    const attempt = await api('/api/leads/' + id, {
        method: 'PATCH', body: JSON.stringify({ notes: 'Not my lead' })
    }, false);
    assert.equal(attempt.status, 404);
    const removeAttempt = await api('/api/leads/' + id, { method: 'DELETE' }, false);
    assert.equal(removeAttempt.status, 404);
});

test('I delete a saved lead', async () => {
    const result = await api('/api/leads/' + id, { method: 'DELETE' });
    assert.equal(result.status, 200);
    const loaded = await api('/api/leads');
    assert.deepEqual(loaded.data.leads, []);
});
