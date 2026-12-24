const pool = require('./db');

// sign-ups waiting for the code we sent by email. The account is created in users only once the code is right,
// so every row of users with a password belongs to someone who could read that email.
// each sign-up has its own row: if a stranger registers with your email too, your code still opens YOUR sign-up only

const MAX_TRIES = 5;

async function create({ id, name, email, password_hash, code_hash }) {
  // the old ones are useless: don't keep people's data for nothing
  await pool.query("DELETE FROM pending_signups WHERE created_at < NOW() - INTERVAL '1 hour'");
  await pool.query(
    `INSERT INTO pending_signups (id, name, email, password_hash, code_hash)
     VALUES ($1, $2, LOWER($3), $4, $5)`,
    [id, name, email, password_hash, code_hash]
  );
}

// how many codes this email received in the last hour
async function countRecent(email) {
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM pending_signups WHERE email = LOWER($1) AND created_at > NOW() - INTERVAL '1 hour'",
    [email]
  );
  return rows[0].n;
}

// counts one try and gives the sign-up back, or undefined if it is unknown, older than 15 minutes, or tried 5 times.
// one single UPDATE: many guesses sent at the same moment can't get more than 5 tries
async function useTry(id) {
  const { rows } = await pool.query(
    `UPDATE pending_signups SET tries = tries + 1
     WHERE id = $1 AND tries < $2 AND created_at > NOW() - INTERVAL '15 minutes'
     RETURNING *`,
    [id, MAX_TRIES]
  );
  return rows[0];
}

async function remove(id) {
  await pool.query('DELETE FROM pending_signups WHERE id = $1', [id]);
}

async function removeByEmail(email) {
  await pool.query('DELETE FROM pending_signups WHERE email = LOWER($1)', [email]);
}

module.exports = { create, countRecent, useTry, remove, removeByEmail };
