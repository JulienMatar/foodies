// brings an existing database up to date without deleting anything (db:setup deletes all the data).
//   npm run db:update
// safe to run again: it only adds what is missing. Online (Neon): set DATABASE_URL first, see the README.

try {
  process.loadEnvFile();
} catch {
  // no .env file: the variables come from the host
}

// token_version: see db/schema.sql
const UPDATES = ['ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0'];

async function updateDatabase(pool) {
  for (const sql of UPDATES) await pool.query(sql);
}

if (require.main === module) {
  const pool = require('../modules/db');
  updateDatabase(pool)
    .then(() => console.log('The database is up to date'))
    .catch((err) => {
      console.error('Database update failed:', err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

module.exports = { updateDatabase };
