/* EzyIt app: state, pricing, views, routing, actions. */
"use strict";

/* ========== State ========== */
const KEY = "ezyit-v1"; // never change: convert old data in load() instead

function load() {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { d = {}; }
  // Older shape used "location"
  if (d.location && !d.loc) d.loc = d.location;
  delete d.location;
  const s = Object.assign({ loc: null, cart: {}, favs: [], user: null, addrs: [], orders: [], coupon: null, recent: [] }, d);
  // Drop cart lines and favourites whose product or size no longer exists
  for (const k of Object.keys(s.cart)) if (!line(k, s.cart[k])) delete s.cart[k];
  s.favs = s.favs.filter(id => PRODUCTS[id]);
  // We only deliver in Kerala now: ask again if an older location was elsewhere
  if (s.loc && !isKeralaPin(String(s.loc.pin))) s.loc = null;
  return s;
}

const S = load();
const ui = {
  route: "home", arg: "", q: "", sort: "rel",
  pick: {},                 // product page choices by product id
  couponErr: "", couponMsg: "",
  addr: null, addrForm: null, addrErr: {}, slot: "now", pay: "cod", notes: [],
  placing: false, cancelAsk: false,
  loc: { q: "", err: "", busy: false },
  si: null,                 // sign-in dialog state
  cs: {},                   // size shown on each product card
  sheet: null,              // product id in the size sheet
  seen: new Set()           // sections already faded in
};

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ }
}

/* ========== Helpers ========== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rs = n => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const ic = (name, cls = "") => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const PL = RAW; // product list
const offPct = s => s.mrp > s.price ? Math.round((s.mrp - s.price) / s.mrp * 100) : 0;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fmtPhone = p => `+91 ${p.slice(0, 5)} ${p.slice(5)}`;
const eta = () => S.loc ? S.loc.eta : 12;

function rate(p, price, amt) {
  const r1 = x => Math.round(x * 10) / 10;
  if (p.unit === "pc") return `${rs(r1(price / amt))}/pc`;
  if (p.sizes[p.sizes.length - 1].amt >= 1000) return `${rs(r1(price / amt * 1000))}/${p.unit === "g" ? "kg" : "L"}`;
  return `${rs(r1(price / amt * 100))}/100 ${p.unit}`;
}

/* ========== Pricing ========== */
// Price a typed amount at the rate of the largest size at or below it, never above the next size up.
function quote(p, amt) {
  const s = p.sizes;
  let i = -1;
  s.forEach((z, k) => { if (z.amt <= amt) i = k; });
  const base = s[Math.max(i, 0)];
  let price = Math.floor(amt * base.price / base.amt);
  let mrp = Math.floor(amt * base.mrp / base.amt);
  const next = s[i + 1];
  if (next && price > next.price) price = next.price;
  if (next && mrp > next.mrp) mrp = next.mrp;
  return { price, mrp: Math.max(mrp, price) };
}

// A cart line from its key: "apple|v2" is the third size, "apple|a5000" is a typed 5,000 g.
function line(key, qty) {
  const [id, v] = key.split("|");
  const p = PRODUCTS[id];
  if (!p || !v || !(qty > 0)) return null;
  let price, mrp, amt, label, typed = false;
  if (v[0] === "v") {
    const s = p.sizes[+v.slice(1)];
    if (!s) return null;
    ({ price, mrp, amt } = s);
    label = s.name;
  } else if (v[0] === "a") {
    amt = +v.slice(1);
    if (!(amt > 0)) return null;
    ({ price, mrp } = quote(p, amt));
    label = fmtAmt(amt, p.unit);
    typed = true;
  } else return null;
  return { key, id, p, qty, label, price, mrp, amt, typed, total: price * qty, mrpTotal: mrp * qty };
}

function lines() {
  return Object.entries(S.cart).map(([k, q]) => line(k, q)).filter(Boolean);
}

function hasOrdered() { return S.orders.some(o => o.status !== "cancelled"); }

// Does a coupon qualify? → {ok, off} or {ok:false, why, keep}. keep: worth saving until the cart qualifies.
function couponCheck(c, items, itemTotal, delivery) {
  if (c.firstOrder && hasOrdered()) return { ok: false, why: `${c.code} is only for your first order` };
  const names = c.cats ? c.cats.map(id => CAT[id].name.toLowerCase()).join(" and ") : "";
  const base = c.cats ? items.filter(l => c.cats.includes(l.p.cat)).reduce((a, l) => a + l.total, 0) : itemTotal;
  if (base < c.min) {
    const more = rs(c.min - base);
    return { ok: false, keep: true, why: c.cats ? `Add ${more} more of ${names} to use ${c.code}` : `Add items worth ${more} more to use ${c.code}` };
  }
  let off = 0;
  if (c.type === "flat") off = c.value;
  if (c.type === "pct") off = Math.min(Math.floor(base * c.value / 100), c.max || Infinity);
  if (c.type === "delivery") {
    if (!delivery) return { ok: false, keep: true, why: `You already get free delivery, so ${c.code} isn't needed` };
    off = delivery;
  }
  return { ok: true, off: Math.min(off, itemTotal) };
}

// The only place totals are calculated.
function bill() {
  const items = lines();
  const itemTotal = items.reduce((a, l) => a + l.total, 0);
  const mrpTotal = items.reduce((a, l) => a + l.mrpTotal, 0);
  const count = items.reduce((a, l) => a + l.qty, 0);
  const delivery = !items.length || itemTotal >= FEES.freeOver ? 0 : FEES.delivery;
  const handling = items.length ? FEES.handling : 0;
  let coupon = null, couponWhy = "";
  if (S.coupon) {
    const c = COUPONS.find(x => x.code === S.coupon);
    if (c && items.length) {
      const r = couponCheck(c, items, itemTotal, delivery);
      if (r.ok) coupon = { code: c.code, title: c.title, off: r.off };
      else couponWhy = r.why;
    }
  }
  const off = coupon ? coupon.off : 0;
  const total = Math.max(0, itemTotal + delivery + handling - off);
  return {
    items, count, itemTotal, mrpTotal, delivery, handling, coupon, couponWhy, off, total,
    saved: mrpTotal - itemTotal + off,
    toFree: Math.max(0, FEES.freeOver - itemTotal),
    short: items.length && itemTotal < FEES.minOrder ? FEES.minOrder - itemTotal : 0
  };
}

/* ========== Small pieces of HTML ========== */
function packSvg(p) {
  const T = {
    green: ["#0d662e", "#ffffff", "#e3f2e8"],
    black: ["#0b0b0b", "#ffffff", "#0d662e"],
    pale: ["#e3f2e8", "#0d662e", "#0d662e"],
    white: ["#ffffff", "#0d662e", "#0d662e"]
  }[p.tone] || ["#0d662e", "#ffffff", "#e3f2e8"];
  const [fill, ink, acc] = T;
  const edge = p.tone === "white" ? ` stroke="#cfe5d6" stroke-width="1.5"` : "";
  const body = {
    pouch: `<path d="M26 20h48l4 10v54q0 6-6 6H28q-6 0-6-6V30z" fill="${fill}"${edge}/><rect x="26" y="14" width="48" height="8" rx="2" fill="${acc}"/>`,
    bottle: `<rect x="43" y="6" width="14" height="9" rx="2" fill="${acc}"/><path d="M41 15h18l7 13v56q0 6-6 6H40q-6 0-6-6V28z" fill="${fill}"${edge}/>`,
    jar: `<rect x="27" y="12" width="46" height="13" rx="4" fill="${acc}"/><rect x="24" y="24" width="52" height="66" rx="12" fill="${fill}"${edge}/>`,
    carton: `<path d="M24 22l8-10h36l8 10z" fill="${acc}"/><rect x="24" y="22" width="52" height="68" rx="5" fill="${fill}"${edge}/>`,
    tub: `<rect x="16" y="26" width="68" height="11" rx="5" fill="${acc}"/><path d="M20 37h60l-6 47q-1 6-7 6H33q-6 0-7-6z" fill="${fill}"${edge}/>`
  }[p.shape] || "";
  const y = p.shape === "tub" ? 62 : 58;
  const fs = p.short.length > 7 ? 9 : 11;
  return `<svg class="pack" viewBox="0 0 100 100" role="img" aria-label="${esc(p.name)} pack">${body}
    <text x="50" y="${y - 12}" text-anchor="middle" font-family="Rubik, sans-serif" font-weight="800" font-size="8" fill="${ink}" opacity=".85">EzyIt</text>
    <text x="50" y="${y + 2}" text-anchor="middle" font-family="Rubik, sans-serif" font-weight="800" font-size="${fs}" fill="${ink}">${esc(p.short)}</text></svg>`;
}

// Photo for a product: new cut-out in img/photos/ if listed in PHOTOS, else the older photo, else a drawn pack.
const photoSrc = name => PHOTOS.has(name) ? `img/photos/${name}.webp` : "";
function pic(p, lazy = true, alt) {
  const cut = photoSrc(p.id), src = cut || p.img;
  if (!src) return packSvg(p);
  return `<img class="${cut ? "cut" : "old"}" src="${src}" alt="${esc(alt ?? p.name)}" width="800" height="800"${lazy ? ' loading="lazy"' : ' fetchpriority="high"'} decoding="async" onload="this.parentNode.classList.add('ok')">`;
}

function stepper(key, q, label = "") {
  if (!q) return `<button class="btn add" data-a="add" data-k="${key}" aria-label="Add ${esc(label)}">Add</button>`;
  return `<div class="step" role="group" aria-label="Quantity of ${esc(label)}">
    <button data-a="dec" data-k="${key}" aria-label="One less">−</button>
    <span aria-live="polite">${q}</span>
    <button data-a="inc" data-k="${key}" aria-label="One more"${q >= FEES.maxQty ? " disabled" : ""}>+</button></div>`;
}

function favBtn(p) {
  const on = S.favs.includes(p.id);
  return `<button class="fav${on ? " on" : ""}" data-a="fav" data-id="${p.id}" aria-pressed="${on}" aria-label="${on ? "Remove " + esc(p.name) + " from" : "Add " + esc(p.name) + " to"} favourites">${ic("heart")}</button>`;
}

// The size a card shows: chosen in the size sheet, else the product's default
const cardSize = p => ui.cs[p.id] ?? p.d;

function card(p) {
  const i = cardSize(p), s = p.sizes[i], key = `${p.id}|v${i}`, q = S.cart[key] || 0, off = offPct(s);
  return `<article class="pc">
    <a class="pc-pic ph${PHOTOS.has(p.id) ? " cut" : ""}" href="#p-${p.id}" tabindex="-1">${pic(p, true, `${p.name}, ${s.name}`)}</a>
    ${off ? `<span class="pc-off">${off}% OFF</span>` : ""}
    ${favBtn(p)}
    <div class="pc-body">
      <a class="pc-name" href="#p-${p.id}">${esc(p.name)}</a>
      <button class="pc-size" data-a="sizeSheet" data-id="${p.id}" aria-label="${s.name}. Choose from ${p.sizes.length} sizes or type your own amount">${s.name}${ic("down")}</button>
      <div class="price"><b>${rs(s.price)}</b>${s.mrp > s.price ? `<s>${rs(s.mrp)}</s>` : ""}</div>
      <div class="pc-foot">
        ${q ? stepper(key, q, `${p.name} ${s.name}`) : `<button class="btn add wide" data-a="add" data-k="${key}" aria-label="Add ${esc(p.name)} ${s.name} to cart">${ic("plus")}Add to cart</button>`}
      </div>
    </div>
  </article>`;
}

// A small photo for a category chip: a cut-out if there is one, else a photo
function catThumb(c) {
  const cut = photoSrc("cat-" + c.id) || [c.thumb, ...(c.pics || [])].filter(id => id && PHOTOS.has(id)).map(photoSrc)[0];
  const src = cut || (c.img ? `img/${c.img}.webp` : PRODUCTS[c.pics[0]].img);
  return `<span class="cc-pic${cut ? " cut" : ""}"><img src="${src}" alt="" loading="lazy" decoding="async"></span>`;
}

// A sideways row of chips with arrows and faded edges that show only when there is more to see
const scroller = (id, label, track, cls = "") => `<div class="scroller${cls ? " " + cls : ""}" data-sc>
  <button class="sc-arrow l" data-a="scroll" data-row="${id}" data-dir="-1" aria-label="Show earlier ${label}" tabindex="-1">${ic("left")}</button>
  ${track}
  <button class="sc-arrow r" data-a="scroll" data-row="${id}" data-dir="1" aria-label="Show more ${label}" tabindex="-1">${ic("right")}</button>
</div>`;
function scrollers(reveal) {
  $$("[data-sc]").forEach(w => {
    const t = w.querySelector(".sc-track");
    if (!t) return;
    // Bring the chosen chip into view if it is hidden off either edge
    const on = reveal && t.querySelector('[aria-current="page"], [aria-pressed="true"]');
    if (on && (on.offsetLeft < t.scrollLeft || on.offsetLeft + on.offsetWidth > t.scrollLeft + t.clientWidth)) {
      t.style.scrollBehavior = "auto"; t.scrollLeft = on.offsetLeft - (t.clientWidth - on.offsetWidth) / 2; t.style.scrollBehavior = "";
    }
    w.classList.toggle("can-l", t.scrollLeft > 4);
    w.classList.toggle("can-r", t.scrollLeft + t.clientWidth < t.scrollWidth - 4);
  });
}

// Black "Show all" pill
const showAll = (href, label = "Show all") => `<a class="showall" href="${href}">${label}<span class="sa-ic">${ic("right")}</span></a>`;

// Sections fade in once; remember which ones have already been seen
const rv = key => `data-rv="${key}" class="rv${ui.seen.has(key) ? " shown" : ""}"`;

function row(title, list, opts = {}) {
  if (!list.length) return "";
  const id = "row-" + title.toLowerCase().replace(/[^a-z]+/g, "-");
  return `<section ${rv(id)}>
    <div class="sec-h"><div><h2>${title}</h2>${opts.sub ? `<p class="sec-sub">${opts.sub}</p>` : ""}</div>
      <span class="sec-act"><span class="arrows"><button class="arrow" data-a="scroll" data-row="${id}" data-dir="-1" aria-label="Scroll left">${ic("left")}</button><button class="arrow" data-a="scroll" data-row="${id}" data-dir="1" aria-label="Scroll right">${ic("right")}</button></span>${opts.href ? showAll(opts.href) : ""}</span>
    </div>
    <div class="row" id="${id}" data-keep>${list.map(card).join("")}</div>
  </section>`;
}

const grid = list => `<div class="grid">${list.map(card).join("")}</div>`;

function empty(icon, title, text, cta = `<a class="btn" href="#home">Start shopping</a>`) {
  return `<div class="empty"><span class="empty-ic">${ic(icon)}</span><h2>${title}</h2><p>${text}</p>${cta}</div>`;
}

function sortList(list) {
  const by = {
    low: (a, b) => a.sizes[a.d].price - b.sizes[b.d].price,
    high: (a, b) => b.sizes[b.d].price - a.sizes[a.d].price,
    off: (a, b) => offPct(b.sizes[b.d]) - offPct(a.sizes[a.d])
  }[ui.sort];
  return by ? [...list].sort(by) : list;
}

function sortBar(n) {
  const o = [["rel", "Relevance"], ["low", "Price: low to high"], ["high", "Price: high to low"], ["off", "Biggest discount"]];
  return `<div class="tools"><span class="muted">${plural(n, "item", "items")}</span>
    <div class="chips scroll" role="group" aria-label="Sort">${o.map(([v, t]) => `<button class="chip" data-a="sort" data-v="${v}" aria-pressed="${ui.sort === v}">${t}</button>`).join("")}</div></div>`;
}

