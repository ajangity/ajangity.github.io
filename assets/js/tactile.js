/* --------------------------------------------------------------------------
   Tactile map tracking, illustrated.
   A printed floor plan slides and rotates under the camera while a hand
   covers part of it. The tracked crop (corners) follows the sheet, and the
   fingertip is projected through the inverse transform into map
   coordinates, shown in the inset. No participant footage is used.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NAVY = "20, 40, 75";

  // map in sheet coordinates (sheet = 340 x 440, like US Letter)
  const SW = 340, SH = 440;
  const mapLines = [
    [20, 20, 320, 20], [320, 20, 320, 420], [320, 420, 20, 420], [20, 420, 20, 20],
    [20, 180, 120, 180], [150, 180, 320, 180], [20, 260, 200, 260], [230, 260, 320, 260],
    [120, 20, 120, 180], [220, 20, 220, 150], [160, 260, 160, 420], [250, 300, 250, 420],
  ];
  const symbols = [[70, 100, "E"], [270, 90, "B"], [90, 340, "S"], [290, 350, "E"], [210, 340, "X"]];

  function init(stage) {
    const canvas = stage.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    let dpr = 1, cw = 0, ch = 0;
    function resize() {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
      cw = canvas.width; ch = canvas.height;
    }
    resize(); new ResizeObserver(resize).observe(canvas);

    const trailMap = [];
    let tracked = null;

    function pose(t) {
      const s = Math.min((ch * 0.7) / SH, (cw * 0.42) / SW);
      return {
        x: cw * 0.36 + Math.sin(t * 0.00035) * cw * 0.06,
        y: ch * 0.5 + Math.sin(t * 0.00027 + 1) * ch * 0.05,
        a: Math.sin(t * 0.0002) * 0.35 + 0.08,
        s: s,
      };
    }
    function toFrame(p, x, y) {
      const c = Math.cos(p.a), s = Math.sin(p.a);
      const lx = (x - SW / 2) * p.s, ly = (y - SH / 2) * p.s;
      return [p.x + lx * c - ly * s, p.y + lx * s + ly * c];
    }
    function toSheet(p, fx, fy) {
      const c = Math.cos(-p.a), s = Math.sin(-p.a);
      const dx = fx - p.x, dy = fy - p.y;
      return [(dx * c - dy * s) / p.s + SW / 2, (dx * s + dy * c) / p.s + SH / 2];
    }

    // fingertip path defined in map coordinates (explores rooms)
    function fingerMap(t) {
      const k = t * 0.00045;
      return [170 + Math.sin(k) * 120 + Math.sin(k * 2.7) * 20, 220 + Math.sin(k * 0.8 + 0.6) * 165];
    }

    function drawMap(p, alpha, thick) {
      ctx.strokeStyle = `rgba(${NAVY}, ${alpha})`;
      ctx.lineWidth = thick;
      ctx.beginPath();
      for (const l of mapLines) {
        const [a, b] = toFrame(p, l[0], l[1]), [c, d] = toFrame(p, l[2], l[3]);
        ctx.moveTo(a, b); ctx.lineTo(c, d);
      }
      ctx.stroke();
      ctx.fillStyle = `rgba(${NAVY}, ${alpha})`;
      ctx.font = `700 ${Math.round(16 * p.s)}px Schibsted Grotesk, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const [x, y, ch2] of symbols) {
        const [a, b] = toFrame(p, x, y);
        ctx.save(); ctx.translate(a, b); ctx.rotate(p.a); ctx.fillText(ch2, 0, 0); ctx.restore();
      }
    }

    function frame(t) {
      ctx.clearRect(0, 0, cw, ch);
      const p = pose(t);

      // sheet
      const corners = [[0, 0], [SW, 0], [SW, SH], [0, SH]].map(([x, y]) => toFrame(p, x, y));
      ctx.fillStyle = "#f3f1ec";
      ctx.beginPath(); corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
      drawMap(p, 0.75, Math.max(1.5, 2.2 * p.s));

      // fingertip in frame coordinates
      const fm = fingerMap(t);
      const [fx, fy] = toFrame(p, fm[0], fm[1]);

      // hand occluder (stylised finger, palm, forearm), solid so overlaps don't darken
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = "#c7c2b8";
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      const k1 = [fx + 34 * p.s, fy + 46 * p.s], palm = [fx + 70 * p.s, fy + 100 * p.s];
      ctx.lineWidth = 15 * p.s;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(k1[0], k1[1]); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(palm[0], palm[1], 48 * p.s, 38 * p.s, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 58 * p.s;
      ctx.beginPath(); ctx.moveTo(palm[0], palm[1]); ctx.lineTo(palm[0] + 260 * p.s, palm[1] + 300 * p.s); ctx.stroke();
      ctx.lineWidth = 12 * p.s;
      ctx.beginPath(); ctx.moveTo(palm[0] - 30 * p.s, palm[1] - 4 * p.s); ctx.lineTo(palm[0] - 62 * p.s, palm[1] - 26 * p.s); ctx.stroke();
      ctx.restore();

      // tracked crop: lags slightly, like a real tracker
      if (!tracked) tracked = corners.map((c) => c.slice());
      tracked = tracked.map(([x, y], i) => [x + (corners[i][0] - x) * 0.28, y + (corners[i][1] - y) * 0.28]);
      ctx.strokeStyle = `rgb(${NAVY})`;
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([6 * dpr, 6 * dpr]);
      ctx.beginPath(); tracked.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
      ctx.setLineDash([]);
      tracked.forEach(([x, y]) => {
        ctx.fillStyle = `rgb(${NAVY})`;
        ctx.fillRect(x - 5 * dpr, y - 5 * dpr, 10 * dpr, 10 * dpr);
      });

      // fingertip marker
      ctx.fillStyle = `rgb(${NAVY})`;
      ctx.beginPath(); ctx.arc(fx, fy, 6 * dpr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(${NAVY}, 0.4)`;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.arc(fx, fy, 13 * dpr, 0, Math.PI * 2); ctx.stroke();

      // project fingertip back into map coordinates through the tracked pose
      const sm = toSheet(p, fx, fy);
      trailMap.push(sm); if (trailMap.length > 420) trailMap.shift();

      // inset: rectified map with the trail
      const iw = Math.min(cw * 0.3, ch * 0.62), ih = iw * (SH / SW);
      const ix = cw - iw - 24 * dpr, iy = (ch - ih) / 2;
      const q = { x: ix + iw / 2, y: iy + ih / 2, a: 0, s: iw / SW };
      ctx.fillStyle = "#f3f1ec";
      ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeStyle = `rgba(${NAVY}, 0.25)`; ctx.lineWidth = 1 * dpr; ctx.strokeRect(ix, iy, iw, ih);
      drawMap(q, 0.55, 1.4 * dpr);
      ctx.lineWidth = 2 * dpr; ctx.lineCap = "round";
      for (let i = 1; i < trailMap.length; i++) {
        ctx.strokeStyle = `rgba(${NAVY}, ${(i / trailMap.length) * 0.9})`;
        const [a, b] = toFrame(q, trailMap[i - 1][0], trailMap[i - 1][1]);
        const [c, d] = toFrame(q, trailMap[i][0], trailMap[i][1]);
        ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
      }
      const [lx, ly] = toFrame(q, sm[0], sm[1]);
      ctx.fillStyle = `rgb(${NAVY})`; ctx.beginPath(); ctx.arc(lx, ly, 4 * dpr, 0, Math.PI * 2); ctx.fill();

      // labels
      ctx.fillStyle = `rgba(${NAVY}, 0.7)`;
      ctx.font = `600 ${12 * dpr}px Schibsted Grotesk, sans-serif`;
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText("Camera frame", 18 * dpr, 26 * dpr);
      ctx.fillText("Map coordinates", ix, iy - 10 * dpr);
    }

    if (reduce) {
      for (let t = 0; t < 14000; t += 33) { const p = pose(t); const fm = fingerMap(t); const [fx, fy] = toFrame(p, fm[0], fm[1]); trailMap.push(toSheet(p, fx, fy)); if (trailMap.length > 420) trailMap.shift(); }
      frame(14000);
      return;
    }
    let visible = true, running = false;
    function loop(t) { if (!visible) { running = false; return; } frame(t); requestAnimationFrame(loop); }
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible && !running) { running = true; requestAnimationFrame(loop); } }, { threshold: 0.05 }).observe(stage);
  }

  document.querySelectorAll("[data-tactile]").forEach(init);
})();
