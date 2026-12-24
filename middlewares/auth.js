// access control for the routes
//   signInGate   -> every /api route needs a login, except the few in OPEN_ROUTES
//   requireUser  -> 401 if nobody is logged in; otherwise req.user = { id, role }
//   requireAdmin -> 403 if the logged-in user is not an admin (use it after requireUser)

const { COOKIE_NAME, readToken, tokenVersion } = require('../utils/helper1');
const usersModule = require('../modules/users.module');

// the routes needed to sign in (/api/health is answered before the gate, in app.js).
// a new route is private unless it is added here
const OPEN_ROUTES = new Set([
  'POST /auth/register',
  'POST /auth/verify',
  'GET /auth/email/status',
  'POST /auth/forgot',
  'POST /auth/reset',
  'POST /auth/login',
  'GET /auth/google',
  'GET /auth/google/status',
  'GET /auth/google/callback',
]);

// the account is read again from the database, so a login stops working right away when
// the account is deleted, the role changes, or token_version changes (logout, new password)
async function requireUser(req, res, next) {
  if (req.user) return next(); // already checked by the gate

  const token = req.cookies?.[COOKIE_NAME];
  const payload = token && readToken(token);
  const user = payload && (await usersModule.findById(payload.id));
  if (!user || payload.version !== tokenVersion(user)) return res.status(401).json({ error: 'You need to log in' });

  req.user = { id: user.id, role: user.role };
  next();
}

function signInGate(req, res, next) {
  if (OPEN_ROUTES.has(`${req.method} ${req.path}`)) return next();
  return requireUser(req, res, next);
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  next();
}

module.exports = { signInGate, requireUser, requireAdmin };