const byTag = t => PL.filter(p => p.tags.includes(t));

function boughtBefore() {
  const ids = [];
  S.orders.forEach(o => o.lines.forEach(l => { if (PRODUCTS[l.id] && !ids.includes(l.id)) ids.push(l.id); }));
  return ids.map(id => PRODUCTS[id]);
}

/* ========== Shared boxes: coupons and bill ========== */
function couponBox(b) {
  const applied = b.coupon;
  const list = COUPONS.map(c => {
    const r = b.items.length ? couponCheck(c, b.items, b.itemTotal, b.delivery) : { ok: false, why: c.text };
    const on = S.coupon === c.code;
    return `<button class="cp${on ? " on" : ""}" data-a="applyCode" data-code="${c.code}" aria-pressed="${on}">
      <span class="cp-code">${ic("tag")}${c.code}</span>
      <span class="cp-title">${esc(c.title)}</span>
      <span class="cp-why">${on && applied ? "Applied" : r.ok ? "Tap to apply" : esc(r.why)}</span></button>`;
  }).join("");
  return `<section class="box coupons" aria-labelledby="cp-h">
    <h2 id="cp-h">Coupons and offers</h2>
    ${applied ? `<div class="applied">${ic("check")}<div><b>${applied.code} applied</b><span>You save ${rs(applied.off)} on this order</span></div>
      <button class="link" data-a="removeCoupon">Remove</button></div>` : ""}
    ${!applied && b.couponWhy ? `<p class="note">${ic("tag")}<span><b>${esc(S.coupon)}</b> isn't on your bill yet. ${esc(b.couponWhy)}.</span>
      <button class="link" data-a="removeCoupon">Remove</button></p>` : ""}
    <form class="cp-form" data-f="coupon">
      <label class="sr" for="cp-in">Coupon code</label>
      <input class="in" id="cp-in" name="code" placeholder="Enter coupon code" autocomplete="off" autocapitalize="characters" spellcheck="false" data-in="cp">
      <button class="btn alt">Apply</button>
    </form>
    ${ui.couponErr ? `<p class="err" role="alert">${esc(ui.couponErr)}</p>` : ""}
    <div class="cp-list">${list}</div>
  </section>`;
}

function billBox(b) {
  return `<section class="box bill" aria-labelledby="bill-h">
    <h2 id="bill-h">Bill details</h2>
    <dl>
      <div><dt>Item total <small>(${plural(b.count, "item", "items")})</small></dt><dd>${b.mrpTotal > b.itemTotal ? `<s>${rs(b.mrpTotal)}</s>` : ""}${rs(b.itemTotal)}</dd></div>
      <div><dt>Delivery fee</dt><dd>${b.delivery ? rs(b.delivery) : `<s>${rs(FEES.delivery)}</s><span class="good">Free</span>`}</dd></div>
      <div><dt>Handling fee</dt><dd>${rs(b.handling)}</dd></div>
      ${b.coupon ? `<div class="good"><dt>Coupon ${b.coupon.code}</dt><dd>−${rs(b.coupon.off)}</dd></div>` : ""}
      <div class="total"><dt>To pay</dt><dd>${rs(b.total)}</dd></div>
    </dl>
    ${b.saved > 0 ? `<p class="saved">${ic("gift")}You save ${rs(b.saved)} on this order</p>` : ""}
  </section>`;
}

function freeBar(b) {
  const pct = Math.min(100, Math.round(b.itemTotal / FEES.freeOver * 100));
  return `<div class="box freebar">
    <p>${ic("truck")}<span>${b.toFree ? `Add items worth <b>${rs(b.toFree)}</b> more for free delivery` : `<b>You get free delivery</b> on this order`}</span></p>
    <div class="meter" role="progressbar" aria-label="Progress to free delivery" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
  </div>`;
}

