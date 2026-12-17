(function () {
  'use strict';
  const NLLB = {};
  (
    'ar:arb_Arab en:eng_Latn es:spa_Latn fr:fra_Latn de:deu_Latn it:ita_Latn pt:por_Latn nl:nld_Latn ru:rus_Cyrl zh:zho_Hans zh-TW:zho_Hant ' +
    'ja:jpn_Jpan ko:kor_Hang tr:tur_Latn fa:pes_Arab ur:urd_Arab he:heb_Hebr hi:hin_Deva bn:ben_Beng ta:tam_Taml te:tel_Telu mr:mar_Deva gu:guj_Gujr ' +
    'kn:kan_Knda ml:mal_Mlym pa:pan_Guru ne:npi_Deva si:sin_Sinh th:tha_Thai vi:vie_Latn id:ind_Latn ms:zsm_Latn tl:tgl_Latn ceb:ceb_Latn su:sun_Latn ' +
    'km:khm_Khmr lo:lao_Laoo my:mya_Mymr ka:kat_Geor hy:hye_Armn az:azj_Latn kk:kaz_Cyrl ky:kir_Cyrl uz:uzn_Latn tg:tgk_Cyrl tk:tuk_Latn mn:khk_Cyrl ' +
    'am:amh_Ethi sw:swh_Latn zu:zul_Latn xh:xho_Latn af:afr_Latn sq:als_Latn bs:bos_Latn hr:hrv_Latn sr:srp_Cyrl sl:slv_Latn sk:slk_Latn cs:ces_Latn ' +
    'pl:pol_Latn uk:ukr_Cyrl be:bel_Cyrl bg:bul_Cyrl mk:mkd_Cyrl ro:ron_Latn hu:hun_Latn fi:fin_Latn sv:swe_Latn no:nob_Latn da:dan_Latn is:isl_Latn ' +
    'et:est_Latn lv:lvs_Latn lt:lit_Latn el:ell_Grek eu:eus_Latn ca:cat_Latn gl:glg_Latn ga:gle_Latn gd:gla_Latn cy:cym_Latn mt:mlt_Latn lb:ltz_Latn ' +
    'eo:epo_Latn yi:ydd_Hebr ku:kmr_Latn ckb:ckb_Arab ps:pbt_Arab sd:snd_Arab ug:uig_Arab ha:hau_Latn yo:yor_Latn ig:ibo_Latn so:som_Latn rw:kin_Latn ' +
    'ny:nya_Latn sn:sna_Latn st:sot_Latn tn:tsn_Latn ts:tso_Latn ss:ssw_Latn mg:plt_Latn ht:hat_Latn mi:mri_Latn sm:smo_Latn fj:fij_Latn oc:oci_Latn ' +
    'sc:srd_Latn ban:ban_Latn ace:ace_Latn bug:bug_Latn min:min_Latn bho:bho_Deva sa:san_Deva mai:mai_Deva as:asm_Beng or:ory_Orya mni:mni_Beng ' +
    'bo:bod_Tibt dz:dzo_Tibt tt:tat_Cyrl ba:bak_Cyrl kab:kab_Latn'
  )
    .split(' ')
    .forEach((p) => {
      const [a, b] = p.split(':');
      NLLB[a] = b;
    });

  const fail = (message, code) => Object.assign(new Error(message), { code });

  async function tryGoogle(q, sl, tl) {
    const fix = (c) => ({ zh: 'zh-CN', he: 'iw' })[c] || c;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const url =
        'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=' +
        fix(sl) +
        '&tl=' +
        fix(tl) +
        '&q=' +
        encodeURIComponent(q);
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      const data = await res.json();
      return data[0].map((part) => part[0] || '').join('') || null;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  window.LisanEngine = {
    isReady: () => navigator.onLine,
    async translate(q, sl, tl, onProgress, asked) {
      if (sl === tl) return q;
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q, sl: asked || sl, tl }),
        });
        const data = await res.json();
        if (res.ok && data && data.ok && data.translatedText) return data.translatedText;
      } catch (e) {}
      const out = await tryGoogle(q, asked || sl, tl);
      if (out) return out;
      throw fail('translation failed', navigator.onLine ? 'unsupported' : 'network');
    },
  };
})();
