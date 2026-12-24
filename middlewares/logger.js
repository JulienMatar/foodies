// logs the HTTP method and path of each incoming request to the console.
// the path only, not what follows "?": it can hold a Google sign-in code or the visitor's position (near=)
function logger(req, res, next) {
  // quiet during npm test, so the test results stay readable
  if (process.env.NODE_ENV !== 'test') console.log(`${req.method} ${req.path}`);
  next();
}

module.exports = logger;