/* ========== Views: each returns an HTML string ========== */
const V = {
  home() {
    const again = boughtBefore();
    return `
      ${hero()}
      ${offerBanners()}
      ${again.length ? row("Order again", again, { sub: "Things you bought before" }) : ""}
      ${catTiles()}
      ${picks()}
      ${trending()}
      ${row("New on EzyIt", byTag("new"), { href: "#t-new", sub: "Just arrived in the store" })}
      ${closer()}`;
  },

  t(tag) {
    const names = { offer: "On offer", trending: "Trending near you", new: "New on EzyIt", kerala: "Fresh from Kerala" };
    if (!names[tag]) return V.notfound();
    const list = sortList(byTag(tag));
    return `<div class="crumbs"><a href="#home">Home</a>${ic("right")}<span>${names[tag]}</span></div>
      <h1>${names[tag]}</h1>${sortBar(list.length)}${grid(list)}`;
  },

  cat(id) {
    const c = CAT[id];
    if (!c) return V.notfound();
    const list = sortList(PL.filter(p => p.cat === id));
    return `<div class="crumbs"><a href="#home">Home</a>${ic("right")}<span>${c.name}</span></div>
      <h1>${c.name}</h1>
      ${scroller("cat-chips", "categories", `<nav class="sc-track cchips cat-chips" data-keep id="cat-chips" aria-label="Categories">${CATEGORIES.map(x => `<a class="cchip" href="#cat-${x.id}"${x.id === id ? ' aria-current="page"' : ""}>${catThumb(x)}${esc(x.short)}</a>`).join("")}</nav>`, "sc-page-cats")}
      ${sortBar(list.length)}${grid(list)}`;
  },

  p(id) {
    const p = PRODUCTS[id];
    if (!p) return V.notfound();
    const k = pickOf(p);
    const c = CAT[p.cat];
    const inCart = lines().filter(l => l.id === p.id);
    const loose = p.mode === "loose";
    const units = p.unit === "g" ? [["kg", "kg"], ["g", "g"]] : [["pc", "pcs"]];
    const t = typedAmount(p, k);
    const choice = k.mode === "amt" ? t : null;
    const s = p.sizes[k.i];
    const qty = k.qty;
    const unitPrice = choice && choice.ok ? choice.price : s.price;
    const unitMrp = choice && choice.ok ? choice.mrp : s.mrp;
    const ok = k.mode === "size" || (choice && choice.ok);
    return `<div class="crumbs"><a href="#home">Home</a>${ic("right")}<a href="#cat-${c.id}">${c.name}</a>${ic("right")}<span>${esc(p.name)}</span></div>
    <div class="pd">
      <div class="pd-pic">${pic(p, false)}${favBtn(p)}${offPct(s) ? `<span class="tag">Up to ${Math.max(...p.sizes.map(offPct))}% off</span>` : ""}</div>
      <div class="pd-info">
        <h1>${esc(p.name)}</h1>
        <p class="pd-eta">${ic("bolt")}Delivery in ${eta()} minutes</p>
        <p class="pd-desc">${esc(p.desc)}</p>

        <h2 class="h3">Choose a size</h2>
        <div class="sizes" role="radiogroup" aria-label="Size">
          ${p.sizes.map((z, i) => {
            const on = k.mode === "size" && k.i === i;
            return `<button class="size${on ? " on" : ""}" role="radio" aria-checked="${on}" data-a="pickSize" data-id="${p.id}" data-i="${i}">
              <span class="size-name">${z.name}</span>
              <span class="size-price"><b>${rs(z.price)}</b>${z.mrp > z.price ? `<s>${rs(z.mrp)}</s>` : ""}</span>
              <span class="size-rate">${offPct(z) ? `<em>${offPct(z)}% off</em> · ` : ""}${rate(p, z.price, z.amt)}</span></button>`;
          }).join("")}
        </div>

        ${loose ? `
        <div class="own${k.mode === "amt" ? " on" : ""}">
          <h2 class="h3"><label for="own-in">Or type your own amount</label></h2>
          <p class="muted small">${p.unit === "g" ? "Any weight, like 5 kg or 750 g" : "Any number, like 15 pieces"}. Priced at our best rate for that amount.</p>
          <div class="own-row">
            <input class="in" id="own-in" inputmode="decimal" autocomplete="off" placeholder="${p.unit === "g" ? "e.g. 5" : "e.g. 15"}" value="${esc(k.text)}" data-in="own" data-id="${p.id}" aria-describedby="own-msg">
            <div class="seg" role="group" aria-label="Unit">${units.map(([v, t2]) => `<button class="${k.unit === v ? "on" : ""}" data-a="ownUnit" data-id="${p.id}" data-v="${v}" aria-pressed="${k.unit === v}">${t2}</button>`).join("")}</div>
          </div>
          <p id="own-msg" class="${!t.ok && k.text ? "err" : "own-msg"}" aria-live="polite">${
            !k.text ? "" : t.ok ? `${fmtAmt(t.amt, p.unit)} for <b>${rs(t.price)}</b>${t.mrp > t.price ? ` <s>${rs(t.mrp)}</s> · you save ${rs(t.mrp - t.price)}` : ""}` : esc(t.err)}</p>
        </div>` : ""}

        <div class="buy">
          <div class="qty"><span class="muted">${loose ? "How many" : "How many packs"}</span>
            <div class="step big" role="group" aria-label="How many">
              <button data-a="pQty" data-id="${p.id}" data-d="-1" aria-label="One less"${qty <= 1 ? " disabled" : ""}>−</button>
              <input id="pqty-in" inputmode="numeric" value="${qty}" aria-label="Quantity" data-in="pqty" data-id="${p.id}">
              <button data-a="pQty" data-id="${p.id}" data-d="1" aria-label="One more"${qty >= FEES.maxQty ? " disabled" : ""}>+</button>
            </div>
          </div>
          <div class="buy-total"><span class="muted">Total</span><b>${ok ? rs(unitPrice * qty) : "—"}</b>${ok && unitMrp > unitPrice ? `<s>${rs(unitMrp * qty)}</s>` : ""}</div>
          <div class="buy-btns">
            <button class="btn alt" data-a="addPick" data-id="${p.id}"${ok ? "" : " disabled"}>Add to cart</button>
            <button class="btn" data-a="buyNow" data-id="${p.id}"${ok ? "" : " disabled"}>Buy now</button>
          </div>
          ${inCart.length ? `<p class="incart">${ic("bag")}In your cart: ${inCart.map(l => `${l.qty} × ${l.label}`).join(", ")} · <a href="#cart">View cart</a></p>` : ""}
        </div>
        <dl class="pd-facts">
          <div><dt>${ic("tag")}Category</dt><dd><a href="#cat-${c.id}">${c.name}</a></dd></div>
          <div><dt>${ic("bag")}Sizes</dt><dd>${p.sizes.map(z => z.name).join(", ")}${loose ? ", or any amount" : ""}</dd></div>
          <div><dt>${ic("bolt")}Delivery</dt><dd>In about ${eta()} minutes${S.loc ? ` to ${esc(S.loc.name)}` : ""}</dd></div>
          <div><dt>${ic("check")}Promise</dt><dd>Fresh, or your money back at the door</dd></div>
        </dl>
      </div>
    </div>
    ${row("You may also like", PL.filter(x => x.cat === p.cat && x.id !== p.id))}
    ${row("Trending near you", byTag("trending").filter(x => x.cat !== p.cat))}`;
  },

  offers() {
    const deals = [...PL].sort((a, b) => Math.max(...b.sizes.map(offPct)) - Math.max(...a.sizes.map(offPct))).slice(0, 16);
    const b = bill();
    return `<div class="page-h"><h1>Offers</h1><p class="lead">One coupon per order. Tap a coupon to use it at checkout.</p></div>
      <section class="bns bns-page" aria-roledescription="carousel" aria-label="Coupons">
      <div class="bn-wrap">
      <button class="bn-arrow prev" data-a="bnGo" data-dir="-1" aria-label="Previous coupon">${ic("left")}</button>
      <div class="bn-track" id="bn-track" data-drag data-keep>${COUPONS.map((c, i) => {
        const on = S.coupon === c.code;
        const r = b.items.length ? couponCheck(c, b.items, b.itemTotal, b.delivery) : null;
        const art = BANNERS.find(x => x.coupon === c.code) || COUPON_ART[c.code] || {};
        return `<button class="bn ink-${art.ink || "white"}${i === 0 ? " cur" : ""}" data-a="applyCode" data-code="${c.code}" aria-pressed="${on}" style="--shade: ${art.shade || "13 102 46"}">
          ${art.image ? `<img class="bn-img" src="img/banners/${art.image}-750.webp" srcset="img/banners/${art.image}-750.webp 750w, img/banners/${art.image}.webp 1200w"
            sizes="(min-width: 960px) 31vw, (min-width: 600px) 46vw, 92vw" alt="" width="1200" height="800"
            ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onload="this.parentNode.classList.add('ok')" onerror="this.remove()">` : ""}
          <span class="bn-shade" aria-hidden="true"></span>
          <span class="bn-copy">
            <span class="bn-tag">${ic("tag")}${c.code}</span>
            <b class="bn-title">${esc(c.title)}</b>
            <span class="bn-text">${esc(c.text)}</span>
            ${r && !r.ok ? `<span class="bn-why">${ic("clock")}${esc(r.why)}</span>` : ""}
            <span class="bn-btn">${on ? `${ic("check")}Applied` : "Use code"}</span>
          </span>
        </button>`;
      }).join("")}</div>
      <button class="bn-arrow next" data-a="bnGo" data-dir="1" aria-label="Next coupon">${ic("right")}</button>
      </div>
      <div class="bn-dots">${COUPONS.map((c, i) => `<button class="bn-dot" data-a="bnTo" data-v="${i}" aria-label="Coupon ${i + 1} of ${COUPONS.length}" aria-pressed="${i === 0}"><span>${i + 1}/${COUPONS.length}</span></button>`).join("")}</div>
      </section>
      ${row("Biggest discounts", deals)}
      <section class="sec"><div class="sec-h"><div><h2>All offers</h2><p class="sec-sub">${plural(byTag("offer").length, "product", "products")} at lower prices today</p></div></div>${grid(byTag("offer"))}</section>`;
  },

  orders() {
    const all = S.orders, f = ui.of || "all";
    const isLive = o => o.status !== "cancelled" && stage(o) < 3;
    const groups = [["all", "All", all], ["live", "On the way", all.filter(isLive)], ["done", "Delivered", all.filter(o => o.status !== "cancelled" && stage(o) === 3)], ["cancelled", "Cancelled", all.filter(o => o.status === "cancelled")]];
    const list = (groups.find(g => g[0] === f) || groups[0])[2];
    const head = `<div class="crumbs"><a href="#account">Account</a>${ic("right")}<span>My orders</span></div>
      <div class="page-h"><h1>My orders</h1><p class="lead">${all.length ? `${plural(all.length, "order", "orders")}, newest first. Tap an order to see it.` : "Everything you order shows up here."}</p></div>`;
    if (!all.length) return head + empty("bag", "No orders yet", "Your orders, and their delivery status, will show up here.");
    const steps = ["Placed", "Packed", "On the way", "Delivered"];
    return head + `
      <div class="chips scroll ord-tabs" role="group" aria-label="Show orders">${groups.map(([v, n, g]) => `<button class="chip" data-a="ordFilter" data-v="${v}" aria-pressed="${f === v}">${n}<span class="ord-n">${g.length}</span></button>`).join("")}</div>
      ${list.length ? `<div class="ord-list">${list.map(o => {
        const st = stage(o), live = isLive(o), off = o.status === "cancelled";
        const names = o.lines.map(l => PRODUCTS[l.id] ? `${PRODUCTS[l.id].name}${l.label ? ` ${l.label}` : ""}` : "").filter(Boolean);
        return `<article class="box ord${live ? " live" : ""}">
          <div class="ord-top">
            <span class="ord-id"><b>${o.id}</b><small>${date(o.at)}</small></span>
            <span class="pill${off ? " off" : st === 3 ? "" : " live"}">${off ? "Cancelled" : steps[st]}</span>
          </div>
          <a class="ord-main" href="#o-${o.id}">
            <span class="acc-order-pics">${o.lines.slice(0, 4).map(l => PRODUCTS[l.id] ? `<span class="mini-pic">${pic(PRODUCTS[l.id], true, "")}</span>` : "").join("")}</span>
            <span class="ord-txt"><b>${esc(names.slice(0, 2).join(", "))}${names.length > 2 ? ` and ${names.length - 2} more` : ""}</b>
              <small>${plural(o.bill.count, "item", "items")} · ${rs(o.bill.total)}${o.pay ? ` · ${o.pay === "upi" ? "UPI" : "Cash"} on delivery` : ""}</small></span>
            ${ic("right")}
          </a>
          ${live ? `<div class="ord-track" aria-label="${steps[st]}">${steps.map((s, i) => `<span class="${i <= st ? "on" : ""}">${s}</span>`).join("")}</div>` : ""}
          <div class="ord-acts">
            <a class="btn sm${live ? "" : " alt"}" href="#o-${o.id}">${live ? `${ic("clock")}Track order` : "View details"}</a>
            <button class="btn alt sm" data-a="again" data-id="${o.id}">${ic("repeat")}Order again</button>
          </div>
        </article>`;
      }).join("")}</div>` : `<div class="acc-empty">${ic("bag")}<b>No orders here</b><span>Try another filter.</span></div>`}`;
  },

  shop() {
    const cat = CAT[ui.shopCat] ? ui.shopCat : "all";
    let list = cat === "all" ? PL : PL.filter(p => p.cat === cat);
    if (ui.shopOffer) list = list.filter(p => p.sizes.some(z => offPct(z) > 0));
    list = sortList(list);
    const rail = [["all", "All", PL.length], ...CATEGORIES.map(c => [c.id, c.short, PL.filter(p => p.cat === c.id).length])];
    return `<div class="page-h"><h1>Shop</h1><p class="lead">Everything in the store, by category.</p></div>
      <div class="shop">
        <nav class="shop-rail" id="shop-rail" aria-label="Categories" data-keep>${rail.map(([v, n, count]) => `<button class="shop-cat" data-a="shopCat" data-v="${v}" aria-pressed="${cat === v}">
            ${CAT[v] ? catThumb(CAT[v]) : `<span class="cc-pic all">${ic("grid")}</span>`}<span class="shop-cat-txt"><b>${esc(n)}</b><small>${count} items</small></span></button>`).join("")}</nav>
        <div class="shop-main" id="shop-main">
          <div class="shop-head">
            <div><h2>${cat === "all" ? "All products" : CAT[cat].name}</h2><p class="sec-sub">${plural(list.length, "item", "items")}${ui.shopOffer ? " on offer" : ""}</p></div>
            <button class="chip" data-a="shopOffer" aria-pressed="${!!ui.shopOffer}">${ic("tag")}On offer</button>
          </div>
          ${sortBar(list.length)}
          ${list.length ? grid(list) : empty("search", "Nothing here yet", "Try another category, or turn off On offer.", "")}
        </div>
      </div>`;
  },

  favourites() {
    const list = S.favs.map(id => PRODUCTS[id]).filter(Boolean);
    if (!list.length) return `<h1>Favourites</h1>${empty("heart", "No favourites yet", "Tap the heart on any product to keep it here.")}${row("Trending near you", byTag("trending"))}`;
    return `<h1>Favourites</h1><div class="tools"><span class="muted">${plural(list.length, "item", "items")}</span>
      <button class="btn alt sm" data-a="addAllFavs">Add all to cart</button></div>${grid(list)}`;
  },

  search() {
    const q = ui.q.trim();
    if (!q) {
      return `<h1>Search</h1>
        ${S.recent.length ? `<section class="sec"><div class="sec-h"><h2 class="h3">Recent searches</h2><button class="link" data-a="clearRecent">Clear</button></div>
        <div class="chips">${S.recent.map(r => `<button class="chip" data-a="searchFor" data-v="${esc(r)}">${ic("clock")}${esc(r)}</button>`).join("")}</div></section>` : ""}
        <section class="sec"><div class="sec-h"><h2 class="h3">Popular right now</h2></div>
        <div class="chips">${POPULAR.map(r => `<button class="chip" data-a="searchFor" data-v="${r}">${ic("search")}${r}</button>`).join("")}</div></section>
        <section class="sec"><div class="sec-h"><h2 class="h3">Browse categories</h2></div>
        <div class="cchips wrap">${CATEGORIES.map(c => `<a class="cchip" href="#cat-${c.id}">${catThumb(c)}${esc(c.short)}</a>`).join("")}</div></section>
        ${row("Trending near you", byTag("trending"))}`;
    }
    const list = sortList(find(q));
    if (!list.length) return `<h1>Results for “${esc(q)}”</h1>${empty("search", "Nothing found", `We couldn't find “${esc(q)}”. Try another word, like milk or apple.`, "")}
      <div class="chips center">${POPULAR.map(r => `<button class="chip" data-a="searchFor" data-v="${r}">${r}</button>`).join("")}</div>`;
    return `<h1>Results for “${esc(q)}”</h1>${sortBar(list.length)}${grid(list)}`;
  },

  cart() {
    const b = bill();
    if (!b.items.length) return `<h1>Cart</h1>${empty("bag", "Your cart is empty", "Add something fresh. We'll bring it in minutes.")}${row("Trending near you", byTag("trending"))}`;
    const extras = ["milk", "eggs", "bread", "lemon", "curd", "chips", "tomato", "coconut"].map(id => PRODUCTS[id]).filter(p => !b.items.some(l => l.id === p.id));
    return `<div class="cart-head"><h1>Cart</h1><p class="muted">${ic("bolt")}Delivery in ${eta()} minutes${S.loc ? ` to ${esc(S.loc.name)}` : ""}</p></div>
      <div class="two">
        <div class="col">
          ${freeBar(b)}
          <section class="box lines" aria-label="Items">${b.items.map(lineRow).join("")}</section>
          ${row("Don't forget", extras)}
        </div>
        <div class="col side">
          ${couponBox(b)}
          ${billBox(b)}
          ${b.short ? `<p class="note">${ic("bag")}Add items worth ${rs(b.short)} more. Our smallest order is ${rs(FEES.minOrder)}.</p>` : ""}
          <div class="paybar">
            <div><b>${rs(b.total)}</b><span>To pay</span></div>
            <a class="btn" href="#checkout"${b.short ? ' aria-disabled="true" data-a="blocked"' : ""}>Go to checkout${ic("right")}</a>
          </div>
        </div>
      </div>`;
  },

  checkout() {
    const b = bill();
    if (!b.items.length) return `<h1>Checkout</h1>${empty("bag", "Your cart is empty", "Add a few things and come back here to place your order.")}`;
    const addrs = S.addrs;
    if (ui.addr == null && addrs.length) ui.addr = addrs[0].id;
    const showForm = ui.addrForm || !addrs.length;
    return `<div class="crumbs"><a href="#cart">Cart</a>${ic("right")}<span>Checkout</span></div>
    <h1>Checkout</h1>
    <div class="two">
      <div class="col">
        <section class="box step-box">
          <h2><span class="num">1</span>Your account</h2>
          ${S.user ? `<p class="okline">${ic("check")}Signed in as <b>${fmtPhone(S.user.phone)}</b></p>`
            : `<p class="muted">Sign in with a 6-digit code sent to your mobile number. It takes a few seconds.</p>
               <button class="btn" data-a="signin">${ic("chat")}Sign in to continue</button>`}
        </section>

        <section class="box step-box" id="addr-box">
          <h2><span class="num">2</span>Delivery address</h2>
          ${addrs.length ? `<div class="radios" role="radiogroup" aria-label="Saved addresses">${addrs.map(a => `
            <button class="radio${ui.addr === a.id && !ui.addrForm ? " on" : ""}" role="radio" aria-checked="${ui.addr === a.id && !ui.addrForm}" data-a="pickAddr" data-id="${a.id}">
              <span class="dot"></span><span><b>${esc(a.label)}</b> · ${esc(a.name)}<small>${esc(addrLine(a))}</small></span></button>`).join("")}</div>` : ""}
          ${showForm ? addrForm() : `<button class="link" data-a="newAddr">+ Add a new address</button>`}
          ${ui.addrErr.top ? `<p class="err" role="alert">${esc(ui.addrErr.top)}</p>` : ""}
        </section>

        <section class="box step-box">
          <h2><span class="num">3</span>Delivery time</h2>
          <div class="slots" role="radiogroup" aria-label="Delivery time">${slots().map(s => `
            <button class="slot${ui.slot === s.id ? " on" : ""}" role="radio" aria-checked="${ui.slot === s.id}" data-a="pickSlot" data-v="${s.id}">
              <b>${s.title}</b><small>${s.sub}</small></button>`).join("")}</div>
          <h3 class="h4">Delivery instructions <span class="muted">(optional)</span></h3>
          <div class="chips">${["Leave at the door", "Don't ring the bell", "Call when you arrive", "Avoid calling"].map(n => `
            <button class="chip" data-a="note" data-v="${n}" aria-pressed="${ui.notes.includes(n)}">${n}</button>`).join("")}</div>
        </section>

        <section class="box step-box">
          <h2><span class="num">4</span>Payment</h2>
          <div class="radios" role="radiogroup" aria-label="Payment">
            ${[["cod", "cash", "Cash on delivery", "Pay the rider in cash"], ["upi", "phone", "UPI on delivery", "Scan and pay with any UPI app when it arrives"]].map(([v, i, t, s]) => `
            <button class="radio${ui.pay === v ? " on" : ""}" role="radio" aria-checked="${ui.pay === v}" data-a="pickPay" data-v="${v}">
              <span class="dot"></span>${ic(i)}<span><b>${t}</b><small>${s}</small></span></button>`).join("")}
          </div>
        </section>
      </div>

      <div class="col side">
        <section class="box mini-lines"><h2>${plural(b.count, "item", "items")}</h2>
          ${b.items.map(l => `<div class="mini"><span class="mini-pic">${pic(l.p)}</span><span>${esc(l.p.name)}<small>${l.qty} × ${l.label}</small></span><b>${rs(l.total)}</b></div>`).join("")}
          <a class="link" href="#cart">Edit cart</a>
        </section>
        ${couponBox(b)}
        ${billBox(b)}
        <div class="paybar">
          <div><b>${rs(b.total)}</b><span>${ui.pay === "upi" ? "UPI" : "Cash"} on delivery</span></div>
          <button class="btn" data-a="place"${ui.placing ? " disabled" : ""}>${ui.placing ? "Placing order…" : S.user ? "Place order" : "Sign in and place order"}</button>
        </div>
      </div>
    </div>`;
  },

  o(id) {
    const o = S.orders.find(x => x.id === id);
    if (!o) return V.notfound();
    const st = stage(o);
    const steps = [["Order placed", "We've got your order"], ["Packed", "Your items are packed"], ["On the way", "Your rider is heading over"], ["Delivered", "Enjoy!"]];
    const left = Math.max(1, Math.ceil((o.etaAt - Date.now()) / 60e3));
    const head = o.status === "cancelled" ? ["Order cancelled", "You haven't been charged."]
      : st === 3 ? ["Delivered", `Delivered at ${time(o.etaAt)}. Thanks for shopping with EzyIt.`]
      : o.slot.id !== "now" && st === 0 ? ["Order scheduled", `Arriving ${o.slot.title.toLowerCase()} ${o.slot.sub}`]
      : [steps[st][0], `Arriving in about ${plural(left, "minute", "minutes")}`];
    const share = `https://wa.me/?text=${encodeURIComponent(`My EzyIt order ${o.id}: ${plural(o.bill.count, "item", "items")} for ${rs(o.bill.total)}. ${head[0]}.`)}`;
    return `<div class="crumbs"><a href="#orders">My orders</a>${ic("right")}<span>${o.id}</span></div>
    <div class="two">
      <div class="col">
        <section class="box track${o.status === "cancelled" ? " off" : ""}">
          <p class="muted small">Order ${o.id} · ${date(o.at)}</p>
          <h1>${head[0]}</h1><p>${head[1]}</p>
          ${o.status !== "cancelled" ? `<ol class="steps">${steps.map(([t, s], i) => `
            <li class="${i < st ? "done" : i === st ? "now" : ""}"><span class="dot">${i <= st ? ic("check") : ""}</span><span><b>${t}</b><small>${i <= st ? s : ""}</small></span></li>`).join("")}</ol>` : ""}
          <div class="track-btns">
            <a class="btn alt" href="${share}" target="_blank" rel="noopener">${ic("share")}Share on WhatsApp</a>
            <button class="btn alt" data-a="again" data-id="${o.id}">${ic("repeat")}Order again</button>
          </div>
          ${o.status !== "cancelled" && st < 2 ? (ui.cancelAsk
            ? `<div class="confirm" role="alert"><p>Cancel this order?</p><button class="btn" data-a="cancel" data-id="${o.id}">Yes, cancel it</button><button class="btn alt" data-a="keepOrder">Keep my order</button></div>`
            : `<button class="link danger" data-a="askCancel">Cancel order</button>`) : ""}
        </section>
        <section class="box"><h2>Items</h2>
          ${o.lines.map(l => { const p = PRODUCTS[l.id]; return `<div class="mini">${p ? `<span class="mini-pic">${pic(p)}</span>` : ""}<span>${esc(l.name)}<small>${l.qty} × ${esc(l.label)}</small></span><b>${rs(l.price * l.qty)}</b></div>`; }).join("")}
        </section>
      </div>
      <div class="col side">
        <section class="box"><h2>Delivery</h2>
          <p><b>${esc(o.addr.label)}</b> · ${esc(o.addr.name)}<br><span class="muted">${esc(addrLine(o.addr))}</span></p>
          <p class="muted">${ic("clock")}${o.slot.title} · ${o.slot.sub}</p>
          ${o.notes.length ? `<p class="muted">${esc(o.notes.join(", "))}</p>` : ""}
          <p class="muted">${ic(o.pay === "upi" ? "phone" : "cash")}${o.pay === "upi" ? "UPI" : "Cash"} on delivery</p>
        </section>
        <section class="box bill"><h2>Bill</h2><dl>
          <div><dt>Item total</dt><dd>${rs(o.bill.itemTotal)}</dd></div>
          <div><dt>Delivery fee</dt><dd>${o.bill.delivery ? rs(o.bill.delivery) : "Free"}</dd></div>
          <div><dt>Handling fee</dt><dd>${rs(o.bill.handling)}</dd></div>
          ${o.bill.coupon ? `<div class="good"><dt>Coupon ${o.bill.coupon}</dt><dd>−${rs(o.bill.off)}</dd></div>` : ""}
          <div class="total"><dt>${o.status === "cancelled" ? "Total" : "To pay"}</dt><dd>${rs(o.bill.total)}</dd></div></dl>
        </section>
      </div>
    </div>`;
  },

  account() {
    const orders = S.orders, live = orders.filter(o => o.status !== "cancelled" && stage(o) < 3).length;
    const tile = (icon, title, sub, attrs) => `<${attrs.href ? `a href="${attrs.href}"` : `button data-a="${attrs.a}" data-v="${attrs.v || ""}"`} class="acc-tile">
      <span class="acc-tile-ic">${ic(icon)}</span><b>${title}</b><small>${sub}</small></${attrs.href ? "a" : "button"}>`;
    return `<section class="acc-hero">
        <span class="acc-avatar">${ic("user")}</span>
        <div class="acc-who">
          ${S.user ? `<h1>${fmtPhone(S.user.phone)}</h1><p>Signed in</p>`
            : `<h1>Hello there</h1><p>Sign in to see your orders on any device and check out faster.</p>`}
        </div>
        <div class="acc-acts">
          ${S.user ? `<button class="btn alt sm" data-a="signout">Sign out</button>` : `<button class="btn" data-a="signin">${ic("chat")}Sign in</button>`}
        </div>
        <button class="acc-loc" data-a="openLoc">${ic("pin")}<span><small>Delivering to</small><b>${S.loc ? `${esc(S.loc.name)}, ${esc(S.loc.city)}` : "Set your location"}</b></span><em>Change</em></button>
      </section>

      <div class="acc-tiles">
        ${tile("bag", "Your orders", orders.length ? `${plural(orders.length, "order", "orders")}${live ? ` · ${live} on the way` : ""}` : "None yet", { href: "#orders" })}
        ${tile("heart", "Favourites", S.favs.length ? plural(S.favs.length, "item", "items") : "Nothing saved yet", { href: "#favourites" })}
        ${tile("tag", "Offers", plural(COUPONS.length, "coupon", "coupons"), { href: "#offers" })}
        ${tile("home", "Addresses", S.addrs.length ? plural(S.addrs.length, "saved", "saved") : "Add at checkout", { a: "jump", v: "acc-addr" })}
      </div>

      <div class="two acc-grid">
        <div class="col">
          <section class="box acc-card" id="acc-orders" tabindex="-1">
            <div class="acc-card-h"><h2>Your orders</h2>${orders.length ? `<a class="link small" href="#orders">See all ${orders.length}</a>` : ""}</div>
            ${orders.length ? orders.slice(0, 3).map(o => {
              const st = stage(o);
              const label = o.status === "cancelled" ? "Cancelled" : ["Placed", "Packed", "On the way", "Delivered"][st];
              return `<div class="acc-order">
                <a class="acc-order-main" href="#o-${o.id}">
                  <span class="acc-order-pics">${o.lines.slice(0, 3).map(l => PRODUCTS[l.id] ? `<span class="mini-pic">${pic(PRODUCTS[l.id], true, "")}</span>` : "").join("")}</span>
                  <span class="acc-order-txt"><b>${rs(o.bill.total)} · ${plural(o.bill.count, "item", "items")}</b><small>${o.id} · ${date(o.at)}</small></span>
                </a>
                <span class="pill${o.status === "cancelled" ? " off" : st === 3 ? "" : " live"}">${label}</span>
                <button class="btn alt sm" data-a="again" data-id="${o.id}">${ic("repeat")}Order again</button>
              </div>`;
            }).join("") : `<div class="acc-empty">${ic("bag")}<b>No orders yet</b><span>Your orders will show up here.</span><a class="btn sm" href="#home">Start shopping</a></div>`}
          </section>

          <section class="box acc-card acc-help">
            <div class="acc-card-h"><h2>Help and questions</h2></div>
            <div class="faq">${FAQ.map(([q, a]) => `<details><summary><span>${q}</span><span class="faq-ic">${ic("plus")}</span></summary><p>${a}</p></details>`).join("")}</div>
          </section>
        </div>

        <div class="col side">
          <section class="box acc-card" id="acc-addr" tabindex="-1">
            <div class="acc-card-h"><h2>Saved addresses</h2></div>
            ${S.addrs.length ? S.addrs.map(a => `<div class="acc-addr">
              <span class="acc-addr-ic">${ic(a.label === "Work" ? "bag" : a.label === "Home" ? "home" : "pin")}</span>
              <span class="acc-addr-txt"><b>${esc(a.label)} · ${esc(a.name)}</b><small>${esc(addrLine(a))}</small></span>
              <button class="icon-btn" data-a="delAddr" data-id="${a.id}" aria-label="Delete ${esc(a.label)} address">${ic("trash")}</button></div>`).join("")
              : `<p class="muted small">No saved addresses. You can add one when you check out.</p>`}
          </section>

          <section class="box acc-card acc-promise">
            <h2>Shopping with EzyIt</h2>
            <ul>
              <li>${ic("bolt")}<span><b>${eta()} minute delivery</b><small>From a store near you</small></span></li>
              <li>${ic("cash")}<span><b>Pay on delivery</b><small>Cash or any UPI app</small></span></li>
              <li>${ic("check")}<span><b>Fresh or your money back</b><small>Tell us at the door</small></span></li>
            </ul>
          </section>

          <div class="acc-demo">
            ${ic("phone")}
            <span><b>Demo store</b><small>Your cart, orders and addresses are kept in this browser only.</small></span>
            <button class="link small" data-a="reset">Clear my data</button>
          </div>
        </div>
      </div>`;
  },

  notfound() {
    return empty("search", "Page not found", "This page doesn't exist or has moved.", `<a class="btn" href="#home">Go home</a>`);
  }
};

