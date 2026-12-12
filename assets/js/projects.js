/* Projects page tabs: sliding indicator, arrow keys, #hash deep links. */
(function () {
  "use strict";
  const list = document.querySelector(".ptabs");
  if (!list) return;
  const tabs = [...list.querySelectorAll(".ptab")];
  const ink = list.querySelector(".ptab-ink");

  function moveInk(t) {
    ink.style.width = `${t.offsetWidth}px`;
    ink.style.transform = `translateX(${t.offsetLeft}px)`;
  }
  function select(t, focus) {
    tabs.forEach((x) => {
      const on = x === t;
      x.setAttribute("aria-selected", String(on));
      x.tabIndex = on ? 0 : -1;
      document.getElementById(x.getAttribute("aria-controls")).hidden = !on;
    });
    moveInk(t);
    if (focus) t.focus();
    history.replaceState(null, "", `#${t.id.replace("tab-", "")}`);
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => select(t));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length], true); }
    });
  });
  const fromHash = document.getElementById(`tab-${location.hash.slice(1)}`);
  const start = fromHash && tabs.includes(fromHash) ? fromHash : tabs[0];
  requestAnimationFrame(() => { select(start); history.replaceState(null, "", location.pathname + (fromHash ? location.hash : "")); });
  window.addEventListener("resize", () => moveInk(tabs.find((t) => t.getAttribute("aria-selected") === "true")));
  if (document.fonts) document.fonts.ready.then(() => moveInk(tabs.find((t) => t.getAttribute("aria-selected") === "true")));
})();
