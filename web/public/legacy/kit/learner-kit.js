/*
 * Eschool design kit for the learner website: the few layout changes CSS can't make by itself.
 * It only moves and adds markup; every element keeps its id, so the original page scripts keep working.
 */
(function () {
  function dashboard() {
    var grid = document.querySelector('.dashboard-content > .dashboard-grid');
    if (!grid || grid.classList.contains('kit-columns')) return;
    var cards = Array.prototype.slice.call(grid.children);
    if (cards.length < 6) return;
    // the original order: Quick actions, My courses, Academic strength, Recent activity, Calendar, Friends
    var main = document.createElement('div');
    var side = document.createElement('div');
    main.className = 'kit-col kit-main';
    side.className = 'kit-col kit-side';
    [cards[0], cards[1], cards[3]].forEach(function (c) { main.appendChild(c); });
    [cards[2], cards[4], cards[5]].forEach(function (c) { side.appendChild(c); });
    cards.slice(6).forEach(function (c) { main.appendChild(c); });
    grid.appendChild(main);
    grid.appendChild(side);
    grid.classList.add('kit-columns');

    // "Pick up where you left off": the course furthest along that isn't finished, from the learner's own list
    var resume = document.createElement('section');
    resume.className = 'kit-resume';
    resume.hidden = true;
    resume.setAttribute('aria-label', 'Pick up where you left off');
    main.insertBefore(resume, main.firstChild);
    var list = document.getElementById('myCoursesList');
    function draw() {
      var items = list ? list.querySelectorAll('.course-item') : [];
      var pick = null, pct = 0;
      for (var i = 0; i < items.length; i++) {
        var bar = items[i].querySelector('[aria-valuenow]');
        var p = bar ? Number(bar.getAttribute('aria-valuenow')) || 0 : 0;
        if (p > 0 && p < 100) { pick = items[i]; pct = p; break; }
      }
      if (!pick) { resume.hidden = true; return; }
      var name = (pick.querySelector('.course-title') || {}).textContent || 'Your course';
      var dots = 10, on = Math.max(1, Math.round((pct / 100) * dots));
      var thread = '';
      for (var d = 0; d < dots; d++) thread += (d ? '<i class="' + (d < on ? 'on' : '') + '"></i>' : '') + '<b class="' + (d < on ? 'on' : '') + '"></b>';
      resume.innerHTML = '<small>Pick up where you left off</small><h3></h3><div class="kit-meta"></div>' +
        '<div class="kit-thread" aria-hidden="true">' + thread + '</div><a href="/courses">Continue lesson</a>';
      resume.querySelector('h3').textContent = name;
      resume.querySelector('.kit-meta').textContent = 'In progress · ' + pct + '% done';
      // the same way in as the course card: the courses page opens this course
      resume.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); pick.click(); window.location.href = pick.href; });
      resume.hidden = false;
    }
    draw();
    if (list && window.MutationObserver) new MutationObserver(draw).observe(list, { childList: true });
  }

  function run() {
    if (location.pathname === '/dashboard') dashboard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
