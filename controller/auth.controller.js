const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const usersModule = require('../modules/users.module');
const signupsModule = require('../modules/signups.module');
const resetsModule = require('../modules/resets.module');
const { COOKIE_OPTIONS, setLoginCookie, clearLoginCookie, publicUser } = require('../utils/helper1');
const { emailIsOn, newCode, hashCode, codeIsRight, sendCode } = require('../utils/helper6');

// bcrypt "cost": the hash is computed 2^10 times, slow on purpose so stolen hashes are hard to crack
const SALT_ROUNDS = 10;

const RESETS_PER_DAY = 5;
const CODES_PER_HOUR = 5; // for one email address, so nobody can fill a stranger's inbox

// POST /api/auth/register { name, email, password }
// sends a code to the email and answers 202 { signup }: the account is created by /verify.
// if emails are not set up on this server, the account is created right away (201)
async function register(req, res) {
  const { name, email, password } = req.body;

  if (await usersModule.findByEmail(email)) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  // we never save the password itself, only its bcrypt hash
  const password_hash = await bcrypt.hash(password, SALT_ROUNDS);

  if (!emailIsOn()) {
    const user = await usersModule.create({ name: name.trim(), email, password_hash });
    setLoginCookie(res, user); // logged in right after creating the account
    return res.status(201).json(publicUser(user));
  }

  if ((await signupsModule.countRecent(email)) >= CODES_PER_HOUR) {
    return res.status(429).json({ error: 'We already sent several codes to this email. Try again in an hour' });
  }
  const id = crypto.randomUUID();
  const code = newCode();
  await signupsModule.create({ id, name: name.trim(), email, password_hash, code_hash: hashCode(id, code) });
  try {
    await sendCode(email, code);
  } catch (err) {
    console.error('Sign-up email not sent:', err.message);
    await signupsModule.remove(id);
    return res.status(503).json({ error: "We couldn't send the email. Check the address, or try again later" });
  }
  res.status(202).json({ signup: id });
}

// POST /api/auth/verify { signup, code } -- the code is right: create the account and log in
async function verify(req, res) {
  const { signup: id, code } = req.body;
  const signup = await signupsModule.useTry(id);
  if (!signup || !codeIsRight(signup, code)) {
    return res.status(400).json({ error: 'Wrong or expired code. Check it, or ask for a new one' });
  }

  // (if the email got an account in the meantime, the database refuses the second one: 409)
  const user = await usersModule.create(signup);
  await signupsModule.removeByEmail(signup.email);
  setLoginCookie(res, user);
  res.status(201).json(publicUser(user));
}

// POST /api/auth/login { email, password }
async function login(req, res) {
  const { email, password } = req.body;
  const user = await usersModule.findByEmail(email);

  // same message for a wrong email and a wrong password: we don't tell strangers which emails exist.
  // a Google-only account has no password_hash, so it can't log in with a password
  const ok = user && user.password_hash && (await bcrypt.compare(password, user.password_hash));
  if (!ok) return res.status(401).json({ error: 'Wrong email or password' });

  setLoginCookie(res, user);
  res.json(publicUser(user));
}

// POST /api/auth/logout -- on every device: a copied cookie stops working too
async function logout(req, res) {
  clearLoginCookie(res);
  await usersModule.endSessions(req.user.id);
  res.status(204).end();
}

// GET /api/auth/me
async function me(req, res) {
  const user = await usersModule.findById(req.user.id);
  if (!user) {
    // the account was deleted after the login
    clearLoginCookie(res);
    return res.status(401).json({ error: 'You need to log in' });
  }
  res.json(publicUser(user));
}

// ---------- a forgotten password ----------

// GET /api/auth/email/status -- { available }: the sign-in window shows "Forgot your password?" only when emails work
function emailStatus(req, res) {
  res.json({ available: emailIsOn() });
}

// POST /api/auth/forgot { email } -- emails a code, answers 202 { reset }.
// the answer is the same when nobody has this email: we don't tell strangers which emails exist
async function forgot(req, res) {
  if (!emailIsOn()) return res.status(503).json({ error: 'This server cannot send emails yet' });

  const { email } = req.body;
  const id = crypto.randomUUID();
  const user = await usersModule.findByEmail(email);
  const canSend = user && (await resetsModule.countRecent(user.id)) < RESETS_PER_DAY;
  const code = newCode();
  if (canSend) await resetsModule.create({ id, userId: user.id, code_hash: hashCode(id, code) });

  // answer first, then send: waiting for the email would show that the account exists
  res.status(202).json({ reset: id });
  if (canSend) sendCode(user.email, code, true).catch((err) => console.error('Password email not sent:', err.message));
}

