/* Rev.Therapy — My Garage (/garage/). No libraries. Needs vault.js first (RTGarage: the saved cars).

   A garage is {cars:[{id,own}], budget}. It is saved on the device AND written in the address:
     /garage/?d=<dream ids>&o=<owned ids>&b=<budget>      ids joined with "."
   The link people share is /garage/<budget key>/<most expensive car>/?... : the same page, but build.py gives it that
   car's photo and a title for the Facebook preview.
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
  var CLASSES = [["hypercar", "Hypercars"], ["supercar", "Supercars"], ["sports-car", "Sports cars"], ["muscle", "Muscle"], ["gt", "GT"],
    ["saloon", "Saloons"], ["hot-hatch", "Hot hatches"], ["suv", "SUVs"], ["pickup", "Pickups"], ["estate", "Estates"], ["family", "Family"], ["city", "City"]];
  var MAX_IN_IMAGE = 9, STEP = 8;

  var by = {}, all = [], mine = G.read(), shared = null;
  var ui = { pick: false, panel: "", tab: "all", cls: "", fits: false, show: STEP };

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
    return PAGE + (dream.length ? SHARE_KEYS[g.budget] || "any" : "own") + "/" + star.id + "/" + query(g);
  }
  function fromAddress() {
    var p = new URLSearchParams(location.search), seen = {}, cars = [];
    [["d", false], ["o", true]].forEach(function (x) {
      (p.get(x[0]) || "").split(".").forEach(function (id) { if (by[id] && !seen[id]) { seen[id] = 1; cars.push({ id: id, own: x[1] }); } });
    });
    var b = p.get("b"), n = b === null || b === "" ? NaN : +b;
    return cars.length ? { cars: cars, budget: n >= 0 && isFinite(n) ? n : 1000000 } : null;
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
    /* title and main buttons */
    if (shared) {
      $("g-title").innerHTML = g.budget ? "Built with <span>" + budgetName(g.budget) + "</span>" : "A shared <span>garage</span>";
      $("g-tag").textContent = g.budget ? "Someone sent you their dream garage. Think you can do better with the same money?" : "Someone sent you their dream garage. What would yours look like?";
      $("g-main").innerHTML = btn("build", mine.cars.length ? "Open my garage" : "Build mine") + btn("keep", "Keep this one", "btn ghost");
    } else {
      $("g-title").innerHTML = "My <span>Garage</span>";
      $("g-tag").textContent = "Pick your dream cars from the Vault, stay on budget, then show it to your friends.";
      $("g-main").innerHTML = btn("pick", ui.pick ? "Done" : "+ Add a car", "btn", ' aria-expanded="' + ui.pick + '"') + (cars.length ? btn("share", "Share", "btn ghost") : "");
    }

    /* numbers */
    var makes = {}; cars.forEach(function (c) { makes[c.make] = 1; });
    $("g-stats").innerHTML = [[cars.length, cars.length === 1 ? "car" : "cars"], [int(sum(cars, "hp")) + " hp", "combined power"],
      [Object.keys(makes).length, Object.keys(makes).length === 1 ? "brand" : "brands"], [short(sum(cars, "price_usd")), "estimated value"]]
      .map(function (x) { return "<div><b>" + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("");
    $("g-stats").hidden = !cars.length;

    /* budget */
    var spent = sum(dream, "price_usd"), left = g.budget - spent;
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
    }).join("") + "</div>" : "<span></span>") + (cars.length && !shared ? btn("empty", "Empty the garage", "g-t") : "");
    $("g-bar").hidden = !cars.length;

    /* cars */
    var shown = cars.filter(function (c) { return ui.tab === "all" || (ui.tab === "own") === c.own; });
    root.innerHTML = shown.length ? shown.map(function (c) {
      var id = esc(c.id), n = esc(c.make + " " + c.model), other = cars.filter(function (x) { return x.id !== c.id; })[0];
      return '<article class="g-car"><a href="' + esc(c.url) + '" class="g-img2"><img src="' + esc(c.img) + '" alt="' + n + '" loading="lazy"><em class="' + (c.own ? "own" : "") + '">' + (c.own ? "Owned" : "Dream car") + "</em></a>" +
        '<div class="g-cb"><small>' + esc(label(c)) + '</small><h3><a href="' + esc(c.url) + '">' + esc(c.model) + "</a></h3><p>" + esc(c.engine) + "</p>" +
        "<div><b>" + int(c.hp) + " hp</b><b>" + usd(c.price_usd) + "</b></div></div>" +
        (shared ? "" : '<div class="g-ca">' + btn("own", c.own ? "Dream car" : "I own it", "g-t", ' data-id="' + id + '" aria-label="' + (c.own ? "Move " + n + " to dream cars" : "I own the " + n) + '"') +
          '<a class="g-t" href="/compare/?a=' + id + (other ? "&amp;b=" + esc(other.id) : "") + '">Compare</a>' + btn("remove", "Remove", "g-t", ' data-id="' + id + '" aria-label="Remove ' + n + '"') + "</div>") + "</article>";
    }).join("") : '<div class="g-empty"><h2>Your garage is empty</h2><p>Which car goes in first?</p>' + (ui.pick ? "" : btn("pick", "Add a car")) + "</div>";

    $("g-credits").textContent = cars.length ? cars.map(function (c) { return c.make + " " + c.model + ": " + (c.photo_by || "see the car's page"); }).join(". ") + ". Photos from Wikimedia Commons, cropped." : "";
    document.querySelector(".g-credits").hidden = !cars.length;

    $("g-pick").hidden = shared || !ui.pick;
    if (ui.pick && !shared) results();
    if (key) {
      var k = key.split("|"), els = document.querySelectorAll('[data-act="' + k[0] + '"]'), hit = null;
      for (var i = 0; i < els.length; i++) if ((els[i].getAttribute("data-id") || "") === k[1]) hit = els[i];
      hit = hit || document.querySelector('#g-main [data-act]'); if (hit) hit.focus({ preventScroll: true });
    }
  }

  /* ---------- search ---------- */
  function results() {
    var words = plain($("g-q").value).trim().split(/\s+/).filter(Boolean), has = {};
    mine.cars.forEach(function (c) { has[c.id] = 1; });
    var left = mine.budget - sum(dreams(list(mine)), "price_usd");
    if (!mine.budget) ui.fits = false;
    var hits = all.filter(function (c) {
      return !has[c.id] && (!ui.cls || c["class"] === ui.cls) && (!ui.fits || c.price_usd <= left) && words.every(function (w) { return c.hay.indexOf(w) >= 0; });
    });
    $("g-count").textContent = hits.length + (hits.length === 1 ? " car" : " cars");
    $("g-chips").innerHTML = (mine.budget ? '<button type="button" class="chip' + (ui.fits ? " on" : "") + '" data-act="fits" aria-pressed="' + ui.fits + '">Fits my budget</button>' : "") +
      '<button type="button" class="chip' + (ui.cls ? "" : " on") + '" data-act="cls" data-id="" aria-pressed="' + !ui.cls + '">All types</button>' +
      CLASSES.filter(function (k) { return all.some(function (c) { return c["class"] === k[0]; }); }).map(function (k) {
        return '<button type="button" class="chip' + (ui.cls === k[0] ? " on" : "") + '" data-act="cls" data-id="' + k[0] + '" aria-pressed="' + (ui.cls === k[0]) + '">' + k[1] + "</button>";
      }).join("");
    $("g-results").innerHTML = hits.slice(0, ui.show).map(function (c) {
      var id = ' data-id="' + esc(c.id) + '"', n = esc(c.make + " " + c.model);
      return '<div class="g-r"><img src="' + esc(c.img) + '" alt="" loading="lazy"><div><b>' + n + "</b><span>" + esc([c.years, int(c.hp) + " hp", usd(c.price_usd)].join(" · ")) + "</span></div>" +
        '<div class="g-rb">' + btn("add", "Add", "btn", id + ' aria-label="Add ' + n + ' as a dream car"') + btn("addown", "I own it", "btn ghost", id + ' aria-label="Add ' + n + ', I own it"') + "</div></div>";
    }).join("") + (hits.length > ui.show ? btn("more", "Show more cars", "g-t") : "") +
      (hits.length ? "" : '<p class="note">' + (ui.fits ? "Nothing left in the Vault for " + (left > 0 ? usd(left) : "that budget") + " with this search." : "No car matches that search.") + "</p>");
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
        var name = c.model.length > 20 ? c.model.replace(/\s*\(.*\)/, "") : c.model;
        x.fillStyle = "#fff"; x.fillText(fit(name, fs, w - pw - 18, 22), X, Y + ih + cap - 14);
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
  function panel(name) {
    ui.panel = name;
    if (name === "share") openShare();
    else if (name === "empty") $("g-panel").innerHTML = '<div class="g-ask"><p>Remove all ' + mine.cars.length + " cars?</p>" + btn("empty-yes", "Yes, empty it") + btn("close", "Cancel", "btn ghost") + "</div>";
    else if (name === "keep") $("g-panel").innerHTML = '<div class="g-ask"><p>This replaces the ' + mine.cars.length + (mine.cars.length === 1 ? " car" : " cars") + " in your own garage.</p>" + btn("keep-yes", "Replace mine") + btn("close", "Cancel", "btn ghost") + "</div>";
    else $("g-panel").innerHTML = "";
  }

  /* ---------- clicks ---------- */
  function change() { save(); if (ui.panel) panel(""); render(); }
  function addCar(id, own) { mine.cars.push({ id: id, own: own }); track("garage-add", { car: id, from: "garage", own: own }); change(); }
  var acts = {
    pick: function () { ui.pick = !ui.pick; panel(""); ui.show = STEP; render(); if (ui.pick && matchMedia("(hover:hover)").matches) $("g-q").focus(); },
    add: function (id) { addCar(id, false); }, addown: function (id) { addCar(id, true); },
    more: function () { ui.show += 16; results(); },
    cls: function (id) { ui.cls = id; ui.show = STEP; results(); },
    fits: function () { ui.fits = !ui.fits; ui.show = STEP; results(); },
    remove: function (id) { mine.cars = mine.cars.filter(function (c) { return c.id !== id; }); if (!mine.cars.length) ui.pick = true; track("garage-remove", { car: id }); change(); },
    own: function (id) { mine.cars.forEach(function (c) { if (c.id === id) c.own = !c.own; }); change(); },
    budget: function (b) { mine.budget = +b; track("garage-budget", { budget: +b }); change(); },
    tab: function (t) { ui.tab = t; render(); },
    empty: function () { panel("empty"); $("g-panel").scrollIntoView({ block: "center" }); },
    "empty-yes": function () { mine.cars = []; ui.pick = true; change(); },
    share: function () { if (ui.panel === "share") { panel(""); return; } ui.pick = false; panel("share"); render(); track("garage-share", { kind: "open", cars: mine.cars.length, budget: mine.budget }); },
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
    build: function () { if (!mine.cars.length) { mine.budget = shared.budget; ui.pick = true; } track("garage-build-mine", { had: mine.cars.length }); shared = null; panel(""); ui.tab = "all"; save(); render(); scrollTo(0, 0); },
    keep: function () { if (mine.cars.length) panel("keep"); else acts["keep-yes"](); },
    "keep-yes": function () { mine = shared; shared = null; ui.pick = false; track("garage-keep"); change(); }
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
    var link = fromAddress(), own = history.state && history.state.mine;
    if (link && !own && !same(link, mine)) { shared = link; track("garage-open-shared", { cars: link.cars.length, budget: link.budget }); }
    else { ui.pick = !list(mine).length; address(); }
    render();
  }).catch(function () { root.innerHTML = '<p class="note">The cars didn\'t load. Refresh the page to try again.</p>'; });
})();
