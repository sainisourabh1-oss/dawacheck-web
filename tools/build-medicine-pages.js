// Builds /medicines (brands in the app's shelf list, English + Hindi) and /generics (every
// product on the official PMBJP list) from the backend data, plus sitemap.xml.
// Only PMBJP prices are shown as Jan Aushadhi prices; branded prices are marked as estimates.
// Run: node tools/build-medicine-pages.js   (needs ../backend next to this repo)
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const BACKEND = path.join(ROOT, "..", "backend");
const { canonicalSalt, saltTokens } = require(path.join(BACKEND, "lib", "canonicalSalt"));
const JA = JSON.parse(fs.readFileSync(path.join(BACKEND, "ja_catalog.json"), "utf8"));
const SHELF = JSON.parse(fs.readFileSync(path.join(BACKEND, "medicines.json"), "utf8"));
const SITE = "https://dawacheck.in";
const PLAY = "https://play.google.com/store/apps/details?id=com.india.dawacheck&amp;referrer=utm_source%3Dweb_";
const PMBI = "https://www.pmbi.co.in/ProductList.aspx";
const KENDRA = "https://janaushadhi.gov.in/";
const LIST_DATE = "14 Nov 2026";

// Same matching as backend server.js (indexCatalog + jaLookup): an ambiguous fingerprint
// (same key, different price or pack) gives no match rather than a wrong price.
const JA_INDEX = new Map();
for (const p of JA) {
  const k = canonicalSalt(p.name);
  if (!k) continue;
  if (!JA_INDEX.has(k)) { JA_INDEX.set(k, p); continue; }
  const q = JA_INDEX.get(k);
  if (q && (q.mrp !== p.mrp || q.unit !== p.unit)) JA_INDEX.set(k, null);
}
const JA_BY_DRUGS = new Map();
for (const p of JA) {
  const k = Array.from(saltTokens(p.name)).sort().join(" ");
  if (k) JA_BY_DRUGS.set(k, JA_BY_DRUGS.has(k) ? null : p);
}
function jaLookup(salt) {
  const key = canonicalSalt(salt);
  const exact = JA_INDEX.get(key);
  if (exact) return exact;
  if (/\d/.test(key)) return null;
  return JA_BY_DRUGS.get(Array.from(saltTokens(salt)).sort().join(" ")) || null;
}
const SWITCH_CARE = /\b(levothyroxine|thyroxine|warfarin|acenocoumarol|phenytoin|carbamazepine|oxcarbazepine|valpro\w*|divalproex|lamotrigine|levetiracetam|phenobarbit\w*|lithium|digoxin|theophylline|cyclosporine|ciclosporin|tacrolimus|clozapine|amiodarone|mycophenolate|sirolimus|everolimus)\b/i;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inr = (n) => "Rs " + (Number.isInteger(n) ? n : n.toFixed(2));
const slugify = (s) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
function uniqueSlugs(items, nameOf) {
  const seen = new Map();
  return items.map((it) => {
    let s = slugify(nameOf(it)) || "item";
    const n = (seen.get(s) || 0) + 1; seen.set(s, n);
    return n > 1 ? s + "-" + n : s;
  });
}
// Per-unit saving only when both packs count tablets/capsules, so the units are comparable.
function unitCount(pack) {
  const m = /^(\d+)\s*(tablets?|capsules?|tab\/cap|tabs?|caps?)\b/i.exec(String(pack || "").trim());
  return m ? Number(m[1]) : null;
}
function savingPct(brandPrice, brandPack, jaPrice, jaPack) {
  const a = unitCount(brandPack), b = unitCount(jaPack);
  if (!a || !b || brandPrice == null || jaPrice == null) return null;
  const pct = Math.round((1 - (jaPrice / b) / (brandPrice / a)) * 100);
  return pct > 0 && pct < 100 ? pct : null;
}

