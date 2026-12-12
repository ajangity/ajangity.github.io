/* SMIL animations ignore prefers-reduced-motion, so pause them explicitly. */
(function () {
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll("svg.anim-svg").forEach((svg) => { try { svg.pauseAnimations(); svg.setCurrentTime(1.2); } catch (e) {} });
})();
