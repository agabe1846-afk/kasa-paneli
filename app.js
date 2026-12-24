/* Kasa paneli. Görüntü adresin # kısmından gelir (veri.js), istekler Telegram'ın sendData'sıyla sahibin sohbetine gider; sayfa başka hiçbir
   yere bağlanmaz ve hiçbir şey saklamaz. Dışarıdan gelen her metin textContent ile basılır. Buradaki denetimler yol göstermek içindir:
   asıl denetim botta (bot/beyin/miniapp.py) ve kasadadır. */
"use strict";
(() => {
const ISTEK_OMRU = 14 * 60;  // saniye; bot 15 dakikadan eski görüntüyle verilen isteği uygulamaz
const TAZE = 5 * 60;
const ekran = document.getElementById("ekran");
const demo = new URLSearchParams(location.search).get("demo") === "1" && ["127.0.0.1", "localhost"].includes(location.hostname);
const tg = demo ? sahteTelegram() : window.Telegram && window.Telegram.WebApp;
let g = null, islemler = [], geri = null, gonderildi = false, tazele = null;

// --- yardımcılar ---
function el(ad, ozellik, ...ic) {
  const e = document.createElement(ad);
  for (const [k, v] of Object.entries(ozellik || {})) {
    if (k === "tikla") e.addEventListener("click", v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...ic.filter(x => x != null && x !== false));
  return e;
}
const virgul = s => s.replace(".", ",");
const YOK = "bilinmiyor";
function isaretli(x, on = "") {
  if (x == null) return YOK;
  const y = Math.abs(x).toFixed(2);
  return (Number(y) === 0 ? "" : x < 0 ? "-" : "+") + on + virgul(y);
}
const usdt = x => x == null ? YOK : isaretli(x) + " USDT";
const tutar = x => x == null ? YOK : virgul(x.toFixed(2)) + " USDT";
const renk = x => x == null || Math.abs(x) < 0.005 ? "" : x > 0 ? "arti" : "eksi";
const ikon = x => x == null || Math.abs(x) < 0.005 ? "⚪" : x > 0 ? "🟢" : "🔴";
function fiyat(x) {  // üssüz, altı anlamlı basamak: 0,00001234
  if (x == null) return YOK;
  let s = String(Number(x.toPrecision(6)));
  if (s.includes("e")) s = x.toFixed(Math.min(20, 5 - Math.floor(Math.log10(x)))).replace(/\.?0+$/, "");
  return virgul(s);
}
function an(sn) {
  return sn == null ? YOK : new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    .format(new Date(sn * 1000)).replace("/", ".");
}
function sure(sn) {
  const dk = Math.max(0, Math.floor(sn / 60));
  return dk < 60 ? `${dk} dk` : dk < 1440 ? `${Math.floor(dk / 60)} saat` : `${Math.floor(dk / 1440)} gün ${Math.floor(dk % 1440 / 60)} saat`;
}
const simdi = () => Date.now() / 1000;
const yas = () => simdi() - Math.min(g.t, g.z == null ? g.t : g.z);
const eskidi = () => simdi() - g.t > ISTEK_OMRU;
const bayrak = n => (g.h >> n & 1) === 1;
const calisiyor = () => bayrak(0), kasaAcik = () => bayrak(1), satiliyor = () => bayrak(2), taze = () => bayrak(3), okundu = () => bayrak(4);
const titret = tur => { try { if (tg.isVersionAtLeast("6.1")) tg.HapticFeedback[tur === "sec" ? "selectionChanged" : "impactOccurred"](tur === "sec" ? undefined : "medium"); } catch (_) {} };

function islemAc([id, coin, yon, kaldirac, teminat, giris, f, stop, hedef, zorla, kar, oran, acilis, kapaniyor, neden]) {
  return { id, coin, yon, kaldirac, teminat, giris, fiyat: f, stop, hedef, zorla, kar, oran, acilis, kapaniyor: !!kapaniyor, neden };
}
const kisaAd = i => i.coin + (i.yon ? i.yon > 0 ? " long" : " short" : "");
const uzunAd = i => (i.yon ? i.yon > 0 ? "📈 LONG " : "📉 SHORT " : "") + i.coin + (i.kaldirac ? ` ${virgul(String(i.kaldirac))}x` : "");

// Fiyat oraya varırsa yaklaşık sonuç; bottaki menu.tahmin ile aynı hesap.
function tahmin(i, x) {
  if (!i.yon || !(i.giris > 0) || !(i.teminat > 0) || !(i.kaldirac > 0) || x == null) return null;
  const miktar = i.teminat * i.kaldirac / i.giris * i.yon;
  return i.fiyat > 0 && i.kar != null ? i.kar + miktar * (x - i.fiyat) : miktar * (x - i.giris);
}
function anlami(i, x) {
  const t = tahmin(i, x);
  return t == null ? "" : `yaklaşık ${usdt(t)} (yatırılana göre ${isaretli(t / i.teminat * 100, "%")})`;
}
function sayiOku(s) {  // bottaki panel_sunucu.sayi_oku ile aynı kural
  s = s.trim();
  if (/^\d{1,3}(\.\d{3}){1,3},\d{1,12}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,12}([.,]\d{1,12})?$/.test(s)) s = s.replace(",", ".");
  else return null;
  const x = Number(s);
  return x > 0 && isFinite(x) ? x : null;
}
function sorun(i, hedefMi, x) {
  if (!(i.fiyat > 0) || !i.yon) return "İşlemin şimdiki fiyatı bilinmiyor.";
  const ustte = hedefMi ? i.yon > 0 : i.yon < 0;
  if (ustte ? x <= i.fiyat : x >= i.fiyat) return `${hedefMi ? "Hedef" : "Zarar sınırı"} şimdiki fiyatın (${fiyat(i.fiyat)}) ${ustte ? "üstünde" : "altında"} olmalı.`;
  if (!hedefMi && i.zorla > 0 && i.giris > 0) {
    const sinir = i.zorla + 0.05 * (i.giris - i.zorla);
    if (i.yon > 0 ? x < sinir : x > sinir) return `Borsanın zorla kapatacağı fiyata (${fiyat(i.zorla)}) fazla yakın.`;
  }
  return "";
}

// --- istek ---
function gonder(a, ek) {
  if (gonderildi) return;
  gonderildi = true;
  const k = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join("");
  titret();
  try {
    tg.sendData(JSON.stringify({ v: 1, a, k, t: g.t, ...ek }));
  } catch (_) {
    gonderildi = false;
    goster("Gönderilemedi", [el("p", { class: "uyari", role: "alert" }, "İstek gönderilemedi, hiçbir şey değişmedi. Paneli kapatıp yeniden aç ya da sohbete /menu yaz.")], ana);
    return;
  }
  // Telegram burada paneli kapatır. Kapatmadıysa panel klavyedeki düğmeden açılmamıştır.
  goster("Bota gönderildi", [el("div", { class: "kart metin" }, el("p", {}, "Yanıtı sohbette yazar."),
    el("p", { class: "sessiz" }, "Bu pencere kapanmadıysa istek ulaşmamış olabilir: paneli sohbetin altındaki “📊 Paneli aç” düğmesinden aç."))], null);
}

/** Şu an neden iş yapılamadığı; yapılabiliyorsa boş. `islem`: tek işlemin yönetimi. */
function engel(islem) {
  if (eskidi()) return "Bu bilgiler eski. İşlem yapmak için önce Yenile'ye bas.";
  if (!islem) return "";
  if (islem.kapaniyor) return "⏳ Kapatma emri verildi; gerçekleşince sonucu sohbete yazılır.";
  if (!kasaAcik()) return satiliyor() ? "Kasa kapalı, açık işlemler kapatılıyor." : "Kasa kapalıyken tek bir işlemi yönetemezsin.";
  if (!calisiyor()) return "Bot duruyor. Tek bir işlemi yönetmek için önce Devam et.";
  if (!taze()) return "Kasa programından yeni bilgi gelmiyor; işlemi şu an yönetemezsin.";
  return "";
}

// --- ekranlar ---
/** `don`: geri düğmesinin götüreceği yer; yoksa geri yoktur. */
function goster(baslik, icerik, don, yenile) {
  geri = don; tazele = yenile || null;
  const telegramGeri = tg.isVersionAtLeast && tg.isVersionAtLeast("6.1") && tg.BackButton;
  if (telegramGeri) geri ? tg.BackButton.show() : tg.BackButton.hide();
  ekran.replaceChildren(
    ...(geri && !telegramGeri ? [el("button", { type: "button", class: "geri", tikla: () => geri && geri() }, "‹ Geri")] : []),
    el("header", { class: "ust" }, el("h1", {}, baslik), el("span", { class: "sahte" }, "SAHTE PARA")), ...icerik.filter(Boolean));
  scrollTo(0, 0);
  ekran.focus({ preventScroll: true });
  if (tazele) tazele();
}
const satir = (ad, deger, sinif, dikey) => el("div", { class: dikey ? "satir dikey" : "satir" }, el("dt", {}, ad), el("dd", { class: sinif }, deger));
const dugme = (yazi, tikla, sinif) => el("button", { type: "button", class: "dugme" + (sinif ? " " + sinif : ""), tikla }, yazi);

function yasSatiri() {
  const soz = el("span", { class: "sessiz" });
  return { kutu: el("div", { class: "yas" }, soz, el("button", { type: "button", tikla: () => gonder("yenile") }, "🔄 Yenile")),
    tazele() { const y = yas(); soz.textContent = y < 60 ? "Az önceki durum" : `${sure(y)} önceki durum` + (y > TAZE ? "; tazesi için Yenile" : ""); } };
}

function ana() {
  const fark = g.b == null ? null : g.b - g.g, karlar = islemler.map(i => i.kar);
  const toplam = okundu() && !g.x && karlar.every(k => k != null) ? karlar.reduce((a, b) => a + b, 0) : null;
  const hal = !kasaAcik() ? "🚪 Kapalı" + (satiliyor() ? ", işlemler kapatılıyor" : "") : calisiyor() ? "🤖 Çalışıyor" : "⏸ Duruyor";
  const y = yasSatiri(), uyari = el("p", { class: "uyari", role: "status", hidden: true });
  const firsat = dugme("🔎 Fırsat ara", () => sor("Fırsat aransın mı?", ["Bot piyasaya şimdi bakar, uygun bir şey bulursa işlem açar."], "Evet, ara", () => gonder("firsat")));
  const dur = calisiyor()
    ? dugme("⏸ Durdur", () => sor("Bot dursun mu?", ["Yeni işlem açmaz, bekleyen emirleri iptal eder.", "Açık işlemleri kapatmaz: zarar sınırı ve hedefiyle sürerler."],
      "Evet, durdur", () => gonder("dur"), { hep: true }))
    : dugme("▶ Devam et", () => sor("Bot devam etsin mi?", ["Yeniden fırsat arar ve işlem açabilir."], "Evet, devam et", () => gonder("devam")));
  const kasa = kasaAcik() ? dugme("🚪 Kasayı kapat", kasaKapat, "genis eksi-yazi") : dugme("▶ Kasayı aç", kasaAc, "genis");
  if (!calisiyor() || !kasaAcik()) firsat.hidden = true;
  if (firsat.hidden) dur.classList.add("genis");
  goster("Kasa paneli", [
    uyari,
    el("section", { class: "kart" },
      el("p", { class: "sessiz" }, "Bakiye"),
      el("p", { class: "buyuk" }, g.b == null ? YOK : virgul(g.b.toFixed(2)), g.b == null ? null : el("small", {}, " USDT")),
      el("p", { class: "degisim " + renk(fark) }, fark == null ? "Değişim bilinmiyor" : `${ikon(fark)} ${usdt(fark)} (başlangıçtan beri ${isaretli(fark / g.g * 100, "%")})`),
      el("dl", {}, satir("Bot", hal), g.n && calisiyor() && kasaAcik() ? satir("Sıradaki karar", g.n) : null,
        satir("Açık işlemlerin toplamı", toplam == null ? YOK : islemler.length ? `${ikon(toplam)} ${usdt(toplam)}` : "Açık işlem yok", islemler.length ? renk(toplam) : ""),
        g.p ? satir(`Bugün kapanan ${g.p[1]} işlem`, `${ikon(g.p[0])} ${usdt(g.p[0])}`, renk(g.p[0])) : null)),
    y.kutu,
    el("h2", {}, islemler.length ? `Açık işlemler (${islemler.length}${g.x ? ", hepsi sığmadı" : ""})` : "Açık işlemler"),
    islemler.length ? el("div", { class: "kart liste" }, ...islemler.map(i => el("button", { type: "button", class: "islem", tikla: () => { titret("sec"); ayrinti(i); } },
      el("b", {}, uzunAd(i)), el("b", { class: "son " + renk(i.kar) }, `${ikon(i.kar)} ${usdt(i.kar)}`),
      el("span", { class: "sessiz" }, `Şimdi ${fiyat(i.fiyat)}`), el("span", { class: "sessiz son" }, i.kapaniyor ? "⏳ kapatılıyor" : `${isaretli(i.oran, "%")} ›`))))
      : el("p", { class: "kart bos" }, okundu() ? "Şu an açık işlem yok." : "Açık işlemler okunamadı."),
    el("h2", {}, "Bot"),
    el("div", { class: "dugmeler" }, firsat, dur, kasa),
    g.c.length ? el("h2", {}, "Son kapananlar") : null,
    g.c.length ? el("div", { class: "kart liste" }, ...g.c.map(([coin, yon, kar, zaman]) => el("div", { class: "kapanan" },
      el("span", {}, kisaAd({ coin, yon }), " ", el("span", { class: "sessiz" }, an(zaman))), el("b", { class: renk(kar) }, `${ikon(kar)} ${usdt(kar)}`)))) : null,
  ], null, () => {
    y.tazele();
    const soz = engel() || (taze() ? "" : "Kasa programından yeni bilgi gelmiyor; rakamlar eski olabilir.");
    uyari.hidden = !soz; uyari.textContent = soz;
    // Durdurmak eski bilgiyle de olur: bot onu her zaman kabul eder.
    for (const d of [firsat, kasa, ...(calisiyor() ? [] : [dur])]) d.disabled = eskidi();
  });
}

function cubuk(i) {
  if (i.stop == null || i.hedef == null || i.fiyat == null || i.stop === i.hedef) return null;
  const yer = f => Math.min(Math.max((f - i.stop) / (i.hedef - i.stop), 0), 1) * 100;
  const nokta = (sinif, f) => { const e = el("i", { class: sinif }); e.style.left = yer(f).toFixed(1) + "%"; return e; };
  return el("div", {}, el("div", { class: "cubuk", role: "img", "aria-label": `Fiyat, zarar sınırından hedefe giden yolun yüzde ${yer(i.fiyat).toFixed(0)} noktasında` },
    i.giris != null ? nokta("giris", i.giris) : null, nokta("simdi", i.fiyat)), el("div", { class: "uclar" }, el("span", {}, "🛑 Zarar sınırı"), el("span", {}, "Hedef 🎯")));
}

function ayrinti(i) {
  const uyari = el("p", { class: "uyari", hidden: true });
  const yonet = [dugme("🛑 Zarar sınırı", () => seviye(i, false)), dugme("🎯 Hedef", () => seviye(i, true)), dugme("✖ İşlemi kapat", () => kapat(i), "genis eksi-yazi")];
  const orada = x => { const t = tahmin(i, x); return fiyat(x) + (t == null ? "" : ` (${usdt(t)})`); };
  goster(uzunAd(i), [
    el("section", { class: "kart" },
      el("p", { class: "buyuk " + renk(i.kar) }, i.kar == null ? YOK : isaretli(i.kar), i.kar == null ? null : el("small", {}, " USDT")),
      el("p", { class: "degisim " + renk(i.kar) }, `${ikon(i.kar)} ${isaretli(i.oran, "%")}`), cubuk(i)),
    uyari, el("div", { class: "dugmeler" }, ...yonet),
    el("dl", { class: "kart" },
      satir("Giriş fiyatı", fiyat(i.giris)), satir("Şimdiki fiyat", fiyat(i.fiyat)),
      satir("🛑 Zarar sınırı", orada(i.stop)), satir("🎯 Hedef", orada(i.hedef)),
      i.kaldirac > 1 ? satir("💥 Borsa zorla kapatır", fiyat(i.zorla)) : null,
      satir("Yatırılan", tutar(i.teminat)), satir("İşlem büyüklüğü", i.teminat != null && i.kaldirac != null ? tutar(i.teminat * i.kaldirac) : YOK),
      satir("Açıldı", i.acilis == null ? YOK : `${an(i.acilis)} (${sure(simdi() - i.acilis)} önce)`),
      i.neden ? satir("Açarkenki neden", i.neden, "", true) : null),
  ], ana, () => {
    const soz = engel(i);
    uyari.hidden = !soz; uyari.textContent = soz;
    for (const d of yonet) d.disabled = !!soz;
  });
}

/** Onay ekranı. `islem`: engeli onay beklerken de yoklanan işlem. `hep`: bilgi eskiyse de onaylanabilir. */
function sor(baslik, satirlar, evetYazisi, evet, { don = ana, tehlike = false, islem = null, hep = false } = {}) {
  const d = dugme(evetYazisi, evet, tehlike ? "tehlike" : "ana"), uyari = el("p", { class: "uyari", hidden: true });
  goster(baslik, [el("div", { class: "kart metin" }, ...satirlar.map(s => el("p", {}, s))), uyari,
    el("div", { class: "dugmeler" }, dugme("Vazgeç", don), d)], don, () => {
    const soz = hep ? "" : engel(islem);
    uyari.hidden = !soz; uyari.textContent = soz; d.disabled = !!soz;
  });
}

function kapat(i) {
  const s = i.kar == null ? `${kisaAd(i)} işleminin şu anki sonucu bilinmiyor.` : Math.abs(i.kar) < 0.005 ? `${kisaAd(i)} şu an başa baş.`
    : `${kisaAd(i)} şu an ${usdt(i.kar)} ${i.kar < 0 ? "zararda" : "kârda"}. Kapatırsan bu kesinleşir.`;
  sor(`${kisaAd(i)} kapansın mı?`, [s, "O andaki fiyattan kapanır, sonuç biraz farklı çıkabilir. Geri alınamaz. Daha açılmamış emir varsa o da iptal olur."],
    "Evet, kapat", () => gonder("kapat", { i: i.id }), { don: () => ayrinti(i), tehlike: true, islem: i });
}

function kasaKapat() {
  const karlar = islemler.map(i => i.kar), n = islemler.length;
  if (g.x) { sor("Kasayı buradan kapatamazsın", ["Açık işlemlerin hepsi bu panele sığmadı. Sohbete /menu yazıp Kasayı kapat'a bas."], "Tamam", ana, { hep: true }); return; }
  sor("Kasa kapansın mı?", [
    !okundu() ? "⚠️ Açık işlemler okunamadı; açık ne varsa HEPSİ kapanır." : n ? `⚠️ Açık ${n} işlemin HEPSİ kapanır: ${islemler.map(kisaAd).join(", ")}.`
      + (karlar.every(k => k != null) ? ` Şu anki toplam ${usdt(karlar.reduce((a, b) => a + b, 0))}, kapanınca kesinleşir.` : "") : "Şu an açık işlem yok.",
    "Kasayı yeniden açana kadar yeni işlem yapılmaz. Kapanan işlemler geri gelmez."],
    n ? "Evet, hepsini kapat" : "Evet, kapat", () => gonder("kasakapat", { i: islemler.map(i => i.id) }), { tehlike: true });
}
function kasaAc() {
  sor("Kasa açılsın mı?", [satiliyor() ? "Verdiğin kapatma emri daha bitmedi. Kasayı açarsan o emir iptal olur, kalan işlemler açık kalır." : "Bot yeniden işlem açabilir.",
    !calisiyor() && "Bot şu an duruyor: önce Devam et, sonra Kasayı aç."].filter(Boolean), "Evet, aç", () => gonder("kasaac", { s: satiliyor() }));
}

function seviye(i, hedefMi) {
  const simdiki = hedefMi ? i.hedef : i.stop, ad = hedefMi ? "Hedef" : "Zarar sınırı";
  const girdi = el("input", { id: "seviye", type: "text", inputmode: "decimal", autocomplete: "off", maxlength: "30", placeholder: fiyat(simdiki == null ? i.fiyat : simdiki), "aria-describedby": "seviye-not" });
  const not = el("p", { class: "not", id: "seviye-not", role: "status" }), devam = el("button", { type: "submit", class: "dugme ana" }, "Devam");
  const bak = () => {
    const yazi = girdi.value.trim(), x = sayiOku(yazi);
    let hata = engel(i) || (!yazi ? "" : x == null ? "Sıfırdan büyük bir sayı yaz, örneğin 58,72." : sorun(i, hedefMi, x));
    if (!hata && x != null && simdiki != null && Math.abs(x / simdiki - 1) < 1e-6) hata = "Şimdikiyle aynı.";
    not.textContent = hata || (x == null ? "Yeni fiyatı yaz." : `Fiyat ${fiyat(x)} olursa işlem kapanır: ${anlami(i, x) || "sonucu hesaplanamıyor"}.`);
    not.className = hata ? "not hata" : "not";
    girdi.setAttribute("aria-invalid", hata && yazi ? "true" : "false");
    devam.disabled = !!hata || x == null;
    return x;
  };
  girdi.addEventListener("input", bak);
  const form = el("form", { novalidate: true, class: "kart" }, el("label", { for: "seviye" }, "Yeni fiyat"), girdi, not,
    el("div", { class: "dugmeler" }, dugme("Vazgeç", () => ayrinti(i)), devam));
  form.addEventListener("submit", o => {
    o.preventDefault();
    const x = bak();
    if (devam.disabled) return;
    const eski = tahmin(i, simdiki), yeni = tahmin(i, x), yazi = girdi.value.trim();
    girdi.blur();
    sor(`${kisaAd(i)}: ${ad.toLocaleLowerCase("tr")} değişsin mi?`, [`${fiyat(simdiki)} → ${fiyat(x)}`, `Orada kapanırsa ${anlami(i, x) || "sonuç hesaplanamıyor"}.`,
      ...(!hedefMi && eski != null && yeni < eski ? ["⚠️ Bu, şimdiki sınırdan daha uzak: işler ters giderse daha çok kaybedersin."] : [])],
      "Evet, değiştir", () => gonder(hedefMi ? "hedef" : "stop", { i: i.id, f: yazi }), { don: () => goster(baslik, icerik, () => ayrinti(i), bak), islem: i });
  });
  const baslik = `${kisaAd(i)}: ${ad.toLocaleLowerCase("tr")}`;
  const icerik = [el("dl", { class: "kart" }, satir("Şimdiki fiyat", fiyat(i.fiyat)), satir("Giriş fiyatı", fiyat(i.giris)),
    satir(`Şimdiki ${ad.toLocaleLowerCase("tr")}`, fiyat(simdiki) + (tahmin(i, simdiki) == null ? "" : ` (${usdt(tahmin(i, simdiki))})`))), form];
  goster(baslik, icerik, () => ayrinti(i), bak);
  girdi.focus();
}

// --- açılış ---
function acilamadi(metin) {
  ekran.replaceChildren(el("header", { class: "ust" }, el("h1", {}, "Kasa paneli")), el("div", { class: "kart metin" }, ...metin.map(m => el("p", {}, m))));
}
/** Yalnızca bilgisayarda bakmak için (?demo=1, 127.0.0.1): sendData yollamaz, konsola yazar. */
function sahteTelegram() {
  const bos = () => {};
  return { platform: "deneme", colorScheme: matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light", isVersionAtLeast: () => false,
    ready: bos, expand: bos, onEvent: bos, sendData: x => console.log("sendData", x) };
}

async function basla() {
  if (!tg || !tg.platform || tg.platform === "unknown") {
    acilamadi(["Bu sayfa yalnızca Telegram'daki bottan açılır.", "Telegram'da bota /panel yaz, sonra “📊 Paneli aç” düğmesine dokun."]);
    return;
  }
  const tema = () => { document.documentElement.dataset.tema = tg.colorScheme === "dark" ? "dark" : "light"; };
  tema();
  tg.onEvent("themeChanged", tema);
  tg.ready();
  tg.expand();
  if (tg.isVersionAtLeast("6.1")) { tg.setHeaderColor("secondary_bg_color"); tg.setBackgroundColor("secondary_bg_color"); tg.BackButton.onClick(() => geri && geri()); }
  g = await Veri.coz(location.hash, location.search);
  if (!g) {
    acilamadi(["Botun bilgileri bu pencereye ulaşmadı.", "Sohbete /panel yaz, gelen mesajın altındaki “📊 Paneli aç” düğmesine dokun."]);
    return;
  }
  islemler = g.a.map(islemAc);
  ana();
  setInterval(() => tazele && tazele(), 10000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tazele) tazele(); });
}
basla();
})();
