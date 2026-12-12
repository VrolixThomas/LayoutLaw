import { beginLogin, finishLogin, cloudLibrary, hosted } from '../supabase.mjs';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  const site = process.env.SITE_URL;
  if (!hosted || !site) return res.status(503).send('Accounts are unavailable.');
  if ('https://'+req.headers.host !== site) return res.redirect(303,site+'/checker');
  const {op,code} = req.query;
  if (op === 'callback' && req.method === 'GET') {
    const ok = typeof code === 'string' && await finishLogin(req,res,code).catch(()=>false);
    return res.redirect(303,ok ? '/checker?login=ok' : '/checker?login=failed');
  }
  if (req.method !== 'POST' || req.headers.origin !== site) return res.status(403).send('Open the LayoutLaw checker.');
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return res.status(415).send('Expected JSON.');
  try {
    const data = req.body;
    if (!data || typeof data !== 'object' || JSON.stringify(data).length > 4096) return res.status(400).send('Invalid request.');
    if (op === 'start' && data.provider === 'github') return res.json(await beginLogin(req,res,data));
    if (op === 'library') return res.json(await cloudLibrary(req,res,data));
    return res.status(400).send('Unsupported request.');
  } catch {
    return res.status(422).send('Could not access your account. Reload and try again.');
  }
}
