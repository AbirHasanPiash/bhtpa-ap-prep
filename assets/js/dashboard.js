/* Dashboard: exam countdown, progress summary, recent results, backup. */
(function () {
  "use strict";
  var APP = window.APP;
  if (!APP) return;
  var store = APP.store, esc = APP.esc;
  var META = window.SITEMETA || { notes: [], subjects: [] };
  var QB = window.QBANK || { questions: [], subjects: [] };
  var MOCKS = window.MOCKS || { mocks: [] };
  function $(s) { return document.querySelector(s); }
  function pct(a, b) { return b ? Math.round((100 * a) / b) : 0; }

  function countdown(edit) {
    var box = $("#countdown");
    if (!box) return;
    // Official date (notice of 21 Dec 2026). A saved date counts only if it is later, i.e. the exam was postponed.
    var saved = store.get("examDate", ""), date = saved > "2027-01-02" ? saved : "2027-01-02";
    var html = "";
    if (!edit) {
      var exam = new Date(date + "T10:00:00");
      var days = Math.round((new Date(date + "T00:00:00") - new Date().setHours(0, 0, 0, 0)) / 86400000);   // calendar days, same as the home page
      html = days >= 0
        ? '<span class="big">' + days + '</span><span><b>day' + (days === 1 ? "" : "s") + " to the exam</b><br><span class=\"muted small\">" +
          exam.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + "</span></span>"
        : '<span><b>Exam date has passed</b> <span class="muted small">(' + esc(date) + ")</span></span>";
      html += '<button type="button" class="btn btn-sm" id="cd-change">Change date</button>';
    } else {
      html = '<span><b>Set a new date</b> <span class="muted small">if BHTPA reschedules the exam.</span></span>' +
        '<label class="field" style="flex-direction:row;align-items:center;gap:8px">Exam date <input type="date" id="cd-date"></label>' +
        '<button type="button" class="btn btn-sm btn-primary" id="cd-save">Save</button>';
    }
    box.innerHTML = html;
    var ch = $("#cd-change");
    if (ch) ch.addEventListener("click", function () { countdown(true); });
    var sv = $("#cd-save");
    if (sv) sv.addEventListener("click", function () {
      var v = $("#cd-date").value;
      if (!v) { APP.toast("Pick a date first"); return; }
      store.set("examDate", v); countdown();
    });
  }

  function stats() {
    var notesDone = store.get("notesDone", {});
    var nDone = META.notes.filter(function (n) { return notesDone[n.slug]; }).length;
    var syl = store.get("syllabus", {});
    var sylDone = 0, sylTotal = 0;
    (window.SYLLABUS || []).forEach(function (s) {
      s.topics.forEach(function (t) {
        t.items.forEach(function (it) { sylTotal++; if (syl[s.subject + ":" + t.id + ":" + APP.hash(it)]) sylDone++; });
      });
    });
    var qstat = store.get("qstat", {});
    var seen = 0, att = 0, ok = 0;
    QB.questions.forEach(function (q) { var r = qstat[q.id]; if (r) { seen++; att += r[0]; ok += r[1]; } });
    var results = store.get("results", []);
    var mocks = results.filter(function (r) { return r.type === "mock" || r.type === "pyq"; });
    var best = mocks.reduce(function (b, r) { return Math.max(b, pct(r.score, r.max)); }, 0);
    var avg = mocks.length ? Math.round(mocks.slice(0, 5).reduce(function (s, r) { return s + Math.max(0, pct(r.score, r.max)); }, 0) / Math.min(5, mocks.length)) : 0;
    var cards = [
      ["Notes studied", nDone + " / " + META.notes.length, pct(nDone, META.notes.length) + "% of topics", pct(nDone, META.notes.length), "notes.html"],
      ["Syllabus covered", pct(sylDone, sylTotal) + "%", sylDone + " of " + sylTotal + " items ticked", pct(sylDone, sylTotal), "syllabus.html"],
      ["Questions practised", seen + " / " + QB.questions.length, att ? pct(ok, att) + "% accuracy overall" : "start with Topic practice", pct(seen, QB.questions.length), "practice.html"],
      ["Tests taken", String(mocks.length), mocks.length ? "best " + best + "% · recent avg " + avg + "%" : MOCKS.mocks.length + " mock tests ready", pct(best, 100), "mock.html"]
    ];
    $("#stats").innerHTML = cards.map(function (c) {
      return '<a class="card stat" href="' + c[4] + '" style="text-decoration:none;color:inherit"><span class="stat-label">' + c[0] + '</span><span class="stat-value">' + esc(c[1]) +
        '</span><span class="stat-sub">' + esc(c[2]) + '</span><div class="bar" style="margin-top:8px"><span style="width:' + c[3] + '%"></span></div></a>';
    }).join("");

    // subject accuracy
    var rows = QB.subjects.map(function (s) {
      var total = 0, sSeen = 0, sAtt = 0, sOk = 0;
      QB.questions.forEach(function (q) {
        if (q.s !== s.k) return;
        total++;
        var r = qstat[q.id];
        if (r) { sSeen++; sAtt += r[0]; sOk += r[1]; }
      });
      if (!total) return "";
      var acc = pct(sOk, sAtt);
      var cls = !sAtt ? "" : acc >= 75 ? " ok" : acc >= 55 ? " warn" : " bad";
      return '<div class="subject-row"><span><span class="dot s-' + s.k + '"></span> ' + esc(s.label) + '</span><div class="bar' + cls + '"><span style="width:' + (sAtt ? acc : 0) +
        '%"></span></div><span class="val">' + (sAtt ? acc + "% · " + sSeen + "/" + total : "0/" + total) + "</span></div>";
    }).join("");
    $("#subject-rows").innerHTML = rows || '<p class="muted">No questions yet.</p>';

    // recent results
    var rec = results.slice(0, 6);
    $("#recent").innerHTML = rec.length
      ? '<table class="simple"><thead><tr><th>Date</th><th>Test</th><th class="num">Marks</th><th class="num">Score</th></tr></thead><tbody>' +
        rec.map(function (r) {
          return "<tr><td>" + APP.fmtDate(r.ts) + "</td><td>" + esc(r.title) + '</td><td class="num">' + r.score + " / " + r.max + '</td><td class="num">' + Math.max(0, pct(r.score, r.max)) + "%</td></tr>";
        }).join("") + '</tbody></table><p class="small" style="margin:8px 0 0"><a href="review.html?tab=history">Full history →</a></p>'
      : '<p class="muted" style="margin:0">No tests yet. Take <a href="mock.html">Mock test 1</a> early to find your baseline.</p>';

    // next mock suggestion
    var nextMock = MOCKS.mocks.filter(function (m) { return !results.some(function (r) { return r.ref === "mock:" + m.id; }); })[0];
    var nm = $("#next-mock");
    if (nm) {
      if (nextMock) { nm.textContent = "Next: " + nextMock.title; nm.href = "mock.html"; }
      else nm.textContent = "Mock tests";
    }
    var mistakes = Object.keys(qstat).filter(function (k) { return qstat[k][2] === 0; }).length;
    var mb = $("#mistake-btn");
    if (mb) mb.textContent = "Review mistakes (" + mistakes + ")";
  }

  function backup() {
    var ex = $("#export-btn"), im = $("#import-file");
    if (ex) ex.addEventListener("click", APP.exportProgress);
    if (im) im.addEventListener("change", function () {
      if (im.files && im.files[0]) APP.importProgress(im.files[0], function (ok) { if (ok) { countdown(); stats(); } });
      im.value = "";
    });
  }

  function init() { countdown(); stats(); backup(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
