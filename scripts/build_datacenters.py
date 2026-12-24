"""Builds api/_datacenters.json: the address ranges of big hosting companies, so a visit from a rented server with no
scroll or click counts as a bot. Source: ipverse/asn-ip on GitHub (public routing data). Refresh about once a year:
    python3 scripts/build_datacenters.py
Left out on purpose: VPN and private relay networks (Cloudflare, Fastly, Akamai, M247, Datacamp), where real people browse from.
"""
import base64, datetime, ipaddress, json, os, struct, urllib.request
ASNS = {16509: 'Amazon', 14618: 'Amazon', 396982: 'Google Cloud', 15169: 'Google', 8075: 'Microsoft', 31898: 'Oracle', 14061: 'DigitalOcean',
        63949: 'Linode', 20473: 'Vultr', 24940: 'Hetzner', 213230: 'Hetzner', 212317: 'Hetzner', 16276: 'OVH', 12876: 'Scaleway', 51167: 'Contabo',
        40021: 'Contabo', 45102: 'Alibaba', 132203: 'Tencent', 136907: 'Huawei', 60781: 'Leaseweb', 28753: 'Leaseweb', 30633: 'Leaseweb',
        36352: 'ColoCrossing', 53667: 'FranTech', 19318: 'InterServer', 26496: 'GoDaddy', 47583: 'Hostinger', 197540: 'netcup', 8560: 'IONOS',
        8100: 'QuadraNet', 23470: 'ReliableSite', 63023: 'GTHost', 32244: 'Liquid Web', 29802: 'Hivelocity', 36351: 'IBM Cloud'}
URL = 'https://raw.githubusercontent.com/ipverse/asn-ip/master/as/%d/ipv%d-aggregated.txt'
def nets(v):
    for asn in ASNS:
        try: text = urllib.request.urlopen(URL % (asn, v), timeout=30).read().decode()
        except urllib.error.HTTPError as e:
            if e.code == 404: print('no list for', asn, ASNS[asn], 'v%d' % v); continue
            raise
        for line in text.splitlines():
            if line and line[0] != '#': yield ipaddress.ip_network(line.strip())
def ranges(v):
    shift = 0 if v == 4 else 64  # IPv6: the first half of the address is the network
    out = []
    for n in ipaddress.collapse_addresses(nets(v)):
        a, b = int(n.network_address) >> shift, int(n.broadcast_address) >> shift
        if out and a <= out[-1][1] + 1: out[-1][1] = max(b, out[-1][1])
        else: out.append([a, b])
    return base64.b64encode(b''.join(struct.pack('>II' if v == 4 else '>QQ', a, b) for a, b in out)).decode(), len(out)
v4, n4 = ranges(4); v6, n6 = ranges(6)
path = os.path.join(os.path.dirname(__file__), '..', 'api', '_datacenters.json')
json.dump({'_about': 'Built by scripts/build_datacenters.py. Sorted start and end pairs.', 'built': datetime.date.today().isoformat(), 'v4': v4, 'v6': v6}, open(path, 'w'))
print(n4, 'IPv4 ranges,', n6, 'IPv6 ranges,', os.path.getsize(path) // 1024, 'KB')
