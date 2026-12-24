// checks the body of POST /api/auth/register, /verify, /login, /forgot, /reset and /delete

// simple email check: something@something.something, no spaces
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const REGISTER_RULES = {
  name: { check: (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 100, message: 'name must be a non-empty string (100 characters max)' },
  email: { check: (v) => typeof v === 'string' && EMAIL.test(v) && v.length <= 255, message: 'email must be a valid email address' },
  // bcrypt ignores everything after 72 bytes, and é or an Arabic letter takes 2: count bytes, not letters
  password: { check: (v) => typeof v === 'string' && v.length >= 8 && Buffer.byteLength(v) <= 72, message: 'password must be 8 to 72 characters (accents and Arabic letters count as 2)' },
};

const VERIFY_RULES = {
  signup: { check: (v) => typeof v === 'string' && UUID.test(v), message: 'signup must be the id given by register' },
  code: { check: (v) => typeof v === 'string' && /^\d{6}$/.test(v), message: 'The code is 6 digits' },
};

// the same rules as at registration for the new password
const FORGOT_RULES = { email: REGISTER_RULES.email };
const RESET_RULES = {
  reset: { check: (v) => typeof v === 'string' && UUID.test(v), message: 'reset must be the id given by forgot' },
  code: VERIFY_RULES.code,
  password: REGISTER_RULES.password,
};
const DELETE_RULES = { confirm: { check: (v) => typeof v === 'string' && v !== '', message: 'confirm must be a string' } };

const LOGIN_RULES = {
  email: { check: (v) => typeof v === 'string' && v !== '', message: 'email must be a string' },
  password: { check: (v) => typeof v === 'string' && v !== '', message: 'password must be a string' },
};

// returns a middleware that checks the body against some rules
function checkBody(rules) {
  return (req, res, next) => {
    const body = req.body || {};

    for (const [field, rule] of Object.entries(rules)) {
      if (body[field] === undefined) return res.status(400).json({ error: `${field} is required` });
      if (!rule.check(body[field])) return res.status(400).json({ error: rule.message });
    }

    next();
  };
}

const validateRegister = checkBody(REGISTER_RULES);
const validateVerify = checkBody(VERIFY_RULES);
const validateLogin = checkBody(LOGIN_RULES);
const validateForgot = checkBody(FORGOT_RULES);
const validateReset = checkBody(RESET_RULES);
const validateDelete = checkBody(DELETE_RULES);

module.exports = { validateRegister, validateVerify, validateLogin, validateForgot, validateReset, validateDelete };
