// helper6: the emails we send (the 6-digit code of a new account or a forgotten password), with Brevo
// https://developers.brevo.com/reference/send-transac-email
//
// we call their API with fetch (no extra package). Render's free plan blocks the usual email ports (SMTP),
// but an https API works. The key stays on the server (BREVO_API_KEY).

const crypto = require('crypto');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

// without a key and a sender, new accounts are created right away, without a code,
// and a forgotten password can't be changed
const emailIsOn = () => Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);

// 6 digits, from crypto (Math.random can be guessed)
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

// we save this and not the code. 6 digits are quick to try one by one, so the hash also needs
// our secret: a stolen copy of the database is not enough to find the codes
const hashCode = (id, code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${id}:${code}`).digest('hex');

// row = a row of pending_signups or password_resets
function codeIsRight(row, code) {
  return crypto.timingSafeEqual(Buffer.from(row.code_hash, 'hex'), Buffer.from(hashCode(row.id, code), 'hex'));
}

// throws if Brevo refuses. The name typed in the form is NOT in the email: anyone can type anything there,
// and we would be sending their message to a stranger
// isReset = true: the email for a forgotten password
async function sendCode(email, code, isReset = false) {
  const ignore = isReset ? 'If you did not ask for a new password, ignore this email: nothing changed.' : 'If you did not ask for an account, ignore this email.';
  const res = await fetch(BREVO_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Foodies', email: process.env.MAIL_FROM },
      to: [{ email }],
      subject: isReset ? 'Your Foodies code for a new password' : 'Your Foodies code',
      textContent: `Ahla w sahla!\n\nYour Foodies code is ${code}\n\nType it on the site within 15 minutes. ${ignore}`,
      htmlContent: `<p>Ahla w sahla!</p><p>Your Foodies code is</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>Type it on the site within 15 minutes. ${ignore}</p>`,
    }),
  });
  if (!res.ok) {
    const why = await res.json().catch(() => ({}));
    throw new Error(`Brevo answered ${res.status} ${why.code || ''}`); // never the key or the email address
  }
}

module.exports = { emailIsOn, newCode, hashCode, codeIsRight, sendCode };
