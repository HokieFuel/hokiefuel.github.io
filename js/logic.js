/* Hokie Fuel – recommendation + tracker logic (no DOM). Loaded by index.html and the tests. */
/*LOGIC-START*/
/* =====================================================================
   Hokie Fuel — recommendation logic (pure functions, no DOM)
   ===================================================================== */
const DATA_URL = "data/today.json";

/* Eastern-time clock (VT is in Blacksburg, so always use ET) */
function etNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  const h = +p.hour % 24, m = +p.minute;
  return { iso: `${p.year}-${p.month}-${p.day}`, mins: h * 60 + m, hour: h };
}
const toMins = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
function fmtTime(t) { let [h, m] = t.split(":").map(Number); const ap = h >= 12 && h < 24 ? "PM" : "AM"; h = h % 12 || 12; return m ? `${h}:${String(m).padStart(2, "0")} ${ap}` : `${h} ${ap}`; }

function periodAt(mins) { return mins < 240 ? "d" : mins < 630 ? "b" : mins < 960 ? "l" : "d"; } // midnight–4am = late night (dinner menu)
function mealSlot(mins) { return mins >= 1260 || mins < 240 ? "n" : periodAt(mins); }                   // b, l, d or n (late night after 9pm)

/** Is a location open at `mins`? Handles windows that run past midnight (e.g. 6pm–2am). */
function openStatus(loc, mins) {
  if (!loc.hours || !loc.hours.length) return { open: true, unknown: true };
  let open = false, closes = null, closesMin = -1, opensNext = null;
  for (const h of loc.hours) {
    if (!h.open || !h.close) continue;
    const o = toMins(h.open); let c = toMins(h.close);
    if (c <= o) c += 1440;                                   // window runs past midnight (e.g. 6pm–2am)
    const today = mins >= o && mins < c;                     // inside today's window
    const spill = mins + 1440 >= o && mins + 1440 < c;       // still inside last night's window
    if (today || spill) {
      open = true;
      const end = today ? c : c - 1440;
      if (end > closesMin) { closesMin = end; closes = h.close; }
    } else if (o > mins && (opensNext === null || o < toMins(opensNext))) opensNext = h.open;
  }
  return { open, closes, opensNext };
}

/* ----------------------- scoring ----------------------- */
const HUNGER = { snack: [200, 450], meal: [450, 850], starving: [850, 1400] };
function goalKey(a) { return a.goal === "train" ? (a.timing === "before" ? "pre" : "rec") : a.goal; }
function calRange(a) {
  if (a.target && a.target.cal) return [Math.round(a.target.cal * .8), Math.round(a.target.cal * 1.1)];
  const g = goalKey(a);
  if (g === "pre") return [250, 600];
  if (g === "rec") return [450, 950];
  return HUNGER[a.hunger] || HUNGER.meal;
}

function sumPlate(items) {
  const t = { cal: 0, p: 0, c: 0, f: 0, fib: 0, sod: 0, sug: 0 };
  for (const i of items) for (const k in t) t[k] += i[k] || 0;
  return t;
}