/* ========== View helpers ========== */
// Order tracking in the hero: straight to the order on its way, else to every order
// Order tracking as a card at the bottom right of the hero (large screens), matching the location card
function trackCard() {
  const live = S.orders.find(o => o.status !== "cancelled" && stage(o) < 3);
  return `<a class="hb-where hb-track" href="${live ? `#o-${live.id}` : "#orders"}">
      <span class="hb-where-ic">${live ? `<span class="dot" aria-hidden="true"></span>` : ic("truck")}</span>
      <span class="hb-where-txt"><small>Your orders</small><b>${live ? "Track your order" : "Track orders"}</b>
        <em>${live ? `${ic("clock")}${["Placed", "Packed", "On the way", "Delivered"][stage(live)]} · ${live.id}` : S.orders.length ? `${ic("bag")}${plural(S.orders.length, "order", "orders")} so far` : `${ic("bag")}See every order here`}</em></span>
      <span class="hb-where-go">View</span>
    </a>`;
}

function trackLink() {
  const live = S.orders.find(o => o.status !== "cancelled" && stage(o) < 3);
  return live
    ? `<a class="hx-code hx-track live" href="#o-${live.id}"><span class="dot" aria-hidden="true"></span>Track your order<small>${["Placed", "Packed", "On the way", "Delivered"][stage(live)]}</small></a>`
    : `<a class="hx-code hx-track" href="#orders">${ic("truck")}Track orders</a>`;
}

// Hero: a light panel with the headline and buttons in the middle and a basket of fruit rising from the bottom edge.
// Delivery location card on the left, on large screens
function hero() {
  const where = S.loc ? `${esc(S.loc.name)}, ${esc(S.loc.city)}` : "Set your location";
  return `<section class="hb rv${ui.seen.has("hero") ? " shown" : ""}" data-rv="hero" aria-labelledby="hb-title">
    <div class="hb-copy">
      <h1 id="hb-title">${esc(HERO.title[0])}<br><span>${esc(HERO.title[1])}</span></h1>
      <p>${esc(HERO.text)}</p>
      <div class="hb-acts">
        <a class="hb-btn" href="${HERO.href}">${esc(HERO.cta)}<span class="sa-ic">${ic("right")}</span></a>
        ${trackLink()}
      </div>
    </div>
    <img class="hb-basket" src="img/photos/hero-basket.webp" alt="A wicker basket full of fresh fruit" width="674" height="684" fetchpriority="high" decoding="async">
    <button class="hb-where" data-a="openLoc">
      <span class="hb-where-ic">${ic("pin")}</span>
      <span class="hb-where-txt"><small>Delivering to</small><b>${where}</b><em>${ic("clock")}Arrives in about ${eta()} minutes</em></span>
      <span class="hb-where-go">Change</span>
    </button>
    ${trackCard()}
  </section>`;
}

// On offer: a sideways row of small cards
function picks() {
  return row("On offer", byTag("offer"), { href: "#t-offer", sub: "Today's fresh picks at lower prices" });
}

// Trending, with tabs for each category
function trending() {
  const tabs = [["all", "All"], ...CATEGORIES.filter(c => PL.some(p => p.cat === c.id)).map(c => [c.id, c.name])];
  const t = tabs.some(x => x[0] === ui.best) ? ui.best : "all";
  const hot = p => p.tags.includes("trending") ? 1 : 0;
  const list = t === "all" ? byTag("trending").slice(0, 12)
    : PL.filter(p => p.cat === t).sort((a, b) => hot(b) - hot(a)).slice(0, 12);
  const rid = `row-trending-${t}`;
  return `<section ${rv("trending")}>
    <div class="sec-h"><div><h2>Trending near you</h2><p class="sec-sub">What shoppers near ${S.loc ? esc(S.loc.name) : "you"} are buying</p></div>
      <span class="sec-act"><span class="arrows"><button class="arrow" data-a="scroll" data-row="${rid}" data-dir="-1" aria-label="Scroll left">${ic("left")}</button><button class="arrow" data-a="scroll" data-row="${rid}" data-dir="1" aria-label="Scroll right">${ic("right")}</button></span>${showAll(t === "all" ? "#t-trending" : `#cat-${t}`)}</span></div>
    ${scroller("best-tabs", "categories", `<div class="sc-track cchips" id="best-tabs" role="group" aria-label="Filter trending by category" data-keep>${tabs.map(([v]) => {
      const c = CAT[v];
      return `<button class="cchip" data-a="best" data-v="${v}" aria-pressed="${t === v}">${c ? catThumb(c) : `<span class="cc-pic all">${ic("bolt")}</span>`}${c ? esc(c.short) : "All"}</button>`;
    }).join("")}</div>`)}
    <div class="row" id="${rid}" data-keep>${list.map(card).join("")}</div>
  </section>`;
}

// Closing banner: how it works, in three steps
function closer() {
  return `<section class="closer rv${ui.seen.has("closer") ? " shown" : ""}" data-rv="closer" aria-labelledby="closer-h">
    <div class="closer-copy">
      <h2 id="closer-h">Fill your cart with freshness</h2>
      <p>Groceries at your door in about ${eta()} minutes.</p>
      <ol class="closer-steps">
        <li><b>1</b><span>Pick what you need, in any amount</span></li>
        <li><b>2</b><span>Sign in with your mobile number</span></li>
        <li><b>3</b><span>Pay by cash or UPI when it arrives</span></li>
      </ol>
      <a class="hx-btn" href="#shop">Start shopping<span class="sa-ic">${ic("right")}</span></a>
    </div>
    <div class="closer-photo"><img src="img/banner-cart.webp" alt="A hand holding a wire basket of tomatoes, oranges, greens, corn and potatoes" width="735" height="1102" loading="lazy" decoding="async"></div>
  </section>`;
}

// Offer banners: photo cards with real text on top, in a sideways carousel with a "2/6" counter
function offerBanners() {
  const list = BANNERS.filter(b => !(b.coupon === "FIRST100" && hasOrdered()));
  const n = list.length;
  if (!n) return "";
  const bold = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  return `<section class="bns rv${ui.seen.has("bns") ? " shown" : ""}" data-rv="bns" aria-roledescription="carousel" aria-label="Offers">
    <div class="bn-wrap">
      <button class="bn-arrow prev" data-a="bnGo" data-dir="-1" aria-label="Previous offer">${ic("left")}</button>
      <div class="bn-track" id="bn-track" data-drag data-keep>${list.map((b, i) => `<a class="bn ink-${b.ink}${i === 0 ? " cur" : ""}" href="${b.link}"${b.coupon ? ` data-a="bannerCoupon" data-code="${b.coupon}"` : ""} style="--shade: ${b.shade}" aria-label="${esc(b.title)}. ${esc(b.text.replace(/\*\*/g, ""))}. ${esc(b.button)}. Offer ${i + 1} of ${n}">
          <img class="bn-img" src="img/banners/${b.image}-750.webp" srcset="img/banners/${b.image}-750.webp 750w, img/banners/${b.image}.webp 1200w"
            sizes="(min-width: 960px) 31vw, (min-width: 600px) 46vw, 88vw" alt="" width="1200" height="800"
            ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onload="this.parentNode.classList.add('ok')" onerror="this.remove()">
          <span class="bn-shade" aria-hidden="true"></span>
          ${b.brand ? `<span class="bn-brand"><img src="img/brands/${b.brand}" alt=""></span>` : ""}
          <span class="bn-copy">
            ${b.coupon ? `<span class="bn-tag">${ic("tag")}${b.coupon}</span>` : ""}
            <b class="bn-title">${esc(b.title)}</b>
            <span class="bn-text">${bold(b.text)}</span>
            <span class="bn-btn">${esc(b.button)}</span>
          </span>
        </a>`).join("")}</div>
      <button class="bn-arrow next" data-a="bnGo" data-dir="1" aria-label="Next offer">${ic("right")}</button>
    </div>
    <div class="bn-dots">${list.map((b, i) => `<button class="bn-dot" data-a="bnTo" data-v="${i}" aria-label="Offer ${i + 1} of ${n}" aria-pressed="${i === 0}"><span>${i + 1}/${n}</span></button>`).join("")}</div>
  </section>`;
}

// Which banner is first in view, and moving the carousel to a banner
function bnAt() {
  const t = $("#bn-track"); if (!t || !t.children.length) return 0;
  if (t.scrollLeft >= t.scrollWidth - t.clientWidth - 4) return t.children.length - 1;
  const w = t.children[0].getBoundingClientRect().width + parseFloat(getComputedStyle(t).columnGap || 0);
  return Math.round(t.scrollLeft / w);
}
function bnTo(i) {
  const t = $("#bn-track"); if (!t) return;
  const n = t.children.length; i = ((i % n) + n) % n;
  t.scrollTo({ left: Math.min(t.children[i].offsetLeft - t.children[0].offsetLeft, t.scrollWidth - t.clientWidth), behavior: calm.matches ? "auto" : "smooth" });
}
function bnDots() {
  const t = $("#bn-track"); if (!t) return;
  const i = bnAt();
  $$(".bn-dot").forEach((d, k) => d.setAttribute("aria-pressed", k === i));
  [...t.children].forEach((c, k) => c.classList.toggle("cur", k === i));
}


function catTiles() {
  const art = c => {
    const cp = photoSrc("cat-" + c.id);
    if (cp) return `<img class="cut" src="${cp}" alt="" loading="lazy" decoding="async">`;
    const cuts = (c.pics || []).filter(id => PHOTOS.has(id));
    if (cuts.length) return cuts.map((id, k) => `<img class="grp n${cuts.length} k${k}" src="${photoSrc(id)}" alt="" loading="lazy" decoding="async">`).join("");
    const full = c.img ? `img/${c.img}.webp` : PRODUCTS[c.pics[0]].img;
    return `<img class="full" src="${full}" alt="" loading="lazy" decoding="async">`;
  };
  return `<section ${rv("cats")}>
    <div class="sec-h"><div><h2>Shop by category</h2><p class="sec-sub">Everything for your kitchen, in one place</p></div>${showAll("#shop")}</div>
    <div class="cats" data-drag>${CATEGORIES.map((c, i) => {
      const n = PL.filter(p => p.cat === c.id).length;
      return `<a class="cat t${i % 5}" href="#cat-${c.id}" aria-label="${c.name}, ${plural(n, "item", "items")}">
        <span class="cat-pic">${art(c)}</span>
        <span class="cat-name"><span class="cn-full">${c.name}</span><span class="cn-short">${esc(c.short)}</span></span>
        <small class="cat-n">${plural(n, "item", "items")}</small>
      </a>`;
    }).join("")}</div>
  </section>`;
}

/* ========== Size sheet: every size and a typed amount, from a product card ========== */
function drawSheet() {
  const p = PRODUCTS[ui.sheet], d = $("#dlg-size");
  if (!p) return;
  const k = pickOf(p), t = typedAmount(p, k), cur = cardSize(p);
  const units = p.unit === "g" ? [["kg", "kg"], ["g", "g"]] : [["pc", "pcs"]];
  d.innerHTML = `<div class="dlg">
    <div class="dlg-h"><div class="sh-prod"><span class="mini-pic ph">${pic(p, false, p.name)}</span><div><h2 id="sh-title">${esc(p.name)}</h2><small class="muted">Choose a size</small></div></div>
      <button class="icon-btn" data-a="closeSheet" aria-label="Close">${ic("x")}</button></div>
    <div class="sh-sizes" role="radiogroup" aria-labelledby="sh-title">${p.sizes.map((z, i) => {
      const key = `${p.id}|v${i}`;
      return `<div class="sh-row${i === cur ? " on" : ""}">
        <button class="sh-pick" role="radio" aria-checked="${i === cur}" data-a="cardSize" data-id="${p.id}" data-i="${i}">
          <b>${z.name}</b><span class="price"><b>${rs(z.price)}</b>${z.mrp > z.price ? `<s>${rs(z.mrp)}</s>` : ""}</span>
          <small>${offPct(z) ? `<em>${offPct(z)}% off</em> · ` : ""}${rate(p, z.price, z.amt)}</small></button>
        ${stepper(key, S.cart[key] || 0, `${p.name} ${z.name}`)}
      </div>`;
    }).join("")}</div>
    ${p.mode === "loose" ? `<div class="own${k.text ? " on" : ""}">
      <h3 class="h3"><label for="sh-own">Or type your own amount</label></h3>
      <div class="own-row">
        <input class="in" id="sh-own" inputmode="decimal" autocomplete="off" placeholder="${p.unit === "g" ? "e.g. 5" : "e.g. 15"}" value="${esc(k.text)}" data-in="own" data-id="${p.id}" aria-describedby="sh-msg">
        <div class="seg" role="group" aria-label="Unit">${units.map(([v, u]) => `<button class="${k.unit === v ? "on" : ""}" data-a="ownUnit" data-id="${p.id}" data-v="${v}" aria-pressed="${k.unit === v}">${u}</button>`).join("")}</div>
      </div>
      <p id="sh-msg" class="${!t.ok && k.text ? "err" : "own-msg"}" aria-live="polite">${!k.text ? "" : t.ok ? `${fmtAmt(t.amt, p.unit)} for <b>${rs(t.price)}</b>${t.mrp > t.price ? ` <s>${rs(t.mrp)}</s>` : ""}` : esc(t.err)}</p>
      <button class="btn wide" data-a="addOwn" data-id="${p.id}"${t.ok ? "" : " disabled"}>Add ${t.ok ? fmtAmt(t.amt, p.unit) + " to cart" : "to cart"}</button>
    </div>` : ""}
    <a class="link" href="#p-${p.id}" data-a="closeSheet">See product details${ic("right")}</a>
  </div>`;
}

function lineRow(l) {
  const off = l.mrp > l.price;
  return `<div class="line">
    <a class="line-pic" href="#p-${l.id}" tabindex="-1" aria-hidden="true">${pic(l.p)}</a>
    <div class="line-info">
      <a href="#p-${l.id}">${esc(l.p.name)}</a>
      <span class="muted small">${l.label}${l.typed ? ` <em class="typed">your amount</em>` : ""}</span>
      <span class="price"><b>${rs(l.total)}</b>${off ? `<s>${rs(l.mrpTotal)}</s>` : ""}</span>
    </div>
    <div class="line-act">${stepper(l.key, l.qty, `${l.p.name} ${l.label}`)}
      <button class="link small" data-a="remove" data-k="${l.key}">Remove</button></div>
  </div>`;
}

function find(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).map(w => ALIASES[w] || w);
  const score = p => {
    const hay = `${p.name} ${p.id} ${CAT[p.cat].name} ${p.tags.join(" ")}`.toLowerCase();
    let s = 0;
    for (const w of words) {
      if (!hay.includes(w) && !hay.includes(w.replace(/e?s$/, ""))) return 0;
      s += p.name.toLowerCase().startsWith(w) ? 3 : p.name.toLowerCase().includes(w) ? 2 : 1;
    }
    return s;
  };
  return PL.map(p => [p, score(p)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

function pickOf(p) {
  if (!ui.pick[p.id]) ui.pick[p.id] = { mode: "size", i: p.d, qty: 1, text: "", unit: p.unit === "g" ? "kg" : "pc" };
  return ui.pick[p.id];
}

// Reads the typed amount on a product page. → {ok, amt, price, mrp} or {ok:false, err}
function typedAmount(p, k) {
  const n = parseFloat(String(k.text).replace(",", "."));
  if (!k.text) return { ok: false, err: "" };
  if (!(n > 0)) return { ok: false, err: "Type a number, like 5" };
  let amt;
  if (p.unit === "g") {
    amt = Math.round(k.unit === "kg" ? n * 1000 : n);
    if (amt < FEES.minGrams) return { ok: false, err: `The smallest amount is ${FEES.minGrams} g` };
    if (amt > FEES.maxGrams) return { ok: false, err: `You can buy up to ${FEES.maxGrams / 1000} kg at a time` };
  } else {
    if (!Number.isInteger(n)) return { ok: false, err: "Type a whole number of pieces" };
    amt = n;
    if (amt > FEES.maxPcs) return { ok: false, err: `You can buy up to ${FEES.maxPcs} pieces at a time` };
  }
  return { ok: true, amt, ...quote(p, amt) };
}

// The cart key for what's chosen on a product page
function pickKey(p) {
  const k = pickOf(p);
  if (k.mode === "size") return `${p.id}|v${k.i}`;
  const t = typedAmount(p, k);
  if (!t.ok) return null;
  const same = p.sizes.findIndex(s => s.amt === t.amt);
  return same >= 0 ? `${p.id}|v${same}` : `${p.id}|a${t.amt}`;
}

function addrLine(a) {
  return [a.house, a.street, a.landmark, a.pin].filter(Boolean).join(", ");
}

function addrForm() {
  const f = ui.addrForm || (ui.addrForm = {
    label: "Home", name: "", house: "", landmark: "",
    street: S.loc ? `${S.loc.name}, ${S.loc.city}` : "", pin: S.loc ? S.loc.pin : ""
  });
  const e = ui.addrErr;
  const field = (n, label, ph, extra = "") => `<label class="fld"><span>${label}</span>
    <input class="in${e[n] ? " bad" : ""}" id="ad-${n}" name="${n}" value="${esc(f[n])}" placeholder="${ph}" data-in="addr" ${extra}${e[n] ? ` aria-invalid="true" aria-describedby="ad-${n}-e"` : ""}>
    ${e[n] ? `<small class="err" id="ad-${n}-e">${e[n]}</small>` : ""}</label>`;
  return `<form class="addr-form" data-f="addr" novalidate>
    ${field("name", "Name", "Who will receive it", 'autocomplete="name"')}
    ${field("house", "Flat, house no., floor", "e.g. Flat 402, 4th floor", 'autocomplete="address-line1"')}
    ${field("street", "Area and street", "e.g. 5th Cross, Koramangala", 'autocomplete="address-line2"')}
    <div class="fld-row">${field("landmark", "Landmark (optional)", "e.g. Near the park")}${field("pin", "PIN code", "6 digits", 'inputmode="numeric" maxlength="6" autocomplete="postal-code"')}</div>
    <div class="chips" role="group" aria-label="Save as">${["Home", "Work", "Other"].map(l => `<button type="button" class="chip" data-a="addrLabel" data-v="${l}" aria-pressed="${f.label === l}">${l}</button>`).join("")}</div>
    <div class="row-btns"><button class="btn">Save address</button>${S.addrs.length ? `<button type="button" class="btn alt" data-a="cancelAddr">Cancel</button>` : ""}</div>
  </form>`;
}

function slots() {
  const now = new Date();
  const out = [{ id: "now", title: "Now", sub: `In ${eta()} to ${eta() + 5} minutes` }];
  const h = now.getHours() + 2;
  for (let x = Math.max(h, 7); x < 22 && out.length < 4; x += 2) out.push({ id: `t${x}`, title: "Today", sub: `${hr(x)} to ${hr(x + 2)}` });
  [7, 9, 18].forEach(x => out.push({ id: `m${x}`, title: "Tomorrow", sub: `${hr(x)} to ${hr(x + 2)}` }));
  return out;
}
const hr = h => `${h % 12 || 12} ${h < 12 || h === 24 ? "AM" : "PM"}`;
const time = t => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const date = t => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + ", " + time(t);

// Demo tracking: placed → packed → on the way → delivered, on a timer.
function stage(o) {
  if (o.slot.id !== "now") return Date.now() > o.etaAt ? 3 : 0;
  const f = (Date.now() - o.at) / (o.etaAt - o.at);
  return f >= 1 ? 3 : f > .4 ? 2 : f > .15 ? 1 : 0;
}

/* ========== Header, nav, cart bar ========== */
function chrome() {
  $("#where-text").textContent = S.loc ? `${S.loc.name}, ${S.loc.city}` : "Set your location";
  $("#where-eta").textContent = S.loc ? `Delivery in ${S.loc.eta} minutes` : "Delivery in minutes";
  const b = bill();
  const cnt = $("#cart-count");
  cnt.hidden = !b.count;
  cnt.textContent = b.count > 99 ? "99+" : b.count;
  const nav = { home: "home", cat: "home", p: "home", t: "home", offers: "offers", favourites: "favourites", cart: "cart", checkout: "cart", account: "account", o: "account", orders: "account", shop: "shop" }[ui.route];
  $$("[data-nav]").forEach(a => a.dataset.nav === nav ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  const tot = $("#cart-total");
  tot.hidden = !b.count;
  tot.textContent = b.count ? rs(b.itemTotal) : "";
  const bar = $("#cartbar");
  const show = b.count && !["cart", "checkout", "o"].includes(ui.route);
  bar.hidden = !show;
  document.body.classList.toggle("has-bar", !!show);
  if (show) bar.innerHTML = `<span class="cb-pics">${b.items.slice(0, 3).map(l => `<span>${pic(l.p)}</span>`).join("")}</span>
    <span class="cb-text"><b>${plural(b.count, "item", "items")}</b><span>${rs(b.itemTotal)}${b.toFree ? ` · ${rs(b.toFree)} to free delivery` : " · Free delivery"}</span></span>
    <span class="cb-go">View cart${ic("right")}</span>`;
}

/* ========== Drawing ========== */
function draw() {
  const view = V[ui.route] || V.notfound;
  $("#view").innerHTML = view(ui.arg);
  chrome();
  const titles = { home: "Groceries in minutes", offers: "Offers", favourites: "Favourites", cart: "Cart", checkout: "Checkout", account: "Account", orders: "My orders", shop: "Shop", search: "Search" };
  const t = ui.route === "p" && PRODUCTS[ui.arg] ? PRODUCTS[ui.arg].name : ui.route === "cat" && CAT[ui.arg] ? CAT[ui.arg].name : titles[ui.route] || "EzyIt";
  document.title = `${t} · EzyIt`;
  if ($("#dlg-size").open) drawSheet();
  reveal();
  requestAnimationFrame(() => { scrollers(true); bnDots(); });
  if (!$("#suggest").hidden) drawSuggest();
}

// Redraw without losing keyboard focus, caret or horizontal scroll positions.
function keep(fn) {
  const a = document.activeElement;
  let sel = null, caret = null;
  if (a && a !== document.body) {
    if (a.id) sel = "#" + CSS.escape(a.id);
    else if (a.dataset && a.dataset.a) sel = `[data-a="${a.dataset.a}"]` + (a.dataset.k ? `[data-k="${a.dataset.k}"]` : "") + (a.dataset.id ? `[data-id="${a.dataset.id}"]` : "") + (a.dataset.v ? `[data-v="${CSS.escape(a.dataset.v)}"]` : "") + (a.dataset.i ? `[data-i="${a.dataset.i}"]` : "") + (a.dataset.code ? `[data-code="${a.dataset.code}"]` : "") + (a.dataset.d ? `[data-d="${a.dataset.d}"]` : "");
    try { caret = a.selectionStart; } catch (e) { caret = null; }
  }
  const k = a && a.dataset ? a.dataset.k : null;
  const scrolls = $$("[data-keep]").map(el => [el.id, el.scrollLeft]);
  fn();
  scrolls.forEach(([id, x]) => { const el = id && document.getElementById(id); if (el) el.scrollLeft = x; });
  if (!sel) return;
  let el = $(sel);
  if (!el && k) el = $(`[data-k="${k}"][data-a="inc"]`) || $(`[data-k="${k}"]`);
  if (el && el !== document.activeElement) {
    el.focus({ preventScroll: true });
    if (caret != null && el.setSelectionRange) try { el.setSelectionRange(caret, caret); } catch (e) { /* not a text input */ }
  }
}

function changed(productId) {
  save();
  keep(draw);
  if (productId) {
    const c = $("#cart-count");
    c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop");
  }
}

/* ========== Toast with optional action ========== */
let toastTimer;
function toast(msg, action, fn) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button data-a="toastAct">${esc(action)}</button>` : ""}`;
  t._fn = fn;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), action ? 6000 : 2600);
}

/* ========== Cart changes ========== */
function setQty(k, q) {
  const prev = S.cart[k] || 0;
  if (q > FEES.maxQty) { q = FEES.maxQty; toast(`You can add up to ${FEES.maxQty} of each item`); }
  if (q <= 0) {
    delete S.cart[k];
    if (prev) {
      const l = line(k, prev);
      toast(`Removed ${l ? l.p.name : "item"}`, "Undo", () => { S.cart[k] = prev; changed(k.split("|")[0]); });
    }
  } else S.cart[k] = q;
  changed(k.split("|")[0]);
}

function addPick(id) {
  const p = PRODUCTS[id], k = pickOf(p), key = pickKey(p);
  if (!key) { toast("Check the amount you typed"); return null; }
  const now = S.cart[key] || 0;
  const q = Math.min(FEES.maxQty, now + k.qty);
  if (now + k.qty > FEES.maxQty) toast(`You can add up to ${FEES.maxQty} of each item`);
  S.cart[key] = q;
  return line(key, q);
}

/* ========== Actions: buttons carry data-a="name" ========== */
const ACT = {
  add(b) { setQty(b.dataset.k, 1); },
  inc(b) { setQty(b.dataset.k, (S.cart[b.dataset.k] || 0) + 1); },
  dec(b) { setQty(b.dataset.k, (S.cart[b.dataset.k] || 0) - 1); },
  remove(b) { setQty(b.dataset.k, 0); },

  fav(b) {
    const id = b.dataset.id, i = S.favs.indexOf(id);
    if (i < 0) S.favs.unshift(id); else S.favs.splice(i, 1);
    toast(i < 0 ? "Saved to favourites" : "Removed from favourites");
    changed();
  },
  addAllFavs() {
    S.favs.forEach(id => { const p = PRODUCTS[id], k = `${id}|v${p.d}`; S.cart[k] = Math.max(S.cart[k] || 0, 1); });
    toast("Added your favourites to the cart", "View cart", () => { location.hash = "#cart"; });
    changed("fav");
  },

  pickSize(b) { const k = pickOf(PRODUCTS[b.dataset.id]); k.mode = "size"; k.i = +b.dataset.i; k.text = ""; keep(draw); },
  ownUnit(b) {
    const k = pickOf(PRODUCTS[b.dataset.id]), to = b.dataset.v;
    // Switching kg and g keeps the same weight: 5 kg becomes 5000 g
    const n = parseFloat(String(k.text).replace(",", "."));
    if (n > 0 && k.unit !== to && (to === "g" || to === "kg") && (k.unit === "g" || k.unit === "kg")) {
      k.text = to === "g" ? String(Math.round(n * 1000)) : String(Math.round(n) / 1000);
    }
    k.unit = to; if (k.text) k.mode = "amt";
    keep(draw);
    if ($("#dlg-size").open) drawSheet();
  },
  pQty(b) {
    const k = pickOf(PRODUCTS[b.dataset.id]);
    k.qty = Math.min(FEES.maxQty, Math.max(1, k.qty + +b.dataset.d));
    keep(draw);
  },
  addPick(b) {
    const l = addPick(b.dataset.id);
    if (!l) return;
    toast(`Added ${pickOf(l.p).qty} × ${l.label} ${l.p.name}`, "View cart", () => { location.hash = "#cart"; });
    pickOf(l.p).qty = 1;
    changed(l.id);
  },
  buyNow(b) {
    const l = addPick(b.dataset.id);
    if (!l) return;
    pickOf(l.p).qty = 1;
    save();
    location.hash = "#checkout";
  },

  sort(b) { ui.sort = b.dataset.v; keep(draw); },
  ordFilter(b) { ui.of = b.dataset.v; keep(draw); },
  shopCat(b) {
    ui.shopCat = b.dataset.v; draw();
    const m = $("#shop-main"); if (m && m.getBoundingClientRect().top < 0) m.scrollIntoView({ block: "start" });
    const on = $(`.shop-cat[data-v="${b.dataset.v}"]`); if (on) on.focus({ preventScroll: true });
  },
  shopOffer() { ui.shopOffer = !ui.shopOffer; keep(draw); },
  openMenu() { openMenu(); },
  closeMenu() { closeMenu(); },
  menuSignin() { closeMenu(); openSignin(); },
  toggleSearch() { setSearch(!$(".bar").classList.contains("search-open")); },
  toTop() { scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" }); $(".logo").focus({ preventScroll: true }); },
  best(b) { ui.best = b.dataset.v; keep(draw); },
  bnGo(b) { const t = $("#bn-track"), end = t && t.scrollLeft >= t.scrollWidth - t.clientWidth - 4; bnTo(+b.dataset.dir > 0 && end ? 0 : bnAt() + +b.dataset.dir); },
  bnTo(b) { bnTo(+b.dataset.v); },
  // A coupon banner saves its code, then the link opens the page
  bannerCoupon(b) {
    const code = b.dataset.code, c = COUPONS.find(x => x.code === code);
    if (!c) return;
    S.coupon = code; save();
    const bl = bill(), r = bl.items.length ? couponCheck(c, bl.items, bl.itemTotal, bl.delivery) : { ok: false };
    toast(r.ok ? `${code} applied. You save ${rs(r.off)}` : `${code} saved. It applies once your cart qualifies.`);
  },
  sizeSheet(b) {
    ui.sheet = b.dataset.id;
    const k = pickOf(PRODUCTS[ui.sheet]); k.text = ""; k.mode = "size";
    drawSheet();
    const d = $("#dlg-size");
    if (!d.open) d.showModal();
  },
  cardSize(b) { ui.cs[b.dataset.id] = +b.dataset.i; $("#dlg-size").close(); keep(draw); },
  closeSheet() { $("#dlg-size").close(); },
  addOwn(b) {
    const p = PRODUCTS[b.dataset.id], k = pickOf(p);
    k.mode = "amt"; k.qty = 1;
    const l = addPick(p.id);
    if (!l) return;
    k.text = ""; k.mode = "size";
    $("#dlg-size").close();
    toast(`Added ${l.label} ${p.name}`, "View cart", () => { location.hash = "#cart"; });
    changed(p.id);
  },
  scroll(b) {
    const r = document.getElementById(b.dataset.row);
    if (r) r.scrollBy({ left: +b.dataset.dir * r.clientWidth * 0.85, behavior: "smooth" });
  },
  applyCode(b) { applyCoupon(b.dataset.code, true); },
  removeCoupon() { S.coupon = null; ui.couponErr = ""; changed(); },

  searchFor(b) { $("#q").value = b.dataset.v; ui.q = b.dataset.v; remember(ui.q); location.hash = "#search"; keep(draw); },
  clearRecent() { S.recent = []; changed(); },

  blocked(b, e) { e.preventDefault(); toast(`Add items worth ${rs(bill().short)} more to check out`); },

  // Checkout
  signin() { openSignin(); },
  signout() { S.user = null; changed(); toast("Signed out"); },
  pickAddr(b) { ui.addr = b.dataset.id; ui.addrForm = null; ui.addrErr = {}; keep(draw); },
  newAddr() { ui.addrForm = null; addrForm(); ui.addrErr = {}; keep(draw); setTimeout(() => $("#ad-name") && $("#ad-name").focus(), 0); },
  cancelAddr() { ui.addrForm = null; ui.addrErr = {}; keep(draw); },
  addrLabel(b) { ui.addrForm.label = b.dataset.v; keep(draw); },
  delAddr(b) { S.addrs = S.addrs.filter(a => a.id !== b.dataset.id); if (ui.addr === b.dataset.id) ui.addr = null; changed(); toast("Address deleted"); },
  pickSlot(b) { ui.slot = b.dataset.v; keep(draw); },
  pickPay(b) { ui.pay = b.dataset.v; keep(draw); },
  note(b) { const n = b.dataset.v, i = ui.notes.indexOf(n); if (i < 0) ui.notes.push(n); else ui.notes.splice(i, 1); keep(draw); },
  place() { place(); },

  // Orders
  again(b) {
    const o = S.orders.find(x => x.id === b.dataset.id);
    if (!o) return;
    let n = 0;
    o.lines.forEach(l => { if (line(l.key, l.qty)) { S.cart[l.key] = Math.min(FEES.maxQty, (S.cart[l.key] || 0) + l.qty); n++; } });
    save();
    toast(n ? `Added ${plural(n, "item", "items")} to your cart` : "These items aren't available now");
    if (n) location.hash = "#cart";
  },
  askCancel() { ui.cancelAsk = true; keep(draw); },
  keepOrder() { ui.cancelAsk = false; keep(draw); },
  cancel(b) {
    const o = S.orders.find(x => x.id === b.dataset.id);
    if (stage(o) >= 2) { toast("Your order is already on the way"); ui.cancelAsk = false; keep(draw); return; }
    o.status = "cancelled"; o.cancelledAt = Date.now(); ui.cancelAsk = false;
    changed(); toast("Order cancelled");
  },
  reset() {
    if (!confirm("Clear your cart, orders, addresses and location from this browser?")) return;
    localStorage.removeItem(KEY);
    location.hash = "#home";
    location.reload();
  },

  // Location
  openLoc() { closeMenu(); openLoc(); },
  setLoc(b) { setLoc(AREAS[+b.dataset.i]); },
  setPin(b) { setLoc(pinArea(b.dataset.v)); },
  locCity(b) { ui.loc.city = b.dataset.v; ui.loc.err = ""; keep(drawLoc); const l = $("#dlg-loc .lc-row"); if (l) l.focus(); },
  locBrowse() { ui.loc.browse = true; keep(drawLoc); const c = $("#dlg-loc .lc-city"); if (c) c.focus(); },
  locBack() { ui.loc.city = null; keep(drawLoc); const c = $("#dlg-loc .lc-city"); if (c) c.focus(); },
  locClear() { ui.loc.q = ""; ui.loc.err = ""; drawLoc(); $("#loc-q").focus(); },
  geo() { geo(); },
  jump(b) { const t = document.getElementById(b.dataset.v); if (t) { t.scrollIntoView({ behavior: "smooth", block: "start" }); t.focus({ preventScroll: true }); } },
  closeLoc() { if (S.loc) $("#dlg-loc").close(); },

  // Sign-in dialog
  siChannel(b) { ui.si.ch = b.dataset.v; ui.si.err = ""; drawSignin(); },
  siSwitch() { ui.si.ch = ui.si.ch === "whatsapp" ? "sms" : "whatsapp"; sendCode(); },
  siResend() { sendCode(); },
  siBack() { ui.si.step = "phone"; ui.si.err = ""; drawSignin(); },
  siClose() { $("#dlg-signin").close(); },

  toastAct() {
    const t = $("#toast");
    t.classList.remove("show");
    if (t._fn) t._fn();
  }
};

/* ========== Typing: inputs carry data-in="name" ========== */
const IN = {
  q(el) {
    ui.q = el.value;
    if (ui.route === "search") { keep(draw); hideSuggest(); } else drawSuggest();
  },
  own(el) {
    const k = pickOf(PRODUCTS[el.dataset.id]);
    k.text = el.value.replace(/[^\d.,]/g, "").slice(0, 7);
    k.mode = k.text ? "amt" : "size";
    keep(draw);
  },
  pqty(el) {
    const k = pickOf(PRODUCTS[el.dataset.id]);
    const n = parseInt(el.value.replace(/\D/g, ""), 10);
    if (n > 0) { k.qty = Math.min(FEES.maxQty, n); if (n > FEES.maxQty) toast(`You can add up to ${FEES.maxQty} at a time`); keep(draw); }
  },
  cp() { if (ui.couponErr) { ui.couponErr = ""; } },
  addr(el) {
    ui.addrForm[el.name] = el.name === "pin" ? el.value.replace(/\D/g, "").slice(0, 6) : el.value;
    if (ui.addrErr[el.name]) { delete ui.addrErr[el.name]; keep(draw); }
  },
  locq(el) { ui.loc.q = el.value; ui.loc.err = ""; keep(drawLoc); },
  siphone(el) { ui.si.phone = el.value.replace(/\D/g, "").slice(-10); if (el.value !== ui.si.phone) el.value = ui.si.phone; ui.si.err = ""; },
  sicode(el) {
    ui.si.code = el.value.replace(/\D/g, "").slice(0, 6);
    el.value = ui.si.code;
    if (ui.si.code.length === 6) checkCode();
  }
};

/* ========== Forms: forms carry data-f="name" ========== */
const FORM = {
  search() {
    const q = $("#q").value.trim();
    if (!q) return;
    remember(q);
    ui.q = q;
    hideSuggest();
    if (ui.route !== "search") location.hash = "#search"; else keep(draw);
    $("#q").blur();
  },
  coupon(f) {
    const code = f.code.value.trim().toUpperCase();
    if (!code) { ui.couponErr = "Type a coupon code"; keep(draw); return; }
    applyCoupon(code, false);
  },
  addr(f) {
    const a = ui.addrForm, e = {};
    if (!a.name.trim()) e.name = "Add the name of the person receiving it";
    if (!a.house.trim()) e.house = "Add your flat or house number";
    if (!a.street.trim()) e.street = "Add your area and street";
    if (!/^\d{6}$/.test(a.pin)) e.pin = "Enter a 6-digit PIN code";
    else if (!isKeralaPin(a.pin)) e.pin = "We only deliver in Kerala for now";
    ui.addrErr = e;
    if (Object.keys(e).length) { draw(); const first = $(`#ad-${Object.keys(e)[0]}`); if (first) first.focus(); return; }
    const id = "a" + Date.now().toString(36);
    S.addrs.unshift({ id, label: a.label, name: a.name.trim(), house: a.house.trim(), street: a.street.trim(), landmark: a.landmark.trim(), pin: a.pin });
    ui.addr = id; ui.addrForm = null;
    changed(); toast("Address saved");
  },
  loc() {
    const m = locMatches(), pa = pinArea(ui.loc.q.trim());
    if (pa) setLoc(pa);
    else if (m.length) setLoc(m[0]);
    else { ui.loc.err = locMiss(); keep(drawLoc); }
  },
  siphone() { sendCode(); },
  sicode() { checkCode(); }
};