const CSS = `:root{--paper:#F7F5F0;--card:#fff;--ink:#0F1B2D;--muted:#5B6576;--line:#E4E1D8;--blue:#2F66B8;--soft:#E7EEF8;--red:#C2412D;--green:#1E7A46}
@media (prefers-color-scheme:dark){:root{--paper:#0C1320;--card:#121B2B;--ink:#EEF2F8;--muted:#97A3B6;--line:#223047;--blue:#6E9BE0;--soft:#17243A;--red:#E0735F;--green:#5CC08A}}
*{box-sizing:border-box;margin:0;padding:0}body{background:var(--paper);color:var(--ink);font:400 17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}
a{color:var(--blue)}.wrap{max-width:760px;margin:0 auto;padding:0 20px}
header{border-bottom:1px solid var(--line)}header .wrap{display:flex;justify-content:space-between;align-items:center;height:60px}
header a{text-decoration:none;color:var(--ink);font-weight:600}header nav a{font-weight:400;color:var(--muted);margin-left:16px;font-size:15px}
h1{font-size:30px;line-height:1.25;margin:32px 0 6px}h2{font-size:21px;margin:28px 0 10px}.sub{color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin:18px 0}
.row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)}.row:last-child{border:0}
.price{font-size:22px;font-weight:700}.ja{color:var(--green)}.tag{display:inline-block;font-size:13px;padding:2px 8px;border-radius:99px;background:var(--soft);margin-top:4px}
.pct{font-size:26px;font-weight:700;color:var(--green)}.warn{border-color:var(--red)}.warn b{color:var(--red)}
.cta{display:inline-block;background:var(--blue);color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:12px;margin:6px 8px 6px 0}
.cta.ghost{background:transparent;color:var(--blue);border:1px solid var(--blue)}
ul.cols{columns:2;list-style:none;margin:8px 0}ul.cols li{padding:3px 0;break-inside:avoid}@media(max-width:560px){ul.cols{columns:1}}
.letters a{display:inline-block;margin:0 8px 6px 0}small,.note{color:var(--muted);font-size:14px}footer{border-top:1px solid var(--line);margin-top:40px;padding:24px 0 40px;color:var(--muted);font-size:14px}footer p{margin-bottom:8px}`;