/** Score a plate's totals for the user's goal. Returns {s, why[]} */
function scorePlate(t, a) {
  const g = goalKey(a), why = [];
  const cal = Math.max(t.cal, 1), pd = t.p / cal * 100, cP = t.c * 4 / cal, fP = t.f * 9 / cal;
  let s = 50;
  if (g === "rec") {
    s += Math.min(t.p, 50) * .6 + Math.min(t.c, 100) * .25;
    const r = t.c / Math.max(t.p, 1);
    if (r >= 1.2 && r <= 3.5) { s += 10; why.push(`${r.toFixed(1)}:1 carbs to protein, right for refueling`); }
    if (t.p >= 30) why.push(`${t.p}g protein to start muscle repair`);
    if (fP > .4) s -= 12;
  } else if (g === "pre") {
    s += cP * 60 - fP * 70 - t.fib * 1.2 + Math.min(t.p, 25) * .4;
    if (cP >= .5) why.push(`${Math.round(cP * 100)}% of calories from carbs for fast energy`);
    if (fP < .3) why.push("Low in fat, so it won't sit heavy mid-workout");
    if (t.fib <= 8) why.push("Moderate fiber, easy on your stomach");
  } else if (g === "protein") {
    s += pd * 5 + Math.min(t.p, 70) * .4 + (t.c >= 30 ? 6 : 0);
    why.push(`${t.p}g protein (${pd.toFixed(1)}g per 100 calories)`);
    if (t.c >= 40) why.push("Enough carbs to put that protein to work");
  } else if (g === "lean") {
    s += pd * 4 + t.fib * 1.5 - t.cal / 25;
    if (t.cal <= 550) why.push(`Only ${t.cal} calories for the whole plate`);
    if (pd >= 7) why.push("High protein for its size keeps you full");
    if (t.fib >= 8) why.push(`${t.fib}g fiber for staying power`);
  } else if (g === "bulk") {
    s += Math.min(t.cal, 1600) / 18 + Math.min(t.p, 90) * .5;
    why.push(`${t.cal} calories and ${t.p}g protein toward your surplus`);
  } else if (g === "focus") {
    s += t.fib * 2 + Math.min(t.p, 40) * .4 - Math.max(0, fP - .35) * 60 - Math.max(0, t.cal - 750) / 15 - Math.max(0, t.sug - 30) / 3;
    if (t.fib >= 7) why.push(`${t.fib}g fiber releases energy slowly`);
    if (t.p >= 20) why.push("Protein + complex carbs help you avoid a crash");
  }
  if (a.target && a.target.p) {                                   // "what should I eat next?" mode
    s += 70 - Math.min(70, Math.abs(t.p - a.target.p) * 2);       // fitting what's left beats maxing out one goal
    if (Math.abs(t.p - a.target.p) <= 10) why.unshift(`${t.p}g protein: about what you still need`);
  }
  if (a.diet && a.diet.includes("highfiber")) { s += t.fib * 1.5; if (t.fib >= 8) why.push(`${t.fib}g fiber`); }
  if (a.diet && a.diet.includes("lowsodium") && t.sod > 1200) s -= 20;
  const [lo, hi] = calRange(a);
  if (t.cal >= lo && t.cal <= hi) s += 12;
  else s -= Math.min(30, (t.cal < lo ? lo - t.cal : t.cal - hi) / 15);
  if (g !== "bulk" && t.sod > 1500) s -= Math.min(10, (t.sod - 1500) / 200);
  return { s, why };
}

/* Quick per-item ranking used to shortlist sides before trying combinations */
function sideValue(i, g) {
  switch (g) {
    case "rec": return i.c * .5 + i.p;
    case "pre": return i.c - i.f * 2 - i.fib;
    case "protein": return i.p * 2 - i.f * .3;
    case "lean": return i.fib * 3 + i.p - i.cal / 30;
    case "bulk": return i.cal / 10 + i.p;
    default: return i.fib * 3 + i.p * .5 - i.sug * .5;
  }
}

/** Two items are "the same thing" if they share their first two words (e.g. two chia puddings). */
function similar(a, b) {
  const k = x => x.n.toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).join(" ");
  return k(a) === k(b);
}

const PREFS = ["highfiber", "lowsodium", "norepeat"];
const FISH = /\b(fish|salmon|tuna|cod|tilapia|pollock|catfish|trout|mahi|swordfish|shrimp|prawns?|crab|lobster|scallops?|clams?|mussels?|oysters?|calamari|squid|sushi|anchov|sardines?|eel|seafood|poke)\b/i;
function isFish(item) { return /\b(fish|shellfish|crustacean|mollus)/i.test(item.al || "") || FISH.test(item.n || ""); }
function dietOK(item, diet) {
  if (!diet || !diet.length) return true;
  return diet.every(d => d === "none" || PREFS.includes(d) ? true : d === "fishfree" ? !isFish(item) : item.v.includes(d));
}

/** Which counter an item comes from. All-you-care-to-eat halls (mix) count as one counter. */
function stationOf(loc, item) {
  if (loc.mix || !loc.stations || !loc.stations.length) return { key: loc.num, name: loc.name, hours: loc.hours, whole: true };
  const st = loc.stations[item.s] || { name: loc.name, hours: [] };
  return { key: `${loc.num}:${item.s}`, name: st.name, hours: st.hours && st.hours.length ? st.hours : loc.hours, whole: false };
}

/** All items a student could get right now, filtered by period & diet. */
function eligible(data, a, now) {
  const period = periodAt(now.mins), out = [];
  for (const loc of data.locations) {
    for (const it of loc.items) {
      if (!it.m.includes(period)) continue;
      if (!dietOK(it, a.diet)) continue;
      if (a.avoid && (a.avoid.has(it.id) || a.avoid.has(it.n))) continue;            // "no repeats from yesterday"
      if (a.diet && a.diet.includes("lowsodium") && it.sod > 900) continue;
      out.push({ ...it, loc, station: stationOf(loc, it) });
    }
  }
  return out;
}

