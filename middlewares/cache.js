// HTTP caching. Many answers need a login, so none may be kept by a shared cache
// (a proxy or CDN between us and the browser): it could give it to someone who is not logged in.
//   noStore    -> nobody keeps it (the default for /api)
//   revalidate -> only the visitor's own browser keeps it, and it asks us again each time.
//                 so a change by an admin shows right away, and Express answers a small 304 if nothing changed (ETag)

function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

function revalidate(req, res, next) {
  if (req.method === 'GET') res.setHeader('Cache-Control', 'private, no-cache');
  next();
}

module.exports = { noStore, revalidate };
