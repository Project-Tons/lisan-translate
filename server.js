'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const API_KEY = process.env.LISAN_API_KEY || '';
const TRUST_PROXY = !!process.env.TRUST_PROXY;
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),
);

const RATE_PER_MINUTE = 20;
const RATE_PER_DAY = 300;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

const cache = new Map();
const MAX_CACHE = 1500;

function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => {
      try {
        return String.fromCodePoint(Number(n));
      } catch (e) {
        return _;
      }
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      try {
        return String.fromCodePoint(parseInt(h, 16));
      } catch (e) {
        return _;
      }
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function clientIP(req) {
  if (TRUST_PROXY) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return req.socket.remoteAddress || 'unknown';
}

function originOf(req) {
  const origin = String(req.headers.origin || '').replace(/\/+$/, '');
  return origin || null;
}

function originAllowed(req) {
  const origin = originOf(req);
  if (!origin) return false;
  try {
    const host = new URL(origin).host;
    return host === req.headers.host || ALLOWED_ORIGINS.has(origin);
  } catch (e) {
    return false;
  }
}

function authorize(req) {
  if (originOf(req)) return originAllowed(req);
  if (!API_KEY) return true;
  return String(req.headers['x-lisan-key'] || '') === API_KEY;
}

function corsHeaders(req) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Lisan-Key',
    Vary: 'Origin',
  };
  const origin = originOf(req);
  if (origin && originAllowed(req)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

const rate = new Map();

function rateLimited(ip) {
  const now = Date.now();
  let entry = rate.get(ip);
  if (!entry) {
    entry = { minuteStart: now, minuteCount: 0, dayStart: now, dayCount: 0 };
    rate.set(ip, entry);
  }
  if (now - entry.minuteStart >= 60000) {
    entry.minuteStart = now;
    entry.minuteCount = 0;
  }
  if (now - entry.dayStart >= 86400000) {
    entry.dayStart = now;
    entry.dayCount = 0;
  }
  entry.minuteCount += 1;
  entry.dayCount += 1;
  if (rate.size > 5000) {
    for (const [key, value] of rate) {
      if (now - value.minuteStart > 120000) rate.delete(key);
    }
  }
  return entry.minuteCount > RATE_PER_MINUTE || entry.dayCount > RATE_PER_DAY;
}

async function openAITranslate(base, key, model, q, sl, tl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(base + '/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: Math.min(4000, Math.ceil(q.length * 2 + 200)),
        messages: [
          {
            role: 'system',
            content:
              'You are a professional translation engine. Translate faithfully from ' +
              (sl === 'auto' ? 'the detected source language' : sl) +
              ' into language code ' +
              tl +
              '. Preserve meaning, tone, names, formatting, and numbers. Do not explain, summarize, or add quotes. Return only the translation.',
          },
          { role: 'user', content: q },
        ],
      }),
    });
    if (!response.ok) throw new Error('translation provider HTTP ' + response.status);
    const json = await response.json();
    const text =
      json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
    if (!text || !String(text).trim()) throw new Error('empty translation');
    return String(text).trim();
  } finally {
    clearTimeout(timer);
  }
}

async function providerTranslate(q, sl, tl) {
  const providers = [];
  if (process.env.POLLINATIONS_API_KEY)
    providers.push(() =>
      openAITranslate(
        'https://gen.pollinations.ai/v1',
        process.env.POLLINATIONS_API_KEY,
        process.env.POLLINATIONS_MODEL || 'openai/gpt-5.4-nano',
        q,
        sl,
        tl,
      ),
    );
  if (process.env.FREEINFERENCE_API_KEY)
    providers.push(() =>
      openAITranslate(
        'https://freeinference.org/v1',
        process.env.FREEINFERENCE_API_KEY,
        process.env.FREEINFERENCE_MODEL || 'glm-5.3-flash',
        q,
        sl,
        tl,
      ),
    );
  let lastError;
  for (const call of providers) {
    try {
      return await call();
    } catch (e) {
      lastError = e;
    }
  }
  if (providers.length) throw lastError || new Error('AI translation providers unavailable');

  const source = sl === 'auto' || sl === 'autodetect' || !sl ? 'autodetect' : sl;
  const url =
    'https://api.mymemory.translated.net/get?' + new URLSearchParams({ q, langpair: source + '|' + tl });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 13000);
  let res;
  try {
    res = await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error('translation provider HTTP ' + res.status);
  const j = await res.json();
  if (j.responseStatus !== 200) throw new Error(String(j.responseDetails || 'translation failed'));
  const text = decodeEntities((j.responseData && j.responseData.translatedText) || '').trim();
  if (!text) throw new Error('empty translation');
  return text;
}