/** Count of main options matching answers so far (for the live counter). */
function countOptions(data, a, now) {
  const [lo, hi] = calRange(a);
  return eligible(data, a, now).filter(i => i.role === "main" && openStatus(i.station, now.mins).open &&
    (!a.goal || (i.cal <= hi + 150)) && (!a.hunger || i.cal >= lo * .45)).length;
}

/* ---------- build-your-own counters (Tazon, Rambutan, Burger '37 ...) ---------- */
const STEP_ORDER = ["bread", "base", "broth", "protein", "cheese", "topping", "sauce"];
const STEP_LABEL = { bread: "Bread / bun", base: "Base", broth: "Broth", protein: "Protein", cheese: "Cheese", topping: "Toppings", sauce: "Sauce" };
function compValue(i, k, g) {
  if (k === "protein") return g === "lean" ? i.p - i.cal / 20 : g === "pre" ? i.p - i.f * 3 : g === "focus" ? i.p - i.f : i.p;
  if (k === "topping") switch (g) {
    case "lean": return i.fib * 3 + i.p - i.cal / 15;
    case "protein": return i.p * 2 - i.f * .5 + i.fib;
    case "rec": return i.c * .5 + i.p - i.f * .5;
    case "pre": return i.c - i.f * 2 - i.fib;
    case "bulk": return i.cal / 10 + i.p;
    default: return i.fib * 3 + i.p * .5 - i.f * .3;
  }
  return sideValue(i, g);
}
function subsets(arr, max) {
  const out = [[]];
  for (const x of arr) { const n = out.length; for (let j = 0; j < n; j++) if (out[j].length < max) out.push([...out[j], x]); }
  return out;
}
/** Try combinations of a build-your-own counter's choices and return the best one with ordering steps. */
function bestBuild(comps, a, meta = {}) {
  const g = goalKey(a), [lo] = calRange(a);
  const by = k => comps.filter(i => i.k === k);
  const top = (k, n) => by(k).sort((x, y) => compValue(y, k, g) - compValue(x, k, g)).slice(0, n);
  const has = k => by(k).length > 0;
  if (!has("base") && !has("bread") && !has("broth")) return null;
  const opts = {
    base: has("base") ? top("base", 3) : [null],
    bread: has("bread") ? (has("base") ? [null, ...top("bread", 2)] : top("bread", 3)) : [null],
    broth: has("broth") ? top("broth", 2) : [null],
    protein: has("protein") ? top("protein", 4) : [null],
    cheese: [null, ...top("cheese", 2)],
    sauce: meta.pasta && has("sauce") ? top("sauce", 3) : [null, ...top("sauce", 3)],   // pasta always gets a sauce
  };
  const toppingSets = subsets(top("topping", 5), 4);
  let best = null;
  for (const base of opts.base) for (const bread of opts.bread) for (const broth of opts.broth)
  for (const prot of opts.protein) for (const cheese of opts.cheese) for (const sauce of opts.sauce)
  for (const tops of toppingSets) {
    const plate = [bread, base, broth, prot, cheese, ...tops, sauce].filter(Boolean);
    const t = sumPlate(plate);
    if (t.cal < lo * .75) continue;
    let { s, why } = scorePlate(t, a);
    s -= Math.max(0, plate.length - 4) * .6;                 // don't pile on toppings for no reason
    if (!best || s > best.s) best = { plate, t, s, why, pick: { bread, base, broth, protein: prot, cheese, sauce, topping: tops } };
  }
  if (!best) return null;
  best.steps = STEP_ORDER.filter(k => has(k)).map(k => {
    const chosen = k === "topping" ? best.pick.topping : best.pick[k] ? [best.pick[k]] : [];
    return { k, label: STEP_LABEL[k], items: chosen };
  });
  const chosenTops = new Set(best.pick.topping.map(i => i.n));
  best.skip = by("topping").filter(i => !chosenTops.has(i.n) && i.cal >= 50).sort((x, y) => y.cal - x.cal).slice(0, 3);
  return best;
}

/** Build the best plate (1 main + up to 2 sides) at each counter, ranked.
    Every item on a plate comes from the same counter, so it's one line to order from. */
