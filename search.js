// All my data comes from my own backend. No Supabase or CMS calls in the browser. yipee
const form = document.getElementById('search-form');
const searchButton = document.getElementById('search-button');
const searchMessage = document.getElementById('search-message');
const resultsList = document.getElementById('results-list');
const leadList = document.getElementById('lead-list');
const leadMessage = document.getElementById('lead-message');
const statusFilter = document.getElementById('status-filter');

let providers = [];
let leads = [];
let chart;
let databaseReady = false;
let saving = new Set();
const statuses = ['Not Contacted', 'Contacted', 'Follow Up'];
const colors = ['#6474c8', '#3c9a77', '#e9ac4b'];

async function readResponse(response) {
    let data;
    try {
        data = await response.json();
    } catch {
        throw new Error('The server did not return search data. Try again in a minute.');
    }
    if (!response.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
}

// Small helper so I don't have to write createElement every three seconds.
// I use textContent to avoid treating API data or notes as HTML.
function make(tag, text = '', className = '') {
    const item = document.createElement(tag);
    item.textContent = text;
    item.className = className;
    return item;
}

function message(element, text, isError = false) {
    element.textContent = text;
    element.classList.toggle('error', isError);
}

function notify(text, error = false) {
    if (typeof Swal !== 'undefined') {
        Swal.fire({ text, icon: error ? 'error' : 'success', confirmButtonColor: '#3048aa' });
    } else {
        alert(text);
    }
}

function addDetail(list, label, value) {
    const line = make('div');
    line.append(make('dt', label + ': '), make('dd', value || 'Not listed'));
    list.append(line);
}

function callLink(phone) {
    const number = (phone || '').replace(/[^+0-9]/g, '');
    if (!number) return null;
    const link = make('a', 'Call', 'button secondary');
    link.href = 'tel:' + number;
    return link;
}

// GET: I search CMS through my Express API.
async function search(event) {
    if (event) event.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form)) {
        if (value.trim()) params.set(key, value.trim());
    }
    if (!params.size) {
        message(searchMessage, 'Enter at least one filter.', true);
        return;
    }

    searchButton.disabled = true;
    document.getElementById('clear-button').disabled = true;
    searchButton.textContent = 'Searching...';
    message(searchMessage, 'Looking through the NPI Registry...');
    resultsList.replaceChildren();
    providers = [];
    document.getElementById('result-count').textContent = '0 results';
    try {
        const response = await fetch('/api/providers?' + params.toString(), { cache: 'no-store' }); // Fetch #1
        const data = await readResponse(response);
        providers = data.providers;
        message(searchMessage, providers.length ? (providers.length === data.limit ? 'Showing up to 50 records. Add more filters to narrow the search.' : '') : 'No organizations found. Check spelling, remove a filter, or choose a popular organization type.');
        renderProviders();
    } catch (error) {
        message(searchMessage, error.message, true);
    } finally {
        searchButton.disabled = false;
        document.getElementById('clear-button').disabled = false;
        searchButton.textContent = 'Search organizations';
    }
}
// moerate googling required
function renderProviders() {
    resultsList.replaceChildren();
    document.getElementById('result-count').textContent = providers.length + ' results';
    for (const provider of providers) {
        const card = make('article', '', 'provider-card');
        card.append(make('h3', provider.name), make('p', provider.specialty, 'specialty'));
        const details = make('dl', '', 'details');
        if (provider.also_known_as) addDetail(details, 'Also known as', provider.also_known_as);
        addDetail(details, 'Phone', provider.phone);
        addDetail(details, 'Practice address', provider.address);
        addDetail(details, 'NPI', provider.npi);
        addDetail(details, 'Registry update', provider.last_updated);
        if (provider.official) addDetail(details, 'Authorized official', provider.official + (provider.official_title ? ' — ' + provider.official_title : ''));
        card.append(details);
        const buttons = make('div', '', 'button-row');
        const saved = leads.some(lead => lead.npi === provider.npi);
        const save = make('button', saved ? 'Already saved' : saving.has(provider.npi) ? 'Saving...' : 'Save lead', 'button');
        save.type = 'button';
        save.disabled = saved || saving.has(provider.npi) || !databaseReady;
        save.addEventListener('click', () => saveLead(provider));
        buttons.append(save);
        const call = callLink(provider.phone);
        if (call) buttons.append(call);
        card.append(buttons);
        resultsList.append(card);
    }
}

