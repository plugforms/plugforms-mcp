#!/usr/bin/env node
// plugforms-mcp — official MCP server for PlugForms (by AI Business Box).
// Exactly 4 tools: create_site, get_form_snippet, generate_ai_files, list_leads.
// Config via env: PLUGFORMS_BASE (default https://plugforms.com), PLUGFORMS_API_KEY (site key for lead/list tools).
// Published: npm @plugforms/mcp · github.com/plugforms/plugforms-mcp

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const BASE = (process.env.PLUGFORMS_BASE || 'https://plugforms.com').replace(/\/$/, '');
const API_KEY = process.env.PLUGFORMS_API_KEY || '';

async function call(path, { method = 'GET', body, key = API_KEY } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) path += (path.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(key);
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    return { ok: false, error: `Network error reaching ${BASE}: ${e.message}. Check PLUGFORMS_BASE.` };
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) {
    return { ok: false, error: j.error || `HTTP ${res.status}`, how_to_fix: j.how_to_fix || '' };
  }
  return j;
}

const server = new McpServer({ name: 'plugforms-mcp', version: '0.2.1' });

server.tool(
  'create_site',
  'Create a PlugForms site in ~2 seconds. Returns site_id, api_key, form_endpoint, inbox_url and a copy-paste HTML form snippet. No signup, no captcha, no credit card.',
  {
    name: z.string().describe('Business name, e.g. "Portfolio Homes NW"'),
    domain: z.string().optional().describe("Customer's domain, e.g. example.com"),
    business_facts: z.record(z.string()).optional().describe('Facts used to generate /llms.txt and /ai-info: business_name, cities, specialties, phone, license, tagline, answer (the one-sentence answer AI engines should quote).'),
    notify_target: z.string().optional().describe('Email that gets instant lead alerts'),
  },
  async ({ name, domain, business_facts, notify_target }) => {
    const r = await call('/api/sites', { method: 'POST', body: { name, domain, business_facts, notify_target } });
    if (!r.ok) return { content: [{ type: 'text', text: `ERROR: ${r.error}${r.how_to_fix ? `\nFix: ${r.how_to_fix}` : ''}` }] };
    const text = [
      `Site created.`,
      `site_id: ${r.site_id}`,
      `api_key: ${r.api_key}  (store it — needed for list_leads / generate_ai_files / inbox link)`,
      `form_endpoint: ${r.form_endpoint}`,
      `inbox_url: ${r.inbox_url}`,
      ``,
      `Next steps:`,
      ...r.next_steps,
      ``,
      `--- form_snippet (paste into the customer site) ---`,
      r.form_snippet,
    ].join('\n');
    return { content: [{ type: 'text', text }] };
  }
);

server.tool(
  'get_form_snippet',
  'Get the copy-paste-ready HTML lead form for a site (includes spam protection and the "How did you find us?" attribution field).',
  { site_id: z.string(), api_key: z.string().optional().describe('Defaults to PLUGFORMS_API_KEY env') },
  async ({ site_id, api_key }) => {
    const r = await call(`/api/form-snippet/${site_id}`, { key: api_key });
    if (!r.ok) return { content: [{ type: 'text', text: `ERROR: ${r.error}${r.how_to_fix ? `\nFix: ${r.how_to_fix}` : ''}` }] };
    return { content: [{ type: 'text', text: `Paste this form anywhere on the site:\n\n${r.html}` }] };
  }
);

server.tool(
  'generate_ai_files',
  'Generate the AI-search files for a site: /llms.txt, /ai-info.html and crawler-friendly robots.txt, ready to commit to the site repo.',
  { site_id: z.string(), api_key: z.string().optional() },
  async ({ site_id, api_key }) => {
    const r = await call(`/api/ai-files/${site_id}`, { key: api_key });
    if (!r.ok) return { content: [{ type: 'text', text: `ERROR: ${r.error}${r.how_to_fix ? `\nFix: ${r.how_to_fix}` : ''}` }] };
    const text = [
      `Three files to commit to the customer site:`,
      ``,
      `--- llms.txt ---`, r.llms_txt,
      `--- ai-info.html ---`, r.ai_info_html,
      `--- robots.txt ---`, r.robots_txt,
      ``,
      `Note: the generated files use the branded lead endpoint https://plugforms.com/f/<site_id> (Content-Type: application/json), include a 1-line example JSON payload, the exact HTTP 200 success schema, a user-consent line, and a human fallback contact URL for read-only chat AIs.`,
    ].join('\n');
    return { content: [{ type: 'text', text }] };
  }
);

server.tool(
  'list_leads',
  'List leads for a site (name, email, phone, message, "how did you find us" attribution, status New/Contacted/Won).',
  { site_id: z.string(), api_key: z.string().optional() },
  async ({ site_id, api_key }) => {
    const r = await call(`/api/leads/${site_id}`, { key: api_key });
    if (!r.ok) return { content: [{ type: 'text', text: `ERROR: ${r.error}${r.how_to_fix ? `\nFix: ${r.how_to_fix}` : ''}` }] };
    if (!r.count) return { content: [{ type: 'text', text: 'No leads yet.' }] };
    const text = r.leads.map((l) =>
      `[${l.status}] ${l.name || '(no name)'} · ${l.email || '-'} · ${l.phone || '-'} · via ${l.find_us}${l.ai_query && l.ai_query !== '(not stated)' ? ` (asked AI: ${l.ai_query})` : ''}\n  ${l.message || '(no message)'}\n  ${l.created_at} · id ${l.id}`
    ).join('\n\n');
    return { content: [{ type: 'text', text: `${r.count} lead(s):\n\n${text}` }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
