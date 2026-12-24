/* Adresin # kısmındaki görüntüyü açar. Düzenini bot/beyin/miniapp.py yazar: d=<base64url(zlib(JSON))>. */
"use strict";
const Veri = (() => {
  const AZAMI_AD = 20000, AZAMI_ACIK = 60000;

  // Telegram kendi alanlarını sona & ya da ? ile ekler; bazı istemci ikinci bir # de koyabilir. Bizimki base64url olduğu için hepsinde ayrılır.
  function bul(hash, sorgu) {
    for (const yer of [hash, sorgu]) {
      const m = /(?:^|[#?&])d=([A-Za-z0-9_-]+)(?=$|[#?&=])/.exec(yer || "");
      if (m && m[1].length <= AZAMI_AD) return m[1];
    }
    return "";
  }

  function baytlar(b64) {
    const ham = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(ham, h => h.charCodeAt(0));
  }

  // DecompressionStream olmayan eski telefonlar için küçük bir inflate (RFC 1951).
  function inflate(g) {
    let yer = 2, bit = 0, tut = 0;
    const cikti = [];
    const al = n => {
      while (bit < n) {
        if (yer >= g.length) throw new Error("yarım");
        tut |= g[yer++] << bit; bit += 8;
      }
      const x = tut & ((1 << n) - 1);
      tut >>>= n; bit -= n;
      return x;
    };
    const agac = boylar => {
      const sayi = new Array(16).fill(0), bas = [0, 0], simge = [];
      for (const b of boylar) sayi[b]++;
      sayi[0] = 0;
      for (let i = 1; i < 15; i++) bas[i + 1] = bas[i] + sayi[i];
      boylar.forEach((b, s) => { if (b) simge[bas[b]++] = s; });
      return { sayi, simge };
    };
    const oku = a => {
      let kod = 0, ilk = 0, sira = 0;
      for (let i = 1; i < 16; i++) {
        kod |= al(1);
        const n = a.sayi[i];
        if (kod - n < ilk) return a.simge[sira + kod - ilk];
        sira += n; ilk = (ilk + n) << 1; kod <<= 1;
      }
      throw new Error("bozuk");
    };
    const BOY = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    const BOY_EK = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const UZAK = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    const SIRA = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    for (let son = 0; !son;) {
      son = al(1);
      const tur = al(2);
      if (tur === 0) {
        tut = bit = 0;
        const n = g[yer] | g[yer + 1] << 8;
        yer += 4;
        if (!(yer + n <= g.length)) throw new Error("yarım");
        for (let i = 0; i < n; i++) cikti.push(g[yer++]);
      } else if (tur === 3) {
        throw new Error("bozuk");
      } else {
        let harf, uzak;
        if (tur === 1) {
          harf = agac(Array.from({ length: 288 }, (_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8));
          uzak = agac(new Array(30).fill(5));
        } else {
          const nh = al(5) + 257, nu = al(5) + 1, nk = al(4) + 4, kb = new Array(19).fill(0), boylar = [];
          for (let i = 0; i < nk; i++) kb[SIRA[i]] = al(3);
          const ka = agac(kb);
          while (boylar.length < nh + nu) {
            const s = oku(ka);
            if (s < 16) { boylar.push(s); continue; }
            const x = s === 16 ? boylar[boylar.length - 1] : 0;
            for (let n = s === 16 ? 3 + al(2) : s === 17 ? 3 + al(3) : 11 + al(7); n; n--) boylar.push(x);
          }
          harf = agac(boylar.slice(0, nh));
          uzak = agac(boylar.slice(nh, nh + nu));
        }
        for (let s = oku(harf); s !== 256; s = oku(harf)) {
          if (s < 256) { cikti.push(s); continue; }
          const boy = BOY[s - 257] + al(BOY_EK[s - 257]), u = oku(uzak), geri = UZAK[u] + al(u < 4 ? 0 : (u >> 1) - 1);
          if (!(geri <= cikti.length)) throw new Error("bozuk");
          for (let i = 0; i < boy; i++) cikti.push(cikti[cikti.length - geri]);
          if (cikti.length > AZAMI_ACIK) throw new Error("büyük");
        }
      }
    }
    return Uint8Array.from(cikti);
  }

  function saglam(g, acik) {  // zlib'in sonundaki adler32: adres yolda kesildiyse yarım rakam gösterilmez
    let a = 1, b = 0;
    for (const x of acik) { a = (a + x) % 65521; b = (b + a) % 65521; }
    const n = g.length;
    return (b << 8 | a >> 8) >>> 0 === ((g[n - 4] << 16 | g[n - 3] << 8 | g[n - 2]) >>> 0) && (a & 255) === g[n - 1];
  }

  async function ac(g) {
    if (typeof DecompressionStream === "function") {
      try {
        const akis = new Blob([g]).stream().pipeThrough(new DecompressionStream("deflate"));
        return new Uint8Array(await new Response(akis).arrayBuffer());
      } catch (_) { /* aşağıdaki yol dener; veri bozuksa o da kabul etmez */ }
    }
    return inflate(g);
  }

  const sayi = x => typeof x === "number" && isFinite(x);
  const sayiYok = x => x === null || sayi(x);
  function gecerli(x) {
    return !!x && x.v === 1 && sayi(x.t) && sayi(x.h) && sayiYok(x.z) && sayiYok(x.b) && sayi(x.g) && typeof x.n === "string"
      && (x.p === null || (Array.isArray(x.p) && x.p.length === 2 && sayiYok(x.p[0]) && sayi(x.p[1])))
      && Array.isArray(x.a) && x.a.every(i => Array.isArray(i) && i.length === 15 && /^[0-9a-f]{10}$/.test(i[0]) && typeof i[1] === "string"
        && i.slice(2, 14).every(sayiYok) && typeof i[14] === "string")
      && Array.isArray(x.c) && x.c.every(i => Array.isArray(i) && i.length === 4 && typeof i[0] === "string" && i.slice(1).every(sayiYok));
  }

  /** Görüntü; yoksa, bozuksa ya da tanınmıyorsa null. */
  async function coz(hash, sorgu) {
    try {
      const d = bul(hash, sorgu);
      if (!d) return null;
      const g = baytlar(d), acik = await ac(g);
      if (!saglam(g, acik)) return null;
      const x = JSON.parse(new TextDecoder().decode(acik));
      return gecerli(x) ? x : null;
    } catch (_) {
      return null;
    }
  }
  return { bul, coz, inflate };
})();
