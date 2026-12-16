// TEMPORARY (preview only): says why the Kit lookup fails, without revealing any key. Delete before merging.
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (process.env.VERCEL_ENV === 'production') return res.status(404).json({});
  const key = process.env.KIT_API_KEY || '';
  const out = {
    kitKeySet: key.length > 0,
    kitKeyLength: key.trim().length,
    kitKeyEndsWith0380: key.trim().endsWith('0380'),
    kitKeySameAsTurnstileSecret: !!key && key.trim() === (process.env.TURNSTILE_SECRET_KEY || '').trim(),
    kitKeyLooksLikeTurnstileKey: key.trim().startsWith('0x'),
    kitKeyHasSpaces: key !== key.trim(),
    turnstileSecretSet: !!process.env.TURNSTILE_SECRET_KEY
  };
  try {
    const r = await fetch('https://api.kit.com/v4/subscribers?status=all&email_address=' +
      encodeURIComponent('howdy+vaulttest@dandydesign.ca'), {
      headers: { 'X-Kit-Api-Key': key.trim(), Accept: 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    out.kitHttpStatus = r.status;
    const data = await r.json().catch(() => null);
    out.testSubscriberState = data && data.subscribers && data.subscribers[0] ? data.subscribers[0].state : null;
    if (!r.ok && data) out.kitError = data.errors || data.error || null;
  } catch (e) {
    out.kitFetchError = String(e && e.message || e);
  }
  res.status(200).json(out);
};
