#!/usr/bin/env node
// Local verification for plugforms-mcp (job 5b466399dd236a899c2667a48127ed9b, piece 2 of 3).
// 1) Spawns the real server over stdio; asserts initialize + tools/list = exactly 4 tools.
// 2) Calls all 4 tool handlers against a local mock implementing the PlugForms API spec.
// 3) Asserts error paths. Exits 0 only if every check passes.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let passed = 0, failed = 0;
const ok = (cond, label) => { if (cond) { passed++; console.log(`PASS ${label}`); } else { failed++; console.log(`FAIL ${label}`); } };

// ---------- mock PlugForms API ----------
const SITES = { mocksite01: { name: 'Mock Co', domain: 'mock.example', api_key: 'mk123', business_facts: { business_name: 'Mock Co' }, form_endpoint: 'https://plugforms.test/f/mocksite01', inbox_url: 'https://plugforms.test/inbox/mocksite01' } };
const LEADS = { mocksite01: [{ id: 'lead0001aa', name: 'Jane', email: 'j@x.co', phone: '555', message: 'hi', find_us: 'ChatGPT', status: 'New', created_at: '2026-12-09' }] };
const SNIPPET = '<form action="https://plugforms.test/f/mocksite01" method="post"><input name="name"></form>';

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const key = u.searchParams.get('key');
  const seg = u.pathname.split('/').filter(Boolean); // api | <res> | site_id
  const j = (body, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.method === 'POST' && u.pathname === '/api/sites') {
    const body = await new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(JSON.parse(d || '{}'))); });
    const id = 'new' + Math.random().toString(36).slice(2, 10);
    return j({ ok: true, site_id: id, api_key: 'k_' + id, form_endpoint: `https://plugforms.test/f/${id}`, inbox_url: `https://plugforms.test/inbox/${id}`, next_steps: ['paste the snippet', 'commit the ai files'], form_snippet: SNIPPET.replace('mocksite01', id) });
  }
  const site_id = seg[2];
  if (!SITES[site_id]) return j({ ok: false, error: 'Unknown site_id', how_to_fix: 'Check site_id or call create_site again' }, 404);
  if (key !== SITES[site_id].api_key) return j({ ok: false, error: 'Invalid API key', how_to_fix: 'Use the api_key returned by create_site' }, 403);
  if (req.method === 'GET' && seg[1] === 'form-snippet') return j({ ok: true, html: SNIPPET });
  if (req.method === 'GET' && seg[1] === 'ai-files') return j({ ok: true, llms_txt: '# Mock Co\nllms body', ai_info_html: '<html>ai-info</html>', robots_txt: 'User-agent: *\nAllow: /' });
  if (req.method === 'GET' && seg[1] === 'leads') return j({ ok: true, count: LEADS[site_id].length, leads: LEADS[site_id] });
  return j({ ok: false, error: 'Unknown route — see /llms.txt' }, 404);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
console.log(`mock API on 127.0.0.1:${PORT}`);

// ---------- MCP client over stdio ----------
const child = spawn('node', [path.join(HERE, 'index.mjs')], { env: { ...process.env, PLUGFORMS_BASE: `http://127.0.0.1:${PORT}` } });
const rl = createInterface({ input: child.stdout });
const pending = new Map();
let nextId = 1;
rl.on('line', (line) => { try { const m = JSON.parse(line); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } } catch {} });
const rpc = (method, params) => new Promise((resolve) => { const id = nextId++; pending.set(id, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const exitErr = (msg) => { console.error(msg); child.kill(); server.close(); process.exit(1); };

const init = await Promise.race([rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'verify', version: '0' } }), new Promise((_, rej) => setTimeout(() => rej(new Error('initialize timeout — server did not start cleanly')), 15000))]);
ok(init?.result?.serverInfo?.name === 'plugforms-mcp', `server starts cleanly, serverInfo.name=${init?.result?.serverInfo?.name}`);
await rpc('notifications/initialized', {});

const list = await Promise.race([rpc('tools/list', {}), new Promise((_, rej) => setTimeout(() => rej(new Error('tools/list timeout')), 15000))]);
const names = (list?.result?.tools || []).map(t => t.name).sort();
ok(JSON.stringify(names) === JSON.stringify(['create_site', 'generate_ai_files', 'get_form_snippet', 'list_leads']), `tools/list returns exactly the 4 tools: ${names.join(', ')}`);
ok((list?.result?.tools || []).every(t => Object.keys(t.inputSchema?.properties || {}).length > 0), 'all tools have self-documenting input schemas');

const call = async (name, args) => (await rpc('tools/call', { name, arguments: args }))?.result?.content?.[0]?.text || '';

// create_site
let t = await call('create_site', { name: 'Fresh Co', domain: 'fresh.example', business_facts: { business_name: 'Fresh Co' }, notify_target: 'a@b.co' });
ok(t.includes('site_id:') && t.includes('api_key:') && t.includes('form_snippet'), 'create_site handler → deterministic provisioning output with snippet');
const newId = (t.match(/site_id: (\S+)/) || [])[1];

// get_form_snippet (good + error path)
t = await call('get_form_snippet', { site_id: 'mocksite01', api_key: 'mk123' });
ok(t.includes('<form') && t.includes('mocksite01'), 'get_form_snippet handler → returns copy-paste HTML form');
t = await call('get_form_snippet', { site_id: 'nosuchsite', api_key: 'x' });
ok(t.startsWith('ERROR:') && t.includes('how_to_fix') === false && /Fix:/.test(t), 'get_form_snippet error path → ERROR + Fix guidance');

// generate_ai_files
t = await call('generate_ai_files', { site_id: 'mocksite01', api_key: 'mk123' });
ok(t.includes('llms.txt') && t.includes('ai-info.html') && t.includes('robots.txt') && t.includes('# Mock Co'), 'generate_ai_files handler → llms.txt + ai-info.html + robots.txt');

// list_leads
t = await call('list_leads', { site_id: 'mocksite01', api_key: 'mk123' });
ok(t.includes('1 lead(s)') && t.includes('Jane') && t.includes('[New]'), 'list_leads handler → deterministic lead listing');

console.log(`\n${passed} passed, ${failed} failed`);
child.kill(); server.close();
process.exit(failed ? 1 : 0);
