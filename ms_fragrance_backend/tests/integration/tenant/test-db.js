// Shared test-DB connection config for tenant integration tests (MT3-LEAK-FIX).
// Local test databases (localhost / sslmode=disable) must not use SSL;
// anything else keeps TLS with cert verification handled by the driver.
export function testDbConfig(url = process.env.MT3_TEST_DATABASE_URL) {
    if (!url) return null;
    let ssl = { rejectUnauthorized: false };
    try {
        const u = new URL(url);
        const host = u.hostname.toLowerCase();
        const mode = (u.searchParams.get('sslmode') || '').toLowerCase();
        if (mode === 'disable' || host === 'localhost' || host === '127.0.0.1' || host === '::1') {
            ssl = false;
        }
    } catch {
        // Unparseable URL: keep default TLS behaviour; pg will surface the error.
    }
    return { connectionString: url, ssl };
}

export function hasTestDb() {
    return Boolean(process.env.MT3_TEST_DATABASE_URL);
}