const L = {
  en: {
    lang: "en", home: "Home", brandsIdx: "Medicines A-Z", genericsIdx: "Jan Aushadhi list",
    salt: "Salt", category: "Used for", rx: "Prescription medicine",
    jaHead: "Jan Aushadhi generic (official PMBJP list)",
    jaNone: "We did not find this exact salt and strength on the official PMBJP product list.",
    brandHead: "Typical branded price (estimate)",
    brandNote: "An estimate. The MRP printed on your strip may differ.",
    lessPerTab: (p) => `About ${p}% less per tablet than the typical branded price (estimate)`,
    switchCare: "Narrow-range medicine: switch brands only with your doctor's supervision, even to the same salt.",
    otherBrands: "Other brands with the same salt",
    ask: "Generic medicines with the same salt and strength are meant to work the same way, but always ask your doctor or pharmacist before switching.",
    src: "Source", srcText: `PMBI product list (Dept. of Pharmaceuticals), as published on ${LIST_DATE}`,
    getApp: "Check your medicines in the DawaCheck app", kendra: "Find a Jan Aushadhi Kendra",
    disclaimer: "DawaCheck is an independent app and is not affiliated with or endorsed by the Government of India, PMBI or PMBJP. It does not sell medicines and is not medical advice.",
    title: (b) => `${b} price and Jan Aushadhi generic | DawaCheck`,
    h1: (b) => `${b}: price and Jan Aushadhi generic`,
    desc: (b, s, ja) => ja ? `${b} contains ${s}. The official Jan Aushadhi price for the same salt is ${inr(ja.mrp)} for ${ja.unit}. Compare before you buy.` : `${b} contains ${s}. See the typical price and check for a Jan Aushadhi generic before you buy.`,
    idxTitle: "Medicine prices A-Z: branded vs Jan Aushadhi generic | DawaCheck",
    idxH1: "Medicine prices A-Z", idxSub: "Common medicines, their salt, and the official Jan Aushadhi price for the same salt.",
    other: "हिन्दी",
  },
  hi: {
    lang: "hi", home: "होम", brandsIdx: "दवाएँ A-Z", genericsIdx: "जन औषधि सूची",
    salt: "साल्ट", category: "उपयोग", rx: "डॉक्टर की पर्ची वाली दवा",
    jaHead: "जन औषधि जेनेरिक (आधिकारिक PMBJP सूची)",
    jaNone: "आधिकारिक PMBJP सूची में यही साल्ट और यही ताकत नहीं मिली।",
    brandHead: "ब्रांडेड दवा का सामान्य दाम (अनुमान)",
    brandNote: "यह अनुमान है। आपकी पत्ती पर छपा MRP अलग हो सकता है।",
    lessPerTab: (p) => `ब्रांडेड दवा के अनुमानित दाम से प्रति गोली लगभग ${p}% कम`,
    switchCare: "यह सीमित दायरे वाली दवा है: वही साल्ट होने पर भी ब्रांड केवल डॉक्टर की निगरानी में बदलें।",
    otherBrands: "इसी साल्ट वाले दूसरे ब्रांड",
    ask: "एक ही साल्ट और ताकत वाली जेनेरिक दवाएँ एक जैसा काम करने के लिए बनी हैं, फिर भी दवा बदलने से पहले अपने डॉक्टर या फार्मासिस्ट से ज़रूर पूछें।",
    src: "स्रोत", srcText: `PMBI उत्पाद सूची (फार्मास्यूटिकल्स विभाग), ${LIST_DATE} को प्रकाशित`,
    getApp: "DawaCheck ऐप में अपनी दवाएँ जाँचें", kendra: "नज़दीकी जन औषधि केंद्र खोजें",
    disclaimer: "DawaCheck एक स्वतंत्र ऐप है। यह भारत सरकार, PMBI या PMBJP से जुड़ा या उनके द्वारा समर्थित नहीं है। यह दवा नहीं बेचता और चिकित्सा सलाह नहीं है।",
    title: (b) => `${b} का दाम और जन औषधि जेनेरिक | DawaCheck`,
    h1: (b) => `${b}: दाम और जन औषधि जेनेरिक`,
    desc: (b, s, ja) => ja ? `${b} में ${s} है। इसी साल्ट का आधिकारिक जन औषधि दाम ${inr(ja.mrp)} (${ja.unit}) है। खरीदने से पहले तुलना करें।` : `${b} में ${s} है। खरीदने से पहले सामान्य दाम और जन औषधि जेनेरिक देखें।`,
    idxTitle: "दवाओं के दाम A-Z: ब्रांडेड बनाम जन औषधि जेनेरिक | DawaCheck",
    idxH1: "दवाओं के दाम A-Z", idxSub: "आम दवाएँ, उनका साल्ट, और उसी साल्ट का आधिकारिक जन औषधि दाम।",
    other: "English",
  },
};