async function translateOne(q, sl, tl) {
  const key = sl + '|' + tl + '|' + q;
  if (cache.has(key)) return cache.get(key);
  const out = await providerTranslate(q, sl, tl);
  cache.set(key, out);
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  return out;
}

function json(res, status, obj, req) {
  const body = JSON.stringify(obj);
  const headers = Object.assign(corsHeaders(req), {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.writeHead(status, headers);
  res.end(body);
}

function readBody(req, max) {
  max = max || 120000;
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > max) {
        reject(new Error('payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function handleApi(req, res) {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/api/health') {
    return json(
      res,
      200,
      {
        ok: true,
        service: 'lisan',
        providers: {
          pollinations: !!process.env.POLLINATIONS_API_KEY,
          freeinference: !!process.env.FREEINFERENCE_API_KEY,
        },
        cached: cache.size,
      },
      req,
    );
  }
  if (u.pathname !== '/api/translate') return json(res, 404, { ok: false, error: 'not found' }, req);

  if (!authorize(req)) return json(res, 403, { ok: false, error: 'forbidden' }, req);
  if (rateLimited(clientIP(req))) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { ok: false, error: 'too many requests' }, req);
  }

  let payload;
  if (req.method === 'GET') {
    payload = {
      q: u.searchParams.get('q') || '',
      sl: u.searchParams.get('sl') || 'auto',
      tl: u.searchParams.get('tl') || 'en',
    };
  } else if (req.method === 'POST') {
    try {
      payload = JSON.parse(await readBody(req));
    } catch (e) {
      return json(res, 400, { ok: false, error: 'invalid JSON' }, req);
    }
  } else {
    return json(res, 405, { ok: false, error: 'method not allowed' }, req);
  }

  const { q, sl, tl } = payload || {};
  if (!q || !tl || (typeof q !== 'string' && !Array.isArray(q))) {
    return json(res, 400, { ok: false, error: 'missing q or tl' }, req);
  }
  const source = sl || 'auto';

  try {
    if (Array.isArray(q)) {
      if (q.length > 40) return json(res, 413, { ok: false, error: 'too many segments' }, req);
      const results = [];
      for (let i = 0; i < q.length; i += 4) {
        const batch = q.slice(i, i + 4);
        results.push(...(await Promise.all(batch.map((s) => translateOne(s, source, tl)))));
      }
      return json(res, 200, { ok: true, results }, req);
    }
    if (q.length > 1000) return json(res, 413, { ok: false, error: 'text too long' }, req);
    const translatedText = await translateOne(q, source, tl);
    return json(res, 200, { ok: true, translatedText }, req);
  } catch (e) {
    return json(res, 502, { ok: false, error: e.message, code: e.code || 'network' }, req);
  }
}

function serveStatic(req, res) {
  const u = new URL(req.url, 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(u.pathname);
  } catch (e) {
    return json(res, 400, { ok: false, error: 'bad path' }, req);
  }
  if (pathname === '/') pathname = '/index.html';
  const file = path.resolve(ROOT, '.' + pathname);
  if (!file.startsWith(ROOT + path.sep)) return json(res, 403, { ok: false, error: 'forbidden' }, req);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return json(res, 404, { ok: false, error: 'not found' }, req);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname.startsWith('/api/')) {
      if (!originAllowed(req)) return json(res, 403, { ok: false, error: 'forbidden' }, req);
      res.writeHead(204, corsHeaders(req));
      return res.end();
    }
    return json(res, 404, { ok: false, error: 'not found' }, req);
  }
  const pathname = (req.url || '/').split('?')[0];
  if (pathname.startsWith('/api/')) {
    handleApi(req, res).catch((e) => json(res, 500, { ok: false, error: e.message, code: 'network' }, req));
  } else serveStatic(req, res);
});

server.listen(PORT, HOST, () => {
  console.log('LISAN running at http://' + HOST + ':' + PORT);
  console.log('Translation proxy: POST /api/translate');
});
