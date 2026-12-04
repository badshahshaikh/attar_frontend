import database from '../../infrastructure/database/postgres-database.js';

// Reuse the single module-scope pool from the database infrastructure. Creating
// a second `new Pool(...)` here used to bypass DB_POOL_MAX/timeouts and doubled
// the connection budget, especially on serverless.
export async function checkDatabaseConnection() {
    try {
        const result = await database.query('SELECT NOW()');

        console.log(
            '[DB_DIAGNOSTIC] Connection successful:',
            result.rows[0]
        );

        return {
            connected: true,
            time: result.rows[0].now,
        };
    } catch (error) {
        console.error('[DB_DIAGNOSTIC] Connection failed:', {
            message: error.message,
            code: error.code,
        });

        throw error;
    }
}
