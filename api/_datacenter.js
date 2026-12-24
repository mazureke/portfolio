// Is this address a rented server (Amazon, Google Cloud, Hetzner…)? Checked in memory; only the yes or no is stored.
// A visit from one with no scroll, tap or key counts as a bot (BASE in api/analytics/report.js). One that does something
// still counts, since some people browse through a work network that lives there.
const net = require('net');
let lists = null;
function load() {
  if (lists) return lists;
  const d = require('./_datacenters.json'), v4 = Buffer.from(d.v4, 'base64'), v6 = Buffer.from(d.v6, 'base64');
  return (lists = { 4: { n: v4.length / 8, lo: i => v4.readUInt32BE(i * 8), hi: i => v4.readUInt32BE(i * 8 + 4) },
    6: { n: v6.length / 16, lo: i => v6.readBigUInt64BE(i * 16), hi: i => v6.readBigUInt64BE(i * 16 + 8) } });
}
function v4Number(ip) { return ip.split('.').reduce((t, x) => t * 256 + Number(x), 0); }
function v6Network(ip) { // the first four groups, as one number
  const [head, tail] = ip.split('%')[0].split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const groups = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return groups.slice(0, 4).reduce((t, g) => (t << 16n) + BigInt(parseInt(g || '0', 16)), 0n);
}
function isDatacenter(ip) {
  ip = String(ip || '').trim().replace(/^::ffff:(?=\d+\.)/i, '');
  const v = net.isIP(ip);
  if (!v) return false;
  try {
    const l = load()[v], x = v === 4 ? v4Number(ip) : v6Network(ip);
    let a = 0, b = l.n - 1;
    while (a <= b) { const m = (a + b) >> 1; if (x < l.lo(m)) b = m - 1; else if (x > l.hi(m)) a = m + 1; else return true; }
  } catch (e) { console.error('data centre check failed:', e.message); }
  return false;
}
module.exports = { isDatacenter };
