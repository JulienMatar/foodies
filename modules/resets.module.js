const pool = require('./db');

// "Forgot your password?": the codes we emailed. Works like signups.module.js: each request has its own row and its own code

const MAX_TRIES = 5;

async function create({ id, userId, code_hash }) {
  await pool.query("DELETE FROM password_resets WHERE created_at < NOW() - INTERVAL '1 day'");
  await pool.query('INSERT INTO password_resets (id, user_id, code_hash) VALUES ($1, $2, $3)', [id, userId, code_hash]);
}

// how many codes this account received in the last day
async function countRecent(userId) {
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM password_resets WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 day'",
    [userId]
  );
  return rows[0].n;
}

// counts one try and gives the row back, or undefined if it is unknown, older than 15 minutes, or tried 5 times
async function useTry(id) {
  const { rows } = await pool.query(
    `UPDATE password_resets SET tries = tries + 1
     WHERE id = $1 AND tries < $2 AND created_at > NOW() - INTERVAL '15 minutes'
     RETURNING *`,
    [id, MAX_TRIES]
  );
  return rows[0];
}

async function removeByUser(userId) {
  await pool.query('DELETE FROM password_resets WHERE user_id = $1', [userId]);
}

module.exports = { create, countRecent, useTry, removeByUser };