/* ========== Coupons ========== */
function applyCoupon(code, fromTap) {
  ui.couponErr = "";
  // A coupon that can't be used: show why next to the coupon box, and as a message on pages without one
  const fail = why => { ui.couponErr = why; keep(draw); if (!$("#cp-in")) toast(why); };
  const c = COUPONS.find(x => x.code === code);
  if (!c) { fail(`“${code}” isn't a valid code. Pick one below.`); return; }
  if (fromTap && S.coupon === code && ui.route !== "home") { S.coupon = null; changed(); toast(`${code} removed`); return; }
  if (c.firstOrder && hasOrdered()) { fail(`${code} is only for your first order`); return; }
  const b = bill();
  const r = b.items.length ? couponCheck(c, b.items, b.itemTotal, b.delivery) : { ok: false, keep: true, why: "Add items to your cart to use it" };
  if (!r.ok && !r.keep) { fail(`${code}: ${r.why}`); return; }
  S.coupon = code;
  const input = $("#cp-in"); if (input) input.value = "";
  changed();
  toast(r.ok ? `${code} applied. You save ${rs(r.off)}` : `${code} saved. ${r.why}`);
}

/* ========== Menu (phones and tablets) ========== */
function drawMenu() {
  const link = (href, icon, text, nav) => `<a class="dr-link" href="${href}"${ui.route === nav ? ' aria-current="page"' : ""}>${ic(icon)}<span>${text}</span>${ic("right")}</a>`;
  const live = S.orders.filter(o => o.status !== "cancelled" && stage(o) < 3).length;
  $("#dlg-menu").innerHTML = `<div class="dr">
    <div class="dr-head">
      <a class="logo" href="#home" aria-label="EzyIt home"><img src="img/logo.svg" alt="EzyIt" width="96" height="28"></a>
      <button class="icon-btn" data-a="closeMenu" aria-label="Close menu" autofocus>${ic("x")}</button>
    </div>
    <button class="dr-where" data-a="openLoc">${ic("pin")}<span><small>Delivering to</small><b>${S.loc ? `${esc(S.loc.name)}, ${esc(S.loc.city)}` : "Set your location"}</b></span><em>Change</em></button>
    <nav class="dr-nav" aria-label="Menu">
      ${link("#home", "home", "Home", "home")}
      ${link("#shop", "grid", "Shop", "shop")}
      ${link("#offers", "tag", "Offers", "offers")}
      ${link("#orders", "bag", `My orders${live ? ` <em class="dr-badge">${live} on the way</em>` : ""}`, "orders")}
      ${link("#favourites", "heart", "Favourites", "favourites")}
      ${link("#account", "user", "Account", "account")}
    </nav>
    <p class="dr-label">Shop by category</p>
    <div class="cchips wrap dr-cats">${CATEGORIES.map(c => `<a class="cchip" href="#cat-${c.id}">${catThumb(c)}${esc(c.short)}</a>`).join("")}</div>
    <div class="dr-foot">${S.user ? `<span class="dr-user">${ic("user")}<span><small>Signed in</small><b>${fmtPhone(S.user.phone)}</b></span></span>`
      : `<button class="btn wide" data-a="menuSignin">${ic("user")}Sign in</button>`}</div>
  </div>`;
}
function openMenu() { drawMenu(); const d = $("#dlg-menu"); if (!d.open) d.showModal(); }
function closeMenu() { const d = $("#dlg-menu"); if (d.open) d.close(); }