function page({ lang, title, desc, canonical, alt, body, t }) {
  const hre = alt ? `<link rel="alternate" hreflang="${lang}" href="${canonical}"><link rel="alternate" hreflang="${lang === "en" ? "hi" : "en"}" href="${alt}"><link rel="alternate" hreflang="x-default" href="${lang === "en" ? canonical : alt}">` : "";
  const up = lang === "hi" ? "../../" : "../";
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">${hre}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/assets/og.png">
<link rel="icon" href="${up}assets/icon.png">
<style>${CSS}</style>
</head>
<body>
<header><div class="wrap"><a href="${up}index.html">DawaCheck</a><nav><a href="${up}${lang === "hi" ? "hi/" : ""}medicines/index.html">${t.brandsIdx}</a><a href="${up}generics/index.html">${t.genericsIdx}</a>${alt ? `<a href="${alt.replace(SITE + "/", up)}" hreflang="${lang === "en" ? "hi" : "en"}">${t.other}</a>` : ""}</nav></div></header>
<main class="wrap">
${body}
</main>
<footer><div class="wrap"><p>${t.disclaimer}</p><p><a href="${up}privacy.html">Privacy</a> &middot; <a href="${up}terms.html">Terms</a> &middot; <a href="mailto:support@dawacheck.in">support@dawacheck.in</a></p></div></footer>
</body>
</html>
`;
}

function ctas(t, src) {
  return `<p><a class="cta" href="${PLAY}${src}">${t.getApp}</a><a class="cta ghost" href="${KENDRA}" rel="noopener">${t.kendra}</a></p>`;
}

// ---- build ----
const shelf = SHELF.slice().sort((a, b) => a.brand.localeCompare(b.brand));
const brandSlugs = uniqueSlugs(shelf, (m) => m.brand);
const jaSorted = JA.slice().sort((a, b) => a.name.localeCompare(b.name));
const jaSlugs = uniqueSlugs(jaSorted, (p) => p.name);
const jaSlugOf = new Map(jaSorted.map((p, i) => [p, jaSlugs[i]]));
const brandsByJa = new Map();
shelf.forEach((m, i) => { const hit = jaLookup(m.salt); if (hit) { if (!brandsByJa.has(hit)) brandsByJa.set(hit, []); brandsByJa.get(hit).push({ m, slug: brandSlugs[i] }); } });

for (const d of ["medicines", "hi/medicines", "generics"]) {
  fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
  fs.mkdirSync(path.join(ROOT, d), { recursive: true });
}
const urls = [];
let matched = 0;

for (const lang of ["en", "hi"]) {
  const t = L[lang];
  const dir = lang === "en" ? "medicines" : "hi/medicines";
  const other = lang === "en" ? "hi/medicines" : "medicines";
  shelf.forEach((m, i) => {
    const slug = brandSlugs[i];
    const ja = jaLookup(m.salt);
    if (ja && lang === "en") matched++;
    const pct = ja ? savingPct(m.brandPrice, m.brandPack, ja.mrp, ja.unit) : null;
    const care = m.switchCare || SWITCH_CARE.test(m.salt);
    const alts = (m.alts || []).map((a) => esc(a.brand));
    const body = `<h1>${esc(t.h1(m.brand))}</h1>
<p class="sub">${t.salt}: <b>${esc(m.salt)}</b>${m.category ? ` &middot; ${t.category}: ${esc(m.category)}` : ""}${m.rx ? ` &middot; ${t.rx}` : ""}</p>
<div class="card">
${ja ? `<div class="row"><div><b>${t.jaHead}</b><br><span class="tag">${esc(ja.name)}</span></div><div class="price ja">${inr(ja.mrp)}<br><small>${esc(ja.unit)}</small></div></div>` : `<div class="row"><div><b>${t.jaHead}</b><br><span class="note">${t.jaNone}</span></div></div>`}
${m.brandPrice != null ? `<div class="row"><div><b>${t.brandHead}</b><br><span class="note">${esc(m.brand)} &middot; ${t.brandNote}</span></div><div class="price">${inr(m.brandPrice)}<br><small>${esc(m.brandPack)}</small></div></div>` : ""}
${pct ? `<div class="row"><div class="pct">${esc(t.lessPerTab(pct))}</div></div>` : ""}
</div>
${care ? `<div class="card warn"><b>${t.switchCare}</b></div>` : ""}
${alts.length ? `<h2>${t.otherBrands}</h2><p>${alts.join(", ")}</p>` : ""}
<p>${t.ask}</p>
${ctas(t, lang === "en" ? "medicine" : "medicine_hi")}
${ja ? `<p class="note">${t.src}: <a href="${PMBI}" rel="noopener">${t.srcText}</a>${lang === "en" ? ` &middot; <a href="../generics/${jaSlugOf.get(ja)}.html">${esc(ja.name)}</a>` : ""}</p>` : ""}`;
    fs.writeFileSync(path.join(ROOT, dir, slug + ".html"), page({
      lang, t, title: t.title(m.brand), desc: t.desc(m.brand, m.salt, ja),
      canonical: `${SITE}/${dir}/${slug}.html`, alt: `${SITE}/${other}/${slug}.html`, body,
    }));
    urls.push(`${SITE}/${dir}/${slug}.html`);
  });
  const list = shelf.map((m, i) => `<li><a href="${brandSlugs[i]}.html">${esc(m.brand)}</a> <small>${esc(m.salt)}</small></li>`).join("\n");
  fs.writeFileSync(path.join(ROOT, dir, "index.html"), page({
    lang, t, title: t.idxTitle, desc: t.idxSub, canonical: `${SITE}/${dir}/index.html`, alt: `${SITE}/${other}/index.html`,
    body: `<h1>${t.idxH1}</h1><p class="sub">${t.idxSub}</p>${ctas(t, lang === "en" ? "medicine_index" : "medicine_index_hi")}<ul class="cols">${list}</ul>`,
  }));
  urls.push(`${SITE}/${dir}/index.html`);
}

const tg = L.en;
jaSorted.forEach((p, i) => {
  const slug = jaSlugs[i];
  const brands = brandsByJa.get(p) || [];
  const body = `<h1>${esc(p.name)}</h1>
<p class="sub">Jan Aushadhi generic medicine price</p>
<div class="card"><div class="row"><div><b>${tg.jaHead}</b><br><span class="note">${esc(p.unit)}</span></div><div class="price ja">${inr(p.mrp)}</div></div></div>
${brands.length ? `<h2>Branded medicines with the same salt</h2><ul>${brands.map((b) => `<li><a href="../medicines/${b.slug}.html">${esc(b.m.brand)}</a></li>`).join("")}</ul>` : ""}
<p>Available at Jan Aushadhi Kendras (government generic medicine stores). Stock varies by store.</p>
<p>${tg.ask}</p>
${ctas(tg, "generic")}
<p class="note">${tg.src}: <a href="${PMBI}" rel="noopener">${tg.srcText}</a></p>`;
  fs.writeFileSync(path.join(ROOT, "generics", slug + ".html"), page({
    lang: "en", t: tg, title: `${p.name} - Jan Aushadhi price ${inr(p.mrp)} | DawaCheck`,
    desc: `Official Jan Aushadhi (PMBJP) price of ${p.name}: ${inr(p.mrp)} for ${p.unit}. Compare with branded medicines before you buy.`,
    canonical: `${SITE}/generics/${slug}.html`, body,
  }));
  urls.push(`${SITE}/generics/${slug}.html`);
});
const byLetter = new Map();
jaSorted.forEach((p, i) => { const c = /[A-Z]/.test(p.name[0].toUpperCase()) ? p.name[0].toUpperCase() : "#"; if (!byLetter.has(c)) byLetter.set(c, []); byLetter.get(c).push(`<li><a href="${jaSlugs[i]}.html">${esc(p.name)}</a> <small>${inr(p.mrp)}</small></li>`); });
fs.writeFileSync(path.join(ROOT, "generics", "index.html"), page({
  lang: "en", t: tg, title: "Jan Aushadhi medicine price list A-Z (PMBJP) | DawaCheck",
  desc: `All ${JA.length} products on the official PMBJP list with their Jan Aushadhi price, A-Z.`, canonical: `${SITE}/generics/index.html`,
  body: `<h1>Jan Aushadhi price list A-Z</h1><p class="sub">${JA.length} products from the official PMBJP list, with price and pack. ${tg.srcText}.</p>
<p class="letters">${[...byLetter.keys()].map((c) => `<a href="#l-${c === "#" ? "num" : c}">${c}</a>`).join("")}</p>
${[...byLetter].map(([c, items]) => `<h2 id="l-${c === "#" ? "num" : c}">${c}</h2><ul class="cols">${items.join("\n")}</ul>`).join("\n")}
${ctas(tg, "generic_index")}`,
}));
urls.push(`${SITE}/generics/index.html`);

const today = new Date().toISOString().slice(0, 10);
const all = [`${SITE}/`, ...urls];
fs.writeFileSync(path.join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map((u) => `<url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(ROOT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`brands ${shelf.length} (matched to PMBJP ${matched}) x2 langs, generics ${JA.length}, sitemap ${all.length} urls`);
