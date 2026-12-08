/* Hokie Fuel – screens and storage. Logic (scoring, tracker math) lives in js/logic.js. */

/* ---------------- small helpers ---------------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};
const K = {
  saved: "hokiefuel:saved:v1", log: "hokiefuel:log:v1", goals: "hokiefuel:goals:v1", usuals: "hokiefuel:usuals:v1",
  last: "hokiefuel:last-answers:v1", install: "hokiefuel:install-dismissed", counted: "hokiefuel:counted-install",
};

/* ---------------- analytics (anonymous counts, GoatCounter) ----------------
   Set GOATCOUNTER to your GoatCounter code (e.g. "hokiefuel" for hokiefuel.goatcounter.com).
   Empty = analytics off. No cookies, no personal data; only page views and the events below. */
const GOATCOUNTER = "";
const trackQueue = [];
function track(name) {
  if (!GOATCOUNTER) return;
  const send = () => window.goatcounter.count({ path: "event/" + name, title: name, event: true });
  try { window.goatcounter && window.goatcounter.count ? send() : trackQueue.push(name); } catch (e) {}
}
if (GOATCOUNTER && /github\.io$/.test(location.hostname)) {
  const s = document.createElement("script");
  s.async = true; s.src = "https://gc.zgo.at/count.js"; s.dataset.goatcounter = `https://${GOATCOUNTER}.goatcounter.com/count`;
  s.onload = () => { while (trackQueue.length) track(trackQueue.shift()); };
  document.head.appendChild(s);
}

/* ---------------- state ---------------- */
let DATA = null, TOMORROW = null, LOCAL = [];
let SAVED = store.get(K.saved, []);
let LOG = store.get(K.log, { v: 1, days: {} });
let GOALS = store.get(K.goals, {});
let USUALS = store.get(K.usuals, []);
let LAST = store.get(K.last, null);
const REAL = () => etNow();
const TODAY = () => REAL().iso;

function applyPrefs() {
  const html = document.documentElement;
  html.dataset.theme = GOALS.theme || "auto";
  html.classList.toggle("hidecal", !!GOALS.hideCal);
}
applyPrefs();

/* ---------------- which meal are we looking at? ---------------- */
let VIEW = { day: "today", slot: null };                 // slot: b | l | d | n, or null = right now
const SLOT_MINS = { b: 510, l: 750, d: 1110, n: 1320 };
const SLOT_NAME = { b: "Breakfast", l: "Lunch", d: "Dinner", n: "Late night" };
const SLOT_WORD = { b: "breakfast", l: "lunch", d: "dinner", n: "late-night meal" };
function viewNow() {
  const r = REAL();
  if (VIEW.day === "today" && !VIEW.slot) return { ...r, live: true };
  const slot = VIEW.slot || mealSlot(r.mins), mins = SLOT_MINS[slot];
  return { iso: VIEW.day === "today" ? r.iso : addDays(r.iso, 1), mins, hour: Math.floor(mins / 60), live: false };
}
const viewSlot = () => VIEW.slot || mealSlot(REAL().mins);
const viewData = () => (VIEW.day === "tomorrow" && TOMORROW ? TOMORROW : DATA);
function whenLabel() {
  const s = SLOT_NAME[viewSlot()];
  return VIEW.day === "tomorrow" ? `${s} · Tomorrow` : VIEW.slot ? `${s} · Today` : `${s} · Now`;
}
function drawWhen() { const b = $("#when"); if (b) b.innerHTML = `${ICONS.clock}<span>${esc(whenLabel())}</span>${ICONS.down}`; }

