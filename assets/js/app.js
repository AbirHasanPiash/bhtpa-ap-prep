/* Shared site behaviour: storage, theme, navigation, search, progress widgets. */
(function () {
  "use strict";
  var PREFIX = "bhtpa-ap:";
  var memory = {};

  // ------------------------------------------------------------------ storage (never throws)
  var store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(PREFIX + key);
        if (raw === null || raw === undefined) return key in memory ? memory[key] : fallback;
        return JSON.parse(raw);
      } catch (e) {
        return key in memory ? memory[key] : fallback;
      }
    },
    set: function (key, value) {
      memory[key] = value;
      try { window.localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    },
    remove: function (key) {
      delete memory[key];
      try { window.localStorage.removeItem(PREFIX + key); } catch (e) { /* ignore */ }
    },
    keys: function () {
      var out = [];
      try {
        for (var i = 0; i < window.localStorage.length; i++) {
          var k = window.localStorage.key(i);
          if (k && k.indexOf(PREFIX) === 0) out.push(k.slice(PREFIX.length));
        }
      } catch (e) { out = Object.keys(memory); }
      return out;
    }
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function hash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  var toastTimer;
  function toast(msg) {
    var el = document.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }

  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  }

  function param(name) {
    try { return new URLSearchParams(window.location.search).get(name); } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ theme
  function effectiveTheme() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t) return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function initTheme() {
    var btn = document.querySelector(".theme-toggle");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var next = effectiveTheme() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      // stored raw (not JSON) so the inline <head> script can apply it before first paint
      try { window.localStorage.setItem(PREFIX + "theme", next); } catch (e) { /* ignore */ }
    });
  }

  // ------------------------------------------------------------------ sidebar
  function initNav() {
    var toggle = document.querySelector(".nav-toggle");
    var scrim = document.querySelector(".scrim");
    function set(open) {
      document.body.classList.toggle("nav-open", open);
      if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (scrim) scrim.hidden = !open;
    }
    if (toggle) toggle.addEventListener("click", function () { set(!document.body.classList.contains("nav-open")); });
    if (scrim) scrim.addEventListener("click", function () { set(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") set(false); });
    var active = document.querySelector(".sidebar .nav-link.active");
    if (active && active.scrollIntoView) {
      var sb = document.querySelector(".sidebar");
      if (sb && active.offsetTop > sb.clientHeight - 80) sb.scrollTop = active.offsetTop - 120;
    }
  }

  // Ticks for finished days of the 7-day plan (every page has the sidebar).
  function paintNavDays() {
    var blocks = (store.get("sprint", {}) || {}).blocks || {};
    document.querySelectorAll(".nav-link[data-day]").forEach(function (a) {
      var n = a.getAttribute("data-day");
      var ids = (a.getAttribute("data-blocks") || "").split(",").filter(Boolean);
      var done = ids.length > 0 && ids.every(function (id) { return blocks[n + ":" + id]; });
      a.classList.toggle("done", done);
      var no = a.querySelector(".nav-day-no");
      if (no) no.textContent = done ? "✓" : n;
    });
  }

  // ------------------------------------------------------------------ table of contents highlight
  function initToc() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".toc a"));
    if (!links.length || !("IntersectionObserver" in window)) return;
    var map = {};
    links.forEach(function (a) { map[decodeURIComponent(a.getAttribute("href").slice(1))] = a; });
    var heads = Array.prototype.slice.call(document.querySelectorAll(".prose h2[id], .prose h3[id], .written-set[id]"));
    var current = null;
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          if (current) current.classList.remove("active");
          current = map[en.target.id];
          if (current) current.classList.add("active");
        }
      });
    }, { rootMargin: "-70px 0px -70% 0px" });
    heads.forEach(function (h) { obs.observe(h); });
  }

  // ------------------------------------------------------------------ search
  function initSearch() {
    var input = document.getElementById("site-search");
    var box = document.getElementById("search-results");
    if (!input || !box) return;
    var rel = window.SITE_REL || "";
    var data = window.SEARCH || [];
    var sel = -1;
    var lowered = null;

    function terms(q) { return q.toLowerCase().split(/\s+/).filter(function (t) { return t.length > 1 || /[^\x00-\x7F]/.test(t); }); }
    function snippet(text, ts) {
      var low = text.toLowerCase(), pos = -1;
      for (var i = 0; i < ts.length && pos < 0; i++) pos = low.indexOf(ts[i]);
      var start = Math.max(0, pos - 60);
      var s = (start ? "… " : "") + text.slice(start, start + 170) + (text.length > start + 170 ? " …" : "");
      var out = esc(s);
      ts.forEach(function (t) {
        var re = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
        out = out.replace(re, "<mark>$1</mark>");
      });
      return out;
    }
    function run() {
      var q = input.value.trim();
      var ts = terms(q);
      if (!ts.length) { box.hidden = true; return; }
      if (!lowered) lowered = data.map(function (d) { return { t: d.t.toLowerCase(), h: (d.h || "").toLowerCase(), x: (d.x || "").toLowerCase() }; });
      var hits = [];
      for (var i = 0; i < data.length; i++) {
        var L = lowered[i], score = 0, ok = true;
        for (var j = 0; j < ts.length; j++) {
          var t = ts[j], s = 0;
          if (L.h.indexOf(t) >= 0) s += 6;
          if (L.t.indexOf(t) >= 0) s += 4;
          if (L.x.indexOf(t) >= 0) s += 1;
          if (!s) { ok = false; break; }
          score += s;
        }
        if (ok) hits.push({ i: i, score: score });
      }
      hits.sort(function (a, b) { return b.score - a.score; });
      var html = hits.slice(0, 12).map(function (h, n) {
        var d = data[h.i];
        return '<a href="' + rel + esc(d.u) + '" data-n="' + n + '"><div class="sr-title">' + esc(d.h || d.t) +
          (d.h ? ' <small>· ' + esc(d.t) + '</small>' : "") + '</div><div class="sr-snip">' + snippet(d.x || "", ts) + "</div></a>";
      }).join("");
      if (!hits.length) html = '<div class="sr-snip" style="padding:10px">No matches in the notes.</div>';
      html += '<a class="sr-more" href="' + rel + 'practice.html?q=' + encodeURIComponent(q) + '">Search the question bank for “' + esc(q) + '” →</a>';
      box.innerHTML = html;
      box.hidden = false;
      sel = -1;
    }
    var timer;
    input.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 120); });
    input.addEventListener("focus", function () { if (input.value.trim()) run(); });
    input.addEventListener("keydown", function (e) {
      var items = box.querySelectorAll("a");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!items.length) return;
        sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items.forEach(function (a, i) { a.classList.toggle("sel", i === sel); });
        items[sel].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        var target = items[sel >= 0 ? sel : 0];
        if (target) window.location.href = target.href;
      } else if (e.key === "Escape") {
        box.hidden = true; input.blur();
      }
    });
    document.addEventListener("click", function (e) { if (!box.contains(e.target) && e.target !== input) box.hidden = true; });
    document.addEventListener("keydown", function (e) {
      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(tag)) { e.preventDefault(); input.focus(); }
    });
  }

  // ------------------------------------------------------------------ notes progress
  function initNotes() {
    var done = store.get("notesDone", {});
    document.querySelectorAll(".done-toggle").forEach(function (btn) {
      var slug = btn.getAttribute("data-note");
      function paint() {
        var on = !!done[slug];
        btn.setAttribute("aria-pressed", on ? "true" : "false");
        btn.textContent = on ? "✓ Studied" : "Mark as studied";
      }
      paint();
      btn.addEventListener("click", function () {
        done = store.get("notesDone", {});
        if (done[slug]) delete done[slug]; else done[slug] = Date.now();
        store.set("notesDone", done);
        paint();
        toast(done[slug] ? "Marked as studied" : "Unmarked");
      });
    });
    var cards = document.querySelectorAll(".note-card");
    if (cards.length) {
      var n = 0;
      cards.forEach(function (c) {
        var on = !!done[c.getAttribute("data-note")];
        if (on) n++;
        var st = c.querySelector(".note-card-status");
        if (st) st.textContent = on ? "✓ Studied " + fmtDate(done[c.getAttribute("data-note")]) : "";
      });
      var bar = document.getElementById("notes-progress-bar");
      var txt = document.getElementById("notes-progress-text");
      if (bar) bar.style.width = Math.round((100 * n) / cards.length) + "%";
      if (txt) txt.textContent = n + " of " + cards.length + " notes studied";
    }
  }

  // ------------------------------------------------------------------ task-list checkboxes (study plan etc.)
  function initTasks() {
    var boxes = document.querySelectorAll(".prose input.task-list-item-checkbox");
    if (!boxes.length) return;
    var page = (document.querySelector("[data-page]") || document.body).getAttribute("data-page") || location.pathname;
    var state = store.get("tasks", {});
    var seen = {};
    boxes.forEach(function (box) {
      var li = box.closest("li");
      var base = page + ":" + hash((li ? li.textContent : "").trim());
      var key = base, n = 1;
      while (seen[key]) key = base + "." + (n++);
      seen[key] = 1;
      box.disabled = false;
      box.checked = !!state[key];
      box.addEventListener("change", function () {
        state = store.get("tasks", {});
        if (box.checked) state[key] = Date.now(); else delete state[key];
        store.set("tasks", state);
      });
    });
  }

  // ------------------------------------------------------------------ written page checkboxes
  function initWritten() {
    var boxes = document.querySelectorAll("input[data-wid]");
    if (!boxes.length) return;
    var state = store.get("written", {});
    function progress() {
      var n = 0;
      boxes.forEach(function (b) { if (b.checked) n++; });
      var bar = document.getElementById("written-progress-bar");
      var txt = document.getElementById("written-progress-text");
      if (bar) bar.style.width = Math.round((100 * n) / boxes.length) + "%";
      if (txt) txt.textContent = n + " of " + boxes.length + " practised";
    }
    boxes.forEach(function (b) {
      var id = b.getAttribute("data-wid");
      b.checked = !!state[id];
      var item = b.closest(".written-item");
      if (item) item.classList.toggle("done", b.checked);
      b.addEventListener("change", function () {
        state = store.get("written", {});
        if (b.checked) state[id] = Date.now(); else delete state[id];
        store.set("written", state);
        if (item) item.classList.toggle("done", b.checked);
        progress();
      });
    });
    progress();
  }

  // ------------------------------------------------------------------ Q&A expand/collapse toolbar
  function initQA() {
    var items = document.querySelectorAll(".prose details.qa");
    if (items.length < 4) return;
    var bar = document.createElement("div");
    bar.className = "qa-toolbar";
    bar.innerHTML = '<button type="button" class="btn btn-sm" data-qa="open">Expand all answers</button>' +
      '<button type="button" class="btn btn-sm" data-qa="close">Collapse all</button>';
    items[0].parentNode.insertBefore(bar, items[0]);
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-qa]");
      if (!b) return;
      var open = b.getAttribute("data-qa") === "open";
      items.forEach(function (d) { d.open = open; });
    });
  }

  // ------------------------------------------------------------------ printing
  // Print in the light theme with every collapsed answer expanded, then restore the page.
  function initPrint() {
    var saved = null;
    window.addEventListener("beforeprint", function () {
      var root = document.documentElement;
      saved = { theme: root.getAttribute("data-theme"), opened: [] };
      root.setAttribute("data-theme", "light");
      document.querySelectorAll("details:not([open])").forEach(function (d) {
        d.open = true;
        saved.opened.push(d);
      });
    });
    window.addEventListener("afterprint", function () {
      if (!saved) return;
      var root = document.documentElement;
      if (saved.theme === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", saved.theme);
      saved.opened.forEach(function (d) { d.open = false; });
      saved = null;
    });
  }

  // ------------------------------------------------------------------ backup
  function exportProgress() {
    var data = { app: "bhtpa-ap-prep", version: 1, exported: new Date().toISOString(), data: {} };
    store.keys().forEach(function (k) { data.data[k] = store.get(k); });
    var blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "bhtpa-ap-progress-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function importProgress(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(reader.result);
        if (!parsed || parsed.app !== "bhtpa-ap-prep" || !parsed.data) throw new Error("not a progress file");
        Object.keys(parsed.data).forEach(function (k) { store.set(k, parsed.data[k]); });
        toast("Progress restored");
        if (done) done(true);
      } catch (e) {
        toast("That file is not a valid progress backup");
        if (done) done(false);
      }
    };
    reader.readAsText(file);
  }

  window.APP = {
    store: store, esc: esc, hash: hash, toast: toast, fmtDate: fmtDate, fmtDuration: fmtDuration,
    param: param, exportProgress: exportProgress, importProgress: importProgress, paintNavDays: paintNavDays
  };

  function init() {
    initTheme(); initNav(); paintNavDays(); initToc(); initSearch(); initNotes(); initTasks(); initWritten(); initQA(); initPrint();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