function recommend(data, a, now) {
  const g = goalKey(a), items = eligible(data, a, now);
  const byStation = new Map();
  for (const i of items) { if (!byStation.has(i.station.key)) byStation.set(i.station.key, []); byStation.get(i.station.key).push(i); }

  let results = [];
  for (const list of byStation.values()) {
    const loc = list[0].loc, station = list[0].station;
    const status = openStatus(station, now.mins);
    const mains = list.filter(i => i.role === "main")
      .map(i => ({ i, s: scorePlate(sumPlate([i]), a).s })).sort((x, y) => y.s - x.s).slice(0, 15).map(x => x.i);
    const sidePool = list.filter(i => i.role === "side" || i.role === "drink+");
    const sides = [...new Set([
      ...[...sidePool].sort((x, y) => sideValue(y, g) - sideValue(x, g)).slice(0, 10),      // best for the goal
      ...[...sidePool].sort((x, y) => (y.c + y.fib * 3) - (x.c + x.fib * 3)).slice(0, 5),  // plus carbs/veg for balance
    ])];
    const [lo] = calRange(a);
    const isProtein = i => i.p >= 8 && i.p * 4 / Math.max(i.cal, 1) >= .3 && i.c < 15;      // meat/tofu-type item
    const isBread = i => /\b(bread|roll|bagel|tortilla|biscuit|croissant|pita|baguette|bun|toast)s?\b/i.test(i.n);
    let best = null;
    for (const m of mains) {
      const combos = [[m]];
      for (let x = 0; x < sides.length; x++) {
        if (similar(m, sides[x]) || (g !== "bulk" && isProtein(m) && isProtein(sides[x]))) continue;
        combos.push([m, sides[x]]);
        for (let y = x + 1; y < sides.length; y++) {
          if (sides[x].role === "drink+" && sides[y].role === "drink+") continue;
          if (g !== "bulk" && [m, sides[x], sides[y]].filter(isProtein).length > 1) continue; // one protein per plate
          if (isBread(sides[x]) && isBread(sides[y])) continue;
          if (similar(sides[x], sides[y]) || similar(m, sides[y])) continue;
          combos.push([m, sides[x], sides[y]]);
        }
      }
      for (const plate of combos) {
        const t = sumPlate(plate);
        if (t.cal < lo * .75) continue;                                     // too small to be this meal
        let { s, why } = scorePlate(t, a);
        s -= (plate.length - 1) * 2.5;                                        // simpler is better
        if (plate.length > 1 && plate.slice(1).every(p => p.st === m.st)) s += 1;
        if (!best || s > best.s) best = { plate, t, s, why };
      }
    }
    // build-your-own counters inside this station
    const byBuild = new Map();
    for (const i of list) if (i.role === "comp") { if (!byBuild.has(i.b)) byBuild.set(i.b, []); byBuild.get(i.b).push(i); }
    for (const [bIdx, comps] of byBuild) {
      const bb = bestBuild(comps, a, (loc.builds && loc.builds[bIdx]) || {});
      if (!bb) continue;
      const name = (loc.builds && loc.builds[bIdx] && loc.builds[bIdx].name) || station.name;
      bb.why = [...bb.why];
      if (a.where && a.where !== "any" && loc.area === a.where) { bb.s += 8; bb.why.push(`Close to you at ${loc.name}`); }
      if (!status.open) bb.s -= 1000;
      bb.loc = loc; bb.status = status; bb.why = bb.why.slice(0, 3);
      bb.station = { ...station, name, whole: false };
      results.push(bb);
    }
    if (!best) continue;
    best.why = [...best.why];
    if (a.where && a.where !== "any" && loc.area === a.where) { best.s += 8; best.why.push(`Close to you at ${loc.name}`); }
    if (!status.open) best.s -= 1000; // closed places sink to the bottom
    best.loc = loc; best.station = station; best.status = status; best.why = best.why.slice(0, 3);
    results.push(best);
  }
  results.sort((x, y) => y.s - x.s);
  const anyOpen = results.some(r => r.status.open);
  if (anyOpen) results = results.filter(r => r.status.open);
  // variety: at most 2 counters from the same dining hall in the top picks
  const perHall = new Map(), picked = [];
  for (const r of results) {
    const n = perHall.get(r.loc.num) || 0;
    if (n >= 2) continue;
    perHall.set(r.loc.num, n + 1); picked.push(r);
    if (picked.length === 4) break;
  }
  return { plates: picked, nothingOpen: !anyOpen && results.length > 0 };
}


/* =====================================================================
   Macro tracker (pure helpers; storage lives in the UI)
   ===================================================================== */
