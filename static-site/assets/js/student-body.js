/* ============================================================
   CARE: Student Body (About > Leadership)
   The page ships with the list from assets/data/student-body.json.
   This script fetches the live list (Google Apps Script feed, filled
   by the upload form) and swaps it in. If the feed is slow or down,
   the baked-in list simply stays. Markup mirrors student_body_section()
   in _generator/build.py.
   ============================================================ */
(function () {
  "use strict";
  var root = document.querySelector("[data-student-body]");
  if (!root || !root.getAttribute("data-feed") || !window.fetch) return;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function initials(name) {
    var p = String(name).trim().split(/\s+/);
    return ((p[0] || "").charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : "")).toUpperCase();
  }
  function safeUrl(u) {
    return typeof u === "string" && /^https:\/\/(lh3\.googleusercontent\.com|drive\.google\.com)\//.test(u) ? u : null;
  }

  // Photos already on the page (local files from student-body.json), keyed by role + name, so a
  // feed row that has no Drive photo yet keeps the portrait the site ships with.
  var baked = {};
  root.querySelectorAll(".director-card").forEach(function (c) {
    var img = c.querySelector(".director-photo img"), n = c.querySelector(".name"), r = c.querySelector(".role");
    if (img && n && r) baked[r.textContent.trim() + "|" + n.textContent.trim()] = img.getAttribute("src");
  });

  function card(m) {
    var photo = safeUrl(m.photo) || baked[String(m.role).trim() + "|" + String(m.name).trim()] || null;
    var fb = safeUrl(m.photoFallback), visual;
    if (photo) {
      visual = '<div class="director-photo"><img src="' + esc(photo) + '"' + (fb ? ' data-fallback="' + esc(fb) + '"' : "") +
        ' alt="Portrait of ' + esc(m.name) + '" width="640" height="800" loading="lazy" decoding="async" referrerpolicy="no-referrer"></div>';
    } else {
      visual = '<div class="director-photo director-photo--initials" aria-hidden="true">' + esc(initials(m.name)) + "</div>";
    }
    return '<article class="director-card">' + visual + '<div class="director-meta"><h4 class="name">' + esc(m.name) +
      '</h4><p class="role">' + esc(m.role) + "</p></div></article>";
  }

  // Drive sometimes refuses the lh3 URL; try the thumbnail URL, then fall back to initials.
  function wireFallbacks() {
    root.querySelectorAll(".director-photo img").forEach(function (img) {
      function onError() {
        var fb = img.getAttribute("data-fallback");
        if (fb && img.src !== fb) { img.removeAttribute("data-fallback"); img.src = fb; return; }
        var box = img.parentNode;
        box.className = "director-photo director-photo--initials";
        box.setAttribute("aria-hidden", "true");
        box.textContent = initials((img.getAttribute("alt") || "").replace(/^Portrait of /, ""));
      }
      img.addEventListener("error", onError);
      if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) onError();  // failed before this script ran
    });
  }
  wireFallbacks();

  var ctrl = window.AbortController ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 10000);
  fetch(root.getAttribute("data-feed"), ctrl ? { signal: ctrl.signal } : {})
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      clearTimeout(timer);
      var cur = d && d.current;
      if (!cur || !cur.year || !cur.members || !cur.members.length) return;
      root.querySelectorAll("[data-sb-year]").forEach(function (el) { el.textContent = cur.year; });
      root.querySelector("[data-sb-grid]").innerHTML = cur.members.map(card).join("");
      wireFallbacks();
    })
    .catch(function () { /* keep the baked-in list */ });
})();
