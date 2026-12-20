// The NPI API gives me a lot more data than I need, so I pick out the useful stuff.
const apiURL = 'https://npiregistry.cms.hhs.gov/api/';

// I use the CMS taxonomy search for common terms instead of treating them as company names.
const orgTypes = {
    'clinic': 'Clinic/Center', 'clinics': 'Clinic/Center', 'medical clinic': 'Clinic/Center',
    'medical clinics': 'Clinic/Center', 'medical center': 'Clinic/Center', 'medical centers': 'Clinic/Center',
    'hospital': 'General Acute Care Hospital', 'hospitals': 'General Acute Care Hospital',
    'urgent care': 'Urgent Care', 'urgent care centers': 'Urgent Care',
    'dentist': 'Dentist', 'dentists': 'Dentist', 'dental': 'Dentist', 'dental clinic': 'Dentist', 'dentistry': 'Dentist',
    'primary care': 'Primary Care', 'family practice': 'Family Medicine', 'family medicine': 'Family Medicine',
    'physical therapy': 'Physical Therapist', 'physiotherapy': 'Physical Therapist', 'physical therapist': 'Physical Therapist',
    'pharmacy': 'Pharmacy', 'pharmacies': 'Pharmacy',
    'mental health': 'Mental Health', 'behavioral health': 'Behavioral Health',
    'pediatrician': 'Pediatrics', 'pediatricians': 'Pediatrics', 'pediatrics': 'Pediatrics',
    'home health': 'Home Health', 'home healthcare': 'Home Health',
    'lab': 'Clinical Medical Laboratory', 'labs': 'Clinical Medical Laboratory', 'laboratory': 'Clinical Medical Laboratory',
    'medical laboratory': 'Clinical Medical Laboratory',
    'medical equipment': 'Durable Medical Equipment', 'medical supplies': 'Durable Medical Equipment'
};

function getFilters(filters) {
    const result = { ...filters };
    result.name = (result.name || '').trim();
    result.specialty = (result.specialty || result.category || '').trim();
    result.specialty = orgTypes[result.specialty.toLowerCase()] || result.specialty;
    const nameType = orgTypes[result.name.toLowerCase().replace(/\s+/g, ' ')];
    if (nameType && (!result.specialty || nameType.toLowerCase() === result.specialty.toLowerCase())) {
        result.specialty = nameType;
        result.name = '';
    }
    return result;
}

function makeSearchURL(filters) {
    filters = getFilters(filters);
    const params = new URLSearchParams({
        version: '2.1',
        enumeration_type: 'NPI-2',
        limit: '50',
        address_purpose: 'LOCATION'
    });
    // The NPI Registry supports a trailing wildcard for partial organization names.
    if (filters.name) {
        const name = filters.name.replace(/\*+$/g, '').trim();
        if (name) params.set('organization_name', name.length >= 2 ? name + '*' : name);
    }
    if (filters.specialty) params.set('taxonomy_description', filters.specialty);
    if (filters.city) params.set('city', filters.city);
    if (filters.state) params.set('state', filters.state.toUpperCase());
    if (filters.zip) params.set('postal_code', filters.zip);
    return apiURL + '?' + params.toString();
}

function cleanProvider(record, requestedSpecialty = '') {
    const basic = record.basic || {};
    const addresses = record.addresses || [];
    const location = addresses.find(a => a.address_purpose === 'LOCATION') || {};
    const taxonomies = record.taxonomies || [];
    const keyword = requestedSpecialty.toLowerCase();
    const specialty = (keyword && taxonomies.find(t => (t.desc || '').toLowerCase().includes(keyword)))
        || taxonomies.find(t => t.primary) || taxonomies[0] || {};
    const address = [location.address_1, location.address_2,
        [location.city, location.state, location.postal_code].filter(Boolean).join(' ')]
        .filter(Boolean).join(', ');
    return {
        npi: String(record.number || ''),
        name: basic.organization_name || 'Unnamed organization',
        also_known_as: [...new Set((Array.isArray(record.other_names) ? record.other_names : []).map(n => n.organization_name).filter(Boolean))]
            .filter(n => n !== basic.organization_name).slice(0, 5).join('; '),
        specialty: specialty.desc || 'Not listed',
        phone: location.telephone_number || '',
        address: address,
        city: location.city || '',
        state: location.state || '',
        zip: location.postal_code || '',
        last_updated: basic.last_updated || '',
        official: [basic.authorized_official_first_name, basic.authorized_official_last_name].filter(Boolean).join(' '),
        official_title: basic.authorized_official_title_or_position || ''
    };
}

async function searchProviders(filters, fetchData = fetch) {
    const response = await fetchData(makeSearchURL(filters), {
        signal: AbortSignal.timeout(12000),
        headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('NPI Registry returned ' + response.status);
    const data = await response.json();
    if (data.Errors || data.errors) {
        const errors = data.Errors || data.errors;
        const message = Array.isArray(errors) ? errors.map(e => e.description || e.message || 'Invalid search').join('; ') : 'Invalid NPI search';
        const error = new Error(message);
        error.status = 400;
        throw error;
    }
    if (!Array.isArray(data.results) && data.result_count !== 0) {
        throw new Error('Unexpected response from NPI Registry');
    }
    const selected = getFilters(filters);
    const providers = (data.results || []).map(record => cleanProvider(record, selected.specialty));
    // CMS also searches registered alternate names. Show the closest name matches first.
    if (selected.name) {
        const name = selected.name.toLowerCase().replace(/\*+$/g, '');
        function relevance(provider) {
            if (provider.name.toLowerCase() === name) return 3;
            if (provider.name.toLowerCase().includes(name)) return 2;
            if (provider.also_known_as.toLowerCase().includes(name)) return 1;
            return 0;
        }
        providers.sort((a, b) => relevance(b) - relevance(a));
    }
    return providers;
}

module.exports = { makeSearchURL, cleanProvider, searchProviders, getFilters };