// Search box on phones and tablets: hidden until the search icon is tapped
function setSearch(open) {
  $(".bar").classList.toggle("search-open", open);
  $(".search-btn").setAttribute("aria-expanded", open);
  if (open) setTimeout(() => $("#q").focus(), 30); else hideSuggest();
}

/* ========== Search suggestions ========== */
// Highlights the typed words in a name
function mark(name, q) {
  let html = esc(name);
  q.toLowerCase().split(/\s+/).filter(w => w.length > 1).forEach(w => {
    const i = html.toLowerCase().indexOf(w);
    if (i >= 0) html = html.slice(0, i) + "<mark>" + html.slice(i, i + w.length) + "</mark>" + html.slice(i + w.length);
  });
  return html;
}
function drawSuggest() {
  const box = $("#suggest"), q = $("#q").value.trim();
  const keepFocus = box.contains(document.activeElement) && document.activeElement.dataset.k ? [document.activeElement.dataset.a, document.activeElement.dataset.k] : null;
  let html;
  if (!q) {
    html = `${S.recent.length ? `<div class="sg-sec"><div class="sg-h"><span>Recent searches</span><button class="link small" data-a="clearRecent">Clear</button></div>
      <div class="chips">${S.recent.map(r => `<button class="chip" data-sg data-a="searchFor" data-v="${esc(r)}">${ic("clock")}${esc(r)}</button>`).join("")}</div></div>` : ""}
      <div class="sg-sec"><div class="sg-h"><span>Popular right now</span></div>
      <div class="chips">${POPULAR.map(r => `<button class="chip" data-sg data-a="searchFor" data-v="${r}">${ic("search")}${r}</button>`).join("")}</div></div>`;
  } else {
    const all = find(q), list = all.slice(0, 6);
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const cats = CATEGORIES.filter(c => words.some(w => `${c.name} ${c.short}`.toLowerCase().includes(w))).slice(0, 4);
    html = !all.length && !cats.length
      ? `<div class="sg-empty">${ic("search")}<b>No match for “${esc(q)}”</b><span>Try another word, or one of these</span>
          <div class="chips">${POPULAR.map(r => `<button class="chip" data-sg data-a="searchFor" data-v="${r}">${r}</button>`).join("")}</div></div>`
      : `${cats.length ? `<div class="sg-sec"><div class="sg-h"><span>Categories</span></div><div class="cchips wrap">${cats.map(c => `<a class="cchip" data-sg href="#cat-${c.id}">${catThumb(c)}${esc(c.short)}</a>`).join("")}</div></div>` : ""}
        ${list.length ? `<div class="sg-sec"><div class="sg-h"><span>Products</span></div><ul class="sg-list">${list.map(p => {
          const s = p.sizes[p.d], key = `${p.id}|v${p.d}`, n = S.cart[key] || 0;
          return `<li class="sg-item">
            <a class="sg-row" data-sg href="#p-${p.id}"><span class="sg-pic ph">${pic(p, true, "")}</span>
              <span class="sg-txt"><b>${mark(p.name, q)}</b><small>${s.name} · <span class="price"><b>${rs(s.price)}</b>${s.mrp > s.price ? `<s>${rs(s.mrp)}</s>` : ""}</span></small></span></a>
            ${n ? stepper(key, n, `${p.name} ${s.name}`) : `<button class="btn add sg-add" data-sg data-a="add" data-k="${key}" aria-label="Add ${esc(p.name)} ${s.name}">${ic("plus")}Add</button>`}
          </li>`;
        }).join("")}</ul></div>` : ""}
        ${all.length ? `<button class="sg-all" data-sg data-a="searchFor" data-v="${esc(q)}">${ic("search")}See all ${plural(all.length, "result", "results")} for “${esc(q)}”${ic("right")}</button>` : ""}`;
  }
  box.innerHTML = html;
  box.hidden = false;
  $("#q").setAttribute("aria-expanded", "true");
  if (keepFocus) { const el = box.querySelector(`[data-a="${keepFocus[0]}"][data-k="${keepFocus[1]}"]`) || box.querySelector(`[data-k="${keepFocus[1]}"]`); if (el) el.focus(); }
}
function hideSuggest() {
  const box = $("#suggest");
  if (!box || box.hidden) return;
  box.hidden = true;
  $("#q").setAttribute("aria-expanded", "false");
}

