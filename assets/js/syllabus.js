/* Syllabus tracker: renders window.SYLLABUS as a checklist with saved progress. */
(function () {
  "use strict";
  var APP = window.APP;
  if (!APP) return;
  var store = APP.store, esc = APP.esc;
  var DATA = window.SYLLABUS || [];
  var root = document.getElementById("syllabus-app");
  if (!root) return;
  var rel = window.SITE_REL || "";
  var state = store.get("syllabus", {});
  var openState = store.get("syllabusOpen", {});

  function key(s, t, item) { return s + ":" + t + ":" + APP.hash(item); }
  function pct(a, b) { return b ? Math.round((100 * a) / b) : 0; }

  function render() {
    var allTotal = 0, allDone = 0;
    var html = DATA.map(function (subj) {
      var total = 0, done = 0;
      var topics = subj.topics.map(function (t) {
        var items = t.items.map(function (it) {
          var k = key(subj.subject, t.id, it);
          total++;
          if (state[k]) done++;
          return '<li><label><input type="checkbox" data-k="' + esc(k) + '"' + (state[k] ? " checked" : "") + "><span>" + esc(it) + "</span></label></li>";
        }).join("");
        var tDone = t.items.filter(function (it) { return state[key(subj.subject, t.id, it)]; }).length;
        var links = "";
        if (t.note) links += '<a class="btn btn-sm" href="' + rel + "notes/" + esc(t.note) + '.html">Notes</a>';
        if (t.practice) links += '<a class="btn btn-sm" href="' + rel + "practice.html?topic=" + encodeURIComponent(t.practice) + '">Practice</a>';
        return '<div class="syl-topic"><div class="syl-topic-head"><h3>' + esc(t.title) + '</h3><span class="badge' + (tDone === t.items.length ? " badge-ok" : "") + '">' +
          tDone + "/" + t.items.length + '</span>' + (t.weight ? '<span class="badge badge-src">' + esc(t.weight) + "</span>" : "") +
          '<span class="links">' + links + "</span></div><ul class=\"syl-items\">" + items + "</ul></div>";
      }).join("");
      allTotal += total; allDone += done;
      var open = openState[subj.subject] !== false;
      return '<details class="syl-subject" data-s="' + esc(subj.subject) + '"' + (open ? " open" : "") + '><summary><span><span class="dot s-' + esc(subj.subject) + '"></span> ' +
        esc(subj.title) + ' <span class="muted small">' + done + "/" + total + '</span></span><div class="bar"><span style="width:' + pct(done, total) + '%"></span></div></summary>' +
        '<div class="syl-body">' + (subj.intro ? '<p class="muted small">' + esc(subj.intro) + "</p>" : "") + topics + "</div></details>";
    }).join("");
    root.innerHTML = '<div class="card" style="margin-bottom:16px"><div class="progress-line"><b>' + pct(allDone, allTotal) + '% covered</b><div class="bar"><span style="width:' +
      pct(allDone, allTotal) + '%"></span></div><span class="muted small">' + allDone + " / " + allTotal + ' items</span></div>' +
      '<div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-sm" data-all="open">Expand all</button><button type="button" class="btn btn-sm" data-all="close">Collapse all</button></div></div>' + html;
  }

  root.addEventListener("change", function (e) {
    var k = e.target.getAttribute && e.target.getAttribute("data-k");
    if (!k) return;
    state = store.get("syllabus", {});
    if (e.target.checked) state[k] = Date.now(); else delete state[k];
    store.set("syllabus", state);
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
  });
  root.addEventListener("toggle", function (e) {
    var d = e.target;
    if (d.classList && d.classList.contains("syl-subject")) {
      openState[d.getAttribute("data-s")] = d.open;
      store.set("syllabusOpen", openState);
    }
  }, true);
  root.addEventListener("click", function (e) {
    var b = e.target.closest("[data-all]");
    if (!b) return;
    var open = b.getAttribute("data-all") === "open";
    DATA.forEach(function (s) { openState[s.subject] = open; });
    store.set("syllabusOpen", openState);
    render();
  });
  render();
})();
