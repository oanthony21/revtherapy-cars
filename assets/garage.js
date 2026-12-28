/* Rev.Therapy — My Garage (/garage/). No libraries. Needs vault.js first (RTGarage: the saved cars).

   A garage is {cars:[{id,own}], budget}. It is saved on the device AND written in the address:
     /garage/?d=<dream ids>&o=<owned ids>&b=<budget>      ids joined with "."
   The link people share is /garage/<budget key>/<most expensive car>/?... : the same page, but build.py gives it
   its own title and picture for the Facebook preview. "&v=" only makes Facebook read the page again: raise it when the
   preview changes, because Facebook remembers the old one for each address.
   so a link carries a whole garage with no account and no server. When the address holds a garage that is
   not the visitor's own, the page shows it read-only ("shared") with a button to build their own. */
(function () {
  "use strict";
  var G = window.RTGarage, root = document.getElementById("g-cars");
  if (!G || !root) return;
  var esc = G.esc, track = G.track;
  var $ = function (id) { return document.getElementById(id); };
  var PAGE = "https://cars.revtherapy.co/garage/";
  var SHARE_KEYS = { 250000: "250k", 1000000: "1m", 5000000: "5m" }; // same keys as GARAGE_TITLES in build.py
  var BUDGETS = [[250000, "$250K"], [1000000, "$1M"], [5000000, "$5M"], [0, "No limit"]];
  var CLASSES = [["hypercar", "Hypercars"], ["supercar", "Supercars"], ["sports-car", "Sports cars"], ["muscle", "Muscle"], ["classic", "Classics"], ["gt", "GT"],
    ["saloon", "Saloons"], ["hot-hatch", "Hot hatches"], ["suv", "SUVs"], ["pickup", "Pickups"], ["estate", "Estates"], ["family", "Family"], ["city", "City"]];
  // shown first in the list, in this order; the ones that cost more than the whole budget come after the others
  var FAMOUS = ["porsche-911-gt3-rs", "toyota-supra-a80", "lamborghini-aventador", "nissan-skyline-gt-r-r34", "ferrari-f40", "ford-mustang-1970", "mercedes-benz-g-63-amg", "mazda-rx-7-fd",
    "porsche-carrera-gt", "honda-nsx-na1", "bugatti-chiron", "bmw-m3-e46", "lamborghini-countach", "dodge-challenger-srt-hellcat", "mclaren-f1", "audi-rs6-avant-c8"];
  var FUN = { hypercar: 1, supercar: 1, "sports-car": 1, muscle: 1, gt: 1, classic: 1 }; // what "Surprise me" picks from, plus FAMOUS
  var MAX_IN_IMAGE = 9, STEP = 8;

  var by = {}, all = [], mine = G.read(), shared = null;
  var ui = { pick: false, first: false, panel: "", tab: "all", cls: "", fits: false, show: STEP }; // first: setting up an empty garage, budget shown above the search
  var undo = null, toastTimer = 0, budgetSeen = true, HOVER = window.matchMedia && matchMedia("(hover:hover)").matches;

  /* ---------- helpers ---------- */
  function int(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function usd(n) { return "$" + int(n); }
  function short(n) {
    if (n >= 999500) return "$" + (n / 1e6).toFixed(n < 9995000 ? 2 : 1).replace(/\.?0+$/, "") + "M";
    return n >= 1000 ? "$" + Math.round(n / 1000) + "K" : "$" + Math.round(n);
  }
  function plain(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function budgetName(b) { for (var i = 0; i < BUDGETS.length; i++) if (BUDGETS[i][0] === b) return BUDGETS[i][1]; return short(b); }
  function label(c) { return [c.make, c.gen && c.gen.length <= 16 && c.gen.indexOf(c.model) < 0 ? c.gen : "", c.years].filter(Boolean).join(" · "); }
  function sum(list, k) { return list.reduce(function (t, c) { return t + (c[k] || 0); }, 0); }
  function current() { return shared || mine; }
  function list(g) { return g.cars.filter(function (x) { return by[x.id]; }).map(function (x) { var c = Object.create(by[x.id]); c.own = x.own; return c; }); }
  function dreams(l) { return l.filter(function (c) { return !c.own; }); }
  function name(c) { return c.make + " " + c.title; }
  // "Second generation (W218/C218)" -> "W218", "X253 facelift" -> "X253": added to the name when two cars share it
  function isType(c, t) { return t === "classic" ? c["class"] === t || c.year_start < 1990 : c["class"] === t; }
  function code(gen) { var m = /\(([^)\/\s]+)[)\/]/.exec(gen || ""); return m ? m[1] : String(gen || "").replace(/\s*facelift$/i, ""); }
  function same(a, b) { return query(a) === query(b); }

  /* ---------- the garage in the address ---------- */
  function query(g) {
    var d = [], o = [];
    g.cars.forEach(function (c) { (c.own ? o : d).push(c.id); });
    if (!d.length && !o.length) return "";
    return "?" + (d.length ? "d=" + d.join(".") + "&" : "") + (o.length ? "o=" + o.join(".") + "&" : "") + "b=" + g.budget;
  }
  function shareLink(g) {
    var cars = list(g), dream = dreams(cars), use = dream.length ? dream : cars;
    if (!use.length) return PAGE;
    var star = use.reduce(function (a, c) { return c.price_usd > a.price_usd ? c : a; });
    return PAGE + (dream.length ? SHARE_KEYS[g.budget] || "any" : "own") + "/" + star.id + "/" + query(g) + "&v=3";
  }
  function fromAddress() {
    var p = new URLSearchParams(location.search), seen = {}, cars = [];
    [["d", false], ["o", true]].forEach(function (x) {
      (p.get(x[0]) || "").split(".").forEach(function (id) { if (by[id] && !seen[id]) { seen[id] = 1; cars.push({ id: id, own: x[1] }); } });
    });
    var b = p.get("b"), n = b === null || b === "" ? NaN : +b;
    if (cars.length) return { cars: cars, budget: n >= 0 && isFinite(n) ? n : 1000000 };
    // some apps cut everything after the "?": the address still names the budget and the star car
    var m = /^\/garage\/([a-z0-9]+)\/([^\/]+)\/?$/.exec(location.pathname);
    if (!m || !by[m[2]]) return null;
    b = 0; for (var k in SHARE_KEYS) if (SHARE_KEYS[k] === m[1]) b = +k;
    return { cars: [{ id: m[2], own: m[1] === "own" }], budget: b, partial: true };
  }
  // history.state marks an address as the visitor's own, so Back or Reload never shows them their own garage as a stranger's
  function address() {
    if (shared) return;
    try { history.replaceState({ mine: true }, "", "/garage/" + query(mine)); } catch (e) {}
  }
  function save() { G.write(mine); address(); }

  /* ---------- drawing the page ---------- */
  function btn(act, text, cls, extra) { return '<button type="button" class="' + (cls || "btn") + '" data-act="' + act + '"' + (extra || "") + ">" + text + "</button>"; }

  function render() {
    var g = current(), cars = list(g), dream = dreams(cars), focus = document.activeElement, key = "";
    if (focus && focus.getAttribute && focus.getAttribute("data-act")) key = focus.getAttribute("data-act") + "|" + (focus.getAttribute("data-id") || "");

    document.querySelector(".g-body").classList.toggle("shared", !!shared);
    document.querySelector(".g-body").classList.toggle("first", !shared && ui.first);
    /* title and main buttons */
    if (shared) {
      $("g-title").innerHTML = g.partial ? "A shared <span>garage</span>" : g.budget ? "Built with <span>" + budgetName(g.budget) + "</span>" : "A shared <span>garage</span>";
      $("g-tag").textContent = g.partial ? "Someone sent you a garage with this car in it. The link lost the other cars on the way, so ask for it again, or build your own." : g.budget ? "Someone sent you their dream garage. Think you can do better with the same money?" : "Someone sent you their dream garage. What would yours look like?";
      $("g-main").innerHTML = btn("build", mine.cars.length ? "Open my garage" : "Build your own") + btn("keep", "Keep this one", "btn ghost");
    } else {
      $("g-title").innerHTML = "My <span>Garage</span>";
      $("g-tag").textContent = ui.first ? "Choose a budget, add your cars, then show your garage to your friends." : "Pick your dream cars from the Vault, stay on budget, then show it to your friends.";
      $("g-main").innerHTML = (!ui.pick ? btn("pick", "+ Add a car") : cars.length ? btn("done", "Done") : "") + (cars.length ? btn("share", "Share", "btn ghost") : "") +
        (!cars.length ? btn("surprise", "Surprise me", "btn ghost") : "");
    }

    /* numbers */
    var makes = {}; cars.forEach(function (c) { makes[c.make] = 1; });
    $("g-stats").innerHTML = [[cars.length, cars.length === 1 ? "car" : "cars"], [int(sum(cars, "hp")) + " hp", "combined power"],
      [Object.keys(makes).length, Object.keys(makes).length === 1 ? "brand" : "brands"], [short(sum(cars, "price_usd")), "estimated value"]]
      .map(function (x) { return "<div><b>" + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("");
    $("g-stats").hidden = !cars.length;

    /* budget */
    var spent = sum(dream, "price_usd"), left = g.budget - spent;
    $("g-budget").hidden = !!g.partial;
    $("g-budget").innerHTML = '<div class="g-bh"><div><h2>Budget challenge</h2><p>Only dream cars count. The cars you own are free.</p></div>' +
      (shared ? "" : '<div class="chips">' + BUDGETS.map(function (b) {
        return '<button type="button" class="chip' + (b[0] === g.budget ? " on" : "") + '" data-act="budget" data-id="' + b[0] + '" aria-pressed="' + (b[0] === g.budget) + '">' + b[1] + "</button>";
      }).join("") + "</div>") + "</div>" +
      (g.budget ? '<div class="g-meter' + (left < 0 ? " over" : "") + '"><i style="width:' + Math.min(100, spent / g.budget * 100) + '%"></i></div>' +
        '<div class="g-left"><span>' + usd(spent) + " spent of " + usd(g.budget) + "</span><b>" + (left < 0 ? usd(-left) + " over budget. Something has to go." : usd(left) + " left to spend") + "</b></div>" : "");

    /* tabs */
    var owned = cars.length - dream.length;
    if (!owned || !dream.length) ui.tab = "all";
    $("g-bar").innerHTML = (owned && dream.length ? '<div class="g-tabs">' + [["all", "All", cars.length], ["dream", "Dream", dream.length], ["own", "Owned", owned]].map(function (t) {
      return '<button type="button" data-act="tab" data-id="' + t[0] + '" aria-pressed="' + (ui.tab === t[0]) + '">' + t[1] + " (" + t[2] + ")</button>";
    }).join("") + "</div>" : "") + (!shared && ui.rolled && ui.rolled === query(mine) ? btn("surprise", "Try another", "btn ghost") : "<span></span>") + (cars.length && !shared ? btn("empty", "Empty the garage", "g-t") : "");
    $("g-bar").hidden = !cars.length;

    /* cars */
    var shown = cars.filter(function (c) { return ui.tab === "all" || (ui.tab === "own") === c.own; });
    root.innerHTML = shown.length ? shown.map(function (c) {
      var id = esc(c.id), n = esc(name(c));
      return '<article class="g-car"><a href="' + esc(c.url) + '" class="g-img2"><img src="' + esc(c.img) + '" alt="' + n + '" loading="lazy"><em class="' + (c.own ? "own" : "") + '">' + (c.own ? "Owned" : "Dream car") + "</em></a>" +
        '<div class="g-cb"><small>' + esc(label(c)) + '</small><h3><a href="' + esc(c.url) + '">' + esc(c.title) + "</a></h3><p>" + esc(c.engine) + "</p>" +
        "<div><b>" + int(c.hp) + " hp</b><b>" + usd(c.price_usd) + "</b></div></div>" +
        (shared ? "" : '<div class="g-ca">' + btn("own", c.own ? "Dream car" : "I own it", "g-t", ' data-id="' + id + '" aria-label="' + (c.own ? "Move " + n + " to dream cars" : "I own the " + n) + '"') +
          btn("compare", "Compare with…", "g-t", ' data-id="' + id + '" aria-label="Compare the ' + n + ' with another car"') + btn("remove", "Remove", "g-t", ' data-id="' + id + '" aria-label="Remove ' + n + '"') + "</div>") + "</article>";
    }).join("") : ui.pick ? "" : '<div class="g-empty"><h2>Your garage is empty</h2><p>Which car goes in first?</p>' + btn("pick", "Add a car") + "</div>";

    $("g-credits").textContent = cars.length ? cars.map(function (c) { return name(c) + ": " + (c.photo_by || "see the car's page"); }).join(". ") + ". Photos from Wikimedia Commons, cropped." : "";
    document.querySelector(".g-credits").hidden = !cars.length;

    $("g-pick").hidden = shared || !ui.pick;
    if (ui.pick && !shared) results();
    dock();
    if (/^add/.test(key)) { if (HOVER) $("g-q").focus({ preventScroll: true }); } // on a phone this would open the keyboard
    else if (key) {
      var k = key.split("|"), els = document.querySelectorAll('[data-act="' + k[0] + '"]'), hit = null;
      for (var i = 0; i < els.length; i++) if ((els[i].getAttribute("data-id") || "") === k[1]) hit = els[i];
      hit = hit || document.querySelector('#g-main [data-act]'); if (hit) hit.focus({ preventScroll: true });
    }
  }

  /* ---------- the bar at the bottom: money left while you scroll, or "build your own" on a shared garage ---------- */
  function dock() {
    var g = current(), cars = list(g), spent = sum(dreams(cars), "price_usd"), left = g.budget - spent, d = $("g-dock");
    d.className = "g-dock" + (g.budget && left < 0 && !shared ? " over" : "");
    if (shared) d.innerHTML = "<div><b>Shared garage</b><span>" + (mine.cars.length ? "Yours has " + mine.cars.length + (mine.cars.length === 1 ? " car" : " cars") : "Yours is still empty") + "</span></div>" + btn("build", mine.cars.length ? "Open my garage" : "Build your own");
    else d.innerHTML = (g.budget ? '<i style="width:' + Math.min(100, spent / g.budget * 100) + '%"></i>' : "") +
      "<div><b>" + (!g.budget ? short(spent) + " spent" : left < 0 ? usd(-left) + " over" : usd(left) + " left") + "</b><span>" + cars.length + (cars.length === 1 ? " car" : " cars") + (g.budget ? ", " + budgetName(g.budget) + " budget" : ", no limit") + "</span></div>" +
      (!ui.pick ? btn("pick", "+ Add a car") : cars.length ? btn("done", "See my garage") : "");
    d.hidden = !shared && (budgetSeen || !!ui.panel || (!cars.length && !ui.pick));
  }

  /* ---------- "Added" / "Removed" message with Undo ---------- */
  function snap() { return { cars: mine.cars.map(function (c) { return { id: c.id, own: c.own }; }), budget: mine.budget, pick: ui.pick, first: ui.first }; }
  function toast(text, before) {
    clearTimeout(toastTimer); undo = before || null;
    $("g-toast").innerHTML = text ? "<span>" + esc(text) + "</span>" + (undo ? btn("undo", "Undo", "") : "") : "";
    if (text) toastTimer = setTimeout(function () { toast(""); }, 9000);
  }

  /* ---------- search ---------- */
  function results() {
    var words = plain($("g-q").value).trim().split(/\s+/).filter(Boolean), has = {};
    mine.cars.forEach(function (c) { has[c.id] = 1; });
    var left = mine.budget - sum(dreams(list(mine)), "price_usd");
    if (!mine.budget) ui.fits = false;
    var hits = all.filter(function (c) {
      return (words.length || !has[c.id]) && (!ui.cls || isType(c, ui.cls)) && (!ui.fits || has[c.id] || c.price_usd <= left) && words.every(function (w) { return c.hay.indexOf(w) >= 0; });
    });
    if (!words.length) {
      var rank = function (c) { var i = FAMOUS.indexOf(c.id); return i < 0 ? 99 : mine.budget && c.price_usd > mine.budget ? 50 + i : i; };
      hits = hits.map(function (c, i) { return [rank(c), i, c]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
    }
    $("g-count").textContent = hits.length + (hits.length === 1 ? " car" : " cars");
    $("g-chips").innerHTML = (mine.budget ? '<button type="button" class="chip' + (ui.fits ? " on" : "") + '" data-act="fits" aria-pressed="' + ui.fits + '">Fits my budget</button>' : "") +
      '<button type="button" class="chip' + (ui.cls ? "" : " on") + '" data-act="cls" data-id="" aria-pressed="' + !ui.cls + '">All types</button>' +
      CLASSES.filter(function (k) { return all.some(function (c) { return isType(c, k[0]); }); }).map(function (k) {
        return '<button type="button" class="chip' + (ui.cls === k[0] ? " on" : "") + '" data-act="cls" data-id="' + k[0] + '" aria-pressed="' + (ui.cls === k[0]) + '">' + k[1] + "</button>";
      }).join("");
    $("g-results").innerHTML = hits.slice(0, ui.show).map(function (c) {
      var id = ' data-id="' + esc(c.id) + '"', n = esc(name(c));
      return '<div class="g-r"><img src="' + esc(c.img) + '" alt="" loading="lazy"><div><b>' + n + "</b><span>" + esc([c.years, int(c.hp) + " hp", usd(c.price_usd)].join(" · ")) + "</span></div>" +
        (has[c.id] ? '<em class="g-in">In your garage ✓</em></div>' : '<div class="g-rb">' + btn("add", "Add", "btn", id + ' aria-label="Add ' + n + ' as a dream car"') + btn("addown", "I own it", "btn ghost", id + ' aria-label="Add ' + n + ', I own it"') + "</div></div>");
    }).join("") + (hits.length > ui.show ? btn("more", "Show more cars", "g-t") : "") +
      (hits.length ? "" : '<p class="note">' + (ui.fits ? "Nothing left in the Vault for " + (left > 0 ? usd(left) : "that budget") + " with this search." : "No car matches that search.") + "</p>");
  }

  /* ---------- "Surprise me": a random garage that uses most of the budget. Different brands, cars you own stay ---------- */
  function surprise() {
    var before = snap(), own = mine.cars.filter(function (c) { return c.own; }), has = {}, best = null, bestSum = 0, b = mine.budget, n = b && b <= 250000 ? 4 : 5;
    own.forEach(function (c) { has[c.id] = 1; });
    var pool = all.filter(function (c) { return !has[c.id] && (FUN[c["class"]] || FAMOUS.indexOf(c.id) >= 0) && (b ? c.price_usd <= b * .7 : c.price_usd >= 250000); });
    for (var t = 0; t < 1500 && !(best && (!b || bestSum >= b * .8)); t++) {
      var pick = [], makes = {}, total = 0;
      for (var k = 0; k < 40 && pick.length < n; k++) {
        var c = pool[Math.floor(Math.random() * pool.length)];
        if (!c || makes[c.make] || (b && total + c.price_usd > b)) continue;
        makes[c.make] = 1; total += c.price_usd; pick.push(c);
      }
      if (pick.length === n && total > bestSum) { best = pick; bestSum = total; }
    }
    if (!best) return;
    best.sort(function (x, y) { return y.price_usd - x.price_usd; });
    mine.cars = best.map(function (c) { return { id: c.id, own: false }; }).concat(own);
    ui.pick = ui.first = false; ui.rolled = query(mine); track("garage-surprise", { budget: b });
    change(b ? "A random " + budgetName(b) + " garage. Swap what you don't like" : "A random garage. Swap what you don't like", before); show($("g-bar"));
  }

  /* ---------- "Compare with…" ---------- */
  function compareRows(a) {
    var words = plain($("g-cq").value).trim().split(/\s+/).filter(Boolean), others = all.filter(function (c) { return c.id !== a.id; });
    function rows(l) {
      return l.map(function (c) {
        return '<a class="g-r" href="/compare/?a=' + esc(a.id) + "&amp;b=" + esc(c.id) + '" data-cmp="' + esc(c.id) + '"><img src="' + esc(c.img) + '" alt="" loading="lazy"><div><b>' + esc(name(c)) + "</b><span>" + esc([c.years, int(c.hp) + " hp"].join(" · ")) + "</span></div></a>";
      }).join("");
    }
    if (words.length) {
      var hits = others.filter(function (c) { return words.every(function (w) { return c.hay.indexOf(w) >= 0; }); });
      $("g-cr").innerHTML = rows(hits.slice(0, 20)) || '<p class="note">No car matches that search.</p>'; return;
    }
    var own = list(mine).filter(function (c) { return c.id !== a.id; }), inn = {}; own.forEach(function (c) { inn[c.id] = 1; });
    var near = others.filter(function (c) { return !inn[c.id] && isType(c, a["class"]); }).sort(function (x, y) { return Math.abs(x.hp - a.hp) - Math.abs(y.hp - a.hp); }).slice(0, 4);
    $("g-cr").innerHTML = (own.length ? "<h3>In your garage</h3>" + rows(own) : "") + (near.length ? "<h3>Similar cars</h3>" + rows(near) : "");
  }
  function openCompare(id) {
    var a = by[id], d = $("g-cmp");
    if (!d.showModal) { location.href = "/compare/?a=" + id; return; }
    d.innerHTML = '<div class="g-ch"><h2 id="g-cmp-t">Compare the ' + esc(name(a)) + " with…</h2>" + btn("cmp-close", "&times;", "g-x", ' aria-label="Close"') + "</div>" +
      '<div class="search"><input type="search" id="g-cq" placeholder="Search the whole Vault" aria-label="Search the whole Vault" autocomplete="off"></div><div id="g-cr"></div>';
    compareRows(a); $("g-cq").addEventListener("input", function () { compareRows(a); });
    d.onclick = function (ev) {
      var l = ev.target.closest && ev.target.closest("[data-cmp]");
      if (l) track("garage-compare", { a: id, b: l.getAttribute("data-cmp") }); else if (ev.target === d) d.close();
    };
    d.showModal(); d.querySelector(".g-x").focus();
  }

  /* ---------- the share image, drawn in the visitor's browser ---------- */
  function photo(src) {
    return new Promise(function (ok) {
      var i = new Image(), t = setTimeout(function () { ok(null); }, 12000);
      i.crossOrigin = "anonymous"; i.onload = function () { clearTimeout(t); ok(i); }; i.onerror = function () { clearTimeout(t); ok(null); }; i.src = src;
    });
  }
  function drawImage(g) {
    var cars = list(g), use = dreams(cars), onlyOwned = !use.length; if (onlyOwned) use = cars;
    var pics = use.slice(0, MAX_IN_IMAGE), extra = use.length - pics.length;
    var W = 1080, H = 1350, P = 56, cv = document.createElement("canvas"), x = cv.getContext("2d");
    cv.width = W; cv.height = H;
    var bebas = function (s) { return s + "px 'Bebas Neue', Impact, sans-serif"; }, barlow = function (s, w) { return (w || 500) + " " + s + "px Barlow, sans-serif"; };
    function fit(t, size, max, min) { do { x.font = bebas(size); } while (x.measureText(t).width > max && --size > min); while (x.measureText(t).width > max && t.length > 2) t = t.slice(0, -2) + "…"; return t; }
    var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load(bebas(40)), document.fonts.load(barlow(28)), document.fonts.load(barlow(28, 700))]).catch(function () {}) : Promise.resolve();
    return fonts.then(function () { return Promise.all(pics.map(function (c) { return photo(c.img); })); }).then(function (imgs) {
      var spent = sum(dreams(cars), "price_usd"), left = g.budget - spent, over = g.budget && left < 0;
      var l1, l2;
      if (onlyOwned) { l1 = "Not a dream."; l2 = "This is my garage."; }
      else if (!g.budget) { l1 = "No budget."; l2 = "Here's my garage."; }
      else { l1 = "I had " + budgetName(g.budget) + "."; l2 = over ? "I spent " + short(spent) + "." : "Here's my garage."; }
      x.fillStyle = "#0d0d0d"; x.fillRect(0, 0, W, H); x.textBaseline = "alphabetic";
      x.fillStyle = "#fff"; x.fillText(fit(l1, 150, W - 2 * P, 60), P, 172);
      x.fillStyle = "#E03E2D"; x.fillText(fit(l2, 150, W - 2 * P, 60), P, 306);

      /* photo grid */
      var n = pics.length, cols = n < 3 ? 1 : n < 7 ? 2 : 3, rows = Math.ceil(n / cols), gx = cols > 2 ? 24 : 32, gy = 20;
      var top = 356, bottom = 1130, cap = cols > 2 ? 44 : 54, ch = (bottom - top - gy * (rows - 1)) / rows, ih = ch - cap;
      pics.forEach(function (c, i) {
        var r = Math.floor(i / cols), k = i % cols, row = Math.min(cols, n - r * cols); // a short last row stretches to the full width
        var w = (W - 2 * P - gx * (row - 1)) / row, X = P + k * (w + gx), Y = top + r * (ch + gy), im = imgs[i];
        x.fillStyle = "#1d1d1d"; x.fillRect(X, Y, w, ih);
        if (im) {
          var s = Math.max(w / im.naturalWidth, ih / im.naturalHeight), sw = w / s, sh = ih / s;
          x.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) * .55, sw, sh, X, Y, w, ih);
        }
        var fs = cols > 2 ? 30 : 38, price = short(c.price_usd);
        x.font = bebas(fs); var pw = x.measureText(price).width;
        x.fillStyle = "#b5b5b5"; x.fillText(price, X + w - pw, Y + ih + cap - 14);
        var car = c.title.length > 20 ? c.title.replace(/\s*\(.*\)/, "") : c.title;
        x.fillStyle = "#fff"; x.fillText(fit(car, fs, w - pw - 18, 22), X, Y + ih + cap - 14);
      });

      /* footer */
      x.fillStyle = "#E03E2D"; x.fillRect(P, 1156, W - 2 * P, 4);
      x.fillStyle = "#fff"; x.textAlign = "right"; x.font = barlow(28, 700); x.fillText("Build yours", W - P, 1200);
      x.fillStyle = "#cfcfcf"; x.font = barlow(28); x.fillText("cars.revtherapy.co/garage", W - P, 1236); x.textAlign = "left";
      var foot = int(sum(use, "hp")) + " hp" + (extra ? ", +" + extra + " more car" + (extra > 1 ? "s" : "") : g.budget && !onlyOwned ? ", " + short(Math.abs(left)) + (over ? " over" : " left") : "");
      x.fillStyle = "#fff"; x.fillText(fit(foot, 54, 560, 30), P, 1230);

      /* photo credits: the licences ask for them */
      var who = []; pics.forEach(function (c, i) { if (imgs[i] && c.photo_by && who.indexOf(c.photo_by) < 0) who.push(c.photo_by); });
      if (who.length) {
        var size = 17, lines, wrap = function () {
          x.font = barlow(size); lines = [""];
          ("Photos: " + who.join("; ") + ". Wikimedia Commons, cropped.").split(" ").forEach(function (w) {
            var t = lines[lines.length - 1]; if (t && x.measureText(t + " " + w).width > W - 2 * P) lines.push(w); else lines[lines.length - 1] = t ? t + " " + w : w;
          });
        };
        do { wrap(); } while (lines.length > 3 && --size > 11);
        x.fillStyle = "#8c8c8c"; lines.forEach(function (t, i) { x.fillText(t, P, 1278 + i * (size + 5)); });
      }
      return new Promise(function (ok, no) { cv.toBlob(function (b) { if (b) ok(b); else no(new Error("no image")); }, "image/jpeg", .9); });
    });
  }

  var shot = null, shotUrl = "";
  function openShare() {
    var link = shareLink(mine), panel = $("g-panel"), key = query(mine);
    panel.innerHTML = '<div class="g-share"><div class="g-shot"><p class="note">Making your image…</p></div><div class="g-sh"><h2>Show it off</h2>' +
      '<p class="note">Post the image, or send the link. Whoever opens it sees your garage and can build their own.</p>' +
      '<label for="g-link">Your link</label><input id="g-link" readonly value="' + esc(link) + '"><div class="row">' + btn("copy", "Copy link") +
      (navigator.share ? btn("native", "Send to a friend", "btn ghost") : "") + '<a class="btn ghost" id="g-dl" hidden download="my-garage-revtherapy.jpg">Download image</a></div>' +
      '<p class="note" id="g-hold" hidden>On a phone, press and hold the image to save it.</p>' + btn("close", "Close", "g-t") + "</div></div>";
    shot = null;
    drawImage(mine).then(function (b) {
      if (ui.panel !== "share" || key !== query(mine)) return;
      if (shotUrl) URL.revokeObjectURL(shotUrl);
      shot = b; shotUrl = URL.createObjectURL(b);
      document.querySelector(".g-shot").innerHTML = '<img src="' + shotUrl + '" alt="Your garage as an image, ready to post">';
      $("g-dl").href = shotUrl; $("g-dl").hidden = false; $("g-hold").hidden = false;
    }).catch(function () {
      var s = document.querySelector(".g-shot"); if (s) s.innerHTML = '<p class="note">The image didn\'t work this time. The link still does.</p>';
    });
  }
  function panel(which) {
    ui.panel = which;
    if (which === "share") openShare();
    else if (which === "empty") $("g-panel").innerHTML = '<div class="g-ask"><p>Remove all ' + mine.cars.length + " cars?</p>" + btn("empty-yes", "Yes, empty it") + btn("close", "Cancel", "btn ghost") + "</div>";
    else if (which === "keep") $("g-panel").innerHTML = '<div class="g-ask"><p>This replaces the ' + mine.cars.length + (mine.cars.length === 1 ? " car" : " cars") + " in your own garage.</p>" + btn("keep-yes", "Replace mine") + btn("close", "Cancel", "btn ghost") + "</div>";
    else $("g-panel").innerHTML = "";
    dock();
  }

  /* ---------- clicks ---------- */
  function change(text, before) { save(); if (ui.panel) panel(""); render(); toast(text || "", before); }
  function startOver() { ui.pick = ui.first = true; ui.cls = ""; ui.fits = false; ui.show = STEP; $("g-q").value = ""; }
  function addCar(id, own) {
    var before = snap();
    mine.cars.push({ id: id, own: own }); track("garage-add", { car: id, from: "garage", own: own });
    if ($("g-q").value) { $("g-q").value = ""; ui.show = STEP; }
    change("Added ✓ " + name(by[id]) + (own ? ", owned" : ""), before);
  }
  function show(el) { var t = el.getBoundingClientRect().top; if (t < 70 || t > innerHeight * .6) el.scrollIntoView({ block: "start" }); }
  var acts = {
    pick: function () { ui.pick = true; panel(""); ui.show = STEP; render(); show($("g-pick")); if (HOVER) $("g-q").focus({ preventScroll: true }); },
    done: function () { ui.pick = ui.first = false; render(); show($("g-bar")); },
    undo: function () { if (!undo) return; mine = { cars: undo.cars, budget: undo.budget }; ui.pick = undo.pick; ui.first = undo.first; track("garage-undo"); change(); },
    surprise: surprise, compare: openCompare, "cmp-close": function () { $("g-cmp").close(); },
    add: function (id) { addCar(id, false); }, addown: function (id) { addCar(id, true); },
    more: function () { ui.show += 16; results(); },
    cls: function (id) { ui.cls = id; ui.show = STEP; results(); },
    fits: function () { ui.fits = !ui.fits; ui.show = STEP; results(); },
    remove: function (id) {
      var before = snap(); mine.cars = mine.cars.filter(function (c) { return c.id !== id; }); if (!mine.cars.length) startOver();
      track("garage-remove", { car: id }); change("Removed " + name(by[id]), before);
    },
    own: function (id) { mine.cars.forEach(function (c) { if (c.id === id) c.own = !c.own; }); change(); },
    budget: function (b) { mine.budget = +b; track("garage-budget", { budget: +b }); change(); },
    tab: function (t) { ui.tab = t; render(); },
    empty: function () { panel("empty"); $("g-panel").scrollIntoView({ block: "center" }); },
    "empty-yes": function () { var before = snap(), n = mine.cars.length; mine.cars = []; startOver(); change("Garage emptied, " + n + (n === 1 ? " car" : " cars") + " removed", before); scrollTo(0, 0); },
    share: function () { if (ui.panel === "share") { panel(""); return; } ui.pick = ui.first = false; panel("share"); render(); show($("g-panel")); track("garage-share", { kind: "open", cars: mine.cars.length, budget: mine.budget }); },
    close: function () { panel(""); },
    copy: function (id, b) {
      var inp = $("g-link"), done = function () { b.textContent = "Link copied"; };
      track("garage-share", { kind: "copy" });
      (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(done, function () {
        inp.focus(); inp.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) {} if (ok) done(); else b.textContent = "Press and hold the link to copy";
      });
    },
    "native": function () {
      var d = { title: "My Garage", text: mine.budget ? "I had " + budgetName(mine.budget) + ". Here's my garage. What's yours?" : "Here's my dream garage. What's yours?", url: shareLink(mine) };
      try { var f = shot && new File([shot], "my-garage-revtherapy.jpg", { type: "image/jpeg" }); if (f && navigator.canShare && navigator.canShare({ files: [f], text: d.text, url: d.url })) d.files = [f]; } catch (e) {}
      track("garage-share", { kind: "native" }); navigator.share(d).catch(function () {});
    },
    build: function () { if (!mine.cars.length) { mine.budget = shared.budget; startOver(); } track("garage-build-mine", { had: mine.cars.length }); shared = null; panel(""); ui.tab = "all"; save(); render(); scrollTo(0, 0); },
    keep: function () { if (mine.cars.length) panel("keep"); else acts["keep-yes"](); },
    "keep-yes": function () { var before = mine.cars.length ? snap() : null; mine = { cars: shared.cars, budget: shared.budget }; shared = null; ui.pick = ui.first = false; track("garage-keep"); change(before ? "Your garage was replaced" : "Saved as your garage", before); }
  };
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-act]"); if (!b) return;
    var f = acts[b.getAttribute("data-act")]; if (f) f(b.getAttribute("data-id"), b);
  });
  document.addEventListener("click", function (ev) { if (ev.target.id === "g-dl") track("garage-share", { kind: "download" }); });
  $("g-q").addEventListener("input", function () { ui.show = STEP; results(); });
  function reread() { if (!all.length || shared) return; var now = G.read(); if (!same(now, mine)) { mine = now; if (ui.panel) panel(""); address(); render(); } }
  addEventListener("pageshow", reread); addEventListener("storage", reread);

  /* ---------- start ---------- */
  (window.RT_CARS ? Promise.resolve(window.RT_CARS) : fetch("/cars.json").then(function (r) { if (!r.ok) throw 0; return r.json(); })).then(function (D) {
    all = D.cars.filter(function (c) { return c.price_usd && c.hp; });
    all.forEach(function (c) { by[c.id] = c; c.hay = plain([c.make, c.model, c.gen, c.years, c.category, c["class"], c.config, c.engine, c.origin, c.body, (c.tags || []).join(" ")].join(" ")); });
    var twins = {}; all.forEach(function (c) { var k = c.make + " " + c.model; twins[k] = (twins[k] || 0) + 1; });
    all.forEach(function (c) { c.title = c.model + (twins[c.make + " " + c.model] > 1 && c.gen ? " " + code(c.gen) : ""); });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { budgetSeen = es[es.length - 1].isIntersecting; dock(); }, { rootMargin: "-64px 0px 0px 0px" }).observe($("g-budget"));
    var link = fromAddress(), own = history.state && history.state.mine;
    if (link && !own && !same(link, mine)) { shared = link; track("garage-open-shared", { cars: link.cars.length, budget: link.budget }); }
    else { ui.pick = ui.first = !list(mine).length; address(); }
    render();
  }).catch(function () { root.innerHTML = '<p class="note">The cars didn\'t load. Refresh the page to try again.</p>'; });
})();
