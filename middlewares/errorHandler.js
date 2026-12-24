// Error-handling middleware -- Express knows it is one because it takes 4 arguments.
// Express 5 sends here any error thrown in an async controller,
// so every error reaches the client as JSON: { "error": "message" }

// PostgreSQL error codes we can explain to the client
const PG_ERRORS = {
  23503: { status: 400, message: 'A referenced id does not exist (check the ids you sent)' },
  23505: { status: 409, message: 'This record already exists (an email, slug or name is already used)' },
  23514: { status: 400, message: 'A value is out of the allowed range' },
  22001: { status: 400, message: 'A text is too long for this field' },
  22021: { status: 400, message: 'The text has characters that cannot be saved' },
  22003: { status: 400, message: 'A number is too big for this field' },
};

function errorHandler(err, req, res, next) {
  // the body sent is not valid JSON (thrown by express.json())
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }
  // the body is bigger than the limit set in app.js
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large' });
  }

  const pgError = PG_ERRORS[err.code];
  if (pgError) {
    return res.status(pgError.status).json({ error: pgError.message });
  }

  // Express and express.json() mark the visitor's mistakes with a 4xx status (e.g. a broken % in the URL)
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'The request is not valid' });
  }

  // anything else is a bug or a database problem: log it, don't show the details to the client
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}

module.exports = errorHandler;