function remember(q) {
  q = q.trim().toLowerCase();
  if (!q) return;
  S.recent = [q, ...S.recent.filter(x => x !== q)].slice(0, 6);
  save();
}

/* ========== Placing an order ========== */
async function place() {
  if (!S.user) { openSignin(() => place()); return; }
  const addr = S.addrs.find(a => a.id === ui.addr);
  if (!addr || ui.addrForm) {
    ui.addrErr = Object.assign({}, ui.addrErr, { top: ui.addrForm ? "Save this address first" : "Choose a delivery address" });
    draw();
    $("#addr-box").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const b = bill();
  if (b.short) { toast(`Add items worth ${rs(b.short)} more to place your order`); return; }
  const slot = slots().find(s => s.id === ui.slot) || slots()[0];
  const order = {
    lines: b.items.map(l => ({ key: l.key, id: l.id, qty: l.qty, name: l.p.name, label: l.label, price: l.price })),
    bill: { count: b.count, itemTotal: b.itemTotal, delivery: b.delivery, handling: b.handling, coupon: b.coupon && b.coupon.code, off: b.off, total: b.total },
    addr, slot, pay: ui.pay, notes: [...ui.notes], loc: S.loc
  };
  ui.placing = true; keep(draw);
  const r = await placeOrder(order);
  ui.placing = false;
  if (!r.ok) { keep(draw); toast(r.error || "Couldn't place your order. Try again"); return; }
  const at = Date.now();
  let etaAt = at + eta() * 60e3;
  if (slot.id !== "now") {
    const h = +slot.id.slice(1), d = new Date();
    if (slot.id[0] === "m") d.setDate(d.getDate() + 1);
    d.setHours(h + 1, 0, 0, 0);
    etaAt = d.getTime();
  }
  S.orders.unshift(Object.assign({ id: r.id, at, etaAt, status: "placed" }, order));
  S.cart = {}; S.coupon = null; ui.notes = []; ui.cancelAsk = false;
  save();
  location.hash = "#o-" + r.id;
  toast("Order placed");
}

/* ========== Location dialog ========== */
const CITIES = [...new Set(AREAS.map(a => a.city))];
const POPULAR_AREAS = ["Kakkanad", "Edappally", "Pattom", "Mananchira", "Swaraj Round", "Kottayam town"];

// Areas matching every typed word, by area name, city, other city names or PIN
function locMatches() {
  const words = ui.loc.q.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!words.length) return [];
  const hit = a => `${a.name} ${a.city} ${CITY_ALT[a.city] || ""} ${a.pin}`.toLowerCase();
  return AREAS.filter(a => words.every(w => hit(a).includes(w)))
    .sort((x, y) => (y.name.toLowerCase().startsWith(words[0]) - x.name.toLowerCase().startsWith(words[0])));
}

// A Kerala PIN code that isn't listed: deliver from the nearest listed area
function pinArea(q) {
  if (!/^\d{6}$/.test(q) || !isKeralaPin(q) || AREAS.some(a => a.pin === q)) return null;
  const near = AREAS.find(a => a.pin.slice(0, 3) === q.slice(0, 3)) || AREAS.find(a => a.pin.slice(0, 2) === q.slice(0, 2));
  return { name: `PIN ${q}`, city: near ? near.city : "Kerala", pin: q, eta: near ? near.eta + 3 : 15 };
}

function locMiss() {
  const q = ui.loc.q.trim();
  if (!q) return "Type your area, city or PIN code";
  if (/^\d{6}$/.test(q)) return `Sorry, we only deliver in Kerala for now. ${q} is outside Kerala`;
  return `We couldn't find “${q}”. We deliver across Kerala. Try your area, town or PIN code`;
}

function drawLoc() {
  const d = $("#dlg-loc"), q = ui.loc.q.trim(), m = locMatches(), pa = pinArea(q), city = ui.loc.city;
  const first = !S.loc, back = !first && ui.loc.arrive;
  const row = (a, act) => `<li><button class="lc-row" data-a="${act}" ${act === "setLoc" ? `data-i="${AREAS.indexOf(a)}"` : `data-v="${a.pin}"`}>
      <span class="lc-pin">${ic("pin")}</span>
      <span class="lc-txt"><b>${esc(a.name)}</b><small>${esc(a.city)} · ${a.pin}</small></span>
      <span class="lc-eta">${ic("bolt")}${a.eta} min</span>
    </button></li>`;
  let body;
  if (q) {
    body = pa || m.length
      ? `<p class="lc-label">${m.length + (pa ? 1 : 0)} ${m.length + (pa ? 1 : 0) === 1 ? "match" : "matches"}</p><ul class="lc-list">${pa ? row(pa, "setPin") : ""}${m.map(a => row(a, "setLoc")).join("")}</ul>`
      : `<div class="lc-empty">${ic("search")}<b>No match for “${esc(q)}”</b><span>${esc(locMiss())}</span></div>`;
  } else if (city) {
    const list = AREAS.filter(a => a.city === city);
    body = `<button class="lc-back" data-a="locBack">${ic("left")}All cities</button>
      <p class="lc-label">${esc(city)} · ${plural(list.length, "area", "areas")}</p><ul class="lc-list">${list.map(a => row(a, "setLoc")).join("")}</ul>`;
  } else if (!ui.loc.browse) {
    body = `<button class="lc-browse" data-a="locBrowse"><span class="lc-pin">${ic("pin")}</span><span class="lc-txt"><b>Choose your city</b><small>${CITIES.length} cities across Kerala</small></span>${ic("right")}</button>`;
  } else {
    body = `<p class="lc-label">Choose your city</p>
      <div class="lc-cities">${CITIES.map(c => {
        const n = AREAS.filter(a => a.city === c).length;
        return `<button class="lc-city" data-a="locCity" data-v="${esc(c)}"><span class="lc-city-ic">${esc(c[0])}</span><span><b>${esc(c)}</b><small>${plural(n, "area", "areas")}</small></span></button>`;
      }).join("")}</div>`;
  }
  d.innerHTML = `<div class="lc">
    <div class="lc-head">
      ${first ? "" : `<button class="icon-btn lc-close" data-a="closeLoc" aria-label="Close">${ic("x")}</button>`}
      <h2 id="loc-title">${first ? "Where should we deliver?" : back ? "Welcome back" : "Change delivery location"}</h2>
      <p>${first ? "We deliver across Kerala in 10 to 15 minutes."
        : back ? "Confirm where we should deliver today."
        : `Now delivering to <b>${esc(S.loc.name)}, ${esc(S.loc.city)}</b>`}</p>
      ${back ? `<button class="lc-saved" data-a="closeLoc">
          <span class="lc-pin">${ic("home")}</span>
          <span class="lc-txt"><small>Deliver to</small><b>${esc(S.loc.name)}, ${esc(S.loc.city)}</b></span>
          <span class="lc-eta">${ic("bolt")}${S.loc.eta} min</span>
        </button>` : ""}
      <button class="btn lc-gps${back ? " alt" : ""}" data-a="geo"${ui.loc.busy ? " disabled" : ""}>${ic("gps")}${ui.loc.busy ? "Detecting your location…" : back ? "Somewhere else? Use my location" : "Use my current location"}</button>
      <form data-f="loc" class="lc-search">
        <label class="sr" for="loc-q">Search for your area, town or PIN code</label>
        ${ic("search")}<input class="in" id="loc-q" placeholder="Search area, town or PIN code" value="${esc(ui.loc.q)}" autocomplete="off" data-in="locq" enterkeyhint="search">
        ${q ? `<button type="button" class="lc-clear" data-a="locClear" aria-label="Clear search">${ic("x")}</button>` : ""}
      </form>
      ${ui.loc.err ? `<p class="err" role="alert">${esc(ui.loc.err)}</p>` : ""}
      ${ui.loc.help ? `<div class="lc-help">${ic("gps")}<p>${esc(ui.loc.help)}</p><button class="btn alt sm" data-a="geo">Try again</button></div>` : ""}
    </div>
    <div class="lc-body">${body}</div>
  </div>`;
}

// arrive: opened by the site itself when a shopper lands, not by a tap
function openLoc(arrive) {
  ui.loc = { q: "", err: "", busy: false, city: null, arrive: !!arrive };
  drawLoc();
  const d = $("#dlg-loc");
  if (!d.open) d.showModal();
  // On arrival, ask the browser for the location straight away, as quick-delivery apps do
  if (arrive && !S.loc) autoGeo();
  else if (!matchMedia("(pointer: coarse)").matches) setTimeout(() => $("#loc-q") && $("#loc-q").focus(), 50);
}

// Ask for the location unless the shopper has already blocked it
function autoGeo() {
  if (!navigator.geolocation || !window.isSecureContext) return;
  const go = () => geo(true);
  if (navigator.permissions && navigator.permissions.query) {
    navigator.permissions.query({ name: "geolocation" }).then(p => { if (p.state !== "denied") go(); }, go);
  } else go();
}

function setLoc(a) {
  if (!a) return;
  S.loc = { name: a.name, city: a.city, pin: a.pin, eta: a.eta };
  save();
  $("#dlg-loc").close();
  keep(draw);
  toast(`Delivering to ${a.name} in about ${a.eta} minutes`);
}

