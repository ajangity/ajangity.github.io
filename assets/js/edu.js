/* Course pop-ups + prerequisite highlighting. Hover, keyboard focus, or tap. */
(function () {
  "use strict";
  const grid = document.querySelector(".quarters");
  const pop = document.getElementById("course-pop");
  if (!grid || !pop) return;
  const courses = [...grid.querySelectorAll(".course")];
  let active = null, hideT = 0, openedAt = 0;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function render(info) {
    const badge = info.planned ? `<span class="p-badge">Planned, ${esc(info.planned)}</span>` : "";
    pop.innerHTML = `${badge}<div class="p-code">${esc(info.code)}</div><div class="p-title">${esc(info.title)}</div>
      <p class="p-desc">${esc(info.desc)}</p><ul>${info.topics.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  }

  function place(el) {
    const r = el.getBoundingClientRect();
    pop.hidden = false;
    const pw = pop.offsetWidth, ph = pop.offsetHeight, gap = 12, m = 16;
    let left = r.left + r.width / 2 - pw / 2;
    left = Math.max(m, Math.min(left, window.innerWidth - pw - m));
    let top = r.bottom + gap, below = true;
    if (top + ph > window.innerHeight - m && r.top - gap - ph > m) { top = r.top - gap - ph; below = false; }
    pop.style.left = `${left + window.scrollX}px`;
    pop.style.top = `${top + window.scrollY}px`;
    pop.style.setProperty("--ox", `${r.left + r.width / 2 - left}px`);
    pop.style.setProperty("--oy", below ? "0%" : "100%");
  }

  function open(el) {
    clearTimeout(hideT);
    if (active === el) return;
    close(true);
    active = el;
    openedAt = performance.now();
    render(JSON.parse(el.dataset.info));
    place(el);
    requestAnimationFrame(() => pop.classList.add("show"));
    el.classList.add("is-active");
    el.setAttribute("aria-describedby", "course-pop");
    const pre = (el.dataset.pre || "").split(" ").filter(Boolean);
    pre.forEach((id) => { const p = document.getElementById(`c-${id}`); if (p) p.classList.add("is-prereq"); });
    grid.classList.add("has-focus");
  }

  function close(now) {
    const done = () => {
      if (!active) return;
      active.classList.remove("is-active");
      active.removeAttribute("aria-describedby");
      courses.forEach((c) => c.classList.remove("is-prereq"));
      grid.classList.remove("has-focus");
      pop.classList.remove("show");
      active = null;
      setTimeout(() => { if (!active) pop.hidden = true; }, 250);
    };
    clearTimeout(hideT);
    if (now) done(); else hideT = setTimeout(done, 90);
  }

  courses.forEach((el) => {
    el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") open(el); });
    el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") close(); });
    el.addEventListener("focus", () => open(el));
    el.addEventListener("blur", () => close());
    el.addEventListener("click", () => {
      if (active === el) { if (performance.now() - openedAt > 350) close(true); }
      else open(el);
    });
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(true); });
  document.addEventListener("pointerdown", (e) => { if (active && !e.target.closest(".course")) close(true); });
  window.addEventListener("resize", () => { if (active) place(active); });
  window.addEventListener("scroll", () => { if (active) place(active); }, { passive: true });
})();
