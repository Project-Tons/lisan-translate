(function () {
  'use strict';

  document.documentElement.classList.add('js');

  const D = window.LISAN_DATA;
  const LANGS = D.LANGUAGES;
  const UI = D.UI;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function store(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }
  function escapeHtml(s) {
    return String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  }
  function decodeEntities(s) {
    const el = document.createElement('textarea');
    el.innerHTML = s;
    return el.value;
  }
  function debounce(fn, ms) {
    let timer;
    return function () {
      clearTimeout(timer);
      const args = arguments;
      timer = setTimeout(() => fn.apply(null, args), ms);
    };
  }
  async function fetchWithTimeout(url, opts, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms || 14000);
    try {
      return await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
    } finally {
      clearTimeout(timer);
    }
  }
  async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
      for (;;) {
        const i = cursor++;
        if (i >= items.length) break;
        out[i] = await fn(items[i], i);
      }
    });
    await Promise.all(workers);
    return out;
  }

  const state = {
    locale: store('lisan.locale', 'en'),
    theme: store('lisan.theme', 'dark'),
    source: 'auto',
    target: 'ar',
    chatA: 'en',
    chatB: 'ar',
    topicSrc: 'en',
    topicTgt: 'fr',
    speaker: 'A',
    pickerRole: null,
    pickerAllowAuto: true,
    pickerFocus: 0,
    pickerResults: [],
    recent: store('lisan.recent', ['en', 'ar', 'fr', 'es', 'de']),
    history: store('lisan.history', []),
    chat: [],
    lastResult: '',
    topic: null,
    glossary: [],
    activeTab: 'texts',
  };
  const cache = new Map();
  let requestSeq = 0;
  let pending = 0;

  function t(key) {
    return (UI[state.locale] && UI[state.locale][key]) || UI.en[key] || key;
  }
  function lang(code) {
    return LANGS.find((l) => l.code === code) || LANGS[1];
  }
  function lname(code) {
    const l = lang(code);
    return state.locale === 'ar' ? l.nameAr || l.native || l.name : l.name;
  }
  function mm(code) {
    return lang(code).mm || code;
  }
  function badge(code) {
    return code === 'auto' ? 'AUTO' : code.replace(/-.*/, '').toUpperCase().slice(0, 3);
  }
  function rtl(code) {
    return !!lang(code).rtl;
  }
  function speechLang(code) {
    const map = {
      ar: 'ar-SA',
      en: 'en-US',
      fa: 'fa-IR',
      ur: 'ur-PK',
      he: 'he-IL',
      zh: 'zh-CN',
      'zh-TW': 'zh-TW',
      pt: 'pt-PT',
      hi: 'hi-IN',
      ku: 'ku-TR',
      ckb: 'ckb-IQ',
      ps: 'ps-AF',
      sd: 'sd-PK',
      ug: 'ug-CN',
      dv: 'dv-MV',
      yi: 'yi',
    };
    return map[code] || code;
  }

  const STOP = {
    en: 'the and is are you to of in that it for with this have not but what how was will from your they'.split(
      ' ',
    ),
    fr: 'le la les de des un une est et que dans pour avec vous pas ce sur je nous mais comme plus être'.split(
      ' ',
    ),
    es: 'el la los las de del un una es y que en para con no por como más pero se su todo'.split(' '),
    de: 'der die das und ist nicht mit ein eine zu von für auf ich sie es den dem aber auch wird'.split(' '),
    it: 'il la lo gli di un una e che per con non in sono questo come ma più tutto'.split(' '),
    pt: 'o a os as de da um uma é e que para com não em por como mais mas se seu'.split(' '),
    nl: 'de het een en is niet van voor met op dat je ik te zijn maar ook wordt'.split(' '),
    sv: 'och att det som en är för med inte på av till har den jag men också'.split(' '),
    no: 'og at det som en er for med ikke på av til har den jeg men også'.split(' '),
    da: 'og at det som en er for med ikke på af til har den jeg men også'.split(' '),
    fi: 'ja on että se ei kun mutta minä sinä tämä suomen myös voi'.split(' '),
    pl: 'i jest nie się w z na do że to jak ale czy po za oraz'.split(' '),
    cs: 'a je se ne na do že to jak ale pro s z jsem také'.split(' '),
    sk: 'a je sa nie na do že to ako ale pre s z som'.split(' '),
    ro: 'și este nu în de la cu pe un o care dar pentru sunt mai'.split(' '),
    hu: 'és a az nem van hogy egy de meg ez is vagy még'.split(' '),
    tr: 've bir bu için ile değil var olarak ama çok daha ne siz'.split(' '),
    id: 'dan yang di dengan untuk tidak ini itu ada pada adalah saya juga akan'.split(' '),
    ms: 'dan yang di dengan untuk tidak ini itu ada pada adalah saya juga akan'.split(' '),
    vi: 'và của là không có được trong một những này với cho người'.split(' '),
    sw: 'na ya kwa ni si katika za hii kwamba lakini watu pia'.split(' '),
    af: 'die en is nie van met vir op hy dit maar ook'.split(' '),
    sq: 'dhe është në të për me jo këtë një si por'.split(' '),
    hr: 'i je u za s ne na se da ali ovo kako'.split(' '),
    sl: 'in je v za s ne na se da toda to kako'.split(' '),
    lt: 'ir yra ne su į kad bet šis arba'.split(' '),
    lv: 'un ir ne ar uz ka bet šis vai'.split(' '),
    et: 'ja on ei et see kuid või'.split(' '),
    is: 'og er ekki að það með en þessi'.split(' '),
    ga: 'agus tá ní an na le ach go sin'.split(' '),
    cy: 'a yn y ddim gyda ond mae i'.split(' '),
    mt: 'u huwa mhux ta li imma għal'.split(' '),
    eu: 'eta da ez bat hau baina du'.split(' '),
    ca: 'i és no de la per amb però això'.split(' '),
    gl: 'e é non de a para con pero isto'.split(' '),
    eo: 'kaj estas ne la de por kun sed ĉi'.split(' '),
    la: 'et est non in de ad cum sed hoc'.split(' '),
    ht: 'ak se pa nan yon men pou avèk'.split(' '),
    tl: 'ang at ay ng sa hindi para ito'.split(' '),
    el: 'και είναι δεν το του της με σε για από αυτό'.split(' '),
    ru: 'и в не на что это с для как но или он она мы'.split(' '),
    uk: 'і в не на що це з для як але або він вона ми'.split(' '),
    bg: 'и в не на че това с за като но или той тя'.split(' '),
    ar: 'في من على إلى عن مع هذا هذه ذلك التي الذي كان لا ما هو هي'.split(' '),
    fa: 'در از به با این آن که را هست نیست ولی'.split(' '),
    he: 'את של על ל עם זה הוא היא לא מה אבל'.split(' '),
    hi: 'है और का कि में से पर को यह वह नहीं'.split(' '),
  };
  const SCRIPTS = [
    { code: 'ja', re: /[぀-ゟ゠-ヿ]/g },
    { code: 'ko', re: /[가-힣ᄀ-ᇿ㄰-㆏]/g },
    { code: 'zh', re: /[㐀-䶿一-鿿]/g },
    { code: 'th', re: /[฀-๿]/g },
    { code: 'my', re: /[က-႟]/g },
    { code: 'km', re: /[ក-៿]/g },
    { code: 'lo', re: /[຀-໿]/g },
    { code: 'ka', re: /[Ⴀ-ჿ]/g },
    { code: 'hy', re: /[԰-֏]/g },
    { code: 'am', re: /[ሀ-፿]/g },
    { code: 'hi', re: /[ऀ-ॿ]/g },
    { code: 'bn', re: /[ঀ-৿]/g },
    { code: 'gu', re: /[઀-૿]/g },
    { code: 'pa', re: /[਀-੿]/g },
    { code: 'ta', re: /[஀-௿]/g },
    { code: 'te', re: /[ఀ-౿]/g },
    { code: 'kn', re: /[ಀ-೿]/g },
    { code: 'ml', re: /[ഀ-ൿ]/g },
    { code: 'si', re: /[඀-෿]/g },
    { code: 'or', re: /[଀-୿]/g },
    { code: 'bo', re: /[ༀ-࿿]/g },
    { code: 'dv', re: /[ހ-޿]/g },
    { code: 'he', re: /[֐-׿]/g },
    { code: 'el', re: /[Ͱ-Ͽ]/g },
    { code: 'ru', re: /[Ѐ-ӿ]/g },
    { code: 'ar', re: /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/g },
    { code: 'sat', re: /[᱐-᱿]/g },
  ];

  function detect(text) {
    const sample = String(text || '').slice(0, 3000);
    if (!sample.trim()) return { code: 'en', rtl: false, confident: false };

    let best = null;
    for (const s of SCRIPTS) {
      const n = (sample.match(s.re) || []).length;
      if (n >= 3 && (!best || n > best.n)) best = { code: s.code, n };
    }
    if (best) {
      let code = best.code;
      const low = sample.toLowerCase();
      if (code === 'ar') {
        if (/[ےٹځڅںۀہ]/u.test(sample)) code = 'ur';
        else if (/[ښڼېۍ]/u.test(sample)) code = 'ps';
        else if (/[ۆۇۉۋ]/u.test(sample)) code = 'ckb';
        else if (/[گچپژی]/u.test(sample) && !/[ةًَُِ]/u.test(sample)) code = 'fa';
        else if (/[ەۈۇ]/u.test(sample)) code = 'ug';
      } else if (code === 'ru') {
        if (/[ёєіїґ]/u.test(low)) code = 'uk';
        else if (/[ў]/u.test(low) && !/[і]/u.test(low)) code = 'be';
        else if (/[ђћџј]/u.test(low)) code = 'sr';
        else if (/[ѓќ]/u.test(low)) code = 'mk';
        else if (/[әқңөұүі]/u.test(low)) code = 'kk';
        else if (/[ҫӑӗӳ]/u.test(low)) code = 'cv';
        else if (/[ғӣӯ]/u.test(low)) code = 'tg';
        else if (/[ыэ]/u.test(low)) code = 'ru';
        else if (/[ъ]\s/u.test(low)) code = 'bg';
      } else if (code === 'bn') {
        if (/[ৰৱ]/u.test(sample)) code = 'as';
      } else if (code === 'hi') {
        if (/आणि|आहे|म्हणून/u.test(sample)) code = 'mr';
        else if (/तपाई|नेपाली/u.test(sample)) code = 'ne';
        else if (/अस्ति|भवति/u.test(sample)) code = 'sa';
      } else if (code === 'he') {
        if (/דאס|און|נישט/u.test(sample)) code = 'yi';
      } else if (code === 'bo') {
        if (/འིན|ཡོད/u.test(sample)) code = 'dz';
      }
      return { code, rtl: rtl(code), confident: true };
    }

    const words = sample.toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
    const counts = Object.create(null);
    for (const w of words) counts[w] = (counts[w] || 0) + 1;
    const hints = {
      vi: 'ăâđêôơư',
      pl: 'łżźćńąęś',
      cs: 'řěů',
      sk: 'ĺŕťďň',
      tr: 'ğışçöü',
      hu: 'őű',
      de: 'ßäöü',
      fr: 'éèêàçùœ',
      es: 'ñ¿¡',
      pt: 'ãõç',
      ro: 'ăâîșț',
      sv: 'åäö',
      is: 'þðæ',
      cy: 'ŵŷ',
      mt: 'ħġż',
      ht: 'èò',
      eo: 'ĉĝĥĵŝŭ',
      la: 'āēīōū',
      az: 'əşğ',
      tl: 'ñ',
    };
    let topCode = 'en',
      topScore = 0;
    for (const [code, list] of Object.entries(STOP)) {
      let score = 0;
      for (const w of list) if (counts[w]) score += counts[w] * 2;
      if (hints[code]) {
        const n = (sample.toLowerCase().match(new RegExp('[' + hints[code] + ']', 'gu')) || []).length;
        score += Math.min(n, 8);
      }
      if (score > topScore) {
        topScore = score;
        topCode = code;
      }
    }
    return { code: topCode, rtl: rtl(topCode), confident: topScore >= 3 };
  }

  function serviceError(message, code) {
    const e = new Error(message);
    e.code = code || 'network';
    return e;
  }

  async function translateSegment(q, sl, tl) {
    const source = sl === 'auto' ? detect(q).code : sl;
    const key = source + '|' + tl + '|' + q;
    if (cache.has(key)) return cache.get(key);
    const text = await window.LisanEngine.translate(q, source, tl, null, sl);
    const out = String(text || '').trim();
    if (!out) throw serviceError('empty result', 'service');
    cache.set(key, out);
    if (cache.size > 900) cache.delete(cache.keys().next().value);
    return out;
  }

  function chunkText(text, max) {
    max = max || 400;
    if (text.length <= max) return [text];
    let pieces;
    try {
      pieces = text.split(/(?<=[.!?。！؟؛\n])\s*/).filter(Boolean);
    } catch (e) {
      pieces = text.split(/(?:\.\s+|\n+)/).filter(Boolean);
    }
    if (!pieces.length) pieces = [text];
    const chunks = [];
    let cur = '';
    for (const p of pieces) {
      if (p.length > max) {
        if (cur.trim()) {
          chunks.push(cur);
          cur = '';
        }
        for (let i = 0; i < p.length; i += max) chunks.push(p.slice(i, i + max));
        continue;
      }
      const sep = cur && !/\s$/.test(cur) && !/^\s/.test(p) ? ' ' : '';
      if ((cur + sep + p).length > max && cur.trim()) {
        chunks.push(cur);
        cur = p;
      } else cur += sep + p;
    }
    if (cur.trim()) chunks.push(cur);
    return chunks.length ? chunks : [text];
  }

  async function translateText(text, sl, tl, alive, onPart) {
    const paragraphs = String(text).split(/\n{2,}/);
    const jobs = [];
    paragraphs.forEach((para, p) => {
      if (!para.trim()) return;
      chunkText(para, 400).forEach((chunk, s) => jobs.push({ p, s, text: chunk }));
    });
    if (!jobs.length) return '';
    const done = [];
    for (const job of jobs) {
      if (alive && !alive()) throw serviceError('stale', 'stale');
      done.push({ p: job.p, s: job.s, out: await translateSegment(job.text, sl, tl) });
      if (onPart && (!alive || alive())) onPart(done.map((r) => r.out).join(' '));
    }
    return paragraphs
      .map((para, p) => {
        if (!para.trim()) return '';
        return done
          .filter((r) => r.p === p)
          .sort((a, b) => a.s - b.s)
          .map((r) => r.out)
          .join(' ');
      })
      .join('\n\n');
  }

  function toast(message, type) {
    const wrap = $('#toasts');
    if (Array.from(wrap.children).some((c) => c.textContent === message)) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' error' : '');
    const dot = document.createElement('i');
    const span = document.createElement('span');
    span.textContent = message;
    el.append(dot, span);
    wrap.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 280);
    }, 3300);
  }
  function setStatus(kind, text) {
    $('#statusDot').className = 'pulse-dot' + (kind === 'busy' ? ' busy' : kind === 'error' ? ' error' : '');
    $('#appStatus').textContent = text || t(kind === 'busy' ? 'status.busy' : 'status.ready');
  }
  function setBusy(on) {
    pending = Math.max(0, pending + (on ? 1 : -1));
    const busy = pending > 0;
    $('#translateBtn').disabled = busy;
    $('#translateTopicBtn').disabled = busy;
    $('#sendBtn').disabled = busy;
    $('#outputSkeleton').hidden = !busy || !!state.lastResult;
    if (busy) {
      $('#translateBtn').querySelector('span[data-i18n]').textContent = t('tx.translating');
      setStatus('busy');
    } else {
      $('#translateBtn').querySelector('span[data-i18n]').textContent = t('tx.translate');
    }
  }

  function copyText(text, okMessage) {
    if (!text) {
      toast(t('t.empty'), 'error');
      return;
    }
    const done = () => toast(okMessage || t('t.copied'));
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard
        .writeText(text)
        .then(done)
        .catch(() => legacyCopy(text, done));
    } else legacyCopy(text, done);
  }
  function legacyCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      done();
    } catch (e) {
      toast(t('t.error'), 'error');
    }
    ta.remove();
  }
  function download(name, text) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(t('t.downloaded'));
  }

  const NO_VOICE =
    'ceb lo tg mn zu xh yi ckb ps yo ig so rw ny sn st ts ss mg sm fj oc sc ban ace bug min bho sa mai mni bo dz kab'.split(
      ' ',
    );

  const DISABLE_SPEECH = 'fa ne si ceb lo my ka hy ru uk'.split(' ');
  function syncSpeakBtn() {
    if (DISABLE_SPEECH.includes(state.target)) {
      $('#speakBtn').style.display = 'none';
      return;
    }
    const base = state.target.split('-')[0];
    const device =
      window.speechSynthesis &&
      window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().split(/[-_]/)[0] === base);
    $('#speakBtn').style.display = NO_VOICE.includes(state.target) && !device ? 'none' : '';
  }
  function speak(text, code) {
    if (!text) {
      toast(t('t.empty'), 'error');
      return;
    }
    window.LisanNatural(text, code, (rest) => deviceSpeak(rest, code));
  }
  function deviceSpeak(text, code) {
    if (!text) {
      toast(t('t.empty'), 'error');
      return;
    }
    const synth = window.speechSynthesis;
    const lc = speechLang(code),
      base = lc.split('-')[0].toLowerCase();
    const voice = synth && synth.getVoices().find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === base);
    if (synth) synth.cancel();
    if (voice) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lc;
      u.voice = voice;
      u.rate = 0.92;
      synth.speak(u);
      return;
    }
    window.LisanSpeak(text, code).catch((e) => {
      console.error(e);
      toast(t('t.speakErr'), 'error');
    });
  }

  function syncLangUI() {
    syncSpeakBtn();
    const set = (flag, name, code) => {
      $(flag).textContent = badge(code);
      $(flag).title = lang(code).flag + ' ' + lang(code).name;
      $(name).textContent = lname(code);
    };
    set('#srcFlag', '#srcName', state.source);
    set('#tgtFlag', '#tgtName', state.target);
    set('#chatAFlag', '#chatAName', state.chatA);
    set('#chatBFlag', '#chatBName', state.chatB);
    set('#topicSrcFlag', '#topicSrcName', state.topicSrc);
    set('#topicTgtFlag', '#topicTgtName', state.topicTgt);
    $('#speakerBtn').textContent = state.speaker;
    $('#speakerBtn').dataset.speaker = state.speaker;
    syncDirections();
  }
  function syncDirections() {
    const srcText = $('#sourceText').value;
    const srcRtl = state.source === 'auto' ? detect(srcText).rtl : rtl(state.source);
    $('#sourceText').dir = srcRtl ? 'rtl' : 'ltr';
    const outRtl = rtl(state.target);
    $('#outputText').dir = outRtl ? 'rtl' : 'ltr';
    $('#outputText').classList.toggle('rtl', outRtl);
    $('#chatInput').dir = rtl(state.speaker === 'A' ? state.chatA : state.chatB) ? 'rtl' : 'ltr';
    $('#topicTitle').dir = rtl(state.topicSrc) ? 'rtl' : 'ltr';
    $('#topicBody').dir = rtl(state.topicSrc) ? 'rtl' : 'ltr';
  }
  function updateCounts() {
    const src = $('#sourceText').value;
    const out = $('#outputText').textContent;
    $('#charCount').textContent = src.length + ' ' + t('tx.chars');
    $('#wordCount').textContent = (out.trim() ? out.trim().split(/\s+/).length : 0) + ' ' + t('tx.words');
    const d = state.source === 'auto' && src.trim() ? detect(src) : null;
    if (d) {
      $('#detectPill').hidden = false;
      $('#detectedName').textContent = lname(d.code);
      $('#sourceText').dir = d.rtl ? 'rtl' : 'ltr';
    } else $('#detectPill').hidden = true;
  }

  function applyI18n() {
    const html = document.documentElement;
    html.lang = state.locale;
    html.dir = state.locale === 'ar' ? 'rtl' : 'ltr';
    html.dataset.theme = state.theme;
    document.title = state.locale === 'ar' ? 'لسان، كلمات بلا حدود' : 'LISAN | Words without borders';
    $$('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    $$('[data-i18n-ph]').forEach((el) => {
      el.setAttribute('placeholder', t(el.dataset.i18nPh));
    });
    $$('[data-i18n-title]').forEach((el) => {
      el.setAttribute('title', t(el.dataset.i18nTitle));
    });
    $$('[data-i18n-aria]').forEach((el) => {
      el.setAttribute('aria-label', t(el.dataset.i18nAria));
    });
    $('#outputText').dataset.placeholder = t('tx.output');
    $('#themeBtn').title = t('theme.toggle');
    $('#themeBtn').setAttribute('aria-label', t('theme.toggle'));
    $('#localeBtn').textContent = t('lang.toggle');
    updateThemeIcon();
    syncLangUI();
    updateCounts();
    renderHello();
    renderQuickPhrases();
    renderHistory();
    renderChat();
    renderTopic();
    renderLangGrid();
    if (!$('#picker').hidden) renderPicker($('#pickerSearch').value);
    setStatus(pending ? 'busy' : 'ready');
    if (pending) $('#translateBtn').querySelector('span[data-i18n]').textContent = t('tx.translating');
  }
  function updateThemeIcon() {
    const light = state.theme === 'light';
    $('#themeBtn').innerHTML = light
      ? '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8-1.4 1.4m-10 10-1.4 1.4"/><circle cx="12" cy="12" r="4"/></svg>';
  }

  function renderHello() {
    const items = D.HELLOS.concat(D.HELLOS)
      .map((w) => '<span class="hello-item">' + escapeHtml(w) + '<i>✳</i></span>')
      .join('');
    $('#helloTrack').innerHTML = items;
  }

  async function doTranslate(force) {
    const q = $('#sourceText').value.trim();
    if (!q) {
      if (force) toast(t('t.empty'), 'error');
      return;
    }
    if (state.target === 'auto') {
      toast(t('t.unsupported'), 'error');
      return;
    }
    if (state.source !== 'auto' && state.source === state.target) {
      toast(t('t.same'), 'error');
      return;
    }
    const id = ++requestSeq;
    setBusy(true);
    try {
      $('#outputText').textContent = '';
      state.lastResult = '';
      $('#outputSkeleton').hidden = false;
      const out = await translateText(
        q,
        state.source,
        state.target,
        () => id === requestSeq,
        (part) => {
          $('#outputSkeleton').hidden = true;
          $('#outputText').textContent = part;
          syncDirections();
        },
      );
      if (id !== requestSeq) return;
      $('#outputText').textContent = out;
      state.lastResult = out;
      syncDirections();
      updateCounts();
      setStatus('ready');
      if (out.replace(/\s/g, '') === q.replace(/\s/g, '')) toast(t('t.echo'), 'error');
      else if (force) toast(t('t.translated'));
      addHistory(q, out, state.source, state.target);
    } catch (e) {
      if (id === requestSeq) {
        setStatus('error');
        console.error(e);
        toast(e.code === 'unsupported' ? t('t.unsupported') : t('t.error'), 'error');
        setTimeout(() => {
          if (pending === 0) setStatus('ready');
        }, 2600);
      }
    } finally {
      setBusy(false);
    }
  }
  const autoTranslate = debounce(() => {
    if (!window.LisanEngine.isReady()) return;
    const q = $('#sourceText').value.trim();
    if (q.length >= 2 && q.length <= 1200 && $('#outputText').textContent !== q) doTranslate(false);
  }, 1100);

  function addHistory(q, out, sl, tl) {
    const now = Date.now();

    if (
      state.history[0] &&
      now - state.history[0].ts < 20000 &&
      state.history[0].sl === sl &&
      state.history[0].tl === tl
    )
      state.history.shift();
    state.history = [{ q, out, sl, tl, ts: now }]
      .concat(state.history.filter((h) => !(h.q === q && h.tl === tl)))
      .slice(0, 8);
    save('lisan.history', state.history);
    renderHistory();
  }
  function renderHistory() {
    const box = $('#historyList');
    $('#clearHistoryBtn').hidden = !state.history.length;
    if (!state.history.length) {
      box.innerHTML = '<span class="history-empty">' + escapeHtml(t('tx.emptyHistory')) + '</span>';
      return;
    }
    box.innerHTML = state.history
      .map(
        (h, i) =>
          '<button class="history-chip" data-i="' +
          i +
          '" title="' +
          escapeHtml(h.q.slice(0, 140)) +
          '">' +
          '<b>' +
          escapeHtml(String(h.sl).toUpperCase() + '→' + String(h.tl).toUpperCase()) +
          '</b>' +
          '<span>' +
          escapeHtml(h.q.slice(0, 62)) +
          '</span></button>',
      )
      .join('');
  }
  function restoreHistory(i) {
    const h = state.history[i];
    if (!h) return;
    state.source = h.sl;
    state.target = h.tl;
    $('#sourceText').value = h.q;
    $('#outputText').textContent = h.out;
    state.lastResult = h.out;
    syncLangUI();
    updateCounts();
    $('#sourceText').focus();
  }
  function swapLangs() {
    let src = state.source;
    if (src === 'auto') src = detect($('#sourceText').value).code || 'en';
    const tgt = state.target;
    state.source = tgt === 'auto' ? 'en' : tgt;
    state.target = src;
    if (state.lastResult) {
      $('#sourceText').value = state.lastResult;
      state.lastResult = '';
      $('#outputText').textContent = '';
    }
    syncLangUI();
    updateCounts();
    toast(t('t.swapped'));
    if ($('#sourceText').value.trim()) doTranslate(true);
  }
  function loadFile(file) {
    if (!/\.(txt|md|srt|csv)$/i.test(file.name)) {
      toast(t('t.fileErr'), 'error');
      return;
    }
    if (file.size > 200 * 1024) {
      toast(t('t.fileErr'), 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      $('#sourceText').value = String(reader.result || '');
      updateCounts();
      syncDirections();
      toast(t('t.file'));
      doTranslate(true);
    };
    reader.readAsText(file);
  }

  function renderQuickPhrases() {
    $('#quickPhrases').innerHTML = D.QUICK_PHRASES[state.locale]
      .map((p, i) => '<button class="chip" data-p="' + i + '">' + escapeHtml(p) + '</button>')
      .join('');
  }
  function renderChat() {
    const box = $('#chatLog');
    if (!state.chat.length) {
      box.innerHTML = '<div class="chat-empty">' + escapeHtml(t('ch.empty')) + '</div>';
      $('#chatNote').textContent = '';
      return;
    }
    box.innerHTML = state.chat
      .map((m) => {
        const from = m.speaker === 'A' ? 'from-a' : 'from-b';
        const meta =
          m.speaker +
          ' · ' +
          lname(m.src).toUpperCase() +
          ' → ' +
          lname(m.tgt).toUpperCase() +
          ' · ' +
          m.time;
        const oDir = rtl(m.src) ? ' dir="rtl"' : '';
        const tDir = rtl(m.tgt) ? ' dir="rtl"' : '';
        return (
          '<div class="chat-msg ' +
          from +
          '">' +
          '<div class="chat-meta">' +
          escapeHtml(meta) +
          '</div>' +
          '<div class="chat-bubble"' +
          oDir +
          '>' +
          escapeHtml(m.original) +
          '</div>' +
          '<div class="chat-bubble is-translation"' +
          tDir +
          '>' +
          '<span class="chat-translation-label">' +
          escapeHtml(t('ch.translated')) +
          ' · ' +
          escapeHtml(String(m.tgt).toUpperCase()) +
          '</span>' +
          escapeHtml(m.translated) +
          '</div>' +
          '</div>'
        );
      })
      .join('');
    box.scrollTop = box.scrollHeight;
    $('#chatNote').textContent = state.chat.length + ' ' + (state.locale === 'ar' ? 'رسالة' : 'MESSAGES');
  }
  async function sendMessage() {
    const input = $('#chatInput');
    const text = input.value.trim();
    if (!text) {
      toast(t('t.empty'), 'error');
      return;
    }
    const src = state.speaker === 'A' ? state.chatA : state.chatB;
    const tgt = state.speaker === 'A' ? state.chatB : state.chatA;
    if (src === tgt) {
      toast(t('t.same'), 'error');
      return;
    }
    const id = ++requestSeq;
    setBusy(true);
    try {
      const out = await translateText(text, src, tgt);
      if (id !== requestSeq) return;
      state.chat.push({
        speaker: state.speaker,
        src,
        tgt,
        original: text,
        translated: out,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
      input.value = '';
      renderChat();
      setStatus('ready');
      toast(t('t.sent'));
    } catch (e) {
      if (id === requestSeq) {
        setStatus('error');
        console.error(e);
        toast(e.code === 'unsupported' ? t('t.unsupported') : t('t.error'), 'error');
        setTimeout(() => {
          if (pending === 0) setStatus('ready');
        }, 2600);
      }
    } finally {
      setBusy(false);
    }
  }
  function exportChat() {
    if (!state.chat.length) {
      toast(t('t.empty'), 'error');
      return;
    }
    const lines = [
      'LISAN | BILINGUAL TRANSCRIPT',
      'A: ' + lname(state.chatA) + '   B: ' + lname(state.chatB),
      '',
    ];
    state.chat.forEach((m) => {
      lines.push('[' + m.time + '] ' + m.speaker + ' (' + m.src + '), ' + t('ch.original'));
      lines.push(m.original);
      lines.push('        (' + m.tgt + '), ' + t('ch.translated'));
      lines.push(m.translated);
      lines.push('');
    });
    download('lisan-chat.txt', lines.join('\n'));
  }

  async function translateTopic() {
    const title = $('#topicTitle').value.trim();
    const body = $('#topicBody').value.trim();
    if (!title && !body) {
      toast(t('t.empty'), 'error');
      return;
    }
    if (state.topicSrc === state.topicTgt) {
      toast(t('t.same'), 'error');
      return;
    }
    const id = ++requestSeq;
    setBusy(true);
    $('#topicPreview').innerHTML = '<div class="topic-empty">' + escapeHtml(t('tx.translating')) + '…</div>';
    try {
      const paragraphs = body ? body.split(/\n{2,}/).filter((p) => p.trim()) : [];
      const jobs = [{ kind: 'title', text: title }].concat(
        paragraphs.map((p) => ({ kind: 'para', text: p })),
      );
      const done = await mapLimit(jobs, 3, async (job) => ({
        kind: job.kind,
        src: job.text,
        out: job.text.trim() ? await translateText(job.text, state.topicSrc, state.topicTgt) : '',
      }));
      if (id !== requestSeq) return;
      const titleRow = done[0];
      const paras = done.slice(1).map((d) => ({ src: d.src, tgt: d.out }));
      state.topic = { title: titleRow.out, originalTitle: title, paragraphs: paras };
      state.glossary = [];
      renderTopic();
      setStatus('ready');
      toast(t('t.topicReady'));
      buildGlossary(title + ' ' + body, state.topicSrc, state.topicTgt, id);
    } catch (e) {
      if (id === requestSeq) {
        $('#topicPreview').innerHTML = '<div class="topic-empty">' + escapeHtml(t('tp.empty')) + '</div>';
        setStatus('error');
        console.error(e);
        toast(e.code === 'unsupported' ? t('t.unsupported') : t('t.error'), 'error');
        setTimeout(() => {
          if (pending === 0) setStatus('ready');
        }, 2600);
      }
    } finally {
      setBusy(false);
    }
  }
  async function buildGlossary(text, sl, tl, id) {
    const words = text.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) || [];
    const stop = new Set((STOP[sl] || STOP.en).concat(STOP.en));
    const freq = new Map();
    for (const w of words) if (!stop.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
    const top = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map((x) => x[0]);
    const res = await mapLimit(top, 3, async (w) => {
      try {
        const tr = await translateSegment(w, sl, tl);

        const useful = /[\p{L}]/u.test(tr) && tr.toLowerCase() !== w;
        return { word: w, tr: useful ? tr : '' };
      } catch (e) {
        return { word: w, tr: '' };
      }
    });
    if (id !== requestSeq) return;
    state.glossary = res;
    renderGlossary();
  }
  function renderGlossary() {
    const box = $('#glossary');
    if (!state.glossary.length) {
      box.innerHTML = '<span class="history-empty">—</span>';
      return;
    }
    box.innerHTML = state.glossary
      .map(
        (g) =>
          '<span class="gloss-chip"><b>' +
          escapeHtml(g.word) +
          '</b>' +
          (g.tr ? '<i>→</i>' + escapeHtml(g.tr) : '') +
          '</span>',
      )
      .join('');
  }
  function topicPlainText() {
    if (!state.topic) return '';
    return state.topic.title + '\n\n' + state.topic.paragraphs.map((p) => p.tgt).join('\n\n');
  }
  function renderTopic() {
    const box = $('#topicPreview');
    const stats = $('#topicStats');
    renderGlossary();
    if (!state.topic) {
      box.innerHTML = '<div class="topic-empty">' + escapeHtml(t('tp.empty')) + '</div>';
      stats.textContent = '';
      return;
    }
    const srcDir = rtl(state.topicSrc) ? ' dir="rtl"' : '';
    const tgtDir = rtl(state.topicTgt) ? ' dir="rtl"' : '';
    let html =
      '<div class="topic-title-row"' +
      tgtDir +
      '><small>' +
      escapeHtml(t('tp.targetLabel')) +
      '</small><strong>' +
      escapeHtml(state.topic.title) +
      '</strong></div>';
    state.topic.paragraphs.forEach((p, i) => {
      html +=
        '<div class="topic-para">' +
        '<div' +
        srcDir +
        '><span class="para-tag">' +
        escapeHtml(t('tp.sourceLabel')) +
        ' · ' +
        String(i + 1).padStart(2, '0') +
        '</span>' +
        escapeHtml(p.src) +
        '</div>' +
        '<div' +
        tgtDir +
        '><span class="para-tag">' +
        escapeHtml(t('tp.targetLabel')) +
        ' · ' +
        String(i + 1).padStart(2, '0') +
        '</span>' +
        escapeHtml(p.tgt) +
        '</div>' +
        '</div>';
    });
    box.innerHTML = html;
    const all = state.topic.paragraphs.map((p) => p.src).join(' ');
    const words = all.trim() ? all.trim().split(/\s+/).length : 0;
    stats.textContent =
      words +
      ' ' +
      t('tp.words') +
      ' · ' +
      state.topic.paragraphs.length +
      ' ' +
      t('tp.paras') +
      ' · ' +
      Math.max(1, Math.ceil(words / 200)) +
      ' ' +
      t('tp.read');
  }

  function langMatches(l, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    return (
      l.code.toLowerCase().includes(q) ||
      l.name.toLowerCase().includes(q) ||
      l.native.toLowerCase().includes(q) ||
      (l.nameAr || '').includes(q)
    );
  }
  function renderLangGrid() {
    const q = $('#langSearch').value.trim();
    const all = LANGS.filter((l) => l.code !== 'auto');
    $('#langCount').textContent = all.length;
    $('#langStat').textContent = all.length + '+';
    const list = all.filter((l) => langMatches(l, q));
    $('#langGrid').innerHTML = list.length
      ? list
          .map(
            (l) =>
              '<button class="lang-tile' +
              (l.code === state.target ? ' is-target' : '') +
              '" data-code="' +
              l.code +
              '" title="' +
              escapeHtml(l.name) +
              '">' +
              '<span class="flag" title="' +
              escapeHtml(l.flag + ' ' + l.name) +
              '">' +
              badge(l.code) +
              '</span><span class="lang-tile-text"><strong>' +
              escapeHtml(lname(l.code)) +
              '</strong>' +
              '<small>' +
              escapeHtml(l.native) +
              ' · ' +
              escapeHtml(l.code.toUpperCase()) +
              '</small></span>' +
              (l.rtl ? '<span class="rtl-badge">' + escapeHtml(t('lg.rtl')) + '</span>' : '') +
              '</button>',
          )
          .join('')
      : '<div class="topic-empty">' + escapeHtml(t('lg.empty')) + '</div>';
  }
  function pickerCurrent() {
    const map = {
      source: state.source,
      target: state.target,
      chatA: state.chatA,
      chatB: state.chatB,
      topicSrc: state.topicSrc,
      topicTgt: state.topicTgt,
    };
    return map[state.pickerRole] || state.target;
  }
  function pickerLabel() {
    const map = {
      source: 'tx.source',
      target: 'tx.target',
      chatA: 'ch.a',
      chatB: 'ch.b',
      topicSrc: 'tx.source',
      topicTgt: 'tx.target',
    };
    return t(map[state.pickerRole] || 'tx.target');
  }
  function renderPicker(query) {
    query = (query || '').trim();
    const allowAuto = state.pickerAllowAuto;
    let pool = LANGS.filter((l) => allowAuto || l.code !== 'auto').filter((l) => langMatches(l, query));

    const allowed = new Set(LANGS.map((l) => l.code));
    state.recent = Array.from(new Set(state.recent))
      .filter((c) => c !== 'auto' && allowed.has(c))
      .slice(0, 6);
    const recent = state.recent.filter((c) => !query || langMatches(lang(c), query)).map(lang);
    const current = pickerCurrent();
    state.pickerResults = pool;
    state.pickerFocus = Math.min(state.pickerFocus, Math.max(0, pool.length - 1));
    $('#pickerRoleLabel').textContent = pickerLabel();
    $('#pickerCount').textContent = pool.length;
    let html = '';
    if (recent.length) {
      html += '<div class="picker-group">' + escapeHtml(t('lp.recent')) + '</div>';
      html += recent.map((l, i) => pickerItem(l, current, 'r' + i)).join('');
    }
    html += '<div class="picker-group">' + escapeHtml(t('lp.all')) + '</div>';
    html += pool.length
      ? pool.map((l, i) => pickerItem(l, current, i)).join('')
      : '<div class="picker-empty">' + escapeHtml(t('lp.none')) + '</div>';
    $('#pickerList').innerHTML = html;
  }
  function pickerItem(l, current, index) {
    return (
      '<button class="picker-item' +
      (l.code === current ? ' is-selected' : '') +
      '" data-index="' +
      index +
      '" data-code="' +
      l.code +
      '">' +
      '<span class="flag" title="' +
      escapeHtml(l.flag + ' ' + l.name) +
      '">' +
      badge(l.code) +
      '</span><span class="picker-item-text"><strong>' +
      escapeHtml(lname(l.code)) +
      '</strong>' +
      '<small>' +
      escapeHtml(l.native) +
      (l.rtl ? ' · ' + escapeHtml(t('lg.rtl')) : '') +
      '</small></span>' +
      '<span class="picker-code">' +
      escapeHtml(l.code.toUpperCase()) +
      '</span>' +
      (l.code === current ? '<span class="picker-check">✓</span>' : '') +
      '</button>'
    );
  }
  function openPicker(role) {
    state.pickerRole = role;
    state.pickerAllowAuto = role === 'source';
    state.pickerFocus = 0;
    $('#picker').hidden = false;
    $('#pickerBackdrop').hidden = false;
    $('#pickerSearch').value = '';
    renderPicker('');
    setTimeout(() => $('#pickerSearch').focus(), 40);
  }
  function closePicker() {
    $('#picker').hidden = true;
    $('#pickerBackdrop').hidden = true;
    state.pickerRole = null;
  }
  function setLanguage(code, role) {
    role = role || state.pickerRole || 'target';
    if (!role) return;
    const map = {
      source: 'source',
      target: 'target',
      chatA: 'chatA',
      chatB: 'chatB',
      topicSrc: 'topicSrc',
      topicTgt: 'topicTgt',
    };
    const key = map[role];
    if (!key) return;
    state[key] = code;
    if (code !== 'auto') {
      state.recent = [code].concat(state.recent.filter((c) => c !== code)).slice(0, 6);
      save('lisan.recent', state.recent);
    }
    syncLangUI();
    updateCounts();
    renderLangGrid();
    if (role === 'target' || role === 'source') {
      if ($('#sourceText').value.trim() && state.target !== 'auto' && state.source !== state.target)
        doTranslate(false);
    }
  }
  function setTargetEverywhere(code) {
    state.target = code;
    state.chatB = code;
    state.topicTgt = code;
    state.recent = [code].concat(state.recent.filter((c) => c !== code)).slice(0, 6);
    save('lisan.recent', state.recent);
    syncLangUI();
    renderLangGrid();
    toast(lname(code) + ' · ' + t('tx.target'));
    if ($('#sourceText').value.trim() && state.source !== state.target) doTranslate(false);
  }

  function switchTab(tab) {
    state.activeTab = tab;
    $$('.app-tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.panel').forEach((p) => {
      const on = p.id === 'panel-' + tab;
      p.classList.toggle('is-active', on);
      p.hidden = !on;
    });
  }
  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    save('lisan.theme', state.theme);
    document.documentElement.dataset.theme = state.theme;
    updateThemeIcon();
  }
  function toggleLocale() {
    state.locale = state.locale === 'en' ? 'ar' : 'en';
    save('lisan.locale', state.locale);
    applyI18n();
  }

  function initScroll() {
    const progress = $('#scrollProgress');
    const topbar = $('#topbar');
    const onScroll = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.width = (h > 0 ? (window.scrollY / h) * 100 : 0) + '%';
      topbar.classList.toggle('is-scrolled', window.scrollY > 20);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    if ('IntersectionObserver' in window) {
      const ro = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add('in');
              ro.unobserve(e.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
      );
      $$('.reveal').forEach((el) => ro.observe(el));
      const navLinks = $$('.nav a');
      const so = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting)
              navLinks.forEach((a) =>
                a.classList.toggle('is-active', a.getAttribute('href') === '#' + e.target.id),
              );
          });
        },
        { rootMargin: '-40% 0px -55% 0px' },
      );
      ['workspace', 'craft', 'languages', 'about'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) so.observe(el);
      });
    } else $$('.reveal').forEach((el) => el.classList.add('in'));
  }

  function bindEvents() {
    $('#themeBtn').addEventListener('click', toggleTheme);
    $('#localeBtn').addEventListener('click', toggleLocale);
    $('#menuBtn').addEventListener('click', () => {
      const nav = $('#mainNav');
      const open = nav.classList.toggle('is-open');
      $('#menuBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('.nav a').forEach((a) => a.addEventListener('click', () => $('#mainNav').classList.remove('is-open')));

    $$('.app-tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    $('#sourceText').addEventListener('input', () => {
      updateCounts();
      syncDirections();
      autoTranslate();
    });
    $('#translateBtn').addEventListener('click', () => doTranslate(true));
    $('#swapBtn').addEventListener('click', swapLangs);
    $('#copyBtn').addEventListener('click', () => copyText($('#outputText').textContent));
    $('#speakBtn').addEventListener('click', () => speak($('#outputText').textContent, state.target));
    $('#downloadBtn').addEventListener('click', () => {
      const out = $('#outputText').textContent;
      if (!out) {
        toast(t('t.empty'), 'error');
        return;
      }
      download('lisan-translation-' + state.target + '.txt', out);
    });
    $('#clearBtn').addEventListener('click', () => {
      $('#sourceText').value = '';
      $('#outputText').textContent = '';
      state.lastResult = '';
      updateCounts();
      syncDirections();
      toast(t('t.cleared'));
      $('#sourceText').focus();
    });
    $('#sampleBtn').addEventListener('click', () => {
      $('#sourceText').value = D.SAMPLES[state.locale].text;
      state.source = 'auto';
      syncLangUI();
      updateCounts();
      toast(t('t.tryDemo'));
      doTranslate(true);
    });
    $('#uploadBtn').addEventListener('click', () => $('#fileInput').click());
    $('#fileInput').addEventListener('change', (e) => {
      if (e.target.files[0]) loadFile(e.target.files[0]);
      e.target.value = '';
    });
    $('#historyList').addEventListener('click', (e) => {
      const chip = e.target.closest('.history-chip');
      if (chip) restoreHistory(Number(chip.dataset.i));
    });
    $('#clearHistoryBtn').addEventListener('click', () => {
      state.history = [];
      save('lisan.history', []);
      renderHistory();
      toast(t('t.cleared'));
    });
    const dropZone = $('.pane-input');
    ['dragenter', 'dragover'].forEach((ev) =>
      dropZone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
      }),
    );
    ['dragleave', 'drop'].forEach((ev) =>
      dropZone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
      }),
    );
    dropZone.addEventListener('drop', (e) => {
      if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
    });

    $('#speakerBtn').addEventListener('click', () => {
      state.speaker = state.speaker === 'A' ? 'B' : 'A';
      syncLangUI();
      $('#chatInput').focus();
    });
    $('#sendBtn').addEventListener('click', sendMessage);
    $('#chatInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    $('#quickPhrases').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      $('#chatInput').value = D.QUICK_PHRASES[state.locale][Number(chip.dataset.p)];
      $('#chatInput').focus();
    });
    $('#exportChatBtn').addEventListener('click', exportChat);
    $('#clearChatBtn').addEventListener('click', () => {
      state.chat = [];
      renderChat();
      toast(t('t.cleared'));
    });

    $('#translateTopicBtn').addEventListener('click', translateTopic);
    $('#sampleTopicBtn').addEventListener('click', () => {
      const s = D.SAMPLES[state.locale].topic;
      $('#topicTitle').value = s.title;
      $('#topicBody').value = s.body;
      state.topicSrc = state.locale;
      syncLangUI();
      toast(t('t.tryDemo'));
    });
    $('#copyTopicBtn').addEventListener('click', () => copyText(topicPlainText()));
    $('#downloadTopicBtn').addEventListener('click', () => {
      const txt = topicPlainText();
      if (!txt) {
        toast(t('t.empty'), 'error');
        return;
      }
      download('lisan-topic-' + state.topicTgt + '.txt', txt);
    });

    $$('[data-role]').forEach((b) => b.addEventListener('click', () => openPicker(b.dataset.role)));
    $('#pickerClose').addEventListener('click', closePicker);
    $('#pickerBackdrop').addEventListener('click', closePicker);
    $('#pickerSearch').addEventListener('input', (e) => {
      state.pickerFocus = 0;
      renderPicker(e.target.value);
    });
    $('#pickerSearch').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const n = $$('.picker-item', $('#pickerList')).length;
        state.pickerFocus = Math.min(state.pickerFocus + 1, n - 1);
        highlightPicker();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.pickerFocus = Math.max(0, state.pickerFocus - 1);
        highlightPicker();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const items = $$('.picker-item', $('#pickerList'));
        const el = items[state.pickerFocus] || items[0];
        if (el) {
          setLanguage(el.dataset.code);
          closePicker();
        }
      } else if (e.key === 'Escape') closePicker();
    });
    $('#pickerList').addEventListener('click', (e) => {
      const item = e.target.closest('.picker-item');
      if (!item) return;
      setLanguage(item.dataset.code);
      closePicker();
    });

    $('#langSearch').addEventListener(
      'input',
      debounce(() => renderLangGrid(), 120),
    );
    $('#langGrid').addEventListener('click', (e) => {
      const tile = e.target.closest('.lang-tile');
      if (tile) setTargetEverywhere(tile.dataset.code);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('#picker').hidden) closePicker();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (state.activeTab === 'texts') {
          e.preventDefault();
          doTranslate(true);
        } else if (state.activeTab === 'topics') {
          e.preventDefault();
          translateTopic();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (state.activeTab === 'texts') swapLangs();
      }
    });
  }
  function highlightPicker() {
    const items = $$('.picker-item', $('#pickerList'));
    items.forEach((el, i) => el.classList.toggle('is-focused', i === state.pickerFocus));
    const el = items[state.pickerFocus];
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  function boot() {
    applyI18n();
    bindEvents();
    initScroll();
    switchTab('texts');
    $('#sourceText').value = D.SAMPLES[state.locale].text;
    updateCounts();
    syncDirections();

    setTimeout(() => doTranslate(false), 450);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