const MACROS = ["cal", "p", "c", "f"];
function totals(entries) {
  const t = { cal: 0, p: 0, c: 0, f: 0 };
  for (const e of entries || []) for (const k of MACROS) t[k] += Number(e[k]) || 0;
  for (const k of MACROS) t[k] = Math.round(t[k]);
  return t;
}
/** What's left of each goal (never negative). Missing goal -> null. */
function remaining(goals, t) {
  const r = {};
  for (const k of MACROS) r[k] = goals && goals[k] ? Math.max(0, goals[k] - t[k]) : null;
  return r;
}
/** Meals still to come today, by time of day. */
function mealsLeft(mins) { return mins < 630 ? 3 : mins < 960 ? 2 : 1; }
/** Turn what's left into a target for the NEXT meal. Null if no goals are set. */
function nextMealTarget(goals, t, mins) {
  if (!goals || (!goals.cal && !goals.p)) return null;
  const left = remaining(goals, t), n = mealsLeft(mins);
  const target = {};
  if (left.cal != null) target.cal = Math.min(1400, Math.max(300, Math.round(left.cal / n)));
  if (left.p != null) target.p = Math.min(80, Math.max(15, Math.round(left.p / n)));
  return { target, left, mealsLeft: n };
}
function addDays(iso, d) { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); }
/** Keep the last `keep` days of the log. */
function pruneLog(log, todayIso, keep = 14) {
  const cutoff = addDays(todayIso, -(keep - 1)), days = {};
  for (const [k, v] of Object.entries(log.days || {})) if (k >= cutoff && v && v.length) days[k] = v;
  return { ...log, days };
}
/** Last 7 days (oldest first) and averages over the days that have entries. */
function weekSummary(log, todayIso) {
  const days = [];
  for (let i = 6; i >= 0; i--) { const iso = addDays(todayIso, -i); const e = (log.days || {})[iso] || []; days.push({ iso, n: e.length, ...totals(e) }); }
  const logged = days.filter(d => d.n);
  const avg = k => logged.length ? Math.round(logged.reduce((s, d) => s + d[k], 0) / logged.length) : 0;
  return { days, logged: logged.length, avg: { cal: avg("cal"), p: avg("p"), c: avg("c"), f: avg("f") } };
}
/** Item ids/names eaten on a given day (for "no repeats from yesterday"). */
function eatenOn(log, iso) {
  const s = new Set();
  for (const e of (log.days || {})[iso] || []) for (const x of e.items || []) { if (x.id) s.add(x.id); if (x.n) s.add(x.n); }
  return s;
}
/** Search today's menu across all halls. */
function searchMenu(data, q, limit = 40) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || !data) return [];
  const out = [], seen = new Set();
  for (const loc of data.locations) for (const it of loc.items) {
    const n = it.n.toLowerCase();
    if (!words.every(w => n.includes(w))) continue;
    const st = stationOf(loc, it), key = `${loc.num}|${st.name}|${it.n}|${it.por}`;
    if (seen.has(key)) continue; seen.add(key);
    out.push({ ...it, loc, station: st, rank: (n.startsWith(words[0]) ? 0 : 1) + (it.role === "main" ? 0 : .5) });
  }
  return out.sort((a, b) => a.rank - b.rank || a.n.localeCompare(b.n)).slice(0, limit);
}
/** Status of every counter on campus right now, for the "Open now" screen. */
function campusStatus(data, mins) {
  const halls = [];
  for (const loc of data.locations) {
    const units = (loc.hours && loc.hours.length ? [...new Set(loc.hours.map(h => h.unit))] : [loc.name]).map(u => {
      const hrs = (loc.hours || []).filter(h => h.unit === u);
      const st = openStatus({ hours: hrs }, mins);
      const name = (u || loc.name).split(/ - /).slice(1).join(" - ") || u || loc.name;
      const closesIn = st.open && st.closes ? ((toMins(st.closes) - mins + 1440) % 1440) : null;
      const late = hrs.some(h => { const c = toMins(h.close); return c >= 22 * 60 || c < toMins(h.open); });
      return { name, ...st, closesIn, soon: closesIn != null && closesIn <= 45, late, hours: hrs };
    });
    halls.push({ loc, units, open: units.some(u => u.open) });
  }
  return halls.sort((a, b) => (b.open - a.open) || a.loc.name.localeCompare(b.loc.name));
}
/*LOGIC-END*/