//get: I fetch saved leads when the dashboard loads.
async function loadLeads() {
    try {
        const response = await fetch('/api/leads', { cache: 'no-store' }); // Fetch #2
        const data = await readResponse(response);
        leads = data.leads;
        databaseReady = true;
        document.getElementById('demo-message').hidden = !data.demo;
        renderLeads();
        renderProviders();
        return true;
    } catch (error) {
        databaseReady = false;
        message(leadMessage, error.message, true);
        renderProviders();
        return false;
    }
}

// post: I save the organization in Supabase.
async function saveLead(provider) {
    if (saving.has(provider.npi)) return;
    saving.add(provider.npi);
    renderProviders();
    try {
        const response = await fetch('/api/leads', { // Fetch #3
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(provider)
        });
        const newLead = await readResponse(response);
        leads.unshift(newLead);
        renderLeads();
        notify('Lead saved!');
    } catch (error) {
        notify(error.message, true);
    } finally {
        saving.delete(provider.npi);
        renderProviders();
    }
}

function renderLeads() {
    leadList.replaceChildren();
    document.getElementById('lead-count').textContent = leads.length + ' saved';
    const visible = leads.filter(lead => statusFilter.value === 'All' || statusFilter.value === lead.status);
    message(leadMessage, visible.length ? '' : leads.length ? 'Nothing matches this status.' : 'No saved leads yet. Save a search result to get started.');
    for (const lead of visible) {
        const card = make('article', '', 'lead-card');
        card.append(make('h3', lead.name));
        let badgeClass = 'status-badge';
        if (lead.status === 'Contacted') badgeClass += ' status-contacted';
        if (lead.status === 'Follow Up') badgeClass += ' status-follow';
        card.append(make('span', lead.status, badgeClass));
        const details = make('dl', '', 'details');
        addDetail(details, 'Specialty', lead.specialty);
        addDetail(details, 'Phone', lead.phone);
        addDetail(details, 'Address', lead.address);
        addDetail(details, 'NPI', lead.npi);
        card.append(details);

        const statusLabel = make('label', 'Contact status');
        const status = make('select');
        for (const name of statuses) {
            const option = make('option', name);
            option.value = name;
            status.append(option);
        }
        status.value = lead.status;
        statusLabel.append(status);

        const notesLabel = make('label', 'Outreach notes');
        const notes = make('textarea');
        notes.value = lead.notes || '';
        notes.placeholder = 'When should I follow up?';
        notes.maxLength = 2000;
        notesLabel.append(notes);

        const buttons = make('div', '', 'button-row');
        const update = make('button', 'Update', 'button');
        update.addEventListener('click', () => updateLead(lead.id, status.value, notes.value, update));
        buttons.append(update);
        const call = callLink(lead.phone);
        if (call) buttons.append(call);
        const remove = make('button', 'Remove', 'button danger');
        remove.addEventListener('click', () => removeLead(lead, remove));
        buttons.append(remove);

        card.append(statusLabel, notesLabel, buttons);
        leadList.append(card);
    }
    updateChart();
}

