const { createClient } = require('@supabase/supabase-js');
const { randomUUID } = require('node:crypto');

// Only the server knows my Supabase credentials, and they NEVERRR go to browser
function makeLeadStore() {
    const demo = process.env.DEMO_MODE === 'true' && !process.env.VERCEL && process.env.NODE_ENV !== 'production';
    const rows = [];
    let db;

    function connect() {
        if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
            const err = new Error('Supabase is not configured. Check the setup instructions.');
            err.status = 503;
            throw err;
        }
        if (!db) db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
            { auth: { persistSession: false, autoRefreshToken: false } });
        return db;
    }

    // I use a random browser cookie as a workspace ID. This isn't a login system.
    const columns = 'id,npi,name,specialty,phone,address,status,notes,created_at,updated_at';

    function check(result) {
        if (result.error) throw result.error; //catch
        return result.data;
    }

    return {
        demo,
        async list(owner) {
            if (demo) return rows.filter(row => row.owner_id === owner).map(hideOwner);
            const result = await connect().from('leads').select(columns)
                .eq('owner_id', owner).order('created_at', { ascending: false });
            return check(result);
        },
        async save(owner, lead) {
            if (demo) {
                if (rows.find(row => row.owner_id === owner && row.npi === lead.npi)) {
                    throw { code: '23505', message: 'Already saved' };
                }
                const now = new Date().toISOString();
                const row = { ...lead, owner_id: owner, id: randomUUID(), created_at: now, updated_at: now };
                rows.unshift(row);
                return hideOwner(row);
            }
            const result = await connect().from('leads')
                .insert({ ...lead, owner_id: owner }).select(columns).single();
            return check(result);
        },
        async update(owner, id, changes) {
            const updated = { ...changes, updated_at: new Date().toISOString() };
            if (demo) {
                const row = rows.find(r => r.id === id && r.owner_id === owner);
                if (!row) return null;
                Object.assign(row, updated);
                return hideOwner(row);
            }
            const result = await connect().from('leads').update(updated)
                .eq('owner_id', owner).eq('id', id).select(columns).maybeSingle();
            return check(result);
        },
        async remove(owner, id) {
            if (demo) {
                const index = rows.findIndex(r => r.id === id && r.owner_id === owner);
                if (index < 0) return false;
                rows.splice(index, 1);
                return true;
            }
            const result = await connect().from('leads').delete()
                .eq('owner_id', owner).eq('id', id).select('id').maybeSingle();
            return Boolean(check(result));
        }
    };
}

function hideOwner(row) {
    const copy = { ...row };
    delete copy.owner_id;
    return copy;
}

module.exports = { makeLeadStore };
