/* Chronicle: the archive of the universe. Load after app.js.
   Reads the global `stars`; writes only to chronicle/{starId}: { tags, fav, visitedAt, order }. */
(function () {
  "use strict";
  var SUGGESTED = ["Love", "Memories", "Important", "Funny", "Letters", "Special"];
  var VIEWS = [["time", "Timeline"], ["all", "All stars"], ["fav", "Favourites"], ["recent", "Recent"]];
  var SORTS = [["new", "newest"], ["old", "oldest"], ["az", "a – z"], ["visited", "visited"], ["custom", "my order"]];
  var TYPES = [["memory", "memory"], ["celestial", "celestial"], ["nebula", "birthday nebula"], ["origin", "origin"]];
  var HOLDS = [["image", "photos"], ["audio", "voice"], ["any", "any attachment"]];
  var meta = new Map(), fs = null, unsub = null, root = null, ui = {}, opener = null, hideTimer = 0;
  var view = "time", sort = "new", q = "", F = blank();

  function blank() { return { tags: new Set(), types: new Set(), holds: new Set(), fav: false, from: "", to: "" }; }
  function h(tag, cls, text, on) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (tag === "button") e.type = "button";
    if (on) e.addEventListener("click", on);
    return e;
  }
  function chip(text, pressed, on, cls) {
    var b = h("button", cls || "ch-chip", text, on);
    b.setAttribute("aria-pressed", String(!!pressed));
    return b;
  }
  function m(id) { return meta.get(id) || {}; }
  function tagsOf(id) { return m(id).tags || []; }
  function time(s) {
    if (s.id === "bigbang") return new Date(2025, 0, 2).getTime();
    var t = s.timestamp;
    return t && t.toMillis ? t.toMillis() : Number(t) || 0;
  }
  function types(s) {
    if (s.type !== "memory") return ["origin"];
    var out = [];
    if (s.isCelestial) out.push("celestial");
    if (s.birthdayNebula) out.push("nebula");
    return out.length ? out : ["memory"];
  }
  function holds(s, kind) { return (s.media || []).some(function (x) { return kind === "any" || x.kind === kind; }); }
  function allTags() {
    var set = new Set();
    stars.forEach(function (s) { tagsOf(s.id).forEach(function (t) { set.add(t); }); });
    return Array.from(set).sort(function (a, b) { return a.localeCompare(b); });
  }

  /* ── Firestore ── */
  function ready() {
    if (!fs) fs = loadFirestore();
    return fs;
  }
  function subscribe() {
    if (unsub || !window._firebase) return;
    unsub = function () {};
    ready().then(function (f) {
      unsub = f.onSnapshot(f.collection(window._firebase.db, "chronicle"), function (snap) {
        meta = new Map();
        snap.forEach(function (d) { meta.set(d.id, d.data()); });
        warn("");
        render(); renderTools();
      }, function (err) {
        console.error("Chronicle:", err);
        unsub = null;
        warn("tags and favourites can't be read. check the chronicle rule in Firestore.");
      });
    }).catch(function (err) { console.error(err); unsub = null; fs = null; });
  }
  function warn(text) {
    if (ui.warn) ui.warn.textContent = text;
    if (ui.toolWarn) ui.toolWarn.textContent = text;
  }
  function failed(err) { console.error("Chronicle save:", err); warn("that change wasn't saved."); }
  function save(id, make) {
    return ready().then(function (f) {
      return f.setDoc(f.doc(window._firebase.db, "chronicle", id), make(f), { merge: true });
    }).catch(failed);
  }
  function toggleFav(id) { var v = !m(id).fav; save(id, function () { return { fav: v }; }); }
  function addTag(id, raw) {
    var t = String(raw).trim().replace(/\s+/g, " ").slice(0, 24);
    if (!t) return;
    var same = allTags().concat(SUGGESTED).find(function (x) { return x.toLowerCase() === t.toLowerCase(); });
    if (tagsOf(id).length >= 12) return warn("a star can hold 12 tags.");
    save(id, function (f) { return { tags: f.arrayUnion(same || t) }; });
  }
  function dropTag(id, t) { save(id, function (f) { return { tags: f.arrayRemove(t) }; }); }
  function move(list, i, step) {
    var j = i + step;
    if (j < 0 || j >= list.length) return;
    var next = list.slice();
    next.splice(j, 0, next.splice(i, 1)[0]);
    ready().then(function (f) {
      for (var at = 0; at < next.length; at += 400) {
        var batch = f.writeBatch(window._firebase.db);
        next.slice(at, at + 400).forEach(function (s, k) {
          if (m(s.id).order !== at + k) batch.set(f.doc(window._firebase.db, "chronicle", s.id), { order: at + k }, { merge: true });
        });
        batch.commit().catch(failed);
      }
    }).catch(failed);
  }

  /* ── selection ── */
  function matches(s) {
    var tags = tagsOf(s.id);
    if (q) {
      var text = [s.title || "untitled memory", s.memory, s.creator, s.createdAt, tags.join(" "), types(s).join(" "),
        (s.media || []).map(function (x) { return x.cap || ""; }).join(" "),
        window.ChrCon && ChrCon.nameFor(s.id) || ""].join(" ").toLowerCase();
      if (!q.split(/\s+/).every(function (w) { return text.indexOf(w) >= 0; })) return false;
    }
    if ((F.fav || view === "fav") && !m(s.id).fav) return false;
    if (view === "recent" && !m(s.id).visitedAt) return false;
    if (!Array.from(F.tags).every(function (t) { return tags.indexOf(t) >= 0; })) return false;
    if (F.types.size && !types(s).some(function (t) { return F.types.has(t); })) return false;
    if (!Array.from(F.holds).every(function (k) { return holds(s, k); })) return false;
    if (F.from && time(s) < new Date(F.from + "T00:00:00").getTime()) return false;
    if (F.to && time(s) > new Date(F.to + "T23:59:59.999").getTime()) return false;
    return true;
  }
  function ordered(list) {
    var how = view === "recent" ? "visited" : view === "time" && sort !== "old" ? "new" : sort;
    var newest = function (a, b) { return time(b) - time(a); };
    var rank = function (s) { var o = m(s.id).order; return o == null ? 1e12 : o; };
    return list.sort({
      new: newest,
      old: function (a, b) { return time(a) - time(b); },
      az: function (a, b) { return (a.title || "Untitled memory").localeCompare(b.title || "Untitled memory"); },
      visited: function (a, b) { return (m(b.id).visitedAt || 0) - (m(a.id).visitedAt || 0) || newest(a, b); },
      custom: function (a, b) { return rank(a) - rank(b) || newest(a, b); }
    }[how]);
  }

  /* ── drawing ── */
  function row(s, i, list, movable) {
    var li = h("li", "ch-star");
    li.dataset.color = s.color || "white";
    li.style.setProperty("--i", Math.min(i, 12));
    var open = h("button", "ch-open", null, function () { openMemoryModal(s, true); });
    var when = time(s) ? new Date(time(s)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
    var marks = [when];
    if (holds(s, "image")) marks.push("photo");
    if (holds(s, "audio")) marks.push("voice");
    open.append(h("span", "ch-name", s.title || "Untitled memory"), h("span", "ch-date", marks.join(" · ")),
      h("span", "ch-text", (s.memory || "").slice(0, 180)));
    var side = h("div", "ch-side");
    var fav = chip(m(s.id).fav ? "✦" : "✧", m(s.id).fav, function () { toggleFav(s.id); }, "ch-fav");
    fav.setAttribute("aria-label", "favourite");
    side.append(fav);
    if (movable) {
      [["↑", -1, "move earlier"], ["↓", 1, "move later"]].forEach(function (d) {
        var b = h("button", "ch-move", d[0], function () { move(list, i, d[1]); });
        b.setAttribute("aria-label", d[2]);
        side.append(b);
      });
    }
    li.append(open, side);
    var tags = tagsOf(s.id);
    if (tags.length) {
      var box = h("div", "ch-tags");
      tags.forEach(function (t) { box.append(chip(t, F.tags.has(t), function () { flip(F.tags, t); }, "ch-tag")); });
      li.append(box);
    }
    return li;
  }
  function flip(set, v) { if (!set.delete(v)) set.add(v); refresh(); }
  function count() { return F.tags.size + F.types.size + F.holds.size + (F.fav ? 1 : 0) + (F.from ? 1 : 0) + (F.to ? 1 : 0); }
  function group(label, items) {
    var g = h("div", "ch-group");
    g.append(h("span", "ch-label", label));
    g.append.apply(g, items);
    return g;
  }
  function drawControls() {
    ui.tabs.replaceChildren.apply(ui.tabs, VIEWS.map(function (v) {
      return chip(v[1], view === v[0], function () { view = v[0]; refresh(true); }, "ch-tab");
    }));
    var sorts = view === "recent" ? [] : view === "time" ? SORTS.slice(0, 2) : SORTS;
    ui.sortbox.hidden = !sorts.length;
    var current = view === "time" && sort !== "old" ? "new" : sort;
    ui.sorts.replaceChildren.apply(ui.sorts, sorts.map(function (o) {
      return chip(o[1], current === o[0], function () { sort = o[0]; refresh(true); }, "ch-sort");
    }));
    var n = count();
    ui.refine.textContent = n ? "refine · " + n : "refine";
    ui.clear.hidden = !n && !q;
    var pick = function (list, set) {
      return list.map(function (o) { return chip(o[1], set.has(o[0]), function () { flip(set, o[0]); }); });
    };
    var tags = allTags().map(function (t) { return [t, t]; });
    var date = function (key, label) {
      var i = h("input");
      i.type = "date"; i.value = F[key]; i.setAttribute("aria-label", label);
      i.addEventListener("change", function () { F[key] = i.value; refresh(); });
      return i;
    };
    ui.panel.replaceChildren(
      group("tags", tags.length ? pick(tags, F.tags) : [h("span", "ch-note", "open a star to give it its first tag")]),
      group("kind", pick(TYPES, F.types)),
      group("holds", pick(HOLDS, F.holds).concat(chip("favourites", F.fav, function () { F.fav = !F.fav; refresh(); }))),
      group("between", [date("from", "from date"), date("to", "to date")]));
  }
  function render(fresh) {
    if (!root || !root.classList.contains("is-open")) return;
    var list = ordered(stars.filter(matches));
    var movable = view !== "time" && view !== "recent" && sort === "custom" && !q && !count() && view === "all";
    var out = [], year = null, month = null, ol = null;
    list.forEach(function (s, i) {
      if (view === "time") {
        var d = new Date(time(s)), y = d.getFullYear(), mo = d.toLocaleDateString("en-GB", { month: "long" });
        if (y !== year) { out.push(h("h3", "ch-year", String(y))); year = y; month = null; }
        if (mo !== month) { out.push(h("h4", "ch-month", mo)); month = mo; ol = null; }
      }
      if (!ol) { ol = h("ol", "ch-thread"); out.push(ol); }
      ol.append(row(s, i, list, movable));
    });
    if (!list.length) {
      out.push(h("p", "ch-empty", q || count() ? "no star answers to that. try fewer words or clear the refinements."
        : view === "fav" ? "nothing kept close yet. touch ✧ beside a star."
        : view === "recent" ? "stars you open will gather here." : "the sky is still quiet."));
    }
    ui.total.textContent = list.length === 1 ? "1 star" : list.length + " stars";
    ui.list.classList.toggle("is-fresh", !!fresh);
    ui.list.replaceChildren.apply(ui.list, out);
    if (fresh) ui.scroll.scrollTop = 0;
  }
  function refresh(fresh) { if (root) { drawControls(); render(fresh); } }

  function build() {
    root = h("div");
    root.id = "chronicle";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Chronicle");
    root.innerHTML = '<div class="ch-rings" aria-hidden="true"><i></i><i></i><i></i></div><div class="ch-frame">' +
      '<header class="ch-head"><h2>Chronicle</h2><p class="ch-total"></p>' +
      '<input class="ch-search" type="search" placeholder="search every star…" aria-label="Search stars" autocomplete="off">' +
      '<nav class="ch-tabs"></nav><div class="ch-sortbox"><span class="ch-label">order</span><div class="ch-sorts"></div></div><div class="ch-tools"></div>' +
      '<div class="ch-panel" hidden></div><p class="ch-warn" aria-live="polite"></p></header>' +
      '<main class="ch-scroll"><div class="ch-list"></div></main></div>';
    var $ = function (s) { return root.querySelector(s); };
    ui.total = $(".ch-total"); ui.tabs = $(".ch-tabs"); ui.sorts = $(".ch-sorts"); ui.sortbox = $(".ch-sortbox"); ui.panel = $(".ch-panel");
    ui.warn = $(".ch-warn"); ui.list = $(".ch-list"); ui.scroll = $(".ch-scroll"); ui.search = $(".ch-search");
    ui.refine = h("button", "ch-link", "refine", function () {
      ui.panel.hidden = !ui.panel.hidden;
      ui.refine.setAttribute("aria-expanded", String(!ui.panel.hidden));
    });
    ui.clear = h("button", "ch-link", "clear", function () { F = blank(); q = ui.search.value = ""; refresh(true); });
    $(".ch-tools").append(ui.refine, ui.clear);
    var x = h("button", "ch-close", "×", close);
    x.setAttribute("aria-label", "Close Chronicle");
    root.append(x);
    ui.search.addEventListener("input", function () { q = ui.search.value.trim().toLowerCase(); refresh(); });
    document.body.appendChild(root);
  }
  function open(from) {
    if (!root) build();
    clearTimeout(hideTimer);
    opener = from || null;
    var r = from && from.getBoundingClientRect();
    root.style.setProperty("--x", (r ? r.left + r.width / 2 : innerWidth / 2) + "px");
    root.style.setProperty("--y", (r ? r.top + r.height / 2 : innerHeight / 2) + "px");
    root.style.display = "block";
    void root.offsetWidth;
    root.classList.add("is-open");
    if (controlCentre) controlCentre.pause();
    subscribe();
    refresh(true);
    root.querySelector(".ch-close").focus({ preventScroll: true });
  }
  function close() {
    if (!root || !root.classList.contains("is-open")) return;
    root.classList.remove("is-open");
    hideTimer = setTimeout(function () {
      root.style.display = "none";
      if (controlCentre && ccPhase === "open") controlCentre.resume();
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    }, 650);
  }

  /* ── tags and favourite inside the existing star modal ── */
  var shown = null;
  function renderTools() {
    if (!shown || !ui.tools) return;
    var id = shown, mine = tagsOf(id);
    var fav = chip(m(id).fav ? "✦ favourite" : "✧ favourite", m(id).fav, function () { toggleFav(id); });
    var have = mine.map(function (t) {
      var wrap = h("span", "ch-owned");
      wrap.append(h("button", "ch-tag", t, function () {
        closeMemoryModal();
        open(opener);
        F = blank(); F.tags.add(t); view = "all"; q = ui.search.value = ""; refresh(true);
      }));
      var x = h("button", "ch-drop", "×", function () { dropTag(id, t); });
      x.setAttribute("aria-label", "remove tag " + t);
      wrap.append(x);
      return wrap;
    });
    var offer = SUGGESTED.concat(allTags()).filter(function (t, i, a) { return a.indexOf(t) === i && mine.indexOf(t) < 0; })
      .slice(0, 10).map(function (t) { return h("button", "ch-offer", "+ " + t, function () { addTag(id, t); }); });
    ui.chips.replaceChildren.apply(ui.chips, [fav].concat(have));
    ui.offers.replaceChildren.apply(ui.offers, offer);
  }
  function mountTools(star) {
    var card = document.querySelector("#memory-modal .modal-card");
    if (!card) return;
    if (!ui.tools) {
      ui.tools = h("div", "ch-modal-tools");
      ui.chips = h("div", "ch-tags");
      ui.offers = h("div", "ch-tags");
      var input = h("input");
      input.maxLength = 24; input.placeholder = "new tag, then enter";
      input.setAttribute("aria-label", "new tag"); input.enterKeyHint = "done";
      input.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" || !shown) return;
        e.preventDefault();
        addTag(shown, input.value);
        input.value = "";
      });
      var more = h("details");
      more.append(h("summary", null, "add a tag"), input, ui.offers);
      ui.toolWarn = h("p", "ch-warn");
      ui.tools.append(ui.chips, more, ui.toolWarn);
      card.appendChild(ui.tools);
    }
    if (shown !== star.id) ui.tools.querySelector("details").open = false;
    shown = star.id;
    renderTools();
  }

  /* ── hooks into the existing app (no edits to app.js) ── */
  var openStar = window.openMemoryModal;
  window.openMemoryModal = function (star, fromArchive) {
    openStar.apply(this, arguments);
    if (openModalStar !== star || !memModalOpen) return;     // the app declined to open it
    var over = !!root && root.classList.contains("is-open");
    document.getElementById("memory-modal").classList.toggle("from-chronicle", over);
    mountTools(star);
    subscribe();
    save(star.id, function () { return { visitedAt: Date.now() }; });
  };
  var starsChanged = window.refreshOpenModalStar;
  window.refreshOpenModalStar = function () {             // runs after every stars snapshot
    starsChanged.apply(this, arguments);
    subscribe();
    render();
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".cc-chronicle");
    if (b) open(b);
  });
  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !memModalOpen && root && root.classList.contains("is-open")) { e.stopPropagation(); close(); }
  }, true);

  window.ChrChronicle = { open: open, close: close };
})();