/* ---------------- icons (stroke SVG) ---------------- */
const svg = p => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICONS = {
  eat: svg('<path d="M7 3v8a2 2 0 0 0 2 2v8"/><path d="M11 3v8"/><path d="M7 3v4M9 3v4"/><path d="M17 21V3c-2 1-3 4-3 7h3"/>'),
  today: svg('<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>'),
  open: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  near: svg('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  down: svg('<path d="M6 9l6 6 6-6"/>'),
  share: svg('<path d="M12 3v13"/><path d="M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  heart: svg('<path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21.5l8.8-8.8a5 5 0 0 0 0-7.1z"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
};

/* ---------------- shared bits ---------------- */
const stage = $("#stage"), stepsEl = $("#steps");
function drawSteps(done) { stepsEl.innerHTML = done < 0 ? "" : [0, 1, 2, 3].map(i => `<i class="${i < done ? "on" : ""}"></i>`).join(""); }
function swap(html, after) {
  const cur = stage.firstElementChild;
  const go = () => { stage.innerHTML = `<div class="view">${html}</div>`; after && after(); };
  if (cur) { cur.classList.add("out"); setTimeout(go, 220); } else go();
}
let toastTimer;
function toast(msg, actionLabel, action) {
  let el = $(".toast");
  if (!el) { el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ""}`;
  if (actionLabel) el.querySelector("button").onclick = () => { el.classList.remove("show"); action(); };
  el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 4000);
}
function sheet(title, body, bind) {
  closeSheet();
  const el = document.createElement("div"); el.className = "sheet"; el.id = "sheet";
  el.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-h"><h3>${esc(title)}</h3><button class="iconbtn" id="sheetX" aria-label="Close">${ICONS.x}</button></div>${body}</div>`;
  el.onclick = e => { if (e.target === el) closeSheet(); };
  document.body.appendChild(el);
  $("#sheetX").onclick = closeSheet;
  bind && bind(el);
  const f = el.querySelector("input"); if (f && f.dataset.autofocus != null) setTimeout(() => f.focus(), 50);
}
function closeSheet() { const s = $("#sheet"); if (s) s.remove(); }
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const calv = s => `<span class="calv">${s}</span>`;   // hidden when "Hide calorie numbers" is on

/* Emoji for a food, matched on its name. The dish type wins over its ingredients. */
const FOOD_EMOJI = [
  [/\b(sauce|dressing|aioli|vinaigrette|gravy|dip)\b/, "🥫"],
  [/\b(burrito|wrap|quesadilla)s?\b/, "🌯"], [/\btacos?\b/, "🌮"], [/\bpizza|calzone|stromboli/, "🍕"],
  [/\b(burger|cheeseburger|hamburger)s?\b/, "🍔"], [/\b(hot dog|corn dog|bratwurst)s?\b/, "🌭"],
  [/\b(sandwich|sub|hoagie|panini|melt|club|blt|slider)s?\b/, "🥪"], [/\bsushi|maki|nigiri|roll combo/, "🍣"],
  [/\b(noodles?|ramen|pho|lo mein|udon|soba|pad thai)\b/, "🍜"], [/\b(pasta|penne|spaghetti|rigatoni|fettuccine|linguine|ravioli|tortellini|lasagna|alfredo|mac (and|&|n) cheese|macaroni|ziti|gnocchi)\b/, "🍝"],
  [/\b(soup|chili|stew|chowder|bisque|broth|gumbo)\b/, "🍲"], [/\bcurry|tikka|masala\b/, "🍛"], [/\bsalad\b/, "🥗"],
  [/\b(pancakes?|waffles?|french toast)\b/, "🥞"], [/\b(oatmeal|oats|cereal|granola|bran|cheerios|flakes|grits)\b/, "🥣"],
  [/\b(yogurt|parfait)\b/, "🥣"], [/\b(smoothie|shake|refresher|juice)\b/, "🥤"], [/\b(milk)\b/, "🥛"],
  [/\b(tofu|sofritas|tempeh|seitan|impossible|beyond|incogmeato|meatless|plant[- ]based)\b/, "🌱"], [/\b(falafel|hummus)\b/, "🧆"], [/\b(lentils?|chickpeas?|dal)\b/, "🫘"],
  [/\b(omelet|omelette|eggs?|frittata|scramble)\b/, "🍳"], [/\bbacon\b/, "🥓"], [/\bsausage|chorizo|pepperoni|salami\b/, "🌭"],
  [/\b(wings?|drumsticks?|tenders?|nuggets?|chicken|rotisserie)\b/, "🍗"], [/\bturkey\b/, "🦃"],
  [/\b(steak|beef|carne asada|brisket|barbacoa|meatballs?|bulgogi)\b/, "🥩"], [/\b(pork|ham|lamb|ribs?|gyro|pulled)\b/, "🍖"],
  [/\b(shrimp|prawns?|tempura)\b/, "🍤"], [/\b(salmon|tuna|fish|tilapia|cod|pollock|catfish|trout|mahi|swordfish)\b/, "🐟"],
  [/\b(green beans?|peas|edamame|snap peas)\b/, "🫛"], [/\b(beans?|refried)\b/, "🫘"],
  [/\b(fried rice|rice)\b/, "🍚"], [/\b(quinoa|couscous|farro|bulgur|grain bowl)\b/, "🌾"],
  [/\bsweet potato(es)?|yams?\b/, "🍠"], [/\b(fries|tots|tater)\b/, "🍟"], [/\b(potato(es)?|hash ?browns?|home fries|wedges)\b/, "🥔"],
  [/\b(cheese|mozzarella|cheddar|provolone|feta|parmesan|swiss|pepper jack|american)\b/, "🧀"], [/\b(bread|roll|bun|toast|biscuit|pita|naan|baguette|ciabatta|tortilla|focaccia|flatbread|english muffin|boule)s?\b/, "🍞"],
  [/\bbroccoli\b/, "🥦"], [/\bcorn\b/, "🌽"], [/\bcarrots?\b/, "🥕"], [/\b(cucumbers?|pickles?)\b/, "🥒"],
  [/\b(peppers?|fajita veg|jalape)/, "🫑"], [/\bmushrooms?\b/, "🍄"], [/\bonions?\b/, "🧅"], [/\bgarlic\b/, "🧄"],
  [/\b(tomato(es)?|pico|salsa|marinara)\b/, "🍅"], [/\b(avocado|guacamole|guac)\b/, "🥑"], [/\beggplant\b/, "🍆"],
  [/\b(lettuce|romaine|spinach|kale|greens|arugula|cabbage|slaw|asparagus|zucchini|squash|vegetables?|veggies)\b/, "🥬"],
  [/\bbagels?\b/, "🥯"], [/\bcroissants?\b/, "🥐"], [/\b(pretzel)s?\b/, "🥨"],
  [/\bbananas?\b/, "🍌"], [/\bapples?\b/, "🍎"], [/\boranges?|clementines?\b/, "🍊"], [/\bstrawberr/, "🍓"],
  [/\b(blueberr|berries|mixed berr)/, "🫐"], [/\bgrapes?\b/, "🍇"], [/\b(melon|cantaloupe|honeydew)\b/, "🍈"],
  [/\bwatermelon\b/, "🍉"], [/\bpineapple\b/, "🍍"], [/\b(fruit|peach|mango|pear)/, "🍑"],
  [/\b(cookie|brownie)s?\b/, "🍪"], [/\b(cake|cupcake|muffin|pastry|danish)s?\b/, "🧁"],
];
function foodEmoji(item) {
  const n = (item.n || "").toLowerCase();
  for (const [re, e] of FOOD_EMOJI) if (re.test(n)) return e;
  return item.role === "drink+" ? "🥤" : item.role === "side" ? "🍴" : "🍽️";
}

/* ======================================================================
   EAT: the quiz and its results
   ====================================================================== */
const GREET = () => { const h = REAL().hour; return h < 5 ? ["Up late", "🌙"] : h < 12 ? ["Good morning", "☀️"] : h < 17 ? ["Good afternoon", "🌤️"] : ["Good evening", "🌆"]; };
const AVOID = ["vegetarian", "vegan", "glutenfree", "dairyfree", "nutfree", "halal", "fishfree"];
const Q = {
  goal: { title: () => `What's this ${SLOT_WORD[viewSlot()]} <em>for?</em>`, sub: "Pick the one that matters most right now.", opts: [
    { v: "train", i: "🏋️", t: "Fueling a workout", s: "Before or after training" },
    { v: "protein", i: "💪", t: "Building muscle", s: "Max protein" },
    { v: "lean", i: "🥗", t: "Keeping it light", s: "Filling, fewer calories" },
    { v: "focus", i: "📚", t: "Long study session", s: "Steady energy, no crash" },
    { v: "bulk", i: "🍽️", t: "Bulking", s: "Big calories + protein" }]},
  timing: { title: () => "Before or <em>after</em> you train?", sub: "This changes the carbs and fat you want.", opts: [
    { v: "before", i: "⏱️", t: "Training in 1–2 hours", s: "Quick carbs, easy to digest" },
    { v: "after", i: "🔋", t: "Just finished", s: "Recover: protein + carbs" }]},
  hunger: { title: () => "How <em>hungry</em> are you?", sub: "We'll size the plate to match.", opts: [
    { v: "snack", i: "🥨", t: "Just a little", s: "Smaller plate" },
    { v: "meal", i: "🍱", t: "Regular hungry", s: "A normal meal" },
    { v: "starving", i: "🔥", t: "Starving", s: "Big plate" }]},
  diet: { title: () => "Anything you <em>avoid?</em>", sub: "Pick all that apply. Based on VT Dining's labels. Preferences are optional.", multi: true, opts: [
    { v: "none", i: "👍", t: "Nope, I eat everything", s: "" },
    { v: "vegetarian", i: "🥕", t: "Vegetarian", s: "" },
    { v: "vegan", i: "🌱", t: "Vegan", s: "" },
    { v: "glutenfree", i: "🌾", t: "No gluten / wheat", s: "" },
    { v: "dairyfree", i: "🥛", t: "No dairy", s: "" },
    { v: "nutfree", i: "🥜", t: "No peanuts / tree nuts", s: "" },
    { v: "fishfree", i: "🐟", t: "No fish / seafood", s: "" },
    { v: "halal", i: "☪️", t: "Halal", s: "" },
    { hdr: "Preferences" },
    { v: "highfiber", i: "🌾", t: "High fiber", s: "Keeps you full longer" },
    { v: "lowsodium", i: "🧂", t: "Low sodium", s: "Skips the saltiest plates" },
    { v: "norepeat", i: "🔁", t: "No repeats from yesterday", s: "Uses what you logged in Today" }]},
  where: { title: () => "Last one: where <em>are</em> you?", sub: "We'll lean toward dining halls near you.", opts: [
    { v: "any", i: "🧭", t: "Anywhere works", s: "Best plate on campus" },
    { v: "dorms", i: "🛏️", t: "Near the dorms", s: "D2 · Owens · West End · Deet's" },
    { v: "academic", i: "🏛️", t: "Academic side", s: "Squires · Turner · Perry Place" }]},
};
const flow = a => ["goal", a.goal === "train" ? "timing" : "hunger", "diet", "where"];
let ans = {}, idx = 0;

function optLabel(qk, v) { const o = Q[qk].opts.find(x => x.v === v); return o ? o.t : ""; }
function goalLabel(a) { return a.goal === "train" ? (a.timing === "before" ? "Pre-workout" : "Post-workout recovery") : optLabel("goal", a.goal); }
function answerChips(a) {
  const d = (a.diet || []).filter(x => x !== "none").map(x => optLabel("diet", x));
  return [goalLabel(a), a.goal === "train" ? null : optLabel("hunger", a.hunger), d.length ? d.join(", ") : "No restrictions", optLabel("where", a.where)].filter(Boolean);
}

function ask() {
  const key = flow(ans)[idx], q = Q[key];
  drawSteps(idx);
  if (q.multi && !ans[key]) ans[key] = [];
  const isSel = v => q.multi ? ans[key].includes(v) : ans[key] === v;
  const g = GREET();
  const fit = countOptions(viewData(), ans, viewNow());
  const head = idx === 0
    ? `${favAlerts()}<div class="greet"><span class="emoji">${g[1]}</span>${g[0]}, Hokie<button class="tosaved" id="tosaved">♥ ${SAVED.length ? `${SAVED.length} saved meal${SAVED.length === 1 ? "" : "s"}` : "Saved meals"} ↓</button></div>`
    : `<div class="greet">Question ${idx + 1} of 4</div>`;
  swap(`${head}<h1>${q.title()}</h1><p class="sub">${q.sub}</p>
    <p class="fit"><b>${fit}</b> dish${fit === 1 ? "" : "es"} on ${VIEW.day === "tomorrow" ? "tomorrow's" : "the"} ${SLOT_WORD[viewSlot()]} menu fit so far</p>
    <div class="opts">${q.opts.map((o, i) => o.hdr ? `<div class="opt-h">${o.hdr}</div>` : `
      <button class="opt ${isSel(o.v) ? "sel" : ""}" data-v="${o.v}" style="animation-delay:${60 + i * 35}ms" aria-pressed="${isSel(o.v)}">
        <span class="ico">${o.i}</span><span><b>${o.t}</b>${o.s ? `<small>${o.s}</small>` : ""}</span>
        ${q.multi ? `<span class="chk">${isSel(o.v) ? "✓" : ""}</span>` : ""}
      </button>`).join("")}</div>
    <div class="foot">
      <button class="back" ${idx === 0 ? 'style="visibility:hidden"' : ""}>← Back</button>
      ${q.multi ? `<button class="cta" ${ans[key].length ? "" : "disabled"}>Continue →</button>` : ""}
    </div>
    ${idx === 0 ? savedSection() + installCard() : ""}`, () => {
    if (idx === 0) { bindSaved(); bindFav(); bindInstall(); const ts = $("#tosaved"); if (ts) ts.onclick = () => $(".saved").scrollIntoView({ behavior: "smooth", block: "start" }); }
    stage.querySelectorAll(".opt").forEach(b => b.onclick = () => {
      const v = b.dataset.v;
      if (q.multi) {
        let arr = ans[key];
        if (v === "none") arr = arr.includes("none") ? arr.filter(x => x !== "none") : ["none", ...arr.filter(x => !AVOID.includes(x))];
        else if (AVOID.includes(v)) { arr = arr.filter(x => x !== "none"); arr = arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]; }
        else arr = arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
        ans[key] = arr;
        stage.querySelectorAll(".opt").forEach(x => { const on = arr.includes(x.dataset.v); x.classList.toggle("sel", on); x.setAttribute("aria-pressed", on); x.querySelector(".chk").textContent = on ? "✓" : ""; });
        stage.querySelector(".cta").disabled = !arr.length;
        const n = countOptions(viewData(), ans, viewNow()); $(".fit b").textContent = n;
      } else {
        ans[key] = v;
        if (key === "goal") { delete ans.timing; delete ans.hunger; }
        stage.querySelectorAll(".opt").forEach(x => x.classList.toggle("sel", x === b));
        setTimeout(next, 260);
      }
    });
    stage.querySelector(".back").onclick = () => { idx--; ask(); };
    const c = stage.querySelector(".cta"); if (c) c.onclick = next;
  });
}
function next() {
  idx++;
  if (idx < 4) return ask();
  LAST = { ...ans }; store.set(K.last, LAST);
  results(ans);
}
function newSearch(prefill) { ans = prefill ? { ...prefill } : {}; idx = 0; RESULT_CTX = null; ask(); }

/* ---------- results ---------- */
let RESULT_CTX = null;   // { a, target } of the results currently shown
const SKIP_TEXT = { bread: "No bread, make it a bowl", base: "No base", broth: "No broth", protein: "No protein", cheese: "Skip the cheese", topping: "No toppings", sauce: "No sauce" };
function orderSteps(top) {
  return `<div class="order">
    ${top.steps.map((st, n) => `
      <div class="ostep"><span class="num">${n + 1}</span>
        <div class="ob"><small>${esc(st.label)}${st.k === "topping" && st.items.length ? (st.items.length === 1 ? " · pick this one" : ` · pick these ${st.items.length}`) : ""}</small>
          <div class="chips">${st.items.length
            ? st.items.map(i => `<span class="chip"><b>${foodEmoji(i)} ${esc(i.n)}</b><em>${esc(i.por)} · ${calv(`${i.cal} cal · `)}${i.p}g P</em></span>`).join("")
            : `<span class="chip none"><b>${SKIP_TEXT[st.k]}</b></span>`}</div>
        </div></div>`).join("")}
    ${top.skip && top.skip.length ? `<div class="skipline">Skip: ${top.skip.map(i => `${esc(i.n)}${calv(` (+${i.cal} cal)`)}`).join(", ")}</div>` : ""}
  </div>`;
}
function statusText(st, live) {
  if (st.unknown) return `<span class="status">Hours not listed</span>`;
  if (st.open) return `<span class="status">${live ? "Open" : "Open then"}${st.closes ? ` · until ${fmtTime(st.closes)}` : ""}</span>`;
  return `<span class="status closed">${live ? "Closed" : "Closed then"}${st.opensNext ? ` · opens ${fmtTime(st.opensNext)}` : ""}</span>`;
}
function plateTitle(p) { return p.steps ? p.steps.flatMap(s => s.items.map(i => i.n)).join(", ") : p.plate.map(i => i.n).join(" + "); }

function results(a, opts = {}) {
  const now = viewNow(), data = viewData();
  RESULT_CTX = { a, ...opts };
  drawSteps(-1);
  const run = { ...a };
  if ((a.diet || []).includes("norepeat")) run.avoid = eatenOn(LOG, addDays(REAL().iso, -1));
  const { plates, nothingOpen } = recommend(data, run, now);
  track("recommend");
  if (!plates.length) {
    swap(`${answersBar(a, opts)}<div class="empty"><h1 style="font-size:26px">Nothing fits <em>all</em> of that</h1><p class="sub">Try loosening a filter, a different hunger level, or another meal time.</p><button class="cta restart" id="re">Edit my answers</button></div>`,
      () => { $("#re").onclick = () => newSearch(a); bindAnswersBar(a); });
    return;
  }
  const max = Math.max(plates[0].s, 1), pct = x => Math.max(1, Math.min(99, Math.round(x / max * 100)));
  render(0);
  function render(sel) {
    const top = plates[sel], t = top.t, live = now.live;
    const allergens = [...new Set(top.plate.flatMap(i => (i.al || "").split(",").map(x => x.trim()).filter(Boolean)))];
    const eaten = loggedToday(mealKey(top));
    swap(`
      ${favAlerts()}
      ${answersBar(a, opts)}
      ${nothingOpen && live ? `<div class="banner">Nothing is open right now, so here's the best plate for when things open back up.</div>` : ""}
      ${opts.target ? targetBanner(opts.target) : ""}
      <div class="hero">
        <div class="pills"><span class="pill">★ ${sel === 0 ? "Best match" : "Alternative"}</span>${top.status.open ? `<span class="pill open">${live ? "Open now" : "Open then"}</span>` : ""}</div>
        <div class="match"><b>${pct(top.s)}</b><small>match</small></div>
        <h2>${esc(top.station.name)}</h2>
        <div class="where">📍 ${top.station.whole ? "" : `${esc(top.loc.name)} · `}${top.status.open && top.status.closes ? `Open ${live ? "" : "then, "}until ${fmtTime(top.status.closes)}` : top.status.opensNext ? `Opens at ${fmtTime(top.status.opensNext)}` : esc(top.loc.fullName || top.loc.name)}</div>
        ${top.station.whole ? "" : `<div class="onestop">${top.steps ? "Build-your-own: order these choices, in this order" : `Everything on this plate is ordered at the ${esc(top.station.name)} counter`}</div>`}
        ${top.steps ? orderSteps(top) : `<div class="plate">${top.plate.map(i => `
          <div class="pi"><span class="q">${foodEmoji(i)}</span>
            <div><b>${esc(i.n)}</b><small>${esc(i.st)} · ${esc(i.por)}</small></div>
            <div class="k">${calv(`${i.cal} cal<br>`)}${i.p}g protein</div></div>`).join("")}</div>`}
        <div class="mrow">
          ${[["calories", t.cal, "", 1200, "calv"], ["protein", t.p, "g", 70, ""], ["carbs", t.c, "g", 130, ""], ["fat", t.f, "g", 60, ""]].map(([k, v, u, mx, cls]) =>
            `<div class="m ${cls}"><b>${v}${u}</b><small>${k}</small><div class="bar"><span data-w="${Math.min(100, v / mx * 100)}"></span></div></div>`).join("")}
        </div>
        <ul class="why">${top.why.map(w => `<li>${esc(w)}</li>`).join("")}</ul>
      </div>
      <div class="actions">
        <button class="act primary ${eaten ? "on" : ""}" id="ate">${ICONS.check}<span>${eaten ? "Logged today" : "I ate this"}</span></button>
        <button class="act ${isSaved(top) ? "on" : ""}" id="save" aria-pressed="${isSaved(top)}">${ICONS.heart}<span>${isSaved(top) ? "Saved" : "Save"}</span></button>
        <button class="act" id="share">${ICONS.share}<span>Share</span></button>
      </div>
      <p class="contains">${allergens.length ? `<b>Contains:</b> ${esc(allergens.join(", "))}` : "<b>No major allergens listed</b> by VT Dining for these items"} · ${t.fib}g fiber · ${t.sod}mg sodium</p>
      ${plates.length > 1 ? `<div class="h3">Other good plates</div>
        ${plates.map((p, k) => k === sel ? "" : `
          <button class="alt" data-k="${k}" style="animation-delay:${150 + k * 60}ms"><div>
            <div class="n">${esc(p.station.name)}${p.station.whole ? "" : ` <span class="hall">at ${esc(p.loc.name)}</span>`}</div>
            <div class="items">${p.steps ? "Build: " + p.steps.filter(x => x.items.length).map(x => x.items.map(i => esc(i.n)).join(", ")).join(" · ") : p.plate.map(i => esc(i.n)).join(" + ")}</div>
            <div class="meta">${statusText(p.status, live)} · ${calv(`${p.t.cal} cal · `)}${p.t.p}g protein · ${p.t.c}g carbs</div></div>
            <div class="sc">${pct(p.s)}<small>match</small></div></button>`).join("")}` : ""}
      <button class="cta restart" id="re">↺ New search</button>
      ${savedSection()}${installCard()}
      <p class="note">${data.demo
        ? "⚠️ Sample menu: these items are made up to show how the app works. "
        : `Menu and nutrition from VT Dining for ${esc(data.date)}. `}
        Stations sometimes swap items; check signage, and ask a manager about allergies, since VT kitchens are shared. Full menu: <a href="https://foodpro.students.vt.edu/menus/" target="_blank" rel="noopener">foodpro.students.vt.edu</a>. Not affiliated with Virginia Tech Dining Services.</p>
    `, () => {
      requestAnimationFrame(() => stage.querySelectorAll(".bar span").forEach(s => s.style.width = s.dataset.w + "%"));
      bindAnswersBar(a); bindFav(); bindSaved(); bindInstall();
      $("#re").onclick = () => newSearch();
      $("#save").onclick = () => { const on = toggleSave(top, a); const b = $("#save"); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.querySelector("span").textContent = on ? "Saved" : "Save"; };
      $("#share").onclick = () => shareMeal(top, a, now);
      $("#ate").onclick = () => {
        if (loggedToday(mealKey(top))) return go("today");
        logEntry(plateEntry(top));
        const b = $("#ate"); b.classList.add("on"); b.querySelector("span").textContent = "Logged today";
      };
      stage.querySelectorAll(".alt").forEach(b => b.onclick = () => { render(+b.dataset.k); window.scrollTo({ top: 0, behavior: "smooth" }); });
    });
  }
}
function answersBar(a, opts) {
  return `<div class="answers"><div class="chips-row">${opts.target ? `<span class="achip">What's next</span>` : ""}${answerChips(a).map(c => `<span class="achip">${esc(c)}</span>`).join("")}</div>
    <button class="editbtn" id="editAns">Edit</button></div>`;
}
function bindAnswersBar(a) { const e = $("#editAns"); if (e) e.onclick = () => newSearch(a); }
function targetBanner(tg) {
  const parts = [];
  if (tg.target.p) parts.push(`~${tg.target.p}g protein`);
  if (tg.target.cal) parts.push(calv(`~${tg.target.cal} cal`));
  return `<div class="banner soft">Picked to fit what you have left today${parts.length ? `: ${parts.join(`<span class="calv"> and </span>`)}` : ""}${tg.mealsLeft > 1 ? `, spread over ${tg.mealsLeft} meals` : ""}.</div>`;
}

/* ---------- share ---------- */
async function shareMeal(p, a, now) {
  const when = now.live ? { b: "breakfast", l: "lunch", d: "dinner", n: "late-night" }[mealSlot(now.mins)] : SLOT_WORD[viewSlot()];
  const day = VIEW.day === "tomorrow" ? "Tomorrow's" : now.live && REAL().hour >= 16 ? "Tonight's" : "Today's";
  const GOAL_ADJ = { protein: "high-protein", lean: "light", focus: "study-fuel", bulk: "bulking" };
  const adj = a.goal === "train" ? (a.timing === "before" ? "pre-workout" : "post-workout") : GOAL_ADJ[a.goal] || "";
  const text = `${day} best ${adj} ${when} at ${p.station.whole ? p.loc.name : `${p.station.name} (${p.loc.name})`}: ${plateTitle(p)}. ${p.t.p}g protein 🦃`;
  const url = "https://hokiefuel.github.io";
  track("share");
  try { if (navigator.share) { await navigator.share({ title: "Hokie Fuel", text, url }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast("Copied. Paste it in your group chat"); }
  catch (e) { sheet("Share this meal", `<p class="sub" style="margin-bottom:10px">Copy this:</p><textarea class="field" rows="4" readonly>${esc(`${text} ${url}`)}</textarea>`); }
}

/* ======================================================================
   SAVED MEALS + favorites alerts
   ====================================================================== */
function persistSaved() { return store.set(K.saved, SAVED); }
const mealId = p => `${p.loc.num}|${p.station.name}|${p.plate.map(i => i.id).sort().join(",")}`;
const isSaved = p => SAVED.some(m => m.id === mealId(p));
function snapshot(p, a) {
  const pick = i => ({ id: i.id, n: i.n, por: i.por, st: i.st, role: i.role, k: i.k, cal: i.cal, p: i.p, c: i.c, f: i.f, fib: i.fib, sod: i.sod, al: i.al });
  return { id: mealId(p), savedAt: Date.now(), goal: a ? goalLabel(a) : "", num: p.loc.num, hall: p.loc.name, station: p.station.name, whole: !!p.station.whole,
    items: p.plate.map(pick), steps: p.steps ? p.steps.map(s => ({ k: s.k, label: s.label, ids: s.items.map(i => i.id) })) : null,
    t: { cal: p.t.cal, p: p.t.p, c: p.t.c, f: p.t.f, fib: p.t.fib, sod: p.t.sod } };
}
function toggleSave(p, a) {
  const id = mealId(p), was = SAVED.findIndex(m => m.id === id);
  if (was >= 0) SAVED.splice(was, 1); else { SAVED.unshift(snapshot(p, a)); track("save"); }
  const ok = persistSaved();
  toast(was >= 0 ? "Removed from saved meals" : ok ? "Saved ♥ You'll see it on the home screen" : "Saved for now, but this browser won't keep it");
  return was < 0;
}
function removeSaved(id, after) {
  const k = SAVED.findIndex(m => m.id === id); if (k < 0) return;
  const [gone] = SAVED.splice(k, 1); persistSaved();
  toast("Meal removed", "Undo", () => { SAVED.splice(k, 0, gone); persistSaved(); after && after(); });
}
function savedAvailability(m, data = DATA, mins = REAL().mins) {
  if (!data) return { onMenu: false };
  const loc = data.locations.find(l => l.num === m.num);
  const byId = new Map((loc ? loc.items : []).map(i => [i.id, i]));
  const missing = m.items.filter(i => !byId.has(i.id));
  if (!loc || missing.length) return { onMenu: false, missing };
  const servedToday = m.items.every(i => byId.get(i.id).m);
  const status = openStatus(stationOf(loc, byId.get(m.items[0].id)), mins);
  const laterToday = !status.open && !!status.opensNext;
  return { onMenu: true, servedToday, status, laterToday };
}
function availText(m) {
  const a = savedAvailability(m);
  if (!a.onMenu) return `<span class="avail no">Not on today's menu</span>`;
  if (a.status.unknown || a.status.open) return `<span class="avail">On today's menu · ${a.status.closes ? `open until ${fmtTime(a.status.closes)}` : "open now"}</span>`;
  return `<span class="avail closed">On today's menu · ${a.status.opensNext ? `opens ${fmtTime(a.status.opensNext)}` : "closed now"}</span>`;
}
/* "Your saved meal is on at Owens today" */
function favAlerts() {
  if (!SAVED.length || !DATA || DATA.demo) return "";
  const hits = SAVED.map(m => ({ m, a: savedAvailability(m) })).filter(x => x.a.onMenu && (x.a.status.open || x.a.laterToday)).slice(0, 2);
  if (!hits.length) return "";
  return `<div class="favs">${hits.map(({ m, a }) => `
    <button class="fav" data-id="${esc(m.id)}"><span class="favic">${ICONS.heart}</span>
      <span><b>Your saved ${esc(m.station)} meal is on${m.whole ? "" : ` at ${esc(m.hall)}`} today</b>
      <small>${a.status.open ? `Open now${a.status.closes ? ` until ${fmtTime(a.status.closes)}` : ""}` : `Opens ${fmtTime(a.status.opensNext)}`} · tap to see it</small></span></button>`).join("")}</div>`;
}
function bindFav() { stage.querySelectorAll(".fav").forEach(b => b.onclick = () => showSaved(b.dataset.id)); }
function savedSection() {
  if (!SAVED.length) return `<section class="saved">
    <div class="saved-h"><h3>♥ Your saved meals</h3><span>0 saved</span></div>
    <div class="sempty"><span class="big">♡</span><div><b>No saved meals yet</b><small>When you find a plate you like, tap <b>Save</b> under it and it'll show up here.</small></div></div></section>`;
  return `<section class="saved">
    <div class="saved-h"><h3>♥ Your saved meals</h3><span>${SAVED.length} saved</span></div>
    ${SAVED.map((m, k) => `
      <div class="scard" style="animation-delay:${150 + k * 40}ms">
        <button class="open" data-id="${esc(m.id)}">
          <span class="em">${foodEmoji(m.items.find(i => i.role === "main" || i.k === "protein") || m.items[0])}</span>
          <span style="min-width:0">
            <div class="n">${esc(m.station)}${m.whole ? "" : ` <span>at ${esc(m.hall)}</span>`}</div>
            <div class="items">${m.items.map(i => esc(i.n)).join(" + ")}</div>
            <div class="meta">${availText(m)} · ${calv(`${m.t.cal} cal · `)}${m.t.p}g protein</div>
          </span>
        </button>
        <button class="x" data-id="${esc(m.id)}" aria-label="Remove ${esc(m.station)} from saved meals">×</button>
      </div>`).join("")}
  </section>`;
}
function bindSaved() {
  stage.querySelectorAll(".scard .open").forEach(b => b.onclick = () => showSaved(b.dataset.id));
  stage.querySelectorAll(".scard .x").forEach(b => b.onclick = () => { removeSaved(b.dataset.id, renderEat); renderEat(); });
}
function showSaved(id) {
  const m = SAVED.find(x => x.id === id); if (!m) return renderEat();
  const byId = new Map(m.items.map(i => [i.id, i]));
  const view = m.steps ? { steps: m.steps.map(s => ({ ...s, items: s.ids.map(x => byId.get(x)).filter(Boolean) })), skip: [] } : null;
  const allergens = [...new Set(m.items.flatMap(i => (i.al || "").split(",").map(x => x.trim()).filter(Boolean)))];
  const t = m.t, key = "saved:" + m.id;
  drawSteps(-1);
  swap(`
    <div class="savedtag">♥ Saved meal${m.goal ? ` · ${esc(m.goal)}` : ""}</div>
    <div class="hero">
      <h2>${esc(m.station)}</h2>
      <div class="where">📍 ${m.whole ? "" : `${esc(m.hall)} · `}${availText(m).replace(/class="avail[^"]*"/, 'class=""')}</div>
      ${m.whole ? "" : `<div class="onestop">${view ? "Build-your-own: order these choices, in this order" : `Everything on this plate is ordered at the ${esc(m.station)} counter`}</div>`}
      ${view ? orderSteps(view) : `<div class="plate">${m.items.map(i => `
        <div class="pi"><span class="q">${foodEmoji(i)}</span><div><b>${esc(i.n)}</b><small>${esc(i.st)} · ${esc(i.por)}</small></div>
          <div class="k">${calv(`${i.cal} cal<br>`)}${i.p}g protein</div></div>`).join("")}</div>`}
      <div class="mrow">
        ${[["calories", t.cal, "", 1200, "calv"], ["protein", t.p, "g", 70, ""], ["carbs", t.c, "g", 130, ""], ["fat", t.f, "g", 60, ""]].map(([k, v, u, mx, cls]) =>
          `<div class="m ${cls}"><b>${v}${u}</b><small>${k}</small><div class="bar"><span data-w="${Math.min(100, v / mx * 100)}"></span></div></div>`).join("")}
      </div>
    </div>
    <div class="actions">
      <button class="act primary ${loggedToday(key) ? "on" : ""}" id="ate">${ICONS.check}<span>${loggedToday(key) ? "Logged today" : "I ate this"}</span></button>
      <button class="act on" id="unsave">${ICONS.heart}<span>Saved</span></button>
    </div>
    <p class="contains">${allergens.length ? `<b>Contains:</b> ${esc(allergens.join(", "))}` : "<b>No major allergens listed</b> by VT Dining for these items"} · ${t.fib}g fiber · ${t.sod}mg sodium</p>
    <button class="cta restart" id="home">← Back</button>
    <p class="note">Saved meals are kept on this device. Nutrition is from the day you saved it; check today's menu for changes.</p>
  `, () => {
    requestAnimationFrame(() => stage.querySelectorAll(".bar span").forEach(s => s.style.width = s.dataset.w + "%"));
    $("#home").onclick = renderEat;
    $("#unsave").onclick = () => { removeSaved(id, renderEat); renderEat(); };
    $("#ate").onclick = () => {
      if (loggedToday(key)) return go("today");
      logEntry({ key, n: `${m.station}: ${m.items.map(i => i.n).join(", ")}`, where: m.hall, ...m.t, items: m.items.map(i => ({ id: i.id, n: i.n })), src: "saved" });
      const b = $("#ate"); b.classList.add("on"); b.querySelector("span").textContent = "Logged today";
    };
  });
}

/* ======================================================================
   TRACKER: log, goals, usuals
   ====================================================================== */
const todays = () => (LOG.days[TODAY()] || []);
function persistLog() { LOG = pruneLog(LOG, TODAY(), 14); return store.set(K.log, LOG); }
const mealKey = p => "plate:" + mealId(p);
const loggedToday = key => todays().some(e => e.key === key);
function plateEntry(p) {
  return { key: mealKey(p), n: `${p.station.name}: ${plateTitle(p)}`, where: p.loc.name, cal: p.t.cal, p: p.t.p, c: p.t.c, f: p.t.f,
    items: p.plate.map(i => ({ id: i.id, n: i.n })), src: "menu" };
}
function logEntry(e, quiet) {
  const d = TODAY(), entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), ...e };
  LOG.days[d] = [...(LOG.days[d] || []), entry];
  const ok = persistLog();
  track("ate-" + (e.src || "menu"));
  if (quiet) return entry;
  const t = totals(LOG.days[d]);
  toast(ok ? `Added to Today · ${t.p}g protein so far` : "Added for now, but this browser won't keep it", "Undo", () => { removeEntry(entry.id, true); if (TAB === "today") renderToday(); else renderEat(); });
  if (isIOS() && !isStandalone()) nudgeInstall = true;
  return entry;
}
function removeEntry(id, quiet) {
  const d = TODAY(), list = LOG.days[d] || [], k = list.findIndex(e => e.id === id);
  if (k < 0) return;
  const [gone] = list.splice(k, 1); persistLog();
  if (!quiet) toast("Removed", "Undo", () => { (LOG.days[d] = LOG.days[d] || []).splice(k, 0, gone); persistLog(); renderToday(); });
}
let nudgeInstall = false;

const GOAL_FIELDS = [["p", "Protein", "g"], ["cal", "Calories", ""], ["c", "Carbs", "g"], ["f", "Fat", "g"]];
function goalsSheet(after) {
  const g = GOALS;
  sheet("Daily goals", `
    <p class="sub" style="margin-bottom:14px">Optional. Set what you're aiming for, or leave it blank and just see your totals. You can change this any time.</p>
    <div class="form">
      ${GOAL_FIELDS.map(([k, l, u]) => `<label class="lf"><span>${l}${u ? ` (${u})` : ""}${k === "cal" || k === "p" ? "" : " · optional"}</span>
        <input class="field" type="number" inputmode="numeric" min="0" step="1" id="g-${k}" value="${g[k] || ""}" placeholder="No goal"></label>`).join("")}
    </div>
    <p class="gentle" id="gentle" hidden></p>
    <div class="settings">
      <label class="toggle"><input type="checkbox" id="g-hide" ${g.hideCal ? "checked" : ""}><span><b>Hide calorie numbers</b><small>Track protein and how you feel without counting calories.</small></span></label>
      <div class="lf"><span>Appearance</span>
        <div class="seg" role="radiogroup" aria-label="Appearance">${[["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) =>
          `<button class="${(g.theme || "auto") === v ? "on" : ""}" data-theme="${v}" role="radio" aria-checked="${(g.theme || "auto") === v}">${l}</button>`).join("")}</div></div>
    </div>
    <button class="cta wide" id="g-save">Save</button>
    <button class="linkbtn" id="g-skip">Skip goals, just track totals</button>`, el => {
    const gentle = () => { const v = +$("#g-cal").value; const n = $("#gentle"); n.hidden = !(v && v < 1500);
      n.textContent = "That's lower than most college students need. If you'd like help picking a goal, VT Dining's registered dietitians meet with students for free (yes@vt.edu)."; };
    $("#g-cal").oninput = gentle; gentle();
    let theme = g.theme || "auto";
    el.querySelectorAll(".seg button").forEach(b => b.onclick = () => { theme = b.dataset.theme; el.querySelectorAll(".seg button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); }); GOALS.theme = theme; applyPrefs(); });
    $("#g-save").onclick = () => {
      const n = {};
      for (const [k] of GOAL_FIELDS) { const v = Math.round(+$(`#g-${k}`).value); if (v > 0) n[k] = v; }
      GOALS = { ...n, hideCal: $("#g-hide").checked, theme, asked: true };
      store.set(K.goals, GOALS); applyPrefs(); closeSheet(); track("goals-set"); after ? after() : renderToday();
    };
    $("#g-skip").onclick = () => { GOALS = { hideCal: $("#g-hide").checked, theme, asked: true }; store.set(K.goals, GOALS); applyPrefs(); closeSheet(); after ? after() : renderToday(); };
  });
}
function searchSheet() {
  sheet("Log from today's menu", `
    <label class="searchbox">${ICONS.search}<input class="field bare" id="q" type="search" placeholder="Search all dining halls, e.g. chicken, bagel" autocomplete="off" data-autofocus></label>
    <div id="res" class="reslist"><p class="hint">Type a food to search today's menus at every dining hall.</p></div>`, () => {
    const res = $("#res");
    let found = [];
    $("#q").oninput = e => {
      const q = e.target.value.trim();
      found = q.length < 2 ? [] : searchMenu(DATA, q);
      res.innerHTML = q.length < 2 ? `<p class="hint">Type a food to search today's menus at every dining hall.</p>`
        : !found.length ? `<p class="hint">Nothing on today's menus matches "${esc(q)}". Try another word, or use Quick add.</p>`
        : found.map((i, k) => `<div class="resrow"><span class="em">${foodEmoji(i)}</span>
            <span class="rt"><b>${esc(i.n)}</b><small>${esc(i.station.whole ? i.loc.name : `${i.station.name} · ${i.loc.name}`)} · ${esc(i.por)}</small>
            <small class="mac">${calv(`${i.cal} cal · `)}${i.p}g protein · ${i.c}g carbs · ${i.f}g fat</small></span>
            <button class="addbtn" data-k="${k}" aria-label="Add ${esc(i.n)}">${ICONS.plus}</button></div>`).join("");
      res.querySelectorAll(".addbtn").forEach(b => b.onclick = () => {
        const i = found[+b.dataset.k];
        logEntry({ n: i.n, where: i.station.whole ? i.loc.name : `${i.station.name} · ${i.loc.name}`, por: i.por, cal: i.cal, p: i.p, c: i.c, f: i.f, items: [{ id: i.id, n: i.n }], src: "search" }, true);
        b.classList.add("done"); b.innerHTML = ICONS.check; b.disabled = true;
        const t = totals(todays()); toast(`Added ${i.n} · ${t.p}g protein today`);
        if (TAB === "today") renderToday(true);
      });
    };
  });
}
function quickAddSheet(prefill) {
  sheet("Quick add", `
    <p class="sub" style="margin-bottom:14px">For food from outside the dining halls, like a protein shake or Chipotle.</p>
    <div class="form">
      <label class="lf full"><span>What was it?</span><input class="field" id="qa-n" type="text" placeholder="e.g. My usual protein shake" value="${esc(prefill?.n || "")}" data-autofocus></label>
      <label class="lf"><span>Protein (g)</span><input class="field" id="qa-p" type="number" inputmode="decimal" min="0" placeholder="0"></label>
      <label class="lf calv"><span>Calories</span><input class="field" id="qa-cal" type="number" inputmode="decimal" min="0" placeholder="0"></label>
      <label class="lf"><span>Carbs (g)</span><input class="field" id="qa-c" type="number" inputmode="decimal" min="0" placeholder="0"></label>
      <label class="lf"><span>Fat (g)</span><input class="field" id="qa-f" type="number" inputmode="decimal" min="0" placeholder="0"></label>
    </div>
    <label class="toggle"><input type="checkbox" id="qa-save"><span><b>Save as one of my usuals</b><small>Log it again later with one tap.</small></span></label>
    <button class="cta wide" id="qa-add" disabled>Add to Today</button>
    ${USUALS.length ? `<div class="h3" style="margin-top:18px">Your usuals</div><div class="usual-list">${USUALS.map((u, k) => `
      <div class="urow"><span><b>${esc(u.n)}</b><small>${calv(`${u.cal} cal · `)}${u.p}g protein</small></span><button class="x" data-k="${k}" aria-label="Delete ${esc(u.n)} from usuals">×</button></div>`).join("")}</div>` : ""}`, el => {
    const ids = ["qa-n", "qa-p", "qa-cal", "qa-c", "qa-f"];
    const ok = () => { $("#qa-add").disabled = !($("#qa-n").value.trim() && ["qa-p", "qa-cal", "qa-c", "qa-f"].some(i => +$("#" + i).value > 0)); };
    ids.forEach(i => $("#" + i).oninput = ok);
    $("#qa-add").onclick = () => {
      const e = { n: $("#qa-n").value.trim(), cal: +$("#qa-cal").value || 0, p: +$("#qa-p").value || 0, c: +$("#qa-c").value || 0, f: +$("#qa-f").value || 0 };
      if ($("#qa-save").checked) { USUALS = [e, ...USUALS.filter(u => u.n !== e.n)].slice(0, 12); store.set(K.usuals, USUALS); }
      logEntry({ ...e, where: "Quick add", src: "quick" }, true);
      closeSheet(); toast(`Added ${e.n}`); renderToday();
    };
    el.querySelectorAll(".urow .x").forEach(b => b.onclick = () => { USUALS.splice(+b.dataset.k, 1); store.set(K.usuals, USUALS); quickAddSheet(); renderToday(true); });
  });
}

/* ======================================================================
   TODAY screen
   ====================================================================== */
function bar(k, label, val, goal, unit) {
  const pct = goal ? Math.min(100, Math.round(val / goal * 100)) : 0, done = goal && val >= goal;
  return `<div class="macro ${k === "cal" ? "calv" : ""}">
    <div class="mh"><span>${label}</span><b>${val}${unit}${goal ? `<small> / ${goal}${unit}</small>` : ""}</b></div>
    ${goal ? `<div class="track"><span style="width:${pct}%"></span></div><small class="ml">${done ? "Goal reached ✓" : `${goal - val}${unit} to go`}</small>` : ""}
  </div>`;
}
function renderToday(quiet) {
  drawSteps(-1);
  const list = todays(), t = totals(list), g = GOALS, hasGoals = !!(g.cal || g.p || g.c || g.f);
  const wk = weekSummary(LOG, TODAY()), dmax = Math.max(1, ...wk.days.map(d => d.p), g.p || 0);
  const dayName = iso => new Date(iso + "T12:00:00Z").toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" }).slice(0, 2);
  const html = `
    <div class="th"><div><div class="greet" style="margin-bottom:4px">Today</div>
      <h1 style="font-size:32px;margin:0">${new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</h1></div>
      <button class="iconbtn lg" id="gear" aria-label="Goals and settings">${ICONS.gear}</button></div>

    ${!g.asked ? `<div class="setup"><b>Want daily goals?</b><small>Set protein (and calories, if you like) and Hokie Fuel will pick meals that fit what you have left. Totally optional.</small>
      <div class="row"><button class="cta" id="setGoals">Set goals</button><button class="linkbtn" id="noGoals">Just track totals</button></div></div>` : ""}

    <div class="macros">
      ${bar("p", "Protein", t.p, g.p, "g")}
      ${bar("cal", "Calories", t.cal, g.cal, "")}
      ${bar("c", "Carbs", t.c, g.c, "g")}
      ${bar("f", "Fat", t.f, g.f, "g")}
    </div>

    <button class="cta wide next" id="whatNext">${ICONS.eat}<span>What should I eat next?</span></button>
    ${hasGoals && list.length ? `<p class="hint center">Uses what you have left: ${g.p ? `${Math.max(0, g.p - t.p)}g protein` : ""}${g.p && g.cal ? `<span class="calv"> and </span>` : ""}${g.cal ? calv(`${Math.max(0, g.cal - t.cal)} cal`) : ""}.</p>` : ""}

    <div class="addrow">
      <button class="act" id="search">${ICONS.search}<span>Search menu</span></button>
      <button class="act" id="quick">${ICONS.plus}<span>Quick add</span></button>
    </div>
    ${USUALS.length ? `<div class="usuals">${USUALS.map((u, k) => `<button class="uchip" data-k="${k}">${ICONS.plus}<span>${esc(u.n)}</span></button>`).join("")}</div>` : ""}

    <div class="h3">What you ate today</div>
    ${list.length ? `<div class="log">${list.slice().reverse().map(e => `
      <div class="lrow"><span class="em">${e.src === "quick" ? "🥤" : foodEmoji({ n: e.n })}</span>
        <span class="lt"><b>${esc(e.n)}</b><small>${new Date(e.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${esc(e.where || "")}</small>
          <small class="mac">${calv(`${e.cal} cal · `)}${e.p}g protein · ${e.c}g carbs · ${e.f}g fat</small></span>
        <button class="x" data-id="${e.id}" aria-label="Remove ${esc(e.n)}">×</button></div>`).join("")}</div>`
      : `<div class="sempty"><span class="big">🍽️</span><div><b>Nothing logged yet</b><small>Tap <b>I ate this</b> on any result, search today's menu, or quick-add a snack.</small></div></div>`}

    <div class="h3">Last 7 days</div>
    <div class="week">
      <div class="wbars" role="img" aria-label="Protein per day for the last 7 days">${wk.days.map(d => `
        <div class="wb"><div class="wcol"><span style="height:${Math.round(d.p / dmax * 100)}%"></span></div><small>${dayName(d.iso)}</small><em>${d.n ? d.p + "g" : "–"}</em></div>`).join("")}</div>
      ${wk.logged >= 2 ? `<div class="wsum"><b>You averaged ${wk.avg.p}g protein a day this week 💪</b><small>Over ${wk.logged} days you logged${calv(` · about ${wk.avg.cal} cal a day`)}</small>
        <button class="linkbtn" id="shareWeek">${ICONS.share} Share</button></div>`
        : `<p class="hint">Log a couple of days and your weekly summary shows up here.</p>`}
    </div>
    ${nudgeInstall || (list.length && isIOS() && !isStandalone()) ? `<div class="banner soft">On iPhone, Safari can clear saved data for sites you don't open often. <b>Add Hokie Fuel to your Home Screen</b> to keep your log safe. <button class="linkbtn" id="howInstall">Show me how</button></div>` : ""}
    <p class="note">Your log stays on this device. Nothing is sent anywhere. Numbers come from VT Dining's menu, or what you type in for quick adds.</p>`;
  const bind = () => {
    $("#gear").onclick = () => goalsSheet();
    const sg = $("#setGoals"); if (sg) sg.onclick = () => goalsSheet();
    const ng = $("#noGoals"); if (ng) ng.onclick = () => { GOALS = { ...GOALS, asked: true }; store.set(K.goals, GOALS); renderToday(); };
    $("#whatNext").onclick = whatNext;
    $("#search").onclick = searchSheet;
    $("#quick").onclick = () => quickAddSheet();
    stage.querySelectorAll(".uchip").forEach(b => b.onclick = () => { const u = USUALS[+b.dataset.k]; logEntry({ ...u, where: "My usual", src: "quick" }); renderToday(true); });
    stage.querySelectorAll(".lrow .x").forEach(b => b.onclick = () => { removeEntry(b.dataset.id); renderToday(true); });
    const sw = $("#shareWeek"); if (sw) sw.onclick = async () => {
      const text = `This week on Hokie Fuel I averaged ${wk.avg.p}g of protein a day 💪 Plan your VT dining hall meals:`;
      track("share-week");
      try { if (navigator.share) return await navigator.share({ title: "Hokie Fuel", text, url: "https://hokiefuel.github.io" }); } catch (e) { if (e.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(`${text} https://hokiefuel.github.io`); toast("Copied. Paste it anywhere"); } catch (e) {}
    };
    const hi = $("#howInstall"); if (hi) hi.onclick = iosSheet;
  };
  if (quiet) { stage.innerHTML = `<div class="view still">${html}</div>`; bind(); } else swap(html, bind);
}
function whatNext() {
  const t = totals(todays()), r = REAL();
  const nm = nextMealTarget(GOALS, t, r.mins);
  VIEW = { day: "today", slot: null }; drawWhen();
  const base = LAST ? { ...LAST } : { goal: "protein", hunger: "meal", diet: ["none"], where: "any" };
  go("eat", true);
  if (!nm) { toast("Set a protein goal in Today to get picks that fit what you have left"); return results(base); }
  track("what-next");
  results({ ...base, target: nm.target }, { target: nm });
}

/* ======================================================================
   OPEN NOW screen
   ====================================================================== */
let OPEN_FILTER = "all";
function renderOpen(quiet) {
  drawSteps(-1);
  const r = REAL(), halls = campusStatus(DATA, r.mins);
  const shown = halls.map(h => ({ ...h, units: h.units.filter(u => OPEN_FILTER === "all" || (OPEN_FILTER === "open" ? u.open : u.late)) })).filter(h => h.units.length);
  const unitLine = u => u.unknown ? `<span class="status">Hours not listed</span>`
    : u.open ? (u.soon ? `<span class="status soon">Closes in ${u.closesIn} min</span>` : `<span class="status">Open · until ${fmtTime(u.closes)}</span>`)
    : u.opensNext ? `<span class="status closed">Opens ${fmtTime(u.opensNext)}</span>` : `<span class="status closed">Closed for today</span>`;
  const html = `
    <div class="greet" style="margin-bottom:4px">${ICONS.clock} ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>
    <h1 style="font-size:32px">What's <em>open</em></h1>
    <div class="seg filt" role="radiogroup" aria-label="Filter">${[["all", "All"], ["open", "Open now"], ["late", "Open late"]].map(([v, l]) =>
      `<button class="${OPEN_FILTER === v ? "on" : ""}" data-f="${v}" role="radio" aria-checked="${OPEN_FILTER === v}">${l}</button>`).join("")}</div>
    ${shown.length ? shown.map(h => `
      <div class="hallcard ${h.open ? "" : "dim"}">
        <div class="hh"><b>${esc(h.loc.name)}</b>${h.open ? `<span class="tag open">Open</span>` : `<span class="tag">Closed</span>`}</div>
        ${h.units.map(u => `<div class="unit"><span class="un">${esc(u.name)}${u.late ? ` <span class="late">${ICONS.moon} late</span>` : ""}</span>${unitLine(u)}</div>`).join("")}
      </div>`).join("") : `<div class="sempty"><span class="big">🌙</span><div><b>Nothing ${OPEN_FILTER === "late" ? "open late" : "open right now"}</b><small>Check back soon, or switch to All.</small></div></div>`}
    <p class="note">Hours from VT Dining for ${esc(DATA.date)}. Holiday and exam-week hours can change; check signage.</p>`;
  const bind = () => stage.querySelectorAll(".filt button").forEach(b => b.onclick = () => { OPEN_FILTER = b.dataset.f; renderOpen(true); });
  if (quiet) { stage.innerHTML = `<div class="view still">${html}</div>`; bind(); } else swap(html, bind);
}

/* ======================================================================
   NEAR CAMPUS (shows only when data/local.json has listings)
   ====================================================================== */
function renderNear() {
  drawSteps(-1);
  swap(`<div class="greet" style="margin-bottom:4px">${ICONS.near} Off campus</div>
    <h1 style="font-size:32px">Near <em>campus</em></h1>
    <p class="sub">Macro-friendly meals from Blacksburg restaurants. These are not VT dining halls; nutrition comes from each restaurant.</p>
    ${LOCAL.map(l => `<a class="local" href="${esc(l.url || "#")}" target="_blank" rel="noopener" data-id="${esc(l.id)}">
      ${l.featured ? `<span class="tag feat">Featured</span>` : ""}
      <b>${esc(l.item)}</b><small>${esc(l.name)}${l.price ? ` · ${esc(l.price)}` : ""}</small>
      <small class="mac">${calv(`${l.cal} cal · `)}${l.p}g protein · ${l.c}g carbs · ${l.f}g fat</small>
      ${l.note ? `<small>${esc(l.note)}</small>` : ""}</a>`).join("")}
    <p class="note">"Featured" listings are paid placements. Everything else is listed for free.</p>`, () => {
    stage.querySelectorAll(".local").forEach(a => a.onclick = () => track("local-click/" + a.dataset.id));
  });
}

/* ======================================================================
   INSTALL (PWA)
   ====================================================================== */
let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; refreshInstall(); });
window.addEventListener("appinstalled", () => { installEvt = null; track("installed-android"); toast("Hokie Fuel is on your home screen 🎉"); refreshInstall(); });
const canInstallHere = () => "serviceWorker" in navigator && window.isSecureContext && window.self === window.top && !isStandalone();
function installCard() {
  if (!canInstallHere() || store.get(K.install, 0) || !(installEvt || isIOS())) return "";
  return `<div class="install" id="installCard">
    <img src="icons/icon-192.png" alt="">
    <div><b>Get the Hokie Fuel app</b><small>Add it to your home screen. Free, no app store.</small></div>
    <button class="go" id="installGo">Install</button>
    <button class="no" id="installNo" aria-label="Hide install suggestion">×</button></div>`;
}
function bindInstall() {
  const g = $("#installGo"), n = $("#installNo");
  if (g) g.onclick = async () => {
    if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; if (r.outcome !== "accepted") refreshInstall(); }
    else if (isIOS()) iosSheet();
  };
  if (n) n.onclick = () => { store.set(K.install, 1); $("#installCard").remove(); };
}
function refreshInstall() {
  const old = $("#installCard"), saved = $(".saved");
  if (old) old.remove();
  if (saved) { saved.insertAdjacentHTML("afterend", installCard()); bindInstall(); }
}
function iosSheet() {
  sheet("Add Hokie Fuel to your iPhone", `
    <ol class="steps-ol">
      <li><span>Tap the Share button <span class="ic">⬆︎</span> at the bottom of Safari</span></li>
      <li><span>Scroll down and tap <b>Add to Home Screen</b> <span class="ic">＋</span></span></li>
      <li><span>Tap <b>Add</b>. Hokie Fuel is now on your home screen</span></li>
    </ol>
    <p class="hint">Using Chrome on iPhone? Tap the Share icon in the address bar, then Add to Home Screen.</p>
    <button class="cta wide" id="gotit">Got it</button>`, () => { $("#gotit").onclick = closeSheet; });
}

/* ======================================================================
   NAVIGATION
   ====================================================================== */
let TAB = "eat";
function drawTabs() {
  const tabs = [["eat", "Eat", ICONS.eat], ["today", "Today", ICONS.today], ["open", "Open now", ICONS.open]];
  if (LOCAL.length) tabs.push(["near", "Near campus", ICONS.near]);
  $("#tabs").innerHTML = tabs.map(([k, l, i]) => `<a href="#${k === "eat" ? "" : k}" class="${TAB === k ? "on" : ""}" ${TAB === k ? 'aria-current="page"' : ""} data-tab="${k}">${i}<span>${l}</span></a>`).join("");
  $("#when").hidden = TAB !== "eat";
}
function go(tab, noRender) {
  TAB = tab;
  const h = tab === "eat" ? "" : "#" + tab;
  if (location.hash !== h) history.replaceState(null, "", h || location.pathname);
  drawTabs(); window.scrollTo({ top: 0 });
  if (noRender) return;
  if (tab === "today") renderToday(); else if (tab === "open") renderOpen(); else if (tab === "near" && LOCAL.length) renderNear(); else renderEat();
}
function renderEat() {
  closeSheet();
  if (LAST) return results(LAST);
  newSearch();
}
window.addEventListener("hashchange", () => { const t = location.hash.slice(1) || "eat"; if (t !== TAB) go(["eat", "today", "open", "near"].includes(t) ? t : "eat"); });

function whenSheet() {
  const hasTom = !!TOMORROW;
  sheet("Which meal?", `
    <div class="lf"><span>Day</span><div class="seg" role="radiogroup" aria-label="Day">
      <button class="${VIEW.day === "today" ? "on" : ""}" data-day="today" role="radio" aria-checked="${VIEW.day === "today"}">Today</button>
      <button class="${VIEW.day === "tomorrow" ? "on" : ""}" data-day="tomorrow" role="radio" aria-checked="${VIEW.day === "tomorrow"}" ${hasTom ? "" : "disabled"}>Tomorrow</button></div>
      ${hasTom ? "" : `<small class="hint">Tomorrow's menu isn't posted yet.</small>`}</div>
    <div class="lf"><span>Meal</span><div class="slots">
      ${VIEW.day === "today" ? `<button class="slot ${!VIEW.slot ? "on" : ""}" data-slot="">Right now</button>` : ""}
      ${["b", "l", "d", "n"].map(s => `<button class="slot ${VIEW.slot === s ? "on" : ""}" data-slot="${s}">${SLOT_NAME[s]}</button>`).join("")}</div></div>`, el => {
    el.querySelectorAll("[data-day]").forEach(b => b.onclick = () => { VIEW.day = b.dataset.day; if (VIEW.day === "tomorrow" && !VIEW.slot) VIEW.slot = mealSlot(REAL().mins); whenSheet(); });
    el.querySelectorAll("[data-slot]").forEach(b => b.onclick = () => {
      VIEW.slot = b.dataset.slot || null; drawWhen(); closeSheet(); track("switch-meal");
      if (RESULT_CTX) results(RESULT_CTX.a, RESULT_CTX.target ? { target: RESULT_CTX.target } : {}); else ask();
    });
  });
}

/* ======================================================================
   DEMO data (only if the menu file can't load)
   ====================================================================== */
const DEMO = (() => {
  const H = (o, c) => [{ unit: "", label: "Sample hours", open: o, close: c, title: "" }];
  const ALL = ["glutenfree", "dairyfree", "nutfree"], VG = ["vegan", "vegetarian", ...ALL];
  const it = (s, n, st, m, cal, p, c, f, fib, sod, v, al, role, por = "1 serving") => ({ id: n, n, d: "", st, s, m, por, cal, p, c, f, fib, sug: 5, sod, v, al, role });
  return { date: null, demo: true, locations: [
    { num: "14", name: "Turner Place", area: "academic", mix: false, hours: H("07:00", "21:00"),
      stations: [{ name: "Firegrill", hours: H("07:00", "19:30") }, { name: "Atomic Pizza", hours: H("10:00", "15:30") }], items: [
      it(0, "Grilled Chicken Breast", "Firegrill Grilled Meat", "ld", 230, 44, 0, 6, 0, 480, ALL, "", "main", "5 oz"),
      it(0, "Roasted Red Potatoes", "Firegrill Sides", "ld", 120, 2, 20, 4, 2, 200, VG, "", "side", "4 oz"),
      it(0, "Green Beans", "Firegrill Sides", "ld", 45, 1, 6, 2, 3, 150, VG, "", "side", "3 oz"),
      it(0, "Scrambled Eggs & Turkey Sausage", "Firegrill Breakfast", "b", 320, 26, 2, 22, 0, 700, ALL, "Eggs", "main"),
      it(1, "Grilled Chicken Penne", "Atomic Pizza: Pastas", "ld", 640, 40, 86, 12, 6, 860, ["dairyfree", "nutfree"], "Wheat, Gluten", "main", "12 oz")]},
    { num: "15", name: "D2 at Dietrick", area: "dorms", mix: true, hours: H("07:00", "20:30"), stations: [], items: [
      it(0, "Lemon Herb Rotisserie Chicken", "Gauchos Grills", "ld", 286, 34, 2, 15, 0, 610, ALL, "", "main", "1/4 chicken"),
      it(0, "Roasted Sweet Potatoes", "Viridian Sides", "ld", 140, 2, 30, 2, 4, 120, VG, "", "side", "4 oz"),
      it(0, "Oatmeal", "Oatmeal", "b", 150, 5, 27, 3, 4, 5, VG, "", "side", "1 cup"),
      it(0, "Milk, Skim", "Beverages", "bld", 90, 8, 12, 0, 0, 130, ["vegetarian", "glutenfree", "nutfree"], "Milk", "drink+", "8 oz")]},
  ]};
})();

/* ======================================================================
   BOOT
   ====================================================================== */
if ("serviceWorker" in navigator && window.isSecureContext && window.self === window.top) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
async function loadJSON(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(r.status); return r.json(); }
const clean = d => { d.locations = d.locations.filter(l => l.items && l.items.length); return d; };
async function boot() {
  const fresh = $("#fresh"), r = REAL();
  try {
    DATA = clean(await loadJSON("data/today.json"));
    const updated = new Date(DATA.generatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    fresh.innerHTML = DATA.date !== r.iso
      ? `<i class="stale"></i>Showing menu from ${esc(DATA.date)}, today's isn't posted yet`
      : `<i></i>Today's live menu · ${DATA.locations.length} dining halls · updated ${updated}`;
  } catch (e) {
    DATA = DEMO; fresh.className = "fresh demo"; fresh.innerHTML = `<i></i>Sample menu (made-up items) · real VT menus load once deployed`;
  }
  // tomorrow's menu and near-campus listings are optional extras
  loadJSON("data/tomorrow.json").then(d => { d = clean(d); if (d.date && d.date > DATA.date) TOMORROW = d; }).catch(() => {});
  loadJSON("data/local.json").then(d => { LOCAL = (d.listings || []).filter(l => l.item && l.name); if (LOCAL.length) drawTabs(); }).catch(() => {});

  LOG = pruneLog(LOG, r.iso, 14);
  if (isStandalone()) { track("app-open"); if (!store.get(K.counted, 0)) { store.set(K.counted, 1); track("home-screen-install"); } }
  $("#when").onclick = whenSheet;
  drawWhen();
  const t = location.hash.slice(1);
  stage.innerHTML = "";
  go(["today", "open", "near"].includes(t) ? t : "eat");
}
boot();
