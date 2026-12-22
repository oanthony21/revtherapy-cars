/* Rev.Therapy — The Car Vault behaviour. No libraries. */
(function () {
  "use strict";
  var B = document.body;
  var RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function track(name, data) { try { if (window.umami && umami.track) umami.track(name, data || {}); } catch (e) {} }

  /* ---------- nav, progress bar, reveal ---------- */
  var nav = $(".nav");
  $(".burger") && $(".burger").addEventListener("click", function () { nav.classList.toggle("open"); });
  var prog = $(".prog");
  function onScroll() {
    var h = document.documentElement, max = h.scrollHeight - h.clientHeight;
    if (prog) prog.style.transform = "scaleX(" + (max > 0 ? h.scrollTop / max : 0) + ")";
  }
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  if (!RM && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    $$(".sec .kicker, .sec .h, .card, .vs-card, .fact, .gal figure, .specs, .wins > div, .vote-row, .cmp").forEach(function (el) {
      el.classList.add("rv"); io.observe(el);
    });
  }

  /* ---------- subscribe popup ---------- */
  var pop;
  $$("[data-sub]").forEach(function (b) {
    b.addEventListener("click", function () {
      var url = b.getAttribute("data-sub");
      if (!pop) {
        pop = document.createElement("div"); pop.className = "pop"; pop.hidden = true;
        pop.innerHTML = '<div class="pop-box"><button class="lb-x" type="button" aria-label="Close">&times;</button><iframe title="Subscribe" src="about:blank"></iframe></div>';
        document.body.appendChild(pop);
        pop.addEventListener("click", function (ev) { if (ev.target === pop || ev.target.classList.contains("lb-x")) pop.hidden = true; });
      }
      var f = $("iframe", pop);
      if (f.getAttribute("src") === "about:blank") f.src = url + (url.indexOf("?") < 0 ? "?" : "&") + "embed=1";
      pop.hidden = false; track("subscribe-open", { page: location.pathname });
    });
  });

  /* ---------- videos: load when visible, reload button ---------- */
  var vids = $$(".vid iframe");
  function loadVid(f) { if (f.getAttribute("src") === "about:blank") f.src = f.getAttribute("data-src"); }
  if ("IntersectionObserver" in window) {
    var vo = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { loadVid(x.target); vo.unobserve(x.target); } });
    }, { rootMargin: "300px" });
    vids.forEach(function (f) { vo.observe(f); });
  } else vids.forEach(loadVid);
  $$(".vid-re").forEach(function (b) {
    b.addEventListener("click", function () {
      var f = $("iframe", b.parentNode); f.src = "about:blank";
      setTimeout(function () { f.src = f.getAttribute("data-src"); }, 60); track("video-reload");
    });
  });

  /* ---------- gallery lightbox ---------- */
  var lb = $(".lb");
  $$(".zoom").forEach(function (z) {
    z.addEventListener("click", function () {
      $("img", lb).src = z.getAttribute("data-full"); $("p", lb).innerHTML = z.getAttribute("data-cap");
      lb.hidden = false; track("gallery-open", { page: location.pathname });
    });
  });
  if (lb) {
    lb.addEventListener("click", function (ev) { if (ev.target.tagName !== "A") lb.hidden = true; });
    addEventListener("keydown", function (ev) { if (ev.key === "Escape") { lb.hidden = true; if (pop) pop.hidden = true; } });
  }

  $$("a[data-wall]").forEach(function (a) { a.addEventListener("click", function () { track("wallpaper-click", { name: a.getAttribute("data-wall"), page: location.pathname }); }); });

  /* ---------- vault index: search + make filter ---------- */
  var q = $("#q"), grid = $("#grid");
  if (q && grid) {
    var make = "", cards = $$(".card", grid), count = $("#count"), empty = $(".empty");
    var filter = function () {
      var words = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean), n = 0;
      cards.forEach(function (c) {
        var hay = c.getAttribute("data-search"), ok = (!make || c.getAttribute("data-make") === make) &&
          words.every(function (w) { return hay.indexOf(w) >= 0; });
        c.hidden = !ok; if (ok) n++;
      });
      count.textContent = n + (n === 1 ? " car" : " cars"); empty.hidden = n > 0;
    };
    q.addEventListener("input", filter);
    // brand chips + the "All brands" panel. A brand without its own chip shows its name on the panel button.
    var row = $("#makes"), panel = $("#brands"), more = $("#more"), label = $("span", more);
    var open = function (on) { panel.hidden = !on; more.setAttribute("aria-expanded", on); };
    var pick = function (m, name) {
      var chip = null;
      make = m;
      $$("[data-make]", row).forEach(function (x) { var on = x.getAttribute("data-make") === m; x.classList.toggle("on", on); if (on) chip = x; });
      $$("a", panel).forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-make") === m); });
      more.classList.toggle("on", !chip); label.textContent = chip ? label.getAttribute("data-all") : name;
      open(false); filter(); track("filter", { make: m || "all" });
    };
    more.addEventListener("click", function () { open(panel.hidden); });
    $$("[data-make]", row).forEach(function (x) { x.addEventListener("click", function () { pick(x.getAttribute("data-make")); }); });
    $$("a", panel).forEach(function (x) {
      x.addEventListener("click", function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;   // open in a new tab as usual
        ev.preventDefault(); pick(x.getAttribute("data-make"), x.firstChild.textContent); more.focus();
      });
    });
    panel.addEventListener("keydown", function (ev) { if (ev.key === "Escape") { open(false); more.focus(); } });
  }

  /* ---------- My Garage: the saved cars, the menu counter, the button on car pages ----------
     Saved on this device as {cars:[{id,own}], budget}. budget 0 = no limit. */
  var GKEY = "rt-garage", gMem = null;
  function gClean(d) {
    var seen = {}, cars = [];
    ((d && Array.isArray(d.cars)) ? d.cars : []).forEach(function (c) {
      if (c && typeof c.id === "string" && !seen[c.id]) { seen[c.id] = 1; cars.push({ id: c.id, own: !!c.own }); }
    });
    var b = d ? +d.budget : NaN;
    return { cars: cars, budget: b >= 0 && isFinite(b) ? b : 1000000 };
  }
  function gRead() {
    var raw = store(GKEY), d = null;
    if (raw) { try { d = JSON.parse(raw); } catch (e) {} }
    return gClean(d || gMem);
  }
  function gWrite(g) { gMem = gClean(g); store(GKEY, JSON.stringify(gMem)); gPaint(); }
  function gPaint() {
    var g = gRead(), n = g.cars.length, badge = $(".g-n");
    if (badge) { badge.textContent = n; badge.hidden = !n; }
    $$("[data-garage]").forEach(function (b) {
      var id = b.getAttribute("data-garage"), inside = g.cars.some(function (c) { return c.id === id; });
      b.classList.toggle("added", inside);
      b.textContent = inside ? "In my Garage. Open it" : "+ Add to my Garage";
    });
  }
  $$("[data-garage]").forEach(function (b) {
    b.addEventListener("click", function () {
      var id = b.getAttribute("data-garage"), g = gRead();
      if (g.cars.some(function (c) { return c.id === id; })) { location.href = "/garage/"; return; }
      g.cars.push({ id: id, own: false }); gWrite(g); track("garage-add", { car: id, from: "car-page" });
    });
  });
  addEventListener("pageshow", gPaint); addEventListener("storage", function (ev) { if (ev.key === GKEY) gPaint(); });
  gPaint();
  window.RTGarage = { read: gRead, write: gWrite, esc: esc, track: track };

  /* ---------- voting (same Google Sheet counter as the homepage) ---------- */
  var API = B.getAttribute("data-vote-api");
  function voteApi(id, side) {
    var u = API + (API.indexOf("?") < 0 ? "?" : "&") + "battle=" + encodeURIComponent(id) + (side ? "&side=" + side : "");
    return fetch(u).then(function (r) { return r.json(); }).then(function (d) {
      var a = +d.a || 0, b = +d.b || 0; if (!isFinite(a) || !isFinite(b)) throw new Error("bad data"); return { a: a, b: b };
    });
  }
  function initVote(box) {
    var id = box.getAttribute("data-vote"), key = "rtv:" + id, note = $(".vote-note", box), btns = $$("button[data-side]", box), busy = false;
    function show(side, t) {
      box.classList.add("voted");
      var total = t ? t.a + t.b : 0;
      btns.forEach(function (b) {
        var sd = b.getAttribute("data-side"), mine = sd === side;
        var pct = total ? Math.round(t[sd] * 100 / total) : (mine ? 100 : 0);
        b.classList.toggle("mine", mine);
        $(".pct", b).textContent = total ? pct + "%" + (mine ? " · your pick" : "") : (mine ? "Your pick" : "");
        setTimeout(function () { $(".bar", b).style.width = pct + "%"; }, 30);
      });
      note.textContent = total ? total.toLocaleString("en-US") + " vote" + (total > 1 ? "s" : "") + " so far." : "Thanks for voting.";
    }
    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        var sd = b.getAttribute("data-side"), prev = store(key);
        if (busy) return;
        if (prev === "a" || prev === "b") { if (API) voteApi(id).then(function (t) { show(prev, t); }, function () { show(prev); }); else show(prev); return; }
        store(key, sd); track("vote", { battle: id, side: sd });
        if (!API) { show(sd); return; }
        busy = true; note.textContent = "Counting your vote…";
        voteApi(id, sd).then(function (t) { show(sd, t); }, function () { show(sd); }).then(function () { busy = false; });
      });
    });
    var prev = store(key);
    if (prev === "a" || prev === "b") { show(prev); if (API) voteApi(id).then(function (t) { show(prev, t); }, function () {}); }
  }
  $$(".vote[data-vote]").forEach(initVote);

  /* ---------- compare tool ---------- */
  var form = $("#cmp-form"), out = $("#cmp-out");
  if (form && out) {
    fetch("/cars.json").then(function (r) { return r.json(); }).then(function (D) {
      var by = {}; D.cars.forEach(function (c) { by[c.id] = c; });
      var p = new URLSearchParams(location.search), sa = form.elements.a, sb = form.elements.b;
      sa.value = by[p.get("a")] ? p.get("a") : D.cars[0].id;
      sb.value = by[p.get("b")] && p.get("b") !== sa.value ? p.get("b") : (D.cars.filter(function (c) { return c.id !== sa.value; })[0] || D.cars[0]).id;
      function row(label, a, b, ka, kb, better) {
        var wa = "", wb = "";
        if (better && ka != null && kb != null && Math.abs(ka - kb) > 1e-6) { if ((ka > kb) === (better === "hi")) wa = " win"; else wb = " win"; }
        return '<tr><td class="ca' + wa + '">' + esc(a || "—") + "</td><th>" + label + '</th><td class="cb' + wb + '">' + esc(b || "—") + "</td></tr>";
      }
      function render(push) {
        var A = by[sa.value], Bc = by[sb.value];
        if (A.id === Bc.id) { out.innerHTML = '<p class="note">Pick two different cars.</p>'; return; }
        var pair = D.comparisons[A.id + "|" + Bc.id], flip = !pair && D.comparisons[Bc.id + "|" + A.id];
        var ed = pair || flip, vid = ed ? ed.vote : "vault-cmp:" + [A.id, Bc.id].sort().join("|");
        // a vote id always counts side "a" for the same car, whatever order the visitor picked them in
        var firstId = ed ? (pair ? A.id : Bc.id) : [A.id, Bc.id].sort()[0];
        var sideOf = function (c) { return c.id === firstId ? "a" : "b"; };
        out.innerHTML =
          '<div class="vs-imgs" style="margin-bottom:26px"><img src="' + esc(A.img) + '" alt=""><img src="' + esc(Bc.img) + '" alt=""><i>VS</i></div>' +
          '<h2 class="h">' + esc(A.name) + ' <span>vs</span> ' + esc(Bc.name) + "</h2>" +
          '<table class="cmp"><thead><tr><th class="ca">' + esc(A.name) + '</th><th></th><th class="cb">' + esc(Bc.name) + "</th></tr></thead><tbody>" +
          row("Power", A.power, Bc.power, A.ps, Bc.ps, "hi") + row("Torque", A.torque, Bc.torque, A.nm, Bc.nm, "hi") +
          row("0–100 km/h", A.zero100, Bc.zero100, A.z, Bc.z, "lo") + row("Top speed", A.top, Bc.top, A.kmh, Bc.kmh, "hi") +
          row("Engine", A.engine, Bc.engine) + row("Transmission", A.transmission, Bc.transmission) +
          row("Drivetrain", A.drivetrain, Bc.drivetrain) + row("Layout", A.layout, Bc.layout) + row("Production", A.years, Bc.years) +
          "</tbody></table>" +
          '<p class="note">Highlighted = better number. — means no official figure. Power and torque marked ≈ are converted.</p>' +
          '<div class="row" style="margin:20px 0 50px">' + (ed ? '<a class="btn" href="' + esc(ed.url) + '">Read our full comparison</a>' : "") +
          '<a class="btn ghost" href="' + esc(A.url) + '">' + esc(A.model) + ' page</a><a class="btn ghost" href="' + esc(Bc.url) + '">' + esc(Bc.model) + " page</a>" +
          '<button class="btn ghost" type="button" id="share">Copy link</button></div>' +
          '<div class="vote" data-vote="' + esc(vid) + '"><div class="kicker">Your call</div><h2 class="h">Which one would you take?</h2><div class="vote-row">' +
          [A, Bc].map(function (c, i) {
            return '<button type="button" data-side="' + sideOf(c) + '"><img src="' + esc(c.img) + '" alt=""><b>' + esc(c.name) + '</b><span class="pct"></span><i class="bar"></i></button>' + (i ? "" : '<span class="vs">VS</span>');
          }).join("") + '</div><p class="vote-note">Tap a car to vote. One vote per visitor.</p></div>';
        initVote($(".vote", out));
        var url = "/compare/?a=" + encodeURIComponent(A.id) + "&b=" + encodeURIComponent(Bc.id);
        history.replaceState(null, "", url);
        document.title = A.name + " vs " + Bc.name + " | The Car Vault";
        $("#share").addEventListener("click", function () {
          var full = location.origin + url, btn = this;
          (navigator.clipboard ? navigator.clipboard.writeText(full) : Promise.reject()).then(function () { btn.textContent = "Link copied"; }, function () { prompt("Copy this link:", full); });
          track("compare-share", { a: A.id, b: Bc.id });
        });
        if (push) track("compare", { a: A.id, b: Bc.id });
      }
      sa.addEventListener("change", function () { render(true); });
      sb.addEventListener("change", function () { render(true); });
      render(false);
    }, function () { out.innerHTML = '<p class="note">The comparison data didn\'t load. Refresh the page to try again.</p>'; });
  }

  /* ---------- garage gear strip (from products.js) ---------- */
  var gearSec = $(".gear-sec"), src = B.getAttribute("data-products");
  if (gearSec && src) {
    var sc = document.createElement("script"); sc.src = src; sc.async = true;
    sc.onload = function () {
      var list = typeof RT_PRODUCTS !== "undefined" ? RT_PRODUCTS : window.RT_PRODUCTS;
      var picks = []; try { picks = JSON.parse(B.getAttribute("data-gear") || "[]"); } catch (e) {}
      var items = picks.map(function (n) { return (list || []).filter(function (p) { return p.name === n; })[0]; }).filter(Boolean);
      if (!items.length) return;
      $(".gear", gearSec).innerHTML = items.map(function (p) {
        return '<div class="g"><div class="g-img"><img src="' + esc(p.img) + '" alt="' + esc(p.name) + '" loading="lazy"></div><div class="g-b">' +
          "<small>" + esc(p.badge || p.group) + "</small><h3>" + esc(p.name) + "</h3><p>" + esc(p.hook) + "</p>" +
          '<a class="btn" href="' + esc(p.url) + '" target="_blank" rel="sponsored noopener" data-product="' + esc(p.name) + '">View on Amazon' + (p.price ? " · " + esc(p.price) : "") + "</a></div></div>";
      }).join("");
      gearSec.hidden = false;
      $$("a[data-product]", gearSec).forEach(function (a) {
        a.addEventListener("click", function () { track("amazon-click", { product: a.getAttribute("data-product"), page: location.pathname }); });
      });
    };
    document.head.appendChild(sc);
  }
})();
