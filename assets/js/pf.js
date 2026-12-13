/* --------------------------------------------------------------------------
   Live particle filter on a floor plan.
   A walker moves through the building (scripted, or following the pointer).
   500 particles start scattered everywhere, propagate with noisy odometry
   (per-particle heading drift + stride scale), die if they cross a wall,
   and are low-variance resampled. Same idea as the wayfinding app's filter.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  const W = 1000, H = 700;
  const NAVY = "20, 40, 75";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- floor plan (logical units) ----------------------------------------
  // horizontal walls with door gaps: [y, x0, x1, gaps[[a,b],...]]
  const hWalls = [
    [40, 40, 960, []],
    [660, 40, 960, []],
    [300, 40, 960, [[140, 192], [372, 424], [596, 648], [826, 878]]],
    [400, 40, 960, [[164, 216], [478, 530], [782, 834]]],
    [190, 760, 960, [[850, 902]]],          // closet inside top-right room
  ];
  // vertical walls: [x, y0, y1, gaps]
  const vWalls = [
    [40, 40, 660, []],
    [960, 40, 660, [[322, 378]]],            // exit on the east side
    [270, 40, 300, []],
    [500, 40, 300, []],
    [730, 40, 300, []],
    [350, 400, 660, []],
    [650, 400, 660, [[560, 612]]],           // connecting door between bottom rooms
    [160, 400, 540, []],                     // partial partition, bottom-left
  ];

  const walls = [];
  function split(a0, a1, gaps) {
    const segs = []; let s = a0;
    gaps.slice().sort((p, q) => p[0] - q[0]).forEach(([g0, g1]) => { segs.push([s, g0]); s = g1; });
    segs.push([s, a1]); return segs;
  }
  hWalls.forEach(([y, x0, x1, g]) => split(x0, x1, g).forEach(([a, b]) => walls.push([a, y, b, y])));
  vWalls.forEach(([x, y0, y1, g]) => split(y0, y1, g).forEach(([a, b]) => walls.push([x, a, x, b])));
  const totalWallLen = walls.reduce((s, w) => s + Math.hypot(w[2] - w[0], w[3] - w[1]), 0);

  // segment intersection (proper crossing)
  function cross(ax, ay, bx, by, cx, cy, dx, dy) {
    const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
    if (d === 0) return false;
    const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
    const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }
  function blocked(x0, y0, x1, y1) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (cross(x0, y0, x1, y1, w[0], w[1], w[2], w[3])) return true;
    }
    return false;
  }
  const inside = (x, y) => x > 44 && x < 956 && y > 44 && y < 656;

  // scripted walk through corridors, rooms, doors
  const route = [
    [90, 350], [400, 350], [398, 300], [390, 170], [398, 300], [400, 350],
    [504, 350], [504, 400], [504, 520], [620, 586], [700, 586], [800, 520], [808, 400],
    [808, 350], [852, 350], [852, 300], [852, 240], [876, 190], [876, 110], [876, 190],
    [852, 240], [852, 300], [852, 350], [620, 350], [622, 300], [622, 150], [622, 300],
    [620, 350], [190, 350], [190, 400], [250, 520], [190, 400], [190, 350], [166, 350],
    [166, 300], [166, 170], [166, 300], [166, 350],
  ];

  function gauss() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function initFigure(stage) {
    const canvas = stage.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    const fig = stage.closest("figure") || stage.parentElement;
    const hud = {
      alive: fig.querySelector("[data-hud=alive]"),
      spread: fig.querySelector("[data-hud=spread]"),
      mode: fig.querySelector("[data-hud=mode]"),
    };
    const passive = stage.hasAttribute("data-passive");
    const N = window.innerWidth < 640 ? 320 : 500;

    let dpr = 1, scale = 1, ox = 0, oy = 0;
    function resize() {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      scale = Math.min(canvas.width / W, canvas.height / H);
      ox = (canvas.width - W * scale) / 2;
      oy = (canvas.height - H * scale) / 2;
    }
    resize();
    new ResizeObserver(resize).observe(canvas);

    // ---- state
    const px = new Float32Array(N), py = new Float32Array(N);
    const drift = new Float32Array(N), stride = new Float32Array(N);
    const alive = new Uint8Array(N);
    let walker = { x: route[0][0], y: route[0][1] };
    let seg = 0, trail = [], est = null, spread = 999;
    let pointer = null, lastPointerT = 0;
    let drawProgress = reduce ? 1 : 0;

    function scatter() {
      for (let i = 0; i < N; i++) {
        let x, y;
        do { x = 50 + Math.random() * 900; y = 50 + Math.random() * 600; } while (!inside(x, y));
        px[i] = x; py[i] = y;
        drift[i] = gauss() * 0.05;
        stride[i] = 1 + gauss() * 0.07;
        alive[i] = 1;
      }
      est = null;
    }
    scatter();

    function resample() {
      // low-variance resampling over surviving particles
      const idx = [];
      for (let i = 0; i < N; i++) if (alive[i]) idx.push(i);
      if (idx.length === 0) { scatter(); return; }
      const nx = new Float32Array(N), ny = new Float32Array(N), nd = new Float32Array(N), ns = new Float32Array(N);
      const step = idx.length / N;
      let r = Math.random() * step;
      for (let m = 0; m < N; m++) {
        const j = idx[Math.min(idx.length - 1, Math.floor(r))];
        let x = px[j] + gauss() * 1.6, y = py[j] + gauss() * 1.6;
        if (blocked(px[j], py[j], x, y) || !inside(x, y)) { x = px[j]; y = py[j]; }
        nx[m] = x; ny[m] = y;
        nd[m] = drift[j] + gauss() * 0.006;
        ns[m] = Math.min(1.25, Math.max(0.75, stride[j] + gauss() * 0.01));
        r += step;
      }
      px.set(nx); py.set(ny); drift.set(nd); stride.set(ns); alive.fill(1);
    }

    // ---- path planning: BFS over a coarse free-space grid with wall clearance
    const CELL = 10, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL), CLEAR = 20;
    function segDist(x, y, w) {
      const dx = w[2] - w[0], dy = w[3] - w[1];
      const t = Math.max(0, Math.min(1, ((x - w[0]) * dx + (y - w[1]) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(x - (w[0] + t * dx), y - (w[1] + t * dy));
    }
    const free = new Uint8Array(GW * GH);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = i * CELL + CELL / 2, y = j * CELL + CELL / 2;
      if (!inside(x, y)) continue;
      let ok = 1;
      for (const w of walls) if (segDist(x, y, w) < CLEAR) { ok = 0; break; }
      free[j * GW + i] = ok;
    }
    const cellOf = (x, y) => [Math.max(0, Math.min(GW - 1, Math.floor(x / CELL))), Math.max(0, Math.min(GH - 1, Math.floor(y / CELL)))];
    const center = (c) => [(c % GW) * CELL + CELL / 2, Math.floor(c / GW) * CELL + CELL / 2];
    function nearestFree(x, y) {
      const [ci, cj] = cellOf(x, y);
      for (let r = 0; r < 12; r++) {
        let best = -1, bd = 1e9;
        for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
          if (i < 0 || j < 0 || i >= GW || j >= GH || !free[j * GW + i]) continue;
          const [cx, cy] = center(j * GW + i);
          const d = Math.hypot(cx - x, cy - y);
          if (d < bd && !blocked(x, y, cx, cy)) { bd = d; best = j * GW + i; }
        }
        if (best >= 0) return best;
      }
      return -1;
    }
    const prev = new Int32Array(GW * GH);
    function plan(from, to) {
      prev.fill(-2); prev[from] = -1;
      const q = [from]; let h = 0;
      const nb = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
      while (h < q.length) {
        const c = q[h++]; if (c === to) break;
        const ci = c % GW, cj = Math.floor(c / GW);
        for (const [di, dj] of nb) {
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
          const n = j * GW + i;
          if (!free[n] || prev[n] !== -2) continue;
          if (di && dj && (!free[cj * GW + i] || !free[j * GW + ci])) continue; // no corner cutting
          prev[n] = c; q.push(n);
        }
      }
      if (prev[to] === -2) return null;
      const path = []; for (let c = to; c !== -1; c = prev[c]) path.push(center(c));
      return path.reverse();
    }
    // a straight move is safe if it stays CLEAR-ish away from every wall
    function clearLine(x0, y0, x1, y1) {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6);
      for (let k = 0; k <= n; k++) {
        const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n;
        const [i, j] = cellOf(x, y);
        if (!free[j * GW + i]) return false;
      }
      return !blocked(x0, y0, x1, y1);
    }
    let path = null, pathGoal = -1;

    function moveWalker() {
      const now = performance.now();
      let gx, gy, speed = 2.3;
      if (pointer && now - lastPointerT < 2500) {
        gx = pointer.x; gy = pointer.y; speed = 3.2;
      } else {
        if (pointer) { // pointer left: rejoin the route at the nearest waypoint
          let best = 0, bd = 1e9;
          route.forEach(([x, y], i) => { const d = Math.hypot(x - walker.x, y - walker.y); if (d < bd) { bd = d; best = i; } });
          seg = best; pointer = null;
        }
        [gx, gy] = route[seg];
        if (Math.hypot(gx - walker.x, gy - walker.y) < 4) { seg = (seg + 1) % route.length; [gx, gy] = route[seg]; }
      }
      const goal = nearestFree(gx, gy);
      if (goal < 0) return [0, 0];
      if (goal !== pathGoal || !path) {
        const start = nearestFree(walker.x, walker.y);
        path = start < 0 ? null : plan(start, goal);
        pathGoal = goal;
        if (!path) return [0, 0];
      }
      // pure-pursuit: aim at the farthest path point we can walk to in a straight, clear line
      while (path.length > 1 && clearLine(walker.x, walker.y, path[1][0], path[1][1])) path.shift();
      let [tx, ty] = path[0];
      if (path.length === 1 && clearLine(walker.x, walker.y, gx, gy)) { tx = gx; ty = gy; }
      const dx = tx - walker.x, dy = ty - walker.y, d = Math.hypot(dx, dy);
      if (d < 0.5) { if (path.length > 1) path.shift(); return [0, 0]; }
      const k = Math.min(speed, d) / d;
      const mx = dx * k, my = dy * k;
      if (blocked(walker.x, walker.y, walker.x + mx, walker.y + my)) { path = null; return [0, 0]; }
      walker.x += mx; walker.y += my;
      trail.push([walker.x, walker.y]);
      if (trail.length > 140) trail.shift();
      return [mx, my];
    }

    let frame = 0;
    function stepFilter(mx, my) {
      if (mx === 0 && my === 0) return;
      let n = 0;
      for (let i = 0; i < N; i++) {
        if (!alive[i]) continue;
        const c = Math.cos(drift[i]), s = Math.sin(drift[i]);
        const ux = (mx * c - my * s) * stride[i] + gauss() * 0.35;
        const uy = (mx * s + my * c) * stride[i] + gauss() * 0.35;
        const nx = px[i] + ux, ny = py[i] + uy;
        if (!inside(nx, ny) || blocked(px[i], py[i], nx, ny)) { alive[i] = 0; continue; }
        px[i] = nx; py[i] = ny; n++;
      }
      if (n < N * 0.55 || ++frame % 24 === 0) resample();
    }

    function estimate() {
      // mean-shift-lite: start from previous estimate (or mean), iterate within a radius
      let cx = 0, cy = 0, n = 0;
      for (let i = 0; i < N; i++) if (alive[i]) { cx += px[i]; cy += py[i]; n++; }
      if (!n) return;
      cx /= n; cy /= n;
      if (est) { cx = est.x; cy = est.y; }
      for (let it = 0; it < 4; it++) {
        let sx = 0, sy = 0, m = 0;
        for (let i = 0; i < N; i++) {
          if (!alive[i]) continue;
          if (Math.hypot(px[i] - cx, py[i] - cy) < 90) { sx += px[i]; sy += py[i]; m++; }
        }
        if (m < N * 0.08) { // cluster too thin: fall back to global mean
          sx = 0; sy = 0; m = 0;
          for (let i = 0; i < N; i++) if (alive[i]) { sx += px[i]; sy += py[i]; m++; }
        }
        cx = sx / m; cy = sy / m;
      }
      let v = 0;
      for (let i = 0; i < N; i++) if (alive[i]) v += (px[i] - cx) ** 2 + (py[i] - cy) ** 2;
      spread = Math.sqrt(v / n);
      est = est ? { x: est.x + (cx - est.x) * 0.35, y: est.y + (cy - est.y) * 0.35 } : { x: cx, y: cy };
    }

    // ---- drawing
    function T(x, y) { return [ox + x * scale, oy + y * scale]; }

    function drawGrid() {
      ctx.strokeStyle = `rgba(${NAVY}, 0.06)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 40; x <= 960; x += 25) { const [a, b] = T(x, 40), [, d] = T(x, 660); ctx.moveTo(a, b); ctx.lineTo(a, d); }
      for (let y = 40; y <= 660; y += 25) { const [a, b] = T(40, y), [c] = T(960, y); ctx.moveTo(a, b); ctx.lineTo(c, b); }
      ctx.stroke();
    }

    function drawWalls() {
      ctx.strokeStyle = `rgb(${NAVY})`;
      ctx.lineWidth = Math.max(2, 4 * scale);
      ctx.lineCap = "square";
      let budget = drawProgress * totalWallLen;
      ctx.beginPath();
      for (const w of walls) {
        const len = Math.hypot(w[2] - w[0], w[3] - w[1]);
        if (budget <= 0) break;
        const f = Math.min(1, budget / len);
        const [a, b] = T(w[0], w[1]);
        const [c, d] = T(w[0] + (w[2] - w[0]) * f, w[1] + (w[3] - w[1]) * f);
        ctx.moveTo(a, b); ctx.lineTo(c, d);
        budget -= len;
      }
      ctx.stroke();
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawGrid();
      drawWalls();
      if (drawProgress < 1) return;

      // particles
      ctx.fillStyle = `rgba(${NAVY}, 0.5)`;
      const r = Math.max(1.1, 2.1 * scale);
      for (let i = 0; i < N; i++) {
        if (!alive[i]) continue;
        const [a, b] = T(px[i], py[i]);
        ctx.fillRect(a - r / 2, b - r / 2, r, r);
      }

      // true trail
      if (trail.length > 2) {
        ctx.lineWidth = Math.max(1.5, 2.5 * scale);
        ctx.lineCap = "round";
        for (let i = 1; i < trail.length; i++) {
          ctx.strokeStyle = `rgba(${NAVY}, ${(i / trail.length) * 0.45})`;
          const [a, b] = T(trail[i - 1][0], trail[i - 1][1]), [c, d] = T(trail[i][0], trail[i][1]);
          ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
        }
      }

      // walker
      const [wx, wy] = T(walker.x, walker.y);
      ctx.fillStyle = `rgb(${NAVY})`;
      ctx.beginPath(); ctx.arc(wx, wy, Math.max(4, 7 * scale), 0, Math.PI * 2); ctx.fill();

      // estimate: ring + crosshair, ring radius tracks the spread
      if (est) {
        const [ex, ey] = T(est.x, est.y);
        const rr = Math.max(10, Math.min(120, spread)) * scale;
        const conf = Math.max(0.15, Math.min(1, 40 / spread));
        ctx.strokeStyle = `rgba(${NAVY}, ${0.25 + 0.6 * conf})`;
        ctx.lineWidth = Math.max(1.5, 2.5 * scale);
        ctx.beginPath(); ctx.arc(ex, ey, rr, 0, Math.PI * 2); ctx.stroke();
        const c = Math.max(6, 12 * scale);
        ctx.beginPath();
        ctx.moveTo(ex - c, ey); ctx.lineTo(ex + c, ey);
        ctx.moveTo(ex, ey - c); ctx.lineTo(ex, ey + c);
        ctx.stroke();
      }
    }

    function updateHud() {
      if (!hud.alive) return;
      let n = 0; for (let i = 0; i < N; i++) n += alive[i];
      hud.alive.textContent = n;
      hud.spread.textContent = spread > 200 ? "searching" : `${(spread / 50).toFixed(1)} m`;
      hud.mode.textContent = pointer ? "following you" : "scripted walk";
    }

    // ---- interaction
    function toLogical(e) {
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) * dpr - ox) / scale;
      const y = ((e.clientY - r.top) * dpr - oy) / scale;
      return { x, y };
    }
    if (!passive) stage.addEventListener("pointermove", (e) => {
      const p = toLogical(e);
      if (inside(p.x, p.y)) { pointer = p; lastPointerT = performance.now(); }
    });
    stage.addEventListener("pointerleave", () => { lastPointerT = 0; });
    const btn = fig.querySelector(".pf-reset");
    if (btn) btn.addEventListener("click", (e) => { e.stopPropagation(); scatter(); });

    // ---- loop (paused offscreen)
    let running = false, visible = true, last = 0;
    function tick(t) {
      if (!visible) { running = false; return; }
      if (drawProgress < 1) drawProgress = Math.min(1, drawProgress + 0.018);
      else {
        const [mx, my] = moveWalker();
        stepFilter(mx, my);
        estimate();
      }
      draw();
      if (t - last > 200) { updateHud(); last = t; }
      requestAnimationFrame(tick);
    }
    function start() { if (!running) { running = true; requestAnimationFrame(tick); } }

    if (reduce) {
      // static, converged frame: run the filter silently, draw once
      for (let i = 0; i < 900; i++) { const [mx, my] = moveWalker(); stepFilter(mx, my); }
      estimate(); estimate(); draw(); updateHud();
      return;
    }
    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible) start();
    }, { threshold: 0.05 }).observe(stage);
    start();
  }

  document.querySelectorAll("[data-pf]").forEach(initFigure);
})();
