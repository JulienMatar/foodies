// online, a request passes through Cloudflare, then the host's own machines, before it reaches our server.
// each one adds the address it saw to the X-Forwarded-For header. Express reads that list from the end,
// skips the addresses below, and the first other one is the visitor (req.ip, used by the rate limits).
// an address the visitor invents is further left in the list, so it is never used.

const PRIVATE = ['loopback', 'linklocal', 'uniquelocal', '100.64.0.0/10']; // the host's internal network

// https://www.cloudflare.com/ips/ (they rarely change)
const CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32',
];

module.exports = [...PRIVATE, ...CLOUDFLARE];
