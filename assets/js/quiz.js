/* Question-bank engine: topic practice, previous-year papers, mock exams, mistakes & bookmarks. */
(function () {
  "use strict";
  var APP = window.APP;
  if (!APP) return;
  var store = APP.store, esc = APP.esc;
  var QB = window.QBANK || { sets: [], questions: [], subjects: [], topics: {} };
  var MOCKS = window.MOCKS || { blueprints: [], mocks: [] };
  var LETTERS = "ABCDE";
  var BY_ID = {}, SETS = {}, SUBJ = {};
  QB.questions.forEach(function (q) { BY_ID[q.id] = q; });
  QB.sets.forEach(function (s) { SETS[s.id] = s; });
  QB.subjects.forEach(function (s) { SUBJ[s.k] = s; });

  var QSTAT = store.get("qstat", {});   // id -> [attempts, correct, lastWasCorrect(1/0), timestamp]
  var BOOK = store.get("bookmarks", {}); // id -> timestamp
  var activeKeyHandler = null;
  var activeTimer = null;

  // ================================================================ helpers
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function topicLabel(t) { return (QB.topics && QB.topics[t]) || t || "General"; }
  function subjShort(s) { return SUBJ[s] ? SUBJ[s].short : s; }
  function subjLabel(s) { return SUBJ[s] ? SUBJ[s].label : s; }
  function pct(a, b) { return b ? Math.round((100 * a) / b) : 0; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
  var textCache = {};
  function qText(q) {
    if (!textCache[q.id]) {
      var d = document.createElement("div");
      d.innerHTML = q.q + " " + q.o.join(" ") + " " + (q.e || "") + " " + (q.src || "");
      textCache[q.id] = (d.textContent || "").toLowerCase();
    }
    return textCache[q.id];
  }
  function setKeyHandler(fn) {
    if (activeKeyHandler) document.removeEventListener("keydown", activeKeyHandler);
    activeKeyHandler = fn;
    if (fn) document.addEventListener("keydown", fn);
  }
  function typing() {
    var tag = (document.activeElement && document.activeElement.tagName) || "";
    return /INPUT|TEXTAREA|SELECT/.test(tag);
  }
  function stopTimer() { if (activeTimer) { clearInterval(activeTimer); activeTimer = null; } }
  function scrollToRoot(root) {
    var top = root.getBoundingClientRect().top + window.scrollY - 76;
    if (Math.abs(window.scrollY - top) > 40) window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  function record(q, ok) {
    var r = QSTAT[q.id] || [0, 0, 0, 0];
    r[0] += 1; if (ok) r[1] += 1; r[2] = ok ? 1 : 0; r[3] = Date.now();
    QSTAT[q.id] = r;
  }
  function saveStats() { store.set("qstat", QSTAT); }
  function toggleBook(id) {
    BOOK = store.get("bookmarks", {});
    if (BOOK[id]) delete BOOK[id]; else BOOK[id] = Date.now();
    store.set("bookmarks", BOOK);
    return !!BOOK[id];
  }
  function saveResult(r) {
    var list = store.get("results", []);
    list.unshift(r);
    if (list.length > 200) list.length = 200;
    store.set("results", list);
  }
  function bySubject(qs, ans) {
    var out = {};
    qs.forEach(function (q, i) {
      var s = out[q.s] || (out[q.s] = { n: 0, c: 0, w: 0 });
      s.n++;
      if (ans[i] === undefined || ans[i] === -1) return;
      if (ans[i] === q.a) s.c++; else s.w++;
    });
    return out;
  }

  // ================================================================ rendering pieces
  function badges(q) {
    var b = '<span class="badge s-' + esc(q.s) + '">' + esc(subjShort(q.s)) + "</span>";
    if (q.t) b += '<span class="badge">' + esc(topicLabel(q.t)) + "</span>";
    if (q.src) b += '<span class="badge badge-src">' + esc(q.src) + "</span>";
    if (q.u) b += '<span class="badge badge-warn" title="The official/online key for this question is doubtful — read the explanation">Key disputed</span>';
    return b;
  }
  function starBtn(q) {
    var on = !!BOOK[q.id];
    return '<button type="button" class="star" data-star="' + q.id + '" aria-pressed="' + on + '" title="Bookmark this question" aria-label="Bookmark">' + (on ? "★" : "☆") + "</button>";
  }
  function optsHTML(q) {
    return '<div class="opts">' + q.o.map(function (o, i) {
      return '<button type="button" class="opt" data-i="' + i + '"><span class="letter">' + LETTERS[i] +
        '</span><span class="otext">' + o + "</span></button>";
    }).join("") + "</div>";
  }
  function explainHTML(q, chosen) {
    var none = chosen === undefined || chosen === -1;
    var ok = !none && chosen === q.a;
    var verdict = none ? "Not answered" : ok ? "Correct" : "Wrong";
    return '<div class="feedback' + (none ? "" : ok ? " ok" : " bad") + '"><div class="verdict">' + verdict +
      " · Answer: " + LETTERS[q.a] + "</div>" + (q.e || '<p class="muted">No explanation for this one.</p>') + "</div>";
  }
  function markOptions(card, q, chosen) {
    $all(".opt", card).forEach(function (b) {
      var i = +b.getAttribute("data-i");
      b.disabled = true;
      b.classList.remove("chosen");
      if (i === q.a) b.classList.add("correct");
      else if (i === chosen) b.classList.add("wrong");
    });
  }
  function staticQ(q, n, chosen, extra) {
    return '<div class="qcard list-q" data-qid="' + q.id + '"><div class="qmeta"><span class="qnum">Q' + n + "</span>" +
      badges(q) + (extra || "") + starBtn(q) + '</div><div class="qtext">' + q.q + "</div>" + optsHTML(q) +
      '<div class="fb-slot">' + explainHTML(q, chosen) + "</div></div>";
  }
  function paintStatic(container, qs, ans) {
    $all(".list-q", container).forEach(function (card) {
      var idx = +card.getAttribute("data-idx");
      var q = BY_ID[card.getAttribute("data-qid")];
      if (q) markOptions(card, q, ans ? ans[idx] : undefined);
    });
  }

  document.addEventListener("click", function (e) {
    var s = e.target.closest && e.target.closest("[data-star]");
    if (!s) return;
    var on = toggleBook(s.getAttribute("data-star"));
    $all('[data-star="' + s.getAttribute("data-star") + '"]').forEach(function (el) {
      el.setAttribute("aria-pressed", on ? "true" : "false");
      el.textContent = on ? "★" : "☆";
    });
    APP.toast(on ? "Bookmarked" : "Bookmark removed");
  });

  // ================================================================ learn mode (instant feedback)
  function runLearn(root, qs, opts) {
    opts = opts || {};
    stopTimer();
    var i = 0, ans = {}, t0 = Date.now(), title = opts.title || "Practice";
    function tally() {
      var c = 0, w = 0;
      Object.keys(ans).forEach(function (k) { if (ans[k] === qs[k].a) c++; else w++; });
      return { c: c, w: w };
    }
    function render() {
      var q = qs[i], t = tally();
      root.innerHTML =
        '<div class="quiz-top"><div class="quiz-title">' + esc(title) + "</div>" +
        '<div class="bar"><span style="width:' + pct(i + 1, qs.length) + '%"></span></div>' +
        '<span class="muted small">' + (i + 1) + " / " + qs.length + ' · <b style="color:var(--ok)">' + t.c +
        '</b> right · <b style="color:var(--bad)">' + t.w + "</b> wrong</span>" +
        '<button type="button" class="btn btn-sm" data-act="finish">Finish</button></div>' +
        '<div class="qcard" id="learn-card"><div class="qmeta"><span class="qnum">Q' + (i + 1) + "</span>" + badges(q) + starBtn(q) + "</div>" +
        '<div class="qtext">' + q.q + "</div>" + optsHTML(q) + '<div class="fb"></div>' +
        '<div class="quiz-nav"><button type="button" class="btn" data-act="prev"' + (i === 0 ? " disabled" : "") + ">← Previous</button>" +
        '<span class="kbd-hint">Keys: 1–' + q.o.length + " to answer · Enter = next · ← = previous</span>" +
        '<button type="button" class="btn btn-primary" data-act="next">' + (i === qs.length - 1 ? "Finish" : "Next →") + "</button></div></div>";
      if (ans[i] !== undefined) {
        var card = $("#learn-card", root);
        markOptions(card, q, ans[i]);
        $(".fb", card).innerHTML = explainHTML(q, ans[i]);
      }
    }
    function choose(k) {
      if (ans[i] !== undefined || k < 0 || k >= qs[i].o.length) return;
      ans[i] = k;
      record(qs[i], k === qs[i].a);
      saveStats();
      render();
    }
    function next() { if (i < qs.length - 1) { i++; render(); scrollToRoot(root); } else finish(); }
    function prev() { if (i > 0) { i--; render(); } }
    function finish() {
      setKeyHandler(null);
      var t = tally(), answered = t.c + t.w, secs = Math.round((Date.now() - t0) / 1000);
      var res = {
        id: "r" + Date.now(), type: "practice", title: title, ts: Date.now(), n: qs.length, correct: t.c, wrong: t.w,
        skipped: qs.length - answered, score: t.c, max: qs.length, neg: 0, mark: 1, secs: secs,
        bySubj: bySubject(qs, ans), qids: qs.map(function (q) { return q.id; }),
        ans: qs.map(function (q, k) { return ans[k] === undefined ? -1 : ans[k]; })
      };
      if (answered) {
        saveResult(res);
        if (opts.onFinish) opts.onFinish(res);
      }
      showResult(root, res, { onNew: opts.onNew, learn: true });
    }
    root.onclick = function (e) {
      var opt = e.target.closest(".opt");
      if (opt && root.contains(opt)) { choose(+opt.getAttribute("data-i")); return; }
      var act = e.target.closest("[data-act]");
      if (!act) return;
      var a = act.getAttribute("data-act");
      if (a === "next") next(); else if (a === "prev") prev(); else if (a === "finish") finish();
    };
    setKeyHandler(function (e) {
      if (typing() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (root.closest("details:not([open])")) return;             // the quiz sits in a closed block
      var k = e.key, f = document.activeElement;
      if (k === "Enter" && f && f !== document.body && !root.contains(f)) return;   // Enter belongs to that button or link
      if (/^[1-5]$/.test(k)) { choose(+k - 1); e.preventDefault(); }
      else if (/^[a-eA-E]$/.test(k)) { choose(LETTERS.indexOf(k.toUpperCase())); e.preventDefault(); }
      else if (k === "Enter" || k === "ArrowRight") { if (ans[i] !== undefined || k === "ArrowRight") { next(); e.preventDefault(); } }
      else if (k === "ArrowLeft") { prev(); e.preventDefault(); }
    });
    render();
    scrollToRoot(root);
  }

  // ================================================================ exam mode (timed, OMR-style)
  function runExam(root, cfg, saved) {
    // cfg: {key, title, qids, minutes, neg, mark, kind, ref, page}
    stopTimer();
    var qs = cfg.qids.map(function (id) { return BY_ID[id]; }).filter(Boolean);
    if (!qs.length) { root.innerHTML = '<p class="empty">No questions available for this test.</p>'; return; }
    var st = saved || { answers: {}, flags: {}, startedAt: Date.now() };
    if (cfg.minutes && !st.endAt) st.endAt = st.startedAt + cfg.minutes * 60000;
    function persist() { store.set("examState", { cfg: cfg, state: st }); }
    persist();

    var body = qs.map(function (q, i) {
      return '<div class="qcard exam-q" id="eq-' + i + '" data-idx="' + i + '"><div class="qmeta"><span class="qnum">' + (i + 1) +
        ".</span>" + badges(q) + '<button type="button" class="flag-btn" data-flag="' + i + '" aria-pressed="false">Mark for review</button></div>' +
        '<div class="qtext">' + q.q + "</div>" + optsHTML(q) + "</div>";
    }).join("");
    var pal = qs.map(function (q, i) { return '<button type="button" data-go="' + i + '">' + (i + 1) + "</button>"; }).join("");
    var negTxt = cfg.neg ? "−" + cfg.neg + " per wrong answer" : "no negative marking";
    root.innerHTML =
      '<div class="exam-shell"><div class="exam-main">' +
      '<div class="quiz-top"><div><div class="quiz-title">' + esc(cfg.title) + '</div><div class="muted small">' + qs.length +
      " questions · " + (cfg.mark || 1) + " mark each · " + negTxt + (cfg.minutes ? " · " + cfg.minutes + " minutes" : " · untimed") +
      "</div></div></div>" + body +
      '<div class="btn-row" style="margin-top:18px"><button type="button" class="btn btn-primary" data-act="submit">Submit answers</button>' +
      '<button type="button" class="btn btn-ghost btn-danger" data-act="quit">Quit without saving</button></div></div>' +
      '<aside class="exam-side"><div class="card"><div class="stat-label">' + (cfg.minutes ? "Time left" : "Elapsed") + '</div>' +
      '<div class="timer" id="exam-timer">--:--</div><div class="muted small"><span id="exam-answered">0</span> / ' + qs.length +
      ' answered</div><div style="margin-top:10px"><button type="button" class="btn btn-primary" data-act="submit" style="width:100%">Submit</button></div></div>' +
      '<div class="card palette-card"><div class="stat-label" style="margin-bottom:8px">Question palette</div><div class="palette">' + pal + "</div>" +
      '<div class="legend" style="margin-top:10px"><span><i style="background:var(--accent);border-color:var(--accent)"></i>answered</span><span><i style="box-shadow:inset 0 -3px 0 var(--warn)"></i>marked</span><span><i></i>not answered</span></div></div></aside></div>';

    function paint() {
      var n = 0;
      qs.forEach(function (q, i) {
        var a = st.answers[i];
        if (a !== undefined) n++;
        var card = document.getElementById("eq-" + i);
        $all(".opt", card).forEach(function (b) { b.classList.toggle("chosen", +b.getAttribute("data-i") === a); });
        var fb = $('[data-flag="' + i + '"]', card);
        fb.setAttribute("aria-pressed", st.flags[i] ? "true" : "false");
        var pb = $('[data-go="' + i + '"]', root);
        pb.classList.toggle("ans", a !== undefined);
        pb.classList.toggle("flag", !!st.flags[i]);
      });
      $("#exam-answered", root).textContent = n;
    }
    function tick() {
      var el = $("#exam-timer", root);
      if (!el) { stopTimer(); return; }
      if (cfg.minutes) {
        var left = Math.round((st.endAt - Date.now()) / 1000);
        el.textContent = APP.fmtDuration(Math.max(0, left));
        el.classList.toggle("low", left <= 300);
        if (left <= 0) { stopTimer(); grade(true); }
      } else {
        el.textContent = APP.fmtDuration((Date.now() - st.startedAt) / 1000);
      }
    }
    function confirmSubmit() {
      var unanswered = qs.length - Object.keys(st.answers).length;
      var flagged = Object.keys(st.flags).filter(function (k) { return st.flags[k]; }).length;
      modal("Submit your answers?",
        (unanswered ? "<p>You have <b>" + plural(unanswered, "unanswered question") + "</b>.</p>" : "<p>All questions answered.</p>") +
        (flagged ? "<p>" + plural(flagged, "question") + " marked for review.</p>" : ""),
        "Submit", function () { grade(false); });
    }
    function grade(auto) {
      stopTimer();
      setKeyHandler(null);
      var ans = qs.map(function (q, i) { return st.answers[i] === undefined ? -1 : st.answers[i]; });
      var c = 0, w = 0, s = 0;
      qs.forEach(function (q, i) {
        if (ans[i] === -1) { s++; return; }
        var ok = ans[i] === q.a;
        if (ok) c++; else w++;
        record(q, ok);
      });
      saveStats();
      var mark = cfg.mark || 1, neg = cfg.neg || 0;
      var res = {
        id: "r" + Date.now(), type: cfg.kind || "mock", ref: cfg.ref || "", title: cfg.title, ts: Date.now(),
        n: qs.length, correct: c, wrong: w, skipped: s, score: r2(c * mark - w * neg * mark), max: qs.length * mark,
        neg: neg, mark: mark, secs: Math.round((Math.min(Date.now(), st.endAt || Date.now()) - st.startedAt) / 1000),
        minutes: cfg.minutes || 0, bySubj: bySubject(qs, ans), qids: cfg.qids.slice(), ans: ans,
        flags: Object.keys(st.flags).filter(function (k) { return st.flags[k]; }).map(Number)
      };
      saveResult(res);
      store.remove("examState");
      if (auto) APP.toast("Time is up — your answers were submitted");
      showResult(root, res, { onNew: cfg.onNewHref ? function () { location.href = cfg.onNewHref; } : null });
    }
    root.onclick = function (e) {
      var opt = e.target.closest(".opt");
      if (opt && root.contains(opt)) {
        var card = opt.closest(".exam-q"), i = +card.getAttribute("data-idx"), k = +opt.getAttribute("data-i");
        if (st.answers[i] === k) delete st.answers[i]; else st.answers[i] = k;
        persist(); paint();
        return;
      }
      var f = e.target.closest("[data-flag]");
      if (f) { var j = +f.getAttribute("data-flag"); st.flags[j] = !st.flags[j]; persist(); paint(); return; }
      var g = e.target.closest("[data-go]");
      if (g) { var el = document.getElementById("eq-" + g.getAttribute("data-go")); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      var act = e.target.closest("[data-act]");
      if (!act) return;
      if (act.getAttribute("data-act") === "submit") confirmSubmit();
      else if (act.getAttribute("data-act") === "quit") {
        modal("Quit this test?", "<p>Your answers will be discarded and nothing is recorded.</p>", "Quit test", function () {
          stopTimer(); store.remove("examState"); location.href = location.pathname;
        });
      }
    };
    setKeyHandler(null);
    paint();
    tick();
    activeTimer = setInterval(tick, 1000);
    scrollToRoot(root);
  }

  function modal(title, html, okLabel, onOk) {
    var back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h3>' + esc(title) + "</h3>" + html +
      '<div class="btn-row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn" data-m="cancel">Cancel</button>' +
      '<button type="button" class="btn btn-primary" data-m="ok">' + esc(okLabel) + "</button></div></div>";
    document.body.appendChild(back);
    var okBtn = $('[data-m="ok"]', back);
    okBtn.focus();
    function close() { back.remove(); document.removeEventListener("keydown", onEsc); }
    function onEsc(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onEsc);
    back.addEventListener("click", function (e) {
      if (e.target === back || e.target.closest('[data-m="cancel"]')) close();
      else if (e.target.closest('[data-m="ok"]')) { close(); onOk(); }
    });
  }

  // ================================================================ results + review
  function showResult(root, res, opts) {
    opts = opts || {};
    var qs = res.qids.map(function (id) { return BY_ID[id]; });
    var valid = qs.map(function (q) { return !!q; });
    var p = res.max ? Math.max(0, pct(res.score, res.max)) : 0;
    var answered = res.correct + res.wrong;
    var acc = pct(res.correct, answered);
    var passTxt = opts.learn ? "" : '<span class="badge ' + (p >= 50 ? "badge-ok" : "badge-warn") + '">' +
      (p >= 50 ? "Above the 50% pass mark" : "Below the 50% pass mark") + "</span>";
    var rows = Object.keys(res.bySubj || {}).sort().map(function (k) {
      var s = res.bySubj[k], sc = r2(s.c * (res.mark || 1) - s.w * (res.neg || 0) * (res.mark || 1));
      return "<tr><td><span class=\"dot s-" + esc(k) + "\"></span> " + esc(subjLabel(k)) + '</td><td class="num">' + s.n + '</td><td class="num">' + s.c +
        '</td><td class="num">' + s.w + '</td><td class="num">' + (s.n - s.c - s.w) + '</td><td class="num">' + sc + '</td><td class="num">' + pct(s.c, s.c + s.w) + "%</td></tr>";
    }).join("");
    root.onclick = null;
    root.innerHTML =
      '<div class="card"><div class="result-hero"><div class="ring" style="--p:' + p + '"><div><div><b>' + p + '%</b><br><small>score</small></div></div></div>' +
      '<div><div class="kicker muted small" style="font-weight:700;text-transform:uppercase;letter-spacing:.08em">' + (opts.learn ? "Practice summary" : "Test result") + "</div>" +
      '<h2 style="margin:4px 0 6px">' + esc(res.title) + "</h2>" +
      '<div class="chips"><span class="chip">Marks: <b>' + res.score + " / " + res.max + "</b></span>" +
      '<span class="chip" style="color:var(--ok)">' + res.correct + ' correct</span><span class="chip" style="color:var(--bad)">' + res.wrong +
      ' wrong</span><span class="chip">' + res.skipped + " skipped</span><span class=\"chip\">Accuracy " + acc + "%</span>" +
      '<span class="chip">Time ' + APP.fmtDuration(res.secs || 0) + "</span></div>" + passTxt +
      (res.neg ? '<p class="muted small" style="margin:8px 0 0">Negative marking: −' + res.neg + " × " + res.wrong + " wrong = −" + r2(res.neg * res.wrong * (res.mark || 1)) + " marks. " +
        (res.wrong > res.correct / 3 ? "Too many wrong guesses — skip questions you can't narrow down to two options." : "Good guess control.") + "</p>" : "") +
      "</div></div></div>" +
      (rows ? '<div class="card" style="margin-top:14px"><h3 style="margin:0 0 8px">Subject-wise breakdown</h3><div class="table-wrap" style="border:0"><table class="simple"><thead><tr><th>Subject</th><th class="num">Qs</th><th class="num">Right</th><th class="num">Wrong</th><th class="num">Skipped</th><th class="num">Marks</th><th class="num">Accuracy</th></tr></thead><tbody>' + rows + "</tbody></table></div></div>" : "") +
      '<div class="btn-row" style="margin:16px 0"><button type="button" class="btn btn-primary" data-r="retry-wrong"' + (res.wrong + res.skipped ? "" : " disabled") + ">Practise wrong & skipped (" + (res.wrong + res.skipped) + ")</button>" +
      (opts.onNew ? '<button type="button" class="btn" data-r="new">New session</button>' : "") +
      '<a class="btn" href="' + (window.SITE_REL || "") + 'review.html">Mistakes & history</a></div>' +
      '<h3 style="margin:26px 0 8px">Review answers</h3><div class="filter-bar" role="group" aria-label="Filter review">' +
      '<div class="seg"><button type="button" data-f="all" aria-pressed="true">All</button><button type="button" data-f="wrong" aria-pressed="false">Wrong (' + res.wrong +
      ')</button><button type="button" data-f="skipped" aria-pressed="false">Skipped (' + res.skipped + ')</button><button type="button" data-f="right" aria-pressed="false">Correct (' + res.correct + ")</button></div></div>" +
      '<div id="review-list"></div>';
    var list = $("#review-list", root);
    function draw(filter) {
      var html = "";
      qs.forEach(function (q, i) {
        if (!valid[i]) return;
        var a = res.ans ? res.ans[i] : -1;
        var kind = a === -1 ? "skipped" : a === q.a ? "right" : "wrong";
        if (filter !== "all" && filter !== kind) return;
        var flagged = res.flags && res.flags.indexOf(i) >= 0 ? '<span class="badge badge-warn">marked</span>' : "";
        html += staticQ(q, i + 1, a, flagged).replace('class="qcard list-q"', 'class="qcard list-q" data-idx="' + i + '"');
      });
      list.innerHTML = html || '<p class="empty">Nothing here.</p>';
      paintStatic(list, qs, res.ans);
    }
    draw("all");
    root.onclick = function (e) {
      var f = e.target.closest("[data-f]");
      if (f) {
        $all("[data-f]", root).forEach(function (b) { b.setAttribute("aria-pressed", b === f ? "true" : "false"); });
        draw(f.getAttribute("data-f"));
        return;
      }
      var r = e.target.closest("[data-r]");
      if (!r) return;
      if (r.getAttribute("data-r") === "retry-wrong") {
        var again = qs.filter(function (q, i) { return q && (!res.ans || res.ans[i] !== q.a); });
        runLearn(root, again, { title: "Retry: " + res.title, onNew: opts.onNew });
      } else if (r.getAttribute("data-r") === "new" && opts.onNew) opts.onNew();
    };
    scrollToRoot(root);
  }

  // ================================================================ resume banner
  function resumeBanner(root, page) {
    var saved = store.get("examState", null);
    if (!saved || !saved.cfg || !saved.cfg.qids) return false;
    var cfg = saved.cfg;
    var expired = cfg.minutes && saved.state && saved.state.endAt && saved.state.endAt < Date.now();
    var div = document.createElement("div");
    div.className = "callout callout-warn";
    div.innerHTML = '<div class="callout-title">Unfinished test: ' + esc(cfg.title) + "</div><p>" +
      (expired ? "Its time ran out while you were away. Submit it to see your result, or discard it." : "You can continue where you left off — the timer kept running.") +
      '</p><div class="btn-row"><button type="button" class="btn btn-primary" data-resume>' + (expired ? "Submit & see result" : "Resume test") +
      '</button><button type="button" class="btn" data-discard>Discard</button></div>';
    root.parentNode.insertBefore(div, root);
    div.addEventListener("click", function (e) {
      if (e.target.closest("[data-resume]")) { div.remove(); runExam(root, cfg, saved.state); }
      else if (e.target.closest("[data-discard]")) { store.remove("examState"); div.remove(); }
    });
    return true;
  }

  // ================================================================ PRACTICE PAGE
  function practiceApp(root) {
    var P = new URLSearchParams(location.search);
    var setParam = P.get("set");
    var topicParam = P.get("topic");
    var topicList = topicParam ? topicParam.split(",").filter(Boolean) : null;
    var term = (P.get("q") || "").trim().toLowerCase();
    var prefs = store.get("practicePrefs", {});
    var st = {
      subject: P.get("subject") || prefs.subject || "all", topic: "all", source: P.get("source") || prefs.source || "all",
      filter: P.get("filter") || "all", n: P.get("n") || prefs.n || "20", mode: P.get("mode") || prefs.mode || "learn",
      order: prefs.order || "random", timer: prefs.timer || "36"
    };
    if (topicList && topicList.length === 1) { st.subject = topicList[0].split(":")[0]; st.topic = topicList[0].split(":")[1]; topicList = null; }
    if (setParam && SETS[setParam]) st.order = "seq";

    function pool() {
      var list = QB.questions;
      if (setParam) list = list.filter(function (q) { return q.set === setParam; });
      if (topicList) list = list.filter(function (q) { return topicList.indexOf(q.s + ":" + q.t) >= 0; });
      else {
        if (st.subject !== "all") list = list.filter(function (q) { return q.s === st.subject; });
        if (st.topic !== "all") list = list.filter(function (q) { return q.t === st.topic; });
      }
      if (st.source === "pyq") list = list.filter(function (q) { return q.k === "pyq"; });
      else if (st.source === "practice") list = list.filter(function (q) { return q.k !== "pyq"; });
      if (st.filter === "unseen") list = list.filter(function (q) { return !QSTAT[q.id]; });
      else if (st.filter === "wrong") list = list.filter(function (q) { return QSTAT[q.id] && QSTAT[q.id][2] === 0; });
      else if (st.filter === "book") list = list.filter(function (q) { return BOOK[q.id]; });
      else if (st.filter === "weak") list = list.filter(function (q) { var r = QSTAT[q.id]; return r && r[1] / r[0] < 0.6; });
      if (term) list = list.filter(function (q) { return qText(q).indexOf(term) >= 0; });
      return list;
    }
    function topicOptions() {
      if (st.subject === "all") return '<option value="all">All topics</option>';
      var counts = {};
      QB.questions.forEach(function (q) { if (q.s === st.subject) counts[q.t] = (counts[q.t] || 0) + 1; });
      return '<option value="all">All topics</option>' + Object.keys(counts).sort(function (a, b) { return topicLabel(a).localeCompare(topicLabel(b)); }).map(function (t) {
        return '<option value="' + esc(t) + '"' + (st.topic === t ? " selected" : "") + ">" + esc(topicLabel(t)) + " (" + counts[t] + ")</option>";
      }).join("");
    }
    function seg(name, opts) {
      return '<div class="seg" data-seg="' + name + '">' + opts.map(function (o) {
        return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (st[name] === o[0]) + '">' + o[1] + "</button>";
      }).join("") + "</div>";
    }
    function render() {
      var chips = [];
      if (setParam && SETS[setParam]) chips.push("Set: <b>" + esc(SETS[setParam].title) + "</b>");
      if (topicList) chips.push("Topics: <b>" + topicList.map(function (t) { return esc(topicLabel(t.split(":")[1])); }).join(", ") + "</b>");
      if (term) chips.push("Search: <b>“" + esc(term) + "”</b>");
      var locked = !!(setParam || topicList);
      root.onclick = null;
      root.innerHTML =
        '<section class="card setup">' +
        (chips.length ? '<div class="btn-row">' + chips.map(function (c) { return '<span class="chip">' + c + "</span>"; }).join("") +
          '<a class="btn btn-sm btn-ghost" href="practice.html">Clear filter ✕</a></div>' : "") +
        '<div class="setup-grid">' +
        '<label class="field">Subject<select id="f-subject"' + (locked ? " disabled" : "") + '><option value="all">All subjects</option>' +
        QB.subjects.map(function (s) { return '<option value="' + s.k + '"' + (st.subject === s.k ? " selected" : "") + ">" + esc(s.label) + "</option>"; }).join("") + "</select></label>" +
        '<label class="field">Topic<select id="f-topic"' + (locked || st.subject === "all" ? " disabled" : "") + ">" + topicOptions() + "</select></label>" +
        '<label class="field">Show<select id="f-filter">' +
        [["all", "All questions"], ["unseen", "Not attempted yet"], ["wrong", "Got wrong last time"], ["weak", "Weak (accuracy < 60%)"], ["book", "Bookmarked"]].map(function (o) {
          return '<option value="' + o[0] + '"' + (st.filter === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
        }).join("") + "</select></label>" +
        '<label class="field">How many<select id="f-n">' + ["10", "20", "30", "50", "100", "all"].map(function (v) {
          return '<option value="' + v + '"' + (st.n === v ? " selected" : "") + ">" + (v === "all" ? "All matching" : v) + "</option>";
        }).join("") + "</select></label></div>" +
        '<div class="setup-grid">' +
        '<div class="field"><span>Source</span>' + seg("source", [["all", "All"], ["pyq", "Previous year"], ["practice", "Practice"]]) + "</div>" +
        '<div class="field"><span>Mode</span>' + seg("mode", [["learn", "Learn"], ["test", "Test"]]) + "</div>" +
        '<div class="field"><span>Order</span>' + seg("order", [["random", "Shuffled"], ["seq", "In order"]]) + "</div>" +
        '<div class="field" id="timer-field"' + (st.mode === "test" ? "" : " hidden") + "><span>Timer</span>" + seg("timer", [["0", "Off"], ["36", "36 s/q"], ["60", "60 s/q"]]) + "</div></div>" +
        '<p class="muted small" style="margin:0">' + (st.mode === "learn" ? "<b>Learn</b>: see the answer and explanation right after each question." :
          "<b>Test</b>: answer everything first (like the OMR sheet), then see your score, negative marking and explanations.") + "</p>" +
        '<div class="btn-row"><button type="button" class="btn btn-primary" id="start-btn">Start</button><span id="match-count" class="muted"></span></div></section>' +
        '<section class="section"><h2>Question bank at a glance</h2><div id="bank-overview"></div></section>';
      updateCount();
      overview();
    }
    function updateCount() {
      var n = pool().length;
      var el = $("#match-count", root);
      if (el) el.textContent = n + " matching question" + (n === 1 ? "" : "s");
      var b = $("#start-btn", root);
      if (b) b.disabled = !n;
    }
    function overview() {
      var el = $("#bank-overview", root);
      if (!el) return;
      var html = '<div class="grid-3">';
      QB.subjects.forEach(function (s) {
        var qs = QB.questions.filter(function (q) { return q.s === s.k; });
        if (!qs.length) return;
        var seen = 0, right = 0, att = 0;
        qs.forEach(function (q) { var r = QSTAT[q.id]; if (r) { seen++; right += r[1]; att += r[0]; } });
        var topics = {};
        qs.forEach(function (q) { topics[q.t] = (topics[q.t] || 0) + 1; });
        html += '<div class="card"><div class="stat-label"><span class="dot s-' + s.k + '"></span> ' + esc(s.label) + '</div><div class="stat-value">' + qs.length +
          '</div><div class="stat-sub">' + Object.keys(topics).length + " topics · " + seen + " attempted · " + (att ? pct(right, att) + "% accuracy" : "no attempts yet") +
          '</div><div class="bar" style="margin-top:8px"><span style="width:' + pct(seen, qs.length) + '%"></span></div>' +
          '<div class="btn-row" style="margin-top:10px"><a class="btn btn-sm" href="practice.html?subject=' + s.k + '">Practise ' + esc(s.short) + "</a></div></div>";
      });
      el.innerHTML = html + "</div>";
    }
    root.addEventListener("change", function (e) {
      var id = e.target.id;
      if (id === "f-subject") { st.subject = e.target.value; st.topic = "all"; render(); return; }
      if (id === "f-topic") st.topic = e.target.value;
      if (id === "f-filter") st.filter = e.target.value;
      if (id === "f-n") st.n = e.target.value;
      updateCount();
    });
    root.addEventListener("click", function (e) {
      var b = e.target.closest(".seg [data-v]");
      if (b && $("#start-btn", root)) {
        var name = b.parentNode.getAttribute("data-seg");
        st[name] = b.getAttribute("data-v");
        $all("[data-v]", b.parentNode).forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        if (name === "mode") render(); else updateCount();
        return;
      }
      if (e.target.id === "start-btn") start();
    });
    function start() {
      store.set("practicePrefs", { subject: setParam || topicList ? prefs.subject : st.subject, source: st.source, n: st.n, mode: st.mode, order: st.order, timer: st.timer });
      var list = pool();
      if (st.order === "random") list = shuffle(list);
      if (st.n !== "all") list = list.slice(0, +st.n);
      if (!list.length) return;
      var title = setParam && SETS[setParam] ? SETS[setParam].title : term ? "Search: " + term :
        topicList ? "Topic practice" : st.topic !== "all" ? topicLabel(st.topic) : st.subject !== "all" ? subjLabel(st.subject) : "Mixed practice";
      var again = function () { render(); scrollToRoot(root); };
      if (st.mode === "learn") runLearn(root, list, { title: title, onNew: again });
      else runExam(root, {
        key: "practice", title: title + " (test)", qids: list.map(function (q) { return q.id; }),
        minutes: st.timer === "0" ? 0 : Math.max(1, Math.round((list.length * +st.timer) / 60)), neg: 0.25, mark: 1, kind: "practice", page: "practice.html"
      });
    }
    if (!resumeBanner(root, "practice.html")) { /* nothing */ }
    render();
    if (P.get("autostart") === "1") start();
  }

  // ================================================================ PYQ PAGE
  function pyqApp(root) {
    var sets = QB.sets.filter(function (s) { return s.k === "pyq" && s.n > 0; });
    sets.sort(function (a, b) {
      var ab = /bhtpa|hi-?tech/i.test(a.title + a.exam) ? 0 : 1, bb = /bhtpa|hi-?tech/i.test(b.title + b.exam) ? 0 : 1;
      if (ab !== bb) return ab - bb;
      return (b.date || b.exam || "").localeCompare(a.date || a.exam || "") || a.title.localeCompare(b.title);
    });
    var state = { q: "", subj: "all" };
    function results() { return store.get("results", []); }
    function render() {
      var res = results();
      var shown = sets.filter(function (s) {
        if (state.subj !== "all" && (s.subjects || []).indexOf(state.subj) < 0) return false;
        if (state.q && (s.title + " " + s.exam + " " + s.by + " " + s.note).toLowerCase().indexOf(state.q) < 0) return false;
        return true;
      });
      var total = 0;
      sets.forEach(function (s) { total += s.n; });
      root.onclick = null;
      root.innerHTML =
        '<div class="filter-bar"><input type="search" id="pyq-q" placeholder="Filter by organisation, year…" value="' + esc(state.q) + '" style="flex:1;min-width:200px">' +
        '<select id="pyq-subj"><option value="all">All subjects</option>' + QB.subjects.map(function (s) {
          return '<option value="' + s.k + '"' + (state.subj === s.k ? " selected" : "") + ">" + esc(s.label) + "</option>";
        }).join("") + '</select><span class="muted small">' + sets.length + " papers · " + total + " questions</span></div>" +
        (shown.length ? '<div class="card-grid">' + shown.map(function (s) {
          var last = res.filter(function (r) { return r.ref === "pyq:" + s.id; })[0];
          var unsure = QB.questions.filter(function (q) { return q.set === s.id && q.u; }).length;
          return '<div class="card set-card' + (last ? " taken" : "") + '"><h3>' + esc(s.title) + "</h3>" +
            '<div class="set-meta">' + (s.subjects || []).map(function (k) { return '<span class="badge s-' + k + '">' + esc(subjShort(k)) + "</span>"; }).join("") +
            '<span class="badge">' + s.n + " Qs</span>" + (s.by ? '<span class="badge">' + esc(s.by) + "</span>" : "") +
            (unsure ? '<span class="badge badge-warn">' + unsure + " disputed key" + (unsure > 1 ? "s" : "") + "</span>" : "") + "</div>" +
            (s.exam && s.exam !== s.title ? '<div class="muted small">' + esc(s.exam) + (s.date ? " · " + esc(s.date) : "") + "</div>" : s.date ? '<div class="muted small">' + esc(s.date) + "</div>" : "") +
            (s.note ? '<div class="muted small">' + esc(s.note) + "</div>" : "") +
            (last ? '<div class="small">Last attempt: <span class="score-pill">' + last.score + " / " + last.max + "</span> · " + APP.fmtDate(last.ts) + "</div>" : "") +
            '<div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-exam="' + s.id + '">Take as exam</button>' +
            '<a class="btn btn-sm" href="practice.html?set=' + encodeURIComponent(s.id) + '&mode=learn">Practise</a>' +
            '<button type="button" class="btn btn-sm" data-read="' + s.id + '">Read with answers</button></div></div>';
        }).join("") + "</div>" : '<p class="empty">No previous-year papers match.</p>');
    }
    root.addEventListener("input", function (e) {
      if (e.target.id === "pyq-q") { state.q = e.target.value.trim().toLowerCase(); var pos = e.target.selectionStart; render(); var el = $("#pyq-q", root); el.focus(); el.setSelectionRange(pos, pos); }
    });
    root.addEventListener("change", function (e) { if (e.target.id === "pyq-subj") { state.subj = e.target.value; render(); } });
    root.addEventListener("click", function (e) {
      var ex = e.target.closest("[data-exam]");
      if (ex) {
        var s = SETS[ex.getAttribute("data-exam")];
        var qids = QB.questions.filter(function (q) { return q.set === s.id; }).map(function (q) { return q.id; });
        runExam(root, { key: "pyq", title: s.title, qids: qids, minutes: Math.max(5, Math.round(qids.length * 0.6)), neg: 0.25, mark: 1, kind: "pyq", ref: "pyq:" + s.id, page: "pyq.html" });
        return;
      }
      var rd = e.target.closest("[data-read]");
      if (rd) readSet(SETS[rd.getAttribute("data-read")]);
    });
    function readSet(s) {
      var qs = QB.questions.filter(function (q) { return q.set === s.id; });
      root.onclick = null;
      root.innerHTML = '<div class="btn-row" style="margin-bottom:10px"><a class="btn btn-sm" href="pyq.html">← All papers</a>' +
        '<button type="button" class="btn btn-sm" id="toggle-ans" aria-pressed="false">Hide answers (self-test)</button>' +
        '<a class="btn btn-sm btn-primary" href="practice.html?set=' + encodeURIComponent(s.id) + '&mode=learn">Practise this paper</a></div>' +
        '<h2 style="margin:6px 0 4px">' + esc(s.title) + '</h2><p class="muted small" style="margin-top:0">' + esc([s.exam, s.date, s.by].filter(Boolean).join(" · ")) + "</p>" +
        '<div id="read-list">' + qs.map(function (q, i) {
          return staticQ(q, i + 1, q.a, '<button type="button" class="btn btn-sm btn-ghost reveal-one" data-reveal hidden>Show answer</button>').replace('class="qcard list-q"', 'class="qcard list-q" data-idx="' + i + '"');
        }).join("") + "</div>";
      var list = $("#read-list", root);
      $all(".list-q", list).forEach(function (card) {
        var q = BY_ID[card.getAttribute("data-qid")];
        markOptions(card, q, q.a);
        var fb = $(".feedback", card);
        if (fb) { fb.classList.remove("ok"); var v = $(".verdict", fb); if (v) v.textContent = "Answer: " + LETTERS[q.a]; }
      });
      root.onclick = function (e) {
        var t = e.target.closest("#toggle-ans");
        if (t) {
          var on = t.getAttribute("aria-pressed") !== "true";
          t.setAttribute("aria-pressed", on ? "true" : "false");
          t.textContent = on ? "Show all answers" : "Hide answers (self-test)";
          list.classList.toggle("answers-hidden", on);
          $all("[data-reveal]", list).forEach(function (b) { b.hidden = !on; });
          $all(".list-q", list).forEach(function (c) { c.classList.remove("revealed"); });
          return;
        }
        var r = e.target.closest("[data-reveal]");
        if (r) {
          var card = r.closest(".list-q");
          card.querySelectorAll(".opt.correct").forEach(function (o) { o.style.cssText = "border-color:var(--ok);background:var(--ok-soft)"; });
          var fb = $(".feedback", card); if (fb) fb.style.display = "block";
          r.hidden = true;
        }
      };
      scrollToRoot(root);
    }
    resumeBanner(root, "pyq.html");
    render();
    var auto = APP.param("read");
    if (auto && SETS[auto]) readSet(SETS[auto]);
  }

  // ================================================================ MOCK PAGE
  function mockApp(root) {
    var prefs = store.get("mockPrefs", { neg: null });
    function results() { return store.get("results", []); }
    function render() {
      var res = results();
      var html = "";
      if (!MOCKS.mocks.length) html += '<p class="empty">Mock tests will appear here once the question bank is built.</p>';
      MOCKS.blueprints.forEach(function (bp) {
        var ms = MOCKS.mocks.filter(function (m) { return m.bp === bp.id; });
        if (!ms.length) return;
        var mixTxt = Object.keys(bp.mix).map(function (k) { return subjShort(k) + " " + bp.mix[k]; }).join(" · ");
        html += '<section class="section"><h2>' + esc(bp.title) + "</h2>" + (bp.desc ? '<p class="muted" style="margin-top:-4px">' + esc(bp.desc) + "</p>" : "") +
          '<p class="small"><span class="chip">' + ms[0].qids.length + " questions</span> <span class=\"chip\">" + bp.minutes + " min</span> <span class=\"chip\">" +
          (bp.neg ? "−" + bp.neg + " / wrong" : "no negative") + '</span> <span class="chip">' + esc(mixTxt) + '</span></p><div class="card-grid">';
        ms.forEach(function (m) {
          var tries = res.filter(function (r) { return r.ref === "mock:" + m.id; });
          var best = tries.reduce(function (b, r) { return !b || r.score > b.score ? r : b; }, null);
          html += '<div class="card set-card' + (tries.length ? " taken" : "") + '"><h3>' + esc(m.title) + "</h3>" +
            (best ? '<div class="small">Best: <span class="score-pill">' + best.score + " / " + best.max + "</span> · " + plural(tries.length, "attempt") + "</div>" : '<div class="small muted">Not attempted</div>') +
            '<div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-start="' + m.id + '">' + (tries.length ? "Retake" : "Start") + "</button>" +
            (tries.length ? '<button type="button" class="btn btn-sm" data-last="' + m.id + '">Review last</button>' : "") + "</div></div>";
        });
        html += "</div></section>";
      });
      html += '<section class="section"><h2>Build a custom mock</h2><div class="card"><div class="setup-grid">' +
        QB.subjects.map(function (s) {
          var avail = QB.questions.filter(function (q) { return q.s === s.k && !q.u; }).length;
          return '<label class="field">' + esc(s.label) + ' <span class="muted small">(' + avail + ' available)</span><input type="number" min="0" max="' + avail + '" value="' + (s.k === "cse" ? 30 : 5) + '" data-mix="' + s.k + '"></label>';
        }).join("") +
        '<label class="field">Minutes<input type="number" min="0" value="30" id="c-min"></label>' +
        '<label class="field">Negative marking<select id="c-neg"><option value="0">None</option><option value="0.25" selected>−0.25</option><option value="0.5">−0.50</option></select></label>' +
        '</div><div class="btn-row" style="margin-top:12px"><button type="button" class="btn btn-primary" id="c-start">Start custom mock</button><span class="muted small">Questions are drawn at random; disputed keys are excluded.</span></div></div></section>';
      root.onclick = null;
      root.innerHTML = html;
    }
    root.addEventListener("click", function (e) {
      var s = e.target.closest("[data-start]");
      if (s) {
        var m = MOCKS.mocks.filter(function (x) { return x.id === s.getAttribute("data-start"); })[0];
        if (m) runExam(root, { key: "mock", title: m.title, qids: m.qids, minutes: m.minutes, neg: m.neg, mark: m.mark, kind: "mock", ref: "mock:" + m.id, page: "mock.html" });
        return;
      }
      var l = e.target.closest("[data-last]");
      if (l) {
        var r = results().filter(function (x) { return x.ref === "mock:" + l.getAttribute("data-last"); })[0];
        if (r) showResult(root, r, { onNew: function () { render(); } });
        return;
      }
      if (e.target.id === "c-start") {
        var qids = [];
        $all("[data-mix]", root).forEach(function (inp) {
          var k = inp.getAttribute("data-mix"), n = Math.max(0, parseInt(inp.value, 10) || 0);
          var pool = shuffle(QB.questions.filter(function (q) { return q.s === k && !q.u; }));
          qids = qids.concat(pool.slice(0, n).map(function (q) { return q.id; }));
        });
        if (!qids.length) { APP.toast("Pick at least one question"); return; }
        var mins = Math.max(0, parseInt($("#c-min", root).value, 10) || 0);
        runExam(root, { key: "custom", title: "Custom mock (" + qids.length + " Qs)", qids: qids, minutes: mins, neg: parseFloat($("#c-neg", root).value), mark: 1, kind: "mock", ref: "custom", page: "mock.html" });
      }
    });
    resumeBanner(root, "mock.html");
    render();
    void prefs;
  }

  // ================================================================ REVIEW PAGE
  function reviewApp(root) {
    var tab = APP.param("tab") || "mistakes";
    var subj = "all";
    function mistakes() {
      return QB.questions.filter(function (q) { var r = QSTAT[q.id]; return r && r[2] === 0; })
        .sort(function (a, b) { return QSTAT[b.id][3] - QSTAT[a.id][3]; });
    }
    function books() {
      BOOK = store.get("bookmarks", {});
      return QB.questions.filter(function (q) { return BOOK[q.id]; }).sort(function (a, b) { return BOOK[b.id] - BOOK[a.id]; });
    }
    function weak() {
      var t = {};
      QB.questions.forEach(function (q) {
        var r = QSTAT[q.id];
        if (!r) return;
        var k = q.s + ":" + q.t, x = t[k] || (t[k] = { s: q.s, t: q.t, att: 0, ok: 0, qs: 0 });
        x.att += r[0]; x.ok += r[1]; x.qs++;
      });
      return Object.keys(t).map(function (k) { return t[k]; }).filter(function (x) { return x.att >= 3; })
        .sort(function (a, b) { return a.ok / a.att - b.ok / b.att; });
    }
    function render() {
      var m = mistakes(), b = books(), h = store.get("results", []), w = weak();
      var tabs = [["mistakes", "Mistakes", m.length], ["bookmarks", "Bookmarks", b.length], ["weak", "Weak topics", w.length], ["history", "History", h.length]];
      var html = '<div class="filter-bar"><div class="seg" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + " (" + t[2] + ")</button>";
      }).join("") + "</div></div>";
      if (tab === "mistakes" || tab === "bookmarks") {
        var list = (tab === "mistakes" ? m : b).filter(function (q) { return subj === "all" || q.s === subj; });
        html += '<div class="filter-bar"><select id="rv-subj"><option value="all">All subjects</option>' + QB.subjects.map(function (s) {
          return '<option value="' + s.k + '"' + (subj === s.k ? " selected" : "") + ">" + esc(s.label) + "</option>";
        }).join("") + "</select>" + (list.length ? '<button type="button" class="btn btn-primary btn-sm" data-practise>Practise these ' + list.length + "</button>" : "") +
          '<span class="muted small">' + (tab === "mistakes" ? "A question leaves this list once you answer it correctly." : "Tap ☆ on any question to bookmark it.") + "</span></div>";
        html += list.length ? list.slice(0, 300).map(function (q, i) {
          var r = QSTAT[q.id];
          var extra = r ? '<span class="badge">' + r[1] + "/" + r[0] + " correct</span>" : "";
          return staticQ(q, i + 1, q.a, extra).replace('class="qcard list-q"', 'class="qcard list-q" data-idx="' + i + '"');
        }).join("") : '<p class="empty">' + (tab === "mistakes" ? "No mistakes recorded yet — practise some questions first." : "No bookmarks yet.") + "</p>";
        root.innerHTML = html;
        $all(".list-q", root).forEach(function (card) {
          var q = BY_ID[card.getAttribute("data-qid")];
          markOptions(card, q, q.a);
          var v = $(".verdict", card); if (v) v.textContent = "Answer: " + LETTERS[q.a];
          var fb = $(".feedback", card); if (fb) fb.classList.remove("ok");
        });
        root._list = list;
      } else if (tab === "weak") {
        html += w.length ? '<div class="card"><table class="simple"><thead><tr><th>Topic</th><th class="num">Questions seen</th><th class="num">Accuracy</th><th></th></tr></thead><tbody>' +
          w.map(function (x) {
            var a = pct(x.ok, x.att);
            return '<tr><td><span class="dot s-' + x.s + '"></span> ' + esc(topicLabel(x.t)) + ' <span class="muted small">· ' + esc(subjShort(x.s)) + '</span></td><td class="num">' + x.qs +
              '</td><td class="num"><b style="color:' + (a < 50 ? "var(--bad)" : a < 75 ? "var(--warn)" : "var(--ok)") + '">' + a + '%</b></td><td class="num"><a class="btn btn-sm" href="practice.html?topic=' +
              encodeURIComponent(x.s + ":" + x.t) + '">Practise</a></td></tr>';
          }).join("") + "</tbody></table></div>" : '<p class="empty">Answer at least 3 questions in a topic to see its accuracy here.</p>';
        root.innerHTML = html;
      } else {
        html += h.length ? '<div class="card"><div class="table-wrap" style="border:0"><table class="simple"><thead><tr><th>Date</th><th>Test</th><th class="num">Marks</th><th class="num">Score</th><th class="num">Accuracy</th><th class="num">Time</th><th></th></tr></thead><tbody>' +
          h.map(function (r, i) {
            return "<tr><td>" + APP.fmtDate(r.ts) + "</td><td>" + esc(r.title) + ' <span class="muted small">· ' + esc(r.type) + '</span></td><td class="num">' + r.score + " / " + r.max +
              '</td><td class="num">' + Math.max(0, pct(r.score, r.max)) + '%</td><td class="num">' + pct(r.correct, r.correct + r.wrong) + '%</td><td class="num">' + APP.fmtDuration(r.secs || 0) +
              '</td><td class="num">' + (r.qids ? '<button type="button" class="btn btn-sm" data-hist="' + i + '">Review</button>' : "") + "</td></tr>";
          }).join("") + '</tbody></table></div></div><div class="btn-row" style="margin-top:12px"><button type="button" class="btn btn-sm btn-ghost btn-danger" data-clear>Clear history</button></div>' :
          '<p class="empty">No tests taken yet.</p>';
        root.innerHTML = html;
      }
    }
    root.addEventListener("click", function (e) {
      var t = e.target.closest("[data-tab]");
      if (t) { tab = t.getAttribute("data-tab"); render(); return; }
      if (e.target.closest("[data-practise]") && root._list) { runLearn(root, shuffle(root._list), { title: tab === "mistakes" ? "Mistake review" : "Bookmarked questions", onNew: function () { QSTAT = store.get("qstat", {}); render(); } }); return; }
      var hb = e.target.closest("[data-hist]");
      if (hb) { var r = store.get("results", [])[+hb.getAttribute("data-hist")]; if (r) showResult(root, r, { onNew: function () { render(); } }); return; }
      if (e.target.closest("[data-clear]")) {
        modal("Clear test history?", "<p>This removes all saved results. Question statistics and bookmarks are kept.</p>", "Clear history", function () { store.set("results", []); render(); });
      }
    });
    root.addEventListener("change", function (e) { if (e.target.id === "rv-subj") { subj = e.target.value; render(); } });
    render();
  }

  // ================================================================ boot
  function boot() {
    var el;
    if ((el = document.getElementById("practice-app"))) practiceApp(el);
    else if ((el = document.getElementById("pyq-app"))) pyqApp(el);
    else if ((el = document.getElementById("mock-app"))) mockApp(el);
    else if ((el = document.getElementById("review-app"))) reviewApp(el);
  }
  window.QUIZ = { runLearn: runLearn, runExam: runExam, showResult: showResult };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
