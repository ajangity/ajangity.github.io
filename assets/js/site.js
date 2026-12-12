(function () {
  "use strict";
  const root = document.documentElement;
  root.classList.add("js");

  // page-load sequence (hero)
  const go = () => requestAnimationFrame(() => root.classList.add("loaded"));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else window.addEventListener("load", go);
  setTimeout(go, 1200); // never hold content hostage to a slow font

  // header border once scrolled
  const head = document.querySelector(".site-head");
  const onScroll = () => head && head.classList.toggle("scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // project filters (work page)
  const filters = document.querySelectorAll(".filter");
  const items = document.querySelectorAll(".work-item[data-tags]");
  filters.forEach((btn) => btn.addEventListener("click", () => {
    const tag = btn.dataset.filter;
    filters.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    items.forEach((it) => {
      const show = tag === "all" || it.dataset.tags.split(" ").includes(tag);
      if (show) {
        it.hidden = false;
        requestAnimationFrame(() => it.classList.remove("is-out"));
      } else {
        it.classList.add("is-out");
        setTimeout(() => { if (it.classList.contains("is-out")) it.hidden = true; }, 340);
      }
    });
    history.replaceState(null, "", tag === "all" ? location.pathname : `?tag=${tag}`);
  }));
  const pre = new URLSearchParams(location.search).get("tag");
  if (pre) { const b = document.querySelector(`.filter[data-filter="${pre}"]`); if (b) b.click(); }

  // case-study table of contents: active section + reading progress
  const toc = document.querySelectorAll(".toc a");
  const bar = document.querySelector(".progress span");
  if (toc.length) {
    const sections = [...toc].map((a) => document.querySelector(a.getAttribute("href")));
    const article = document.querySelector(".prose");
    const update = () => {
      let idx = 0;
      sections.forEach((s, i) => { if (s && s.getBoundingClientRect().top < 140) idx = i; });
      toc.forEach((a, i) => a.classList.toggle("active", i === idx));
      if (bar && article) {
        const r = article.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (window.innerHeight * 0.4 - r.top) / r.height));
        bar.style.transform = `scaleX(${p})`;
      }
    };
    window.addEventListener("scroll", update, { passive: true }); update();
  }
})();

// Show the clean URL (ajangity.github.io/) if someone lands on /index.html
if (location.pathname.endsWith("/index.html")) {
  history.replaceState(null, "", location.pathname.slice(0, -"index.html".length) + location.search + location.hash);
}