// patch: I update a saved lead's note and status.
async function updateLead(id, status, notes, button) {
    button.disabled = true;
    button.textContent = 'Saving...';
    try {
        const response = await fetch('/api/leads/' + encodeURIComponent(id), { // Fetch #4
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, notes })
        });
        const updated = await readResponse(response);
        const index = leads.findIndex(lead => lead.id === id);
        if (index >= 0) leads[index] = updated;
        // Avoid rerendering the other lead cards, which may have unsaved notes.
        const card = button.closest('.lead-card');
        const badge = card.querySelector('.status-badge');
        badge.textContent = updated.status;
        badge.className = 'status-badge' + (updated.status === 'Contacted' ? ' status-contacted' : updated.status === 'Follow Up' ? ' status-follow' : '');
        if (statusFilter.value !== 'All' && statusFilter.value !== updated.status) {
            card.remove();
            if (!leadList.children.length) message(leadMessage, 'Nothing matches this status.');
        }
        updateChart();
        notify('Lead updated!');
    } catch (error) {
        notify(error.message, true);
    } finally {
        button.disabled = false;
        button.textContent = 'Update';
    }
}

// delete: SweetAlert2 asks me before I remove a lead.
async function removeLead(lead, button) {
    let confirmed;
    if (typeof Swal !== 'undefined') {
        const result = await Swal.fire({
            title: 'Remove this lead?',
            text: 'The status and notes will be deleted.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Remove lead',
            confirmButtonColor: '#af3248'
        });
        confirmed = result.isConfirmed;
    } else {
        confirmed = confirm('Remove this lead and its notes?');
    }
    if (!confirmed) return;

    button.disabled = true;
    try {
        const response = await fetch('/api/leads/' + encodeURIComponent(lead.id), { method: 'DELETE' }); // Fetch #5
        await readResponse(response);
        leads = leads.filter(item => item.id !== lead.id);
        button.closest('.lead-card').remove();
        document.getElementById('lead-count').textContent = leads.length + ' saved';
        if (!leadList.children.length) message(leadMessage, leads.length ? 'Nothing matches this status.' : 'No saved leads yet.');
        renderProviders();
        updateChart();
        notify('Lead removed.');
    } catch (error) {
        notify(error.message, true);
        button.disabled = false;
    }
}

// Chart.js creates a chart using the saved leads returned from Supabase. supa supa.
function updateChart() {
    const counts = statuses.map(status => leads.filter(lead => lead.status === status).length);
    const statList = document.getElementById('stat-list');
    statList.replaceChildren();
    statuses.forEach((status, i) => {
        const row = make('div', '', 'stat-row');
        const name = make('span');
        const dot = make('span', '', 'dot');
        dot.style.backgroundColor = colors[i];
        name.append(dot, document.createTextNode(status));
        row.append(name, make('strong', String(counts[i])));
        statList.append(row);
    });

    if (typeof Chart === 'undefined') return;
    if (chart) chart.destroy();
    chart = new Chart(document.getElementById('status-chart'), {
        type: 'bar',
        data: {
            labels: ['Not contacted', 'Contacted', 'Follow up'],
            datasets: [{ label: 'Saved leads', data: counts, backgroundColor: colors, borderRadius: 5 }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 }, suggestedMax: 1 } }
        }
    });
}

form.addEventListener('submit', search);
document.getElementById('clear-button').addEventListener('click', () => {
    form.reset();
    providers = [];
    renderProviders();
    message(searchMessage, 'Enter a filter to begin again.');
});
statusFilter.addEventListener('change', renderLeads);
document.getElementById('refresh-leads').addEventListener('click', loadLeads);

// I take the filters from the home page, if there were any.
async function start() {
    const params = new URLSearchParams(location.search);
    for (const [name, value] of params) {
        if (form.elements.namedItem(name) && typeof form.elements.namedItem(name).value === 'string') {
            form.elements.namedItem(name).value = value;
        }
    }
    // I let searches run even when the lead database takes a while to load.
    loadLeads();
    if (['name', 'category', 'specialty', 'city', 'state', 'zip'].some(name => form.elements[name].value.trim())) {
        search();
    }
}
start();
