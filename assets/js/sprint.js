/* 7-day plan: home page, day pages and mock papers. Progress lives under the "sprint" key. */
(function () {
  "use strict";
  var APP = window.APP, S = window.SPRINT;
  if (!APP || !S) return;
  var store = APP.store, esc = APP.esc;
  var DAY_MS = 86400000;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // state = {blocks: {"1:learn": ts}, quiz: {"1": {c, n, ts}}, papers: {"1": {marks: {sec: n}, end: ts}}}
  function load() {
    var s = store.get("sprint", {}) || {};
    s.blocks = s.blocks || {}; s.quiz = s.quiz || {}; s.papers = s.papers || {};
    return s;
  }
  function save(s) { store.set("sprint", s); if (APP.paintNavDays) APP.paintNavDays(); }

  function isDone(d, b, s) { return !!s.blocks[d.n + ":" + b.id]; }
  function firstOpen(d, s) { return d.blocks.filter(function (b) { return !isDone(d, b, s); })[0] || null; }
  function dayDone(d, s) { return !firstOpen(d, s); }
  function dayStarted(d, s) { return d.blocks.some(function (b) { return isDone(d, b, s); }); }
  function minutesLeft(d, s) {
    return d.blocks.reduce(function (t, b) { return t + (isDone(d, b, s) ? 0 : b.min); }, 0);
  }

  function atMidnight(date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate()); }
  function dateOf(iso) { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  var EXAM_DAY = dateOf(S.exam.slice(0, 10));
  function daysToExam() { return Math.round((EXAM_DAY - atMidnight(new Date())) / DAY_MS); }

  var WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function niceDate(iso) { var d = dateOf(iso); return WD[d.getDay()] + " " + d.getDate() + " " + MO[d.getMonth()]; }
  function hours(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + " minutes";
    return h + (h === 1 ? " hour" : " hours") + (m ? " " + m + " min" : "");
  }

  // ================================================================ home
  function home() {
    var s = load(), left = daysToExam();
    var todo = S.days.filter(function (d) { return !dayDone(d, s); });
    var title = $("#home-title"), now = $("#now"), week = $("#week"), pace = $("#pace");

    title.textContent = left > 1 ? left + " days to your written exam" : left === 1 ? "Your written exam is tomorrow"
      : left === 0 ? "Your written exam is today" : "The written exam is over";

    if (left < 0) {
      now.innerHTML = '<div class="now-main"><p class="now-kicker">Next</p><h2>Get ready for the viva</h2>' +
        "<p>Check bhtpa.gov.bd and your SMS every day. The viva can be called within days of the result.</p></div>" +
        '<div class="now-side"><a class="btn btn-primary" href="viva.html">Open viva preparation</a></div>';
    } else if (left === 0) {
      now.innerHTML = '<div class="now-main"><p class="now-kicker">Today</p><h2>Eat, pack, leave early</h2>' +
        "<p>Nothing new today. Be at the centre by 9:00 and in your seat by 9:30.</p></div>" +
        '<div class="now-side"><a class="btn btn-primary" href="exam-day.html">Open the checklist</a></div>';
    } else if (!todo.length || left === 1) {
      now.innerHTML = '<div class="now-main"><p class="now-kicker">Next</p><h2>' + (left === 1 ? "Light revision only" : "All seven days are done") + "</h2>" +
        "<p>Read the final sheet once, run through the cards you missed, pack your bag and sleep early.</p></div>" +
        '<div class="now-side"><a class="btn btn-primary" href="final-sheet.html">Open the final sheet</a><a class="btn" href="exam-day.html">Exam-day checklist</a></div>';
    } else {
      var d = todo[0], b = firstOpen(d, s), started = dayStarted(d, s);
      now.innerHTML = '<div class="now-main"><p class="now-kicker">' + (started ? "Continue" : "Do this next") + " · Day " + d.n + " of " + S.days.length + "</p>" +
        "<h2>" + esc(d.title) + "</h2><p>" + esc(d.goal) + "</p>" +
        '<div class="now-side"><a class="btn btn-primary" href="day-' + d.n + ".html#b-" + b.id + '">' + (started ? "Go on with " + esc(b.label) : "Start Day " + d.n) + "</a>" +
        '<span class="muted small">' + (started ? hours(minutesLeft(d, s)) + " left today" : "about " + hours(minutesLeft(d, s))) + "</span></div></div>" +
        '<ol class="now-blocks">' + d.blocks.map(function (x) {
          var done = isDone(d, x, s), cur = x === b;
          return '<li class="' + (done ? "done" : cur ? "cur" : "") + '"><span class="tick" aria-hidden="true">' + (done ? "✓" : "") + '</span><span><b>' + esc(x.label) + "</b><small>" + esc(x.title) +
            '</small></span><span class="min">' + x.min + " min</span></li>";
        }).join("") + "</ol>";
    }

    // pace line: study days left against calendar days left (the exam day itself does not count)
    var free = Math.max(0, left), spare = free - todo.length;
    if (left <= 0) pace.textContent = "";
    else if (!todo.length) pace.textContent = "Plan finished with " + left + (left === 1 ? " day" : " days") + " to spare.";
    else if (spare >= 0) pace.textContent = todo.length + (todo.length === 1 ? " study day" : " study days") + " left, " + (spare ? spare + " spare." : "none to spare.");
    else pace.innerHTML = "You have " + free + (free === 1 ? " day" : " days") + " for " + todo.length + " study days. Skip the “Learn” blocks you already know, and keep both mock papers.";

    var today = atMidnight(new Date()).getTime();
    var next = todo[0] ? todo[0].n : 0;
    var rows = S.days.map(function (d) {
      var done = dayDone(d, s), q = s.quiz[d.n];
      var state = done ? "done" : d.n === next ? "cur" : "";
      var note = done ? "Done" + (q ? ", quiz " + q.c + "/" + q.n : "") : dayStarted(d, s) ? "Started" : "";
      return '<li class="' + state + (dateOf(d.date).getTime() === today ? " today" : "") + '"><a href="day-' + d.n + '.html"><span class="wk-no">' + (done ? "✓" : d.n) +
        '</span><span class="wk-t"><b>' + esc(d.title) + "</b><small>" + d.blocks.map(function (b) { return esc(b.label); }).join(" · ") +
        '</small></span><span class="wk-d">' + niceDate(d.date) + (note ? "<small>" + esc(note) + "</small>" : "") + "</span></a></li>";
    });
    rows.push('<li class="spare"><a href="final-sheet.html"><span class="wk-no">·</span><span class="wk-t"><b>Catch up, then light revision</b><small>Anything unfinished, the final sheet, pack your bag</small></span><span class="wk-d">Thu 31 Dec, Fri 1 Jan</span></a></li>');
    rows.push('<li class="exam"><a href="exam-day.html"><span class="wk-no">★</span><span class="wk-t"><b>Written exam</b><small>Hour-by-hour checklist</small></span><span class="wk-d">Sat 2 Jan<small>10:00 AM</small></span></a></li>');
    week.innerHTML = rows.join("");

    var ex = $("#export-btn"), im = $("#import-file");
    if (ex) ex.onclick = APP.exportProgress;
    if (im) im.onchange = function () { if (im.files && im.files[0]) APP.importProgress(im.files[0], function (ok) { if (ok) home(); }); im.value = ""; };
  }

  // ================================================================ day page
  var baseTitle = document.title, ticking = null;

  function stopClock() { if (ticking) { clearInterval(ticking.id); ticking = null; document.title = baseTitle; } }
  function clock(btn, out, minutes) {
    if (ticking) {
      var same = ticking.btn === btn;
      ticking.btn.textContent = ticking.label; ticking.out.textContent = "";
      stopClock();
      if (same) return;
    }
    var end = Date.now() + minutes * 60000, label = btn.textContent;
    btn.textContent = "Stop timer";
    function tick() {
      var left = Math.round((end - Date.now()) / 1000);
      if (left <= 0) {
        out.textContent = "Time is up"; btn.textContent = label; stopClock();
        APP.toast("Time is up for this block. Move on, even if it isn't finished.");
        return;
      }
      out.textContent = APP.fmtDuration(left);
      document.title = APP.fmtDuration(left) + " · " + baseTitle;
    }
    ticking = { btn: btn, out: out, label: label, id: setInterval(tick, 1000) };
    tick();
  }

  function dayPage(root) {
    var n = +root.getAttribute("data-day");
    var d = S.days.filter(function (x) { return x.n === n; })[0];
    if (!d) return;
    var blocks = $all(".blk", root);

    function paint() {
      var s = load();
      blocks.forEach(function (el) {
        var done = !!s.blocks[n + ":" + el.getAttribute("data-block")];
        el.classList.toggle("done", done);
        $(".blk-no", el).textContent = done ? "✓" : blocks.indexOf(el) + 1;
        var btn = $("[data-done]", el);
        btn.classList.toggle("btn-primary", !done);
        if (!btn.dataset.label) btn.dataset.label = btn.textContent;
        btn.textContent = done ? "Mark as not done" : btn.dataset.label;
      });
      $all("[data-step]", root).forEach(function (li) { li.classList.toggle("done", !!s.blocks[n + ":" + li.getAttribute("data-step")]); });
      $("#day-end", root).hidden = !dayDone(d, s);
    }
    function openOnly(el, scroll) {
      blocks.forEach(function (b) { b.open = b === el; });
      if (el && scroll) requestAnimationFrame(function () { el.scrollIntoView({ behavior: "smooth", block: "start" }); });
    }

    // Opening one block closes the others, so only one thing is ever on screen.
    blocks.forEach(function (el) {
      $("summary", el).addEventListener("click", function (e) {
        e.preventDefault();
        if (el.open) el.open = false; else openOnly(el, true);
      });
    });
    root.addEventListener("click", function (e) {
      var step = e.target.closest(".day-steps a");
      if (step) { e.preventDefault(); openOnly($(step.getAttribute("href"), root), true); return; }
      var t = e.target.closest("[data-timer]");
      if (t) { var blk = t.closest(".blk"); clock(t, $(".blk-clock", blk), +blk.getAttribute("data-min")); return; }
      var done = e.target.closest("[data-done]");
      if (!done) return;
      var s = load(), id = done.getAttribute("data-done"), key = n + ":" + id;
      if (s.blocks[key]) { delete s.blocks[key]; save(s); paint(); return; }
      s.blocks[key] = Date.now();
      save(s);
      if (ticking) { ticking.btn.textContent = ticking.label; ticking.out.textContent = ""; stopClock(); }
      paint();
      var next = firstOpen(d, load());
      if (next) openOnly($("#b-" + next.id, root), true);
      else { openOnly(null); $("#day-end", root).scrollIntoView({ behavior: "smooth", block: "center" }); }
    });

    paint();
    var hash = location.hash.slice(1), target = hash && document.getElementById(hash);
    if (target && target.classList.contains("blk")) openOnly(target, false);
    else {
      var first = firstOpen(d, load());
      openOnly(first ? $("#b-" + first.id, root) : null, false);
    }
    window.addEventListener("hashchange", function () {
      var el = document.getElementById(location.hash.slice(1));
      if (el && el.classList.contains("blk")) openOnly(el, true);
    });
    quizBox(d);
    repairBox();
  }

  // The recall cards: one button shows or hides every answer in that group.
  function recall() {
    $all("[data-recall]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var on = btn.getAttribute("aria-pressed") !== "true";
        btn.setAttribute("aria-pressed", on ? "true" : "false");
        btn.textContent = on ? "Hide all answers" : "Show all answers";
        $all(".rc", btn.closest(".recall")).forEach(function (c) { c.open = on; });
      });
    });
  }

  function questions(ids) {
    var by = {};
    ((window.QBANK || {}).questions || []).forEach(function (q) { by[q.id] = q; });
    return ids.map(function (id) { return by[id]; }).filter(Boolean);
  }

  function quizBox(d) {
    var box = $("#sprint-quiz");
    if (!box || !window.QUIZ) return;
    var qs = questions(d.quiz);
    function intro() {
      var last = load().quiz[d.n];
      box.onclick = null;
      box.innerHTML = '<div class="quiz-intro"><div><b>' + qs.length + " questions, answers shown as you go</b>" +
        '<p class="muted small">' + (last ? "Last time you got " + last.c + " of " + last.n + "." : "Taken from real exam papers. The source is printed above each question; one without a source is new.") + "</p></div>" +
        '<button type="button" class="btn btn-primary" id="quiz-go">' + (last ? "Take it again" : "Start the quiz") + "</button></div>";
      $("#quiz-go", box).onclick = start;
    }
    function start() {
      window.QUIZ.runLearn(box, qs, {
        title: "Day " + d.n + " quiz", onNew: intro,
        onFinish: function (res) {
          var s = load();
          s.quiz[d.n] = { c: res.correct, n: res.n, ts: Date.now() };
          save(s);
        }
      });
    }
    intro();
  }

  // Day 7: every quiz question of the week that is still wrong.
  function repairBox() {
    var box = $("#sprint-repair");
    if (!box || !window.QUIZ) return;
    function intro() {
      var stat = store.get("qstat", {}), ids = [];
      S.days.forEach(function (d) { d.quiz.forEach(function (id) { if (stat[id] && stat[id][2] === 0) ids.push(id); }); });
      var qs = questions(ids);
      box.onclick = null;
      box.innerHTML = '<div class="quiz-intro"><div><b>' + (qs.length ? qs.length + (qs.length === 1 ? " question" : " questions") + " still wrong this week" : "No open mistakes") + "</b>" +
        '<p class="muted small">' + (qs.length ? "A question leaves this list as soon as you answer it correctly." : "Questions you get wrong in the daily quizzes collect here.") + "</p></div>" +
        (qs.length ? '<button type="button" class="btn btn-primary" id="repair-go">Redo them</button>' : "") + "</div>";
      var go = $("#repair-go", box);
      if (go) go.onclick = function () { window.QUIZ.runLearn(box, qs, { title: "This week's mistakes", onNew: intro }); };
    }
    intro();
  }

  // ================================================================ mock paper
  function paperPage(root) {
    var n = root.getAttribute("data-paper"), minutes = +root.getAttribute("data-minutes"), full = +root.getAttribute("data-marks");
    var timer = $("#paper-timer"), startBtn = $("#paper-start"), reveal = $("#paper-reveal"), iv = null;
    function rec(s) { return s.papers[n] || (s.papers[n] = { marks: {} }); }

    function tick() {
      var end = rec(load()).end;
      if (!end) return;
      var left = Math.round((end - Date.now()) / 1000);
      timer.textContent = APP.fmtDuration(Math.max(0, left));
      timer.classList.toggle("low", left <= 600);
      if (left <= 0) {
        clearInterval(iv); iv = null;
        startBtn.textContent = "Start again";
        APP.toast("Time is up. Put the pen down and mark your paper.");
      }
    }
    function run() { if (iv) clearInterval(iv); iv = setInterval(tick, 1000); startBtn.textContent = "Stop the timer"; tick(); }
    startBtn.onclick = function () {
      var s = load(), r = rec(s);
      if (iv) {
        clearInterval(iv); iv = null; delete r.end; save(s);
        timer.textContent = minutes + ":00"; timer.classList.remove("low"); startBtn.textContent = "Start the timer";
        return;
      }
      r.end = Date.now() + minutes * 60000; save(s); run();
    };
    var end = rec(load()).end;
    if (end && end > Date.now()) run();

    root.classList.add("answers-off");
    reveal.onclick = function () {
      var on = reveal.getAttribute("aria-pressed") !== "true";
      reveal.setAttribute("aria-pressed", on ? "true" : "false");
      reveal.textContent = on ? "Hide the model answers" : "I've finished: show model answers";
      root.classList.toggle("answers-off", !on);
      $all("details.written-a", root).forEach(function (x) { x.open = on; });
      if (on) APP.toast("Model answers are open. Mark strictly, then enter your marks at the end.");
    };

    var inputs = $all("[data-sec]", root), total = $("#paper-total"), verdict = $("#paper-verdict");
    var saved = rec(load()).marks || {};
    inputs.forEach(function (i) { if (saved[i.getAttribute("data-sec")] !== undefined) i.value = saved[i.getAttribute("data-sec")]; });
    function sum() {
      var t = 0, filled = 0, weakest = null;
      inputs.forEach(function (i) {
        if (i.value === "") return;
        var max = +i.max, v = Math.max(0, Math.min(max, parseFloat(i.value) || 0));
        t += v; filled++;
        if (!weakest || v / max < weakest.p) weakest = { p: v / max, name: i.closest("tr").firstChild.textContent };
      });
      total.textContent = filled ? Math.round(t * 10) / 10 : "–";
      if (filled < inputs.length) { verdict.textContent = filled ? "Fill in every part to see where you stand." : ""; return; }
      var pct = Math.round((100 * t) / full);
      verdict.textContent = pct + "%. " + (pct >= 60 ? "Comfortably above the 50% pass mark." : pct >= 50 ? "Above the pass mark, but only just." : "Below the pass mark for now.") +
        " Your weakest part was " + weakest.name + ". Repair that first.";
    }
    inputs.forEach(function (i) {
      i.addEventListener("input", function () {
        var s = load(), r = rec(s);
        r.marks = r.marks || {};
        if (i.value === "") delete r.marks[i.getAttribute("data-sec")]; else r.marks[i.getAttribute("data-sec")] = parseFloat(i.value);
        save(s); sum();
      });
    });
    sum();
  }

  function init() {
    recall();
    var el;
    if ($("#week")) home();
    if ((el = $("article.day"))) dayPage(el);
    if ((el = $("article.paper"))) paperPage(el);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
