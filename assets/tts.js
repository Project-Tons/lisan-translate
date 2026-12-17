(function () {
  'use strict';
  const BASE = 'https://cdn.jsdelivr.net/npm/espeak-ng@1.0.2/dist/';
  const ALIAS = { zh: 'cmn', 'zh-TW': 'cmn', no: 'nb', tl: null };
  let engine = null,
    ctx = null,
    playing = null,
    turn = 0;

  function load() {
    engine =
      engine ||
      Promise.all([
        import(BASE + 'espeak-ng.js'),
        fetch(BASE + 'espeak-ng.wasm').then((r) => {
          if (!r.ok) throw new Error('tts');
          return r.arrayBuffer();
        }),
      ]).catch((e) => {
        engine = null;
        throw e;
      });
    return engine;
  }

  window.LisanSpeak = async function (text, code) {
    const voice = code in ALIAS ? ALIAS[code] : code;
    if (!voice) throw new Error('no voice');
    const Ctx = window.AudioContext || window.webkitAudioContext;
    ctx = ctx || new Ctx();
    ctx.resume();
    const mine = ++turn;
    if (playing) playing.stop();
    const [mod, wasm] = await load();
    const m = await mod.default({
      wasmBinary: wasm.slice(0),
      print() {},
      printErr() {},
      arguments: ['-w', 'o.wav', '-v', voice, '-s', '150', ' ' + text.slice(0, 1500)],
    });
    const wav = m.FS.readFile('o.wav');
    const audio = await ctx.decodeAudioData(wav.slice().buffer);
    if (mine !== turn) return;
    playing = ctx.createBufferSource();
    playing.buffer = audio;
    playing.connect(ctx.destination);
    playing.start();
    return audio.duration;
  };

  const player = new Audio();
  let run = 0;
  window.LisanNatural = function (text, code, fallback) {
    const mine = ++run;
    turn++;
    if (playing) playing.stop();
    player.pause();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    const lang = { zh: 'zh-CN', he: 'iw' }[code] || code;

    const synth = window.speechSynthesis;
    const base = code.split('-')[0];
    const human =
      synth &&
      synth
        .getVoices()
        .find(
          (v) =>
            /natural|neural/i.test(v.name) &&
            v.lang.toLowerCase().split(/[-_]/)[0] === base &&
            (code !== 'zh-TW' || /tw/i.test(v.lang)),
        );

    const clean = text
      .replace(/\p{Extended_Pictographic}/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    const parts = [];
    (clean.match(/[^.!?؟。！？؛;]+[.!?؟。！？؛;]*/g) || [clean]).forEach((sentence) => {
      (sentence.match(/[\s\S]{1,180}(?=\s|$)|[\s\S]{1,180}/g) || []).forEach((p) => {
        const last = parts.length - 1;
        if (last >= 0 && (parts[last] + p).length <= 180) parts[last] += p;
        else parts.push(p);
      });
    });
    if (human) {
      parts.forEach((p) => {
        const u = new SpeechSynthesisUtterance(p.trim());
        u.voice = human;
        u.lang = human.lang;
        synth.speak(u);
      });
      return;
    }
    let i = 0,
      failed = false;
    const fail = (e) => {
      if (mine !== run || failed || (e && e.name === 'AbortError')) return;
      failed = true;
      fallback(parts.slice(i).join(''));
    };
    const next = () => {
      if (mine !== run || i >= parts.length) return;
      player.src =
        'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' +
        lang +
        '&q=' +
        encodeURIComponent(parts[i].trim());
      player.play().catch(fail);
    };
    player.onended = () => {
      i++;
      next();
    };
    player.onerror = () => fail();
    next();
  };
})();
