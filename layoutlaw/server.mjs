import { accountId, library } from './accounts.mjs';
import { hosted, beginLogin, finishLogin, cloudLibrary, sessionFor, cloudMemory } from './supabase.mjs';
import { signedIn, translate } from './codex.mjs';
import { coere } from './coere.mjs';
import { agentRead, handleProfile } from './profile.mjs';
import { forgetProfile, profileId, translateTurn } from './memory-profile.mjs';
import { proveRange } from './ranges.mjs';
import { proveSamples } from './samples.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { projectCSS, verify } from './check.mjs';

import { interpretRule } from './public/rule.mjs';

const externalPage = process.env.LAYOUTLAW_PAGE;
const externalSheet = process.env.LAYOUTLAW_STYLESHEET;
if (Boolean(externalPage) !== Boolean(externalSheet)) {
  throw new Error('Set LAYOUTLAW_PAGE and LAYOUTLAW_STYLESHEET together.');
}
if (externalPage && (!externalPage.startsWith('/') || new URL(externalPage, 'http://localhost').origin !== 'http://localhost')) {
  throw new Error('Use a same-origin route such as /checkout for LAYOUTLAW_PAGE.');
}
const assets = new Map([
  ['/', [externalPage ? 'index.html' : 'landing.html', 'text/html']],
  ['/checker',['hunt.html','text/html']], ['/guide',['guide.html','text/html']],
  ['/landing.css',['landing.css','text/css']], ['/landing.mjs',['landing.mjs','text/javascript']],
  ['/account.mjs',['account.mjs','text/javascript']], ['/account.css',['account.css','text/css']],
  ['/agent-instructions.md',['agent-instructions.md','text/markdown']],
  ['/library.mjs',['library.mjs','text/javascript']], ['/memory.mjs',['memory.mjs','text/javascript']],
  ['/standards.mjs',['standards.mjs','text/javascript']], ['/personal.mjs',['personal.mjs','text/javascript']],
  ['/hunt.css', ['hunt.css', 'text/css']], ['/hunt.mjs', ['hunt.mjs', 'text/javascript']],
  ['/constraints.mjs', ['constraints.mjs', 'text/javascript']], ['/puzzle.mjs', ['puzzle.mjs', 'text/javascript']], ['/style.css', ['style.css', 'text/css']],
  ['/rule.mjs', ['rule.mjs', 'text/javascript']], ['/resolve.mjs', ['resolve.mjs', 'text/javascript']],
  ['/app.mjs', ['app.mjs', 'text/javascript']], ['/model.mjs', ['model.mjs', 'text/javascript']],
  ['/checkout.layout.css', ['checkout.layout.css', 'text/css']],
  ['/demo', ['demo.html', 'text/html']], ['/demo.css', ['demo.css', 'text/css']],
  ['/demo.layout.css', ['demo.layout.css', 'text/css']],
  ['/checkout.html', ['checkout.html', 'text/html']],
]);
const server = createServer(async (req, res) => {
  function send(status, mime, body) {
    res.writeHead(status, { 'Content-Type': mime + '; charset=utf-8', 'Cache-Control': 'no-store' }).end(body);
  }
  try {
    const url = new URL(req.url, 'http://localhost');
    const challenge = ['/profile','/agent/context','/translate', '/observations', '/status', '/library', '/memory/forget', '/auth/start', '/auth/callback'].includes(url.pathname);
    if (challenge && (externalPage || !['127.0.0.1:' + server.address().port, 'localhost:' + server.address().port].includes(req.headers.host))) {
      return send(403, 'text/plain', 'Open the challenge on localhost.');
    }
    if (hosted && req.method === 'GET' && url.pathname === '/agent/context') {
      const context = await agentRead(req.headers.authorization);
      return context ? send(200,'application/json',JSON.stringify(context)) : send(401,'text/plain','Invalid or expired agent key.');
    }
    if (hosted && req.method === 'GET' && url.pathname === '/auth/callback') {
      const ok = await finishLogin(req, res, url.searchParams.get('code')).catch(()=>false);
      res.writeHead(303, {Location:ok ? '/checker?login=ok' : '/checker?login=failed',
        'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).end();
      return;
    }
    if (req.method === 'GET' && url.pathname === '/status') {
      return send(200, 'application/json', JSON.stringify({ codex: await signedIn(), memory: Boolean(coere) }));
    }
    if (req.method === 'GET' && url.pathname === '/site') {
      return send(200, 'application/json', JSON.stringify({
        page: externalPage || './demo', stylesheet: externalSheet || 'layoutlaw/public/demo.layout.css',
        project: !externalPage,
      }));
    }
    if (req.method === 'POST' && (url.pathname === '/check' || challenge)) {
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) {
        return send(403, 'text/plain', 'Open the local LayoutLaw page to check a rule.');
      }
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return send(415, 'text/plain', 'Send the rule as JSON.');
      }
      let body = '';
      for await (const part of req) {
        body += part;
        if (body.length > (url.pathname === '/observations' ? 100000 : 4096)) return send(413, 'text/plain', 'Rule is too long.');
      }
      let data;
      try { data = JSON.parse(body); } catch { return send(400, 'text/plain', 'Invalid JSON.'); }
      if (hosted && url.pathname === '/auth/start') {
        if (req.headers.origin !== 'http://' + req.headers.host) return send(403,'text/plain','Open the local checker.');
        try { return send(200,'application/json', JSON.stringify(await beginLogin(req,res,data))); }
        catch (error) { return send(422,'text/plain',error.status === 429 ? 'Wait a minute before requesting another link.' : 'Could not start sign-in. Please try again.'); }
      }
      if (url.pathname === '/profile') {
        if (!hosted) return send(503,'text/plain','Connect Supabase to sync standards.');
        try {
          const [status,result] = await handleProfile(req,res,data);
          return status===200 ? send(200,'application/json',JSON.stringify(result)) : send(status,'text/plain',result);
        } catch { return send(422,'text/plain','Could not update your profile. Reload and retry.'); }
      }
      if (url.pathname === '/library') {
        try {
          const result = hosted ? await cloudLibrary(req,res,data) : library(req,res,data);
          if (result.id) result.memory = Boolean(coere);
          return send(200,'application/json',JSON.stringify(result));
        }
        catch (error) { return send(422,'text/plain',error.code ? 'Could not access account storage.' : error.message); }
      }
      // A stale tab must not send a rule to another account's memory.
      if (['/translate','/memory/forget'].includes(url.pathname)) {
        const session = hosted ? await sessionFor(req,res) : null;
        const active = hosted ? session?.user.id ?? null : accountId(req);
        if (data?.account !== undefined && data.account !== active)
          return send(409,'text/plain','Account changed. Reload the checker.');
        if (session && coere) {
          req.cloudMemory = await cloudMemory(session).catch(()=>null);
          if (!req.cloudMemory && url.pathname === '/memory/forget')
            return send(200,'application/json',JSON.stringify({deleted:false}));
        }
      }
      if (url.pathname === '/memory/forget') {
        const deleted = await forgetProfile(req, res).catch(() => false);
        return send(200, 'application/json', JSON.stringify({ deleted }));
      }
      if (url.pathname === '/translate') {
        if (typeof data?.rule !== 'string' || !data.rule.trim() || data.rule.length > 400) {
          return send(422, 'text/plain', 'Enter a rule of up to 400 characters.');
        }
        const abort = new AbortController();
        res.on('close', () => { if (!res.writableEnded) abort.abort(); });
        try {
          const translation = await translateTurn(req, res, data.rule, abort.signal, translate);
          return send(200, 'application/json', JSON.stringify(translation));
        } catch (error) {
          const message = error.stderr || error.killed || error.code
            ? 'Codex could not finish this request. Retry or use a hint rule offline.'
            : error.message;
          return send(503, 'text/plain', message);
        }
      }
      if (url.pathname === '/observations') {
        try {
          const report = await proveSamples(data?.tokens, data?.rows);
          if (report.ok) {
            report.range = await proveRange(data.tokens,data.repairs,data.rows,report.failures);
          }
          return send(200, 'application/json', JSON.stringify(report));
        } catch {
          return send(422, 'text/plain', 'Lean could not check those measurements.');
        }
      }
      const rule = interpretRule(data?.rule, !externalPage);
      if (!rule || typeof data?.fixed !== 'boolean') {
        return send(422, 'text/plain', 'Try the suggested rule for this site.');
      }
      if (!data.bindings && (rule.control !== (externalPage ? 'buy' : 'verify') || rule.other !== (externalPage ? 'banner' : 'footer'))) {
        return send(422, 'text/plain', 'Resolve this rule against the rendered page first.');
      }
      return send(200, 'application/json', JSON.stringify({
        interpretation: `The “${rule.control}” control and ${rule.other} must have disjoint rectangles. Their edges may touch.`,
        ...await verify(data.fixed, externalSheet || projectCSS, rule, data.bindings),
      }));
    }
    const asset = assets.get(url.pathname);
    if (req.method !== 'GET' || !asset) return send(404, 'text/plain', 'Unknown route.');
    if (['/','/checker'].includes(url.pathname) && !externalPage) profileId(req, res);
    send(200, asset[1], await readFile(new URL('./public/' + asset[0], import.meta.url)));
  } catch (error) { send(500, 'text/plain', error.message); }
});
server.listen(Number(process.env.PORT || 4178), '127.0.0.1', () =>
  console.info('LayoutLaw running at http://127.0.0.1:' + server.address().port));