// POST /api/auth/reset { reset, code, password } -- saves the new password, ends the old logins, and logs in.
// (an account made with Google gets a password too: the code proves who reads that email)
async function reset(req, res) {
  const { reset: id, code, password } = req.body;
  const row = await resetsModule.useTry(id);
  if (!row || !codeIsRight(row, code)) {
    return res.status(400).json({ error: 'Wrong or expired code. Check it, or ask for a new one' });
  }

  const user = await usersModule.setPassword(row.user_id, await bcrypt.hash(password, SALT_ROUNDS));
  await resetsModule.removeByUser(user.id); // the other codes stop working too
  setLoginCookie(res, user);
  res.json(publicUser(user));
}

// POST /api/auth/delete { confirm } -- deletes the account and everything it wrote.
// confirm = the password, or the email for an account that only uses Google
async function deleteAccount(req, res) {
  const { confirm } = req.body;
  const user = await usersModule.findById(req.user.id);

  // the site must keep an admin
  if (user.role === 'admin') return res.status(403).json({ error: 'An admin account cannot be deleted here' });

  const ok = user.password_hash
    ? await bcrypt.compare(confirm, user.password_hash)
    : confirm.trim().toLowerCase() === user.email;
  if (!ok) return res.status(403).json({ error: user.password_hash ? 'Wrong password' : 'That is not the email of this account' });

  await usersModule.remove(user.id);
  clearLoginCookie(res);
  res.status(204).end();
}

// ---------- Google sign-in (OAuth 2.0) ----------
// 1. GET /api/auth/google sends the browser to Google's sign-in page
// 2. Google sends it back to GET /api/auth/google/callback?code=...&state=...
// 3. we trade the code for the user's Google profile, then log them in with our own cookie

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
}

// GET /api/auth/google/status -- { available }: the sign-in window shows the Google button only when it works
function googleStatus(req, res) {
  res.json({ available: googleConfigured() });
}

// GET /api/auth/google
function googleStart(req, res) {
  if (!googleConfigured()) {
    // 503 Service Unavailable: the feature is off on this server (not a bug, so not a 500)
    return res.status(503).json({ error: 'Google sign-in is not set up on this server (see GOOGLE_CLIENT_ID in .env)' });
  }

  // a random "state" saved in a cookie and sent to Google: when Google comes back with the same value,
  // we know the sign-in was started here and not by another site (CSRF protection)
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('oauth_state', state, { ...COOKIE_OPTIONS, maxAge: 10 * 60 * 1000 });

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    state,
  });
  res.redirect(`${GOOGLE_AUTH_URL}?${params}`);
}

// GET /api/auth/google/callback
async function googleCallback(req, res) {
  if (!googleConfigured()) {
    // 503 Service Unavailable: the feature is off on this server (not a bug, so not a 500)
    return res.status(503).json({ error: 'Google sign-in is not set up on this server (see GOOGLE_CLIENT_ID in .env)' });
  }

  const { code, state } = req.query;
  const savedState = req.cookies?.oauth_state;
  res.clearCookie('oauth_state', COOKIE_OPTIONS);

  // Google sends ?error=access_denied when the visitor clicks Cancel
  if (req.query.error) {
    console.error('Google sign-in: Google answered', req.query.error);
    return res.status(400).json({ error: 'Google sign-in was cancelled or refused, please try again' });
  }
  if (!code || !state || state !== savedState) {
    // the state cookie is missing or different: the sign-in was not started on this site, or took too long (10 minutes)
    console.error('Google sign-in: state check failed', { hasCode: Boolean(code), hasState: Boolean(state), hasCookie: Boolean(savedState) });
    return res.status(400).json({ error: 'Google sign-in failed, please try again' });
  }

  // trade the one-time code for an access token
  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(8000), // don't wait for Google forever
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: process.env.GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) {
    // Google says why (e.g. invalid_client = wrong secret, redirect_uri_mismatch); the secret itself is never logged
    const why = await tokenRes.json().catch(() => ({}));
    console.error('Google sign-in: code exchange refused', tokenRes.status, why.error, why.error_description || '');
    return res.status(400).json({ error: 'Google sign-in failed, please try again' });
  }
  const { access_token } = await tokenRes.json();

  // ask Google who the user is: { sub (their Google id), email, email_verified, name }
  const profileRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${access_token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!profileRes.ok) {
    console.error('Google sign-in: profile request refused', profileRes.status);
    return res.status(400).json({ error: 'Google sign-in failed, please try again' });
  }
  const profile = await profileRes.json();

  if (!profile.email || !profile.email_verified) {
    return res.status(400).json({ error: 'Your Google email is not verified' });
  }

  // 1. already signed in with Google before  2. has an account with the same email (its old password stops working)
  // 3. new account
  let user = await usersModule.findByGoogleId(profile.sub);
  if (!user) {
    const existing = await usersModule.findByEmail(profile.email);
    user = existing
      ? await usersModule.linkGoogle(existing.id, profile.sub)
      : await usersModule.createWithGoogle({ name: profile.name || profile.email, email: profile.email, google_id: profile.sub });
  }

  setLoginCookie(res, user);
  res.redirect('/'); // back to the home page, now logged in
}

module.exports = {
  register, verify, login, logout, me, emailStatus, forgot, reset, deleteAccount, googleStatus, googleStart, googleCallback,
};
