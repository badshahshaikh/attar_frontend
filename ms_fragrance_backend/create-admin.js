require('dotenv').config();
import bcrypt from 'bcrypt';
import { query, closeDb, initializeDatabase } from './src/db.js';

// Store for the new admin (P0-06 leftover fix): --store <slug> or
// --store=<slug> wins, then ADMIN_STORE_SLUG, defaulting to 'ms-fragrance'
// (store 1). Users carry store_id since migration 010; inserting NULL made
// scoped login lookups miss the row.
function parseStoreSlug(argv = process.argv.slice(2), env = process.env) {
    for (let i = 0; i < argv.length; i += 1) {
        if (argv[i].startsWith('--store=')) return argv[i].slice('--store='.length) || 'ms-fragrance';
        if (argv[i] === '--store' && argv[i + 1]) return argv[i + 1];
    }
    return env.ADMIN_STORE_SLUG || 'ms-fragrance';
}

async function createAdmin() {
    try {
        const username = process.env.ADMIN_USERNAME;
        const email = process.env.ADMIN_EMAIL;
        const password = process.env.ADMIN_PASSWORD;

        if (!username || !email || !password) {
            console.error('Error: ADMIN_USERNAME, ADMIN_EMAIL, and ADMIN_PASSWORD environment variables are required.');
            process.exit(1);
        }

        await initializeDatabase();

        const storeSlug = parseStoreSlug();
        const storeResult = await query('SELECT id, slug FROM stores WHERE slug = $1', [storeSlug]);
        if (!storeResult.rows[0]) {
            console.error(`Error: Store not found for slug '${storeSlug}'. Create the store first or pass --store <slug>.`);
            process.exit(1);
        }
        const storeId = storeResult.rows[0].id;

        const existingUser = await query('SELECT * FROM users WHERE (username = $1 OR email = $2) AND store_id = $3', [username, email, storeId]);

        if (existingUser.rows.length > 0) {
            console.error('Error: A user with this username or email already exists in this store.');
            process.exit(1);
        }

        const saltRounds = 10;
        const passwordHash = await bcrypt.hash(password, saltRounds);

        const result = await query(
            'INSERT INTO users (username, email, password_hash, role, store_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, store_id',
            [username, email, passwordHash, 'admin', storeId]
        );

        console.log('Admin created successfully:');
        console.log(`username: ${result.rows[0].username}`);
        console.log(`email: ${result.rows[0].email}`);
        console.log(`store: ${storeSlug} (id=${result.rows[0].store_id})`);
    } catch (error) {
        console.error('Error creating admin:', error);
    } finally {
        await closeDb();
    }
}

createAdmin();
