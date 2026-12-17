<div align="center">

# LISAN

### Language, without borders.

A multilingual workspace for translating texts, conversations and articles.

![LISAN social card](./assets/social-card.png)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)
[![Dependencies](https://img.shields.io/badge/dependencies-none-brightgreen.svg)](#quick-start)
[![PWA](https://img.shields.io/badge/PWA-offline%20ready-orange.svg)](#offline-and-pwa)
[![Live](https://img.shields.io/badge/live-demo-black.svg)](https://lisan-translate.ct.ws/)

[Live demo](https://lisan-translate.ct.ws/) · [Quick start](#quick-start) · [Workspace](#inside-the-workspace) · [How translation works](#how-translation-works) · [License](#license)

</div>

---

## What it is

LISAN is a calm, fast translation workspace that lives in your browser. It is
built around three everyday jobs: translating a block of text, running a
two-way conversation, and working through a topic with its saved terms. The
interface speaks English and Arabic, switches between light and dark themes,
and keeps a local history so your work stays with you.

The server is a single dependency-free Node file. The front end is plain
HTML, CSS and JavaScript. Nothing to compile, nothing to configure before it
works.

## Inside the workspace

**Three modes.** Texts for documents and paragraphs, Chats for a live
two-person conversation where each side speaks its own language, and Topics
for focused sessions with saved vocabulary and copy-ready notes.

**100+ languages.** From Arabic, English, Spanish and Chinese to Amharic,
Georgian, Khmer and beyond, with auto-detection on the source side and
right-to-left rendering whenever a script needs it.

**Speech, offline.** Listen to any text in its own language. Voices run on
eSpeak NG compiled to WebAssembly and streamed on demand, so pronunciation
works even without an account or a cloud voice API.

**Bilingual by design.** Full English and Arabic interfaces, including
mirrored layout, with a one-click language switch and a theme toggle that
remembers your choice.

**Private by default.** Translations pass through your own server instance.
History lives in your browser storage. No accounts, no tracking.

## Quick start

Requirements: Node.js 18 or newer.

```bash
git clone https://github.com/Project-Tons/lisan-translate.git
cd lisan
npm start
```

Open http://localhost:3000. Translation works immediately through the free
provider. API keys are optional and only widen the engine choices.

## Optional API keys

Copy `.env.example` to `.env` and fill in what you want:

| Variable | What it does |
| --- | --- |
| `POLLINATIONS_API_KEY` | Enables the Pollinations AI translation provider |
| `POLLINATIONS_MODEL` | Model name for Pollinations |
| `FREEINFERENCE_API_KEY` | Enables the FreeInference AI translation provider |
| `FREEINFERENCE_MODEL` | Model name for FreeInference |
| `LISAN_API_KEY` | Private key for the translation endpoint (see below) |
| `ALLOWED_ORIGINS` | Comma-separated extra origins allowed to call the API |
| `TRUST_PROXY` | Set to `1` behind a reverse proxy so rate limits see real IPs |

## Keeping the API yours

`/api/translate` is protected by three layers so visitors of other sites, or
raw scripts, cannot spend your quota:

1. **Origin check.** Browser calls are accepted only from your own host, or
   from origins you list in `ALLOWED_ORIGINS` (for example a GitHub Pages
   front end that talks to your API server).
2. **Private key.** Requests without a browser origin, such as `curl`, must
   carry an `X-Lisan-Key` header matching `LISAN_API_KEY` once you set it:

   ```bash
   curl -X POST http://localhost:3000/api/translate \
     -H "Content-Type: application/json" \
     -H "X-Lisan-Key: your-secret" \
     -d '{"q":"hello","sl":"en","tl":"es"}'
   ```

3. **Rate limit.** 20 requests per minute and 300 per day per IP. Exceeding
   either returns `429` with a `Retry-After` header.

Set `LISAN_API_KEY` to a long random string and keep it in `.env` or in your
host's environment variables. Never put it in front-end code.

## How translation works

The front end asks your server first. The server walks a small provider chain
and caches every result in memory:

1. Pollinations or FreeInference, when you added keys.
2. MyMemory, the free fallback that needs no configuration.
3. If the server is unreachable, the browser itself falls back to a public
   translation endpoint, so the app keeps working even in a pinch.

Requests are batched, time-limited and cached, and the whole chain is
plain `fetch`, so there is no SDK and no build step anywhere.

## Offline and PWA

A service worker caches the shell and assets, so the workspace reopens from
cache and keeps working with a flaky connection. Install it from the browser
menu to get a standalone window.

## Project layout

```
lisan/
├── index.html          landing page and workspace shell
├── server.js           dependency-free Node server + translation proxy
├── sw.js               service worker for offline caching
├── package.json        scripts and Node version
├── .env.example        optional AI provider keys
├── assets/
│   ├── app.js          interface logic, tabs, chat, topics, history
│   ├── engine.js       translation engine with layered fallbacks
│   ├── data.js         language catalogue
│   ├── tts.js          offline speech via eSpeak NG WebAssembly
│   ├── styles.css      design system and themes
│   └── ...             favicons and social card
```

## License

Released under the [Apache License 2.0](./LICENSE).

One third-party note: offline speech loads
[eSpeak NG](https://github.com/espeak-ng/espeak-ng) at runtime from a public
CDN. eSpeak NG is licensed under GPL-3.0 and is not included in this
repository, so this project stays Apache-2.0 while that component keeps its
own license.

## Credits

Built by [Project-Tons](https://github.com/Project-Tons). More projects at
[jiroot.is-best.net](https://jiroot.is-best.net).