// Kerala's rough outline, used to accept a GPS position anywhere in the state
const inKerala = (la, lo) => la >= 8.15 && la <= 12.8 && lo >= 74.85 && lo <= 77.45;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function geo(quiet) {
  ui.loc.help = "";
  if (!window.isSecureContext) {
    if (quiet) return;
    ui.loc.err = "Current location only works on the secure (https) site. Search for your area instead"; keep(drawLoc); return;
  }
  if (!navigator.geolocation) {
    if (quiet) return;
    ui.loc.err = "This browser can't share your location. Search for your area instead"; keep(drawLoc); return;
  }
  ui.loc.busy = true; ui.loc.err = ""; keep(drawLoc);
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude: la, longitude: lo } = pos.coords;
    const km = x => {
      const R = 6371, r = v => v * Math.PI / 180;
      const h = Math.sin(r(x.lat - la) / 2) ** 2 + Math.cos(r(la)) * Math.cos(r(x.lat)) * Math.sin(r(x.lng - lo) / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(h));
    };
    const [best, dist] = AREAS.map(x => [x, km(x)]).sort((p, q) => p[1] - q[1])[0];
    ui.loc.busy = false;
    if (!$("#dlg-loc").open) return;
    if (!inKerala(la, lo)) { ui.loc.err = "You seem to be outside Kerala. We only deliver in Kerala for now, so search for a Kerala area"; keep(drawLoc); return; }
    // Close to a listed area: use it. Further away in Kerala: deliver from the nearest store, a little slower
    setLoc(dist <= 8 ? best : { name: `Near ${best.name}`, city: best.city, pin: best.pin, eta: best.eta + 5 });
  }, err => {
    ui.loc.busy = false;
    if (!$("#dlg-loc").open) return;
    // A refusal on arrival isn't an error: the shopper just picks an area instead
    if (quiet) { keep(drawLoc); return; }
    if (err.code === 1) {
      ui.loc.err = "Location access is turned off for this site";
      ui.loc.help = isIOS()
        ? "On iPhone: open Settings › Privacy & Security › Location Services, turn it on, then tap Safari Websites › While Using the App. Come back and tap Try again."
        : "On Android: tap the lock or settings icon next to the web address › Permissions › Location › Allow. Also check that Location is on in your phone's quick settings. Then tap Try again.";
    } else if (err.code === 2) {
      ui.loc.err = "Your phone couldn't find where you are. Turn on Location (GPS) in your phone's settings and try again";
    } else {
      ui.loc.err = "Finding your location took too long. Move near a window or try again";
    }
    keep(drawLoc);
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

/* ========== Sign-in dialog ========== */
function openSignin(then) {
  ui.si = { step: "phone", phone: ui.si ? ui.si.phone : "", code: "", ch: "whatsapp", err: "", busy: false, until: 0, then };
  drawSignin();
  const d = $("#dlg-signin");
  if (!d.open) d.showModal();
  setTimeout(() => { const f = $("#si-phone"); if (f) f.focus(); }, 50);
}

let resendTimer;
function drawSignin() {
  const s = ui.si, d = $("#dlg-signin");
  const via = s.ch === "whatsapp" ? "WhatsApp" : "SMS";
  const wait = Math.max(0, Math.ceil((s.until - Date.now()) / 1000));
  d.innerHTML = `<div class="dlg">
    <div class="dlg-h"><h2 id="si-title">${s.step === "phone" ? "Sign in" : "Enter the code"}</h2>
      <button class="icon-btn" data-a="siClose" aria-label="Close">${ic("x")}</button></div>
    ${s.step === "phone" ? `
      <p class="muted">We'll send a 6-digit code to your mobile number.</p>
      <form data-f="siphone" class="si-form" novalidate>
        <label class="fld"><span>Mobile number</span>
          <div class="phone"><span>+91</span><input class="in" id="si-phone" inputmode="numeric" autocomplete="tel-national" placeholder="10-digit number" value="${esc(s.phone)}" data-in="siphone"${s.err ? ' aria-invalid="true"' : ""}></div></label>
        <p class="muted small">Send the code by</p>
        <div class="seg wide" role="group" aria-label="Send the code by">
          <button type="button" class="${s.ch === "whatsapp" ? "on" : ""}" data-a="siChannel" data-v="whatsapp" aria-pressed="${s.ch === "whatsapp"}">${ic("chat")}WhatsApp</button>
          <button type="button" class="${s.ch === "sms" ? "on" : ""}" data-a="siChannel" data-v="sms" aria-pressed="${s.ch === "sms"}">${ic("phone")}SMS</button>
        </div>
        ${s.err ? `<p class="err" role="alert">${esc(s.err)}</p>` : ""}
        <button class="btn wide"${s.busy ? " disabled" : ""}>${s.busy ? "Sending…" : "Send code"}</button>
      </form>
      <p class="muted small">By continuing you agree to our terms and privacy policy.</p>`
    : `
      <p>Sent on ${via} to <b>${fmtPhone(s.phone)}</b> <button class="link" data-a="siBack">Change</button></p>
      <form data-f="sicode" class="si-form" novalidate>
        <label class="fld"><span>6-digit code</span>
          <input class="in code" id="si-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" value="${esc(s.code)}" data-in="sicode"${s.err ? ' aria-invalid="true"' : ""}></label>
        ${s.err ? `<p class="err" role="alert">${esc(s.err)}</p>` : ""}
        ${DEMO ? `<p class="demo">Demo store: use code <b>${DEMO_CODE}</b></p>` : ""}
        <button class="btn wide"${s.busy ? " disabled" : ""}>${s.busy ? "Checking…" : "Verify and continue"}</button>
      </form>
      <p class="si-more">${wait ? `<span class="muted">Resend code in ${wait}s</span>` : `<button class="link" data-a="siResend">Resend code</button>`}
        <button class="link" data-a="siSwitch">Get it by ${s.ch === "whatsapp" ? "SMS" : "WhatsApp"} instead</button></p>`}
  </div>`;
  clearTimeout(resendTimer);
  if (s.step === "code" && wait) resendTimer = setTimeout(() => { if (d.open && ui.si.step === "code") keep(drawSignin); }, 1000);
}

async function sendCode() {
  const s = ui.si;
  if (!/^[6-9]\d{9}$/.test(s.phone)) { s.err = "Enter a valid 10-digit mobile number"; keep(drawSignin); $("#si-phone").focus(); return; }
  s.busy = true; s.err = ""; keep(drawSignin);
  const r = await sendOtp(s.phone, s.ch);
  s.busy = false;
  if (!r.ok) { s.err = r.error; keep(drawSignin); return; }
  s.step = "code"; s.code = ""; s.until = Date.now() + 30e3;
  drawSignin();
  $("#si-code").focus();
}

async function checkCode() {
  const s = ui.si;
  if (s.busy) return;
  if (!/^\d{6}$/.test(s.code)) { s.err = "Enter the 6-digit code"; keep(drawSignin); return; }
  s.busy = true; s.err = ""; keep(drawSignin);
  const r = await verifyOtp(s.phone, s.code);
  s.busy = false;
  if (!r.ok) { s.err = r.error; s.code = ""; drawSignin(); $("#si-code").focus(); return; }
  S.user = { phone: s.phone };
  save();
  $("#dlg-signin").close();
  toast("You're signed in");
  keep(draw);
  if (s.then) s.then();
}

/* ========== Motion: sections fade up as they enter ========== */
const motionOK = "IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches;
if (motionOK) document.documentElement.classList.add("rv-on");
const io = motionOK ? new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  e.target.classList.add("shown");
  ui.seen.add(e.target.dataset.rv);
  io.unobserve(e.target);
}), { rootMargin: "0px 0px -8% 0px" }) : null;
function reveal() {
  const els = $$("[data-rv]:not(.shown)");
  if (!io) { els.forEach(e => e.classList.add("shown")); return; }
  els.forEach(e => io.observe(e));
  // Never leave content hidden if the observer doesn't fire
  setTimeout(() => $$("[data-rv]:not(.shown)").forEach(e => { const r = e.getBoundingClientRect(); if (r.top < innerHeight) { e.classList.add("shown"); ui.seen.add(e.dataset.rv); } }), 1500);
}

/* ========== Footer ========== */
function footer() {
  const links = (items) => `<ul class="fx-links">${items.join("")}</ul>`;
  $(".foot").innerHTML = `<div class="fx">
    <div class="fx-grid">
      <div class="fx-brand">
        <a class="fx-logo" href="#home" aria-label="EzyIt home"><img src="img/logo.svg" alt="EzyIt" width="120" height="35"></a>
        <p>Fresh groceries and daily needs from stores near you, delivered across Kerala in minutes.</p>
        <ul class="fx-promise">
          <li><span>${ic("bolt")}</span>Delivery in 10 to 15 minutes</li>
          <li><span>${ic("truck")}</span>Free delivery over ${rs(FEES.freeOver)}</li>
          <li><span>${ic("check")}</span>Fresh, or your money back</li>
        </ul>
      </div>
      <nav class="fx-col fx-shop" aria-label="Shop"><h3>Shop</h3>${links([`<li><a href="#shop"><b>Shop all</b></a></li>`, ...CATEGORIES.map(c => `<li><a href="#cat-${c.id}">${c.name}</a></li>`)])}</nav>
      <nav class="fx-col" aria-label="Help"><h3>Help</h3>${links([
        `<li><a href="#orders">My orders</a></li>`,
        `<li><a href="#offers">Offers and coupons</a></li>`,
        `<li><a href="#favourites">Favourites</a></li>`,
        `<li><a href="#account">Questions and answers</a></li>`
      ])}</nav>
      <div class="fx-col"><h3>Delivery</h3>
        <p class="fx-note">We deliver across Kerala, from Kasaragod to Thiruvananthapuram.</p>
        <button class="fx-loc" data-a="openLoc">${ic("pin")}Change delivery location</button>
        <p class="fx-note fx-pay-h">Pay when it arrives</p>
        <span class="fx-pay"><b>${ic("cash")}Cash</b><b>${ic("phone")}UPI</b></span>
      </div>
    </div>
    <div class="fx-bottom">
      <span>© ${new Date().getFullYear()} EzyIt. Demo store: prices and delivery times are samples.</span>
      <span class="fx-by">Powered by <b>Clixdot</b></span>
      <button class="fx-top" data-a="toTop">Back to top${ic("down")}</button>
    </div>
  </div>`;
}

/* ========== Routing: #home, #cat-fruits, #p-apple, #o-<order id> ========== */
function route() {
  hideSuggest();
  closeMenu();
  const h = decodeURIComponent(location.hash.slice(1)) || "home";
  const m = h.match(/^(cat|p|o|t)-(.+)$/);
  const prev = ui.route;
  ui.route = m ? m[1] : h;
  ui.arg = m ? m[2] : "";
  if (!V[ui.route]) ui.route = "notfound";
  if (ui.route !== "checkout") { ui.couponErr = ""; ui.addrErr = {}; }
  if (ui.route !== "o") ui.cancelAsk = false;
  if (ui.route !== "search") { ui.q = ""; $("#q").value = ""; }
  if (!["cat", "t", "search"].includes(ui.route)) ui.sort = "rel";
  draw();
  if (ui.route !== "search" && prev !== undefined) {
    window.scrollTo(0, 0);
    $("#view").focus({ preventScroll: true });
  }
}

/* ========== Events ========== */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-a]");
  if (!b || !ACT[b.dataset.a] || b.disabled) return;
  if (b.tagName === "BUTTON" && b.type === "submit" && !b.closest("form")) e.preventDefault();
  ACT[b.dataset.a](b, e);
});
document.addEventListener("input", e => {
  const el = e.target.closest("[data-in]");
  if (el && IN[el.dataset.in]) IN[el.dataset.in](el, e);
});
document.addEventListener("submit", e => {
  const f = e.target.closest("form[data-f]");
  if (!f) return;
  e.preventDefault();
  if (FORM[f.dataset.f]) FORM[f.dataset.f](f, e);
});
$("#q").addEventListener("focus", () => { if (ui.route !== "search" && !ui.sgQuiet) drawSuggest(); ui.sgQuiet = false; });
// Arrow keys move through the suggestions; Escape closes them
$(".search").addEventListener("keydown", e => {
  const box = $("#suggest");
  if (e.key === "Escape" && box.hidden && !$("#q").value && $(".bar").classList.contains("search-open")) { setSearch(false); $(".search-btn").focus(); return; }
  if (e.key === "Escape") { if (!box.hidden) { hideSuggest(); ui.sgQuiet = true; $("#q").focus(); ui.sgQuiet = false; e.preventDefault(); } return; }
  if (box.hidden || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
  const items = [...box.querySelectorAll("[data-sg]")];
  if (!items.length) return;
  const i = items.indexOf(document.activeElement);
  const next = e.key === "ArrowDown" ? (i < 0 ? 0 : Math.min(i + 1, items.length - 1)) : i - 1;
  e.preventDefault();
  if (next < 0) $("#q").focus(); else items[next].focus();
});
// Clicking buttons in the panel keeps the typing focus, so the panel stays open
$("#suggest").addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); });
// Close when focus or a click leaves the search area
$(".search").addEventListener("focusout", e => { if (!e.relatedTarget || !$(".search").contains(e.relatedTarget)) setTimeout(() => { if (!$(".search").contains(document.activeElement)) hideSuggest(); }, 120); });
// (the path is taken when the click happens, so a button redrawn by its own click still counts as inside)
document.addEventListener("click", e => { if (!e.composedPath().some(n => n.classList && n.classList.contains("search"))) hideSuggest(); });

// The first visit can't close the location dialog until a location is set
$("#dlg-loc").addEventListener("cancel", e => { if (!S.loc) e.preventDefault(); });
// Browsers may ignore preventDefault without a prior tap, so reopen it
$("#dlg-loc").addEventListener("close", () => { if (!S.loc) setTimeout(openLoc, 0); });
$("#dlg-loc").addEventListener("click", e => { if (e.target.id === "dlg-loc" && S.loc) e.target.close(); });
$("#dlg-signin").addEventListener("click", e => { if (e.target.id === "dlg-signin") e.target.close(); });
$("#dlg-menu").addEventListener("click", e => { if (e.target.id === "dlg-menu") closeMenu(); });
$("#dlg-size").addEventListener("click", e => { if (e.target.id === "dlg-size") e.target.close(); });

// Keep order tracking moving
setInterval(() => {
  if (ui.route === "o" || ui.route === "account") {
    const live = S.orders.some(o => o.status !== "cancelled" && stage(o) < 3);
    if (live || ui.route === "o") keep(draw);
  }
}, 4000);

// Shoppers who prefer less motion get no automatic movement or smooth scrolling
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Offer banners move on every 5 seconds and loop. They pause on hover, touch and keyboard focus,
// while the tab is hidden, and for shoppers who prefer less motion
setInterval(() => {
  const t = $("#bn-track"), s = t && t.closest(".bns");
  if (!t || document.hidden || calm.matches || s.matches(":hover, :focus-within") || Date.now() - (ui.bnTouched || 0) < 8000) return;
  bnTo(t.scrollLeft >= t.scrollWidth - t.clientWidth - 4 ? 0 : bnAt() + 1);
}, 5000);
addEventListener("scroll", e => { if (e.target.id === "bn-track") bnDots(); }, true);
addEventListener("touchstart", e => { if (e.target.closest && e.target.closest("#bn-track")) ui.bnTouched = Date.now(); }, { passive: true });

// Other tabs changed the cart
addEventListener("storage", e => {
  if (e.key !== KEY) return;
  Object.assign(S, load());
  keep(draw);
});

// Rows marked data-drag can be dragged sideways with a mouse; a drag doesn't count as a click
(() => {
  let el = null, x0 = 0, s0 = 0, moved = false;
  addEventListener("pointerdown", e => {
    const t = e.pointerType === "mouse" && e.button === 0 && e.target.closest("[data-drag]");
    if (!t || t.scrollWidth <= t.clientWidth) return;
    el = t; x0 = e.clientX; s0 = t.scrollLeft; moved = false;
  });
  addEventListener("pointermove", e => {
    if (!el) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 5) { moved = true; el.classList.add("dragging"); }
    if (moved) el.scrollLeft = s0 - dx;
  });
  addEventListener("pointerup", () => { if (el) el.classList.remove("dragging"); el = null; });
  addEventListener("click", e => { if (moved && e.target.closest("[data-drag]")) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  addEventListener("dragstart", e => { if (e.target.closest && e.target.closest("[data-drag]")) e.preventDefault(); });
})();

// Header shadow once the page scrolls
addEventListener("scroll", () => $(".bar").classList.toggle("scrolled", scrollY > 4), { passive: true });

addEventListener("hashchange", route);
footer();
// Arrows and faded edges follow the scroll position of every chip row
addEventListener("scroll", e => { if (e.target.closest && e.target.closest("[data-sc]")) scrollers(); }, true);
addEventListener("resize", () => scrollers());
ui.route = undefined;
route();
// Ask for the location as soon as a shopper arrives: always on the first visit,
// and once per visit after that so they can confirm or change it
(() => {
  let seen = false;
  try { seen = sessionStorage.getItem("ezyit-loc-asked") === "1"; sessionStorage.setItem("ezyit-loc-asked", "1"); } catch (e) { }
  if (!S.loc || !seen) openLoc(true);
})();
