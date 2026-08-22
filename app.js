/* AsteroidFM showcase — static, no backend. Everything below reads
   site/data/{index.json, vec.i8, lc/<id>.json} built by
   scripts/build_showcase.py from frozen models. */
(() => {
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const fmt = (x, nd = 2) => (x == null ? "—" : Number(x).toFixed(nd));
const label = o => (o.name ? `${o.name}` : `(${o.num ?? o.id})`);
const numLabel = o => (o.num != null ? `(${o.num})` : o.id);
const jpl = o => (o.num != null ? `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${o.num}` : null);
const jplLink = o => (jpl(o) ? `<a class="ext" href="${jpl(o)}" target="_blank" rel="noopener">OPEN IN JPL ↗</a>` : "");

let DATA = null, BY_ID = new Map(), VEC = null, LC_CACHE = new Map();
let REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- data ---------- */
async function loadIndex() {
  const r = await fetch("data/index.json");
  DATA = await r.json();
  DATA.objects.forEach(o => BY_ID.set(o.id, o));
  const sn = $("#stat-n"); if (sn) sn.textContent = DATA.n.toLocaleString("en-US");
  const so = $("#stat-obs"); if (so && DATA.n_obs_total) so.textContent = (DATA.n_obs_total / 1e6).toFixed(0) + "M";
}
async function loadVec() {
  if (VEC) return VEC;
  const buf = await (await fetch("data/vec.i8")).arrayBuffer();
  VEC = new Int8Array(buf);
  return VEC;
}
async function loadLC(id) {
  if (LC_CACHE.has(id)) return LC_CACHE.get(id);
  const p = fetch(`data/lc/${id}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  LC_CACHE.set(id, p);
  return p;
}

/* ---------- drawing ---------- */
function setupCanvas(cv) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}
const COL = { c: "#e9e9e2", o: "#8f8f87", g: "#bdbdb5", r: "#6e6e68" };
const RED = "#d6281c";

/** Draw a light curve. mix=0: full series on a time axis; mix=1: the best
    90-day window phase-folded on period P (hours). Folding the whole
    multi-year series would smear the phase (synodic drift), so only the
    window folds; the rest of the points fade out. */
function drawLC(cv, lc, P, mix, opts = {}) {
  const { ctx, w, h } = setupCanvas(cv);
  ctx.clearRect(0, 0, w, h);
  if (!lc || !lc.t.length) return;
  const pad = { l: 10, r: 10, t: 10, b: 12 };
  const n = lc.t.length;
  const t0 = lc.t[0], t1 = lc.t[n - 1];
  // per-filter level (the colour of the body) is real physics, but for
  // showing the SHAPE we align filters on their medians
  if (!lc._off) {
    const by = {};
    for (let i = 0; i < n; i++) (by[lc.b[i]] ||= []).push(lc.m[i]);
    lc._off = {};
    for (const k in by) { const a = by[k].sort((x, y) => x - y); lc._off[k] = a[Math.floor(a.length / 2)]; }
    lc._mm = lc.m.map((v, i) => v - lc._off[lc.b[i]]);
    if (lc.win) lc.win._mm = lc.win.m.map((v, i) => v - (lc._off[lc.win.b[i]] ?? 0));
  }
  const M = lc._mm, MW = lc.win ? lc.win._mm : null;
  const ys = M.slice().sort((a, b) => a - b);
  const lo = ys[Math.floor(n * 0.02)], hi = ys[Math.floor(n * 0.98)];
  const span = Math.max(hi - lo, 0.1) * 1.15;
  const mid = (hi + lo) / 2;
  const W = w - pad.l - pad.r, H = h - pad.t - pad.b;
  const win = lc.win;
  const Pd = (win ? win.P : P) / 24;
  const r = opts.r || 1.6;
  const xTime = t => pad.l + ((t - t0) / Math.max(t1 - t0, 1)) * W;
  const yMag = m => pad.t + (0.5 + (m - mid) / span) * H;      // brighter (smaller) up
  // full series: fades as the window folds
  ctx.globalAlpha = win ? 0.85 * (1 - mix) + 0.08 * mix : 0.85;
  if (!win || mix < 1) {
    for (let i = 0; i < n; i++) {
      let x = xTime(lc.t[i]);
      if (!win && Pd > 0) { let xp = ((lc.t[i] - t0) / Pd) % 1; if (xp < 0) xp += 1; x = pad.l + (((lc.t[i] - t0) / Math.max(t1 - t0, 1)) * (1 - mix) + xp * mix) * W; }
      ctx.fillStyle = COL[lc.b[i]] || "#aaa";
      ctx.beginPath(); ctx.arc(x, yMag(M[i]), r, 0, 6.283); ctx.fill();
    }
  }
  // window points: travel from their place in time to their phase
  if (win && mix > 0) {
    ctx.globalAlpha = 0.25 + 0.75 * mix;
    const tw0 = win.t[0];
    for (let i = 0; i < win.t.length; i++) {
      let xp = ((win.t[i] - tw0) / Pd) % 1; if (xp < 0) xp += 1;
      const x = xTime(win.t[i]) * (1 - mix) + (pad.l + xp * W) * mix;
      ctx.fillStyle = mix > 0.5 ? RED : (COL[win.b[i]] || "#aaa");
      ctx.beginPath(); ctx.arc(x, yMag(MW[i]), r * (1 + 0.4 * mix), 0, 6.283); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  if (mix > 0.95 && opts.phaseLabel !== false) {
    ctx.fillStyle = "#55554f"; ctx.font = "10px IBM Plex Mono, monospace";
    ctx.fillText("phase 0", pad.l, h - 2); ctx.fillText("1", w - pad.r - 8, h - 2);
  }
}

/** Animate mix from a to b over ms. */
function animateFold(cv, lc, P, from, to, ms = 1400, opts = {}) {
  if (REDUCED) { drawLC(cv, lc, P, to, opts); return Promise.resolve(); }
  return new Promise(res => {
    const st = performance.now();
    const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = now => {
      const k = Math.min(1, (now - st) / ms);
      drawLC(cv, lc, P, from + (to - from) * ease(k), opts);
      if (k < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
}

/* period used for folding: catalogue if reliable, else classical */
const foldPeriod = o => o.P_lcdb ?? o.P_classic;

/* ---------- cards ---------- */
function card(o, { showFold = true, small = false, extra = "" } = {}) {
  const el = document.createElement("div");
  el.className = "card";
  const P = foldPeriod(o);
  el.innerHTML = `
    <div class="title"><span class="name"><a href="#obj/${o.id}">${label(o)}</a></span><span class="num">${jpl(o) ? `<a href="${jpl(o)}" target="_blank" rel="noopener" title="Open in JPL Small-Body Database">${numLabel(o)} ↗</a>` : numLabel(o)}</span></div>
    <canvas></canvas>
    <div class="row"><span>Catalogue period</span><b>${o.P_lcdb != null ? fmt(o.P_lcdb) + " h" : "unknown"}</b></div>
    <div class="row"><span>Model estimate${o.seen ? " *" : ""}</span><b>${fmt(o.P_model, 1)} h · ${DATA.bands[o.band]}</b></div>
    ${extra}
    <div class="actions">${showFold ? `<button class="btn small fold">fold</button>` : ""}<span class="note fold-note"></span></div>`;
  const cv = $("canvas", el);
  let folded = false;
  loadLC(o.id).then(lc => {
    if (!lc) { $(".fold-note", el).textContent = "no curve available"; return; }
    drawLC(cv, lc, P, small ? 1 : 0, { r: small ? 1.3 : 1.6 });
    if (small) folded = true;
    const btn = $(".fold", el);
    if (btn) btn.onclick = () => {
      folded = !folded;
      btn.textContent = folded ? "unfold" : "fold";
      animateFold(cv, lc, P, folded ? 0 : 1, folded ? 1 : 0, 1200, { r: small ? 1.3 : 1.6 });
      $(".fold-note", el).textContent = folded ? `folded on ${fmt(P)} h` : "";
    };
  });
  return el;
}

/* ---------- hero ---------- */
async function hero() {
  const pool = DATA.objects.filter(o => o.name && !o.seen && o.P_lcdb && o.P_lcdb > 2.5 && o.P_lcdb < 40 && o.amp >= 0.3 && o.nobs >= 700 && !o.bogus && o.win && o.theta != null && (o.nwin ?? 0) >= 120)
    .sort((a, b) => a.theta - b.theta).slice(0, 25);
  const o = pool[Math.floor(Math.random() * pool.length)];
  const lc = await loadLC(o.id);
  const cv = $("#hero-canvas");
  const P = foldPeriod(o);
  $("#hero-caption").textContent = `${label(o)} ${numLabel(o)} · ${o.nobs.toLocaleString("en-US")} OBS`;
  let folded = false;
  const draw = () => drawLC(cv, lc, P, folded ? 1 : 0, { r: 2.2 });
  draw();
  addEventListener("resize", draw);
  const btn = $("#hero-fold");
  const toggle = async () => {
    folded = !folded;
    btn.disabled = true;
    await animateFold(cv, lc, P, folded ? 0 : 1, folded ? 1 : 0, 1800, { r: 2.2 });
    btn.disabled = false;
    btn.textContent = folded ? "UNFOLD" : "FOLD THE NOISE";
    $("#hero-axis").textContent = folded ? `ONE ROTATION · ${fmt(P)} H →` : "5 YEARS →";
  };
  btn.onclick = toggle;
  // Attention-triggered reveal: fold once, ~1.5 s after the panel has been
  // at least 70% in view (not on load, not on every scroll), and never
  // when the viewer prefers reduced motion. The button remains for replay.
  if (!REDUCED && "IntersectionObserver" in window) {
    let timer = null, fired = false;
    const io = new IntersectionObserver(entries => {
      const e = entries[0];
      if (e.isIntersecting && e.intersectionRatio >= 0.7) {
        if (!timer) timer = setTimeout(() => { if (!fired && !folded) { fired = true; toggle(); } io.disconnect(); }, 1500);
      } else if (timer) { clearTimeout(timer); timer = null; }
    }, { threshold: [0.7] });
    io.observe(cv.closest(".panel") || cv);
  }
}

/* ---------- room I ---------- */
function gallery() {
  const pool = DATA.objects
    .filter(o => o.name && !o.seen && o.P_lcdb && o.P_lcdb > 2.5 && o.P_lcdb < 40 && o.amp >= 0.25 && o.nobs >= 500 && !o.bogus && o.win && o.theta != null && (o.nwin ?? 0) >= 120)
    .sort((a, b) => a.theta - b.theta).slice(0, 80);
  // spread across period bands so the room is not twelve twins
  const pick = [], seen = {};
  for (const o of pool) { if ((seen[o.band] || 0) < 3 && pick.length < 12) { pick.push(o); seen[o.band] = (seen[o.band] || 0) + 1; } }
  for (const o of pool) { if (pick.length >= 12) break; if (!pick.includes(o)) pick.push(o); }
  const g = $("#gallery");
  pick.forEach(o => g.appendChild(card(o)));
}

/* ---------- room II ---------- */
function search(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const isNum = /^\d+$/.test(q);
  const out = [];
  for (const o of DATA.objects) {
    if (isNum ? String(o.num) === q || String(o.num).startsWith(q) : (o.name || "").toLowerCase().startsWith(q)) {
      out.push(o); if (out.length >= 12) break;
    }
  }
  return out;
}
function cosineNeighbors(idx, wRot, k = 8) {
  const d = DATA.vec_dim, n = DATA.n, L = DATA.vec_layout;
  // weights per dimension: identity/character block (xtel + sub_id) vs rotation block (sub_rot)
  const wChar = 1 - wRot;
  const wv = new Float32Array(d);
  for (let j = L.xtel[0]; j < L.sub_id[1]; j++) wv[j] = wChar;
  for (let j = L.sub_rot[0]; j < L.sub_rot[1]; j++) wv[j] = wRot * 2;  // rot block is half the size
  const q = VEC.subarray(idx * d, (idx + 1) * d);
  const qn = Math.sqrt([...q].reduce((s, v, j) => s + wv[j] * v * v, 0)) + 1e-9;
  const best = [];
  for (let i = 0; i < n; i++) {
    if (i === idx) continue;
    const v = VEC.subarray(i * d, (i + 1) * d);
    let s = 0, nn = 0;
    for (let j = 0; j < d; j++) { s += wv[j] * q[j] * v[j]; nn += wv[j] * v[j] * v[j]; }
    s /= (Math.sqrt(nn) + 1e-9) * qn;
    if (best.length < k || s > best[best.length - 1].s) {
      best.push({ i, s }); best.sort((a, b) => b.s - a.s); if (best.length > k) best.pop();
    }
  }
  return best.map(b => DATA.objects[b.i]);
}
async function showKin(o, writeHash = true) {
  const box = $("#kin");
  if (writeHash) history.replaceState(null, "", `#kin/${o.id}`);
  const si = $("#search"); if (si) si.value = `${label(o)} ${numLabel(o)}`;
  box.innerHTML = `
    <div class="query panel">
      <div class="panel-head"><span>QUERY</span><span>${numLabel(o)}</span></div>
      <canvas id="kin-canvas"></canvas>
      <div class="qbody">
      <div class="title"><span class="name" style="font-family:var(--display);font-variation-settings:'wdth' 112;text-transform:uppercase;letter-spacing:.1em;font-size:1.15rem">${label(o)}</span></div>
      <div class="actions" style="margin-top:8px"><button class="btn small" id="kin-fold">fold</button><span class="note" id="kin-note"></span>${jplLink(o)}</div>
      <div class="passport">
        <span>Catalogue period</span><b>${o.P_lcdb != null ? fmt(o.P_lcdb) + " h" : "unknown"}</b>
        <span>Classical (periodogram)</span><b>${fmt(o.P_classic)} h</b>
        <span>Model estimate</span><b>${fmt(o.P_model, 1)} h</b>
        <span>Amplitude</span><b>${fmt(o.amp)} mag</b>
        <span>Absolute magnitude H</span><b>${fmt(o.H, 1)}</b>
        <span>Diameter</span><b>${o.diam != null ? fmt(o.diam, 0) + " km" : "—"}</b>
        <span>Albedo</span><b>${fmt(o.albedo, 2)}</b>
        <span>Taxonomy</span><b>${o.taxon ?? "—"}</b>
        <span>Observations</span><b>${o.nobs?.toLocaleString("en-US") ?? "—"}</b>
        <span>Strangeness rank</span><b>${o.arank != null ? `${o.arank} of ${DATA.n_clean.toLocaleString("en-US")}` : "not ranked (noisy data)"}</b>
        <span>Tumbler score</span><b>${fmt(o.tscore)}${o.tscore >= 0.5 ? " · candidate" : ""}</b>
        <span>Flags</span><b>${[o.tum && "tumbler", o.bin && "binary", o.bogus && "noisy data"].filter(Boolean).join(", ") || "—"}</b>
      </div>
      </div>
    </div>
    <div>
      <p class="eyebrow">// EIGHT CLOSEST SIGNATURES · ITS LOOK-ALIKES</p>
      <div class="slider"><span>by character of the curve</span><input id="wrot" type="range" min="0" max="100" value="50"><span>by rotation</span></div>
      <p class="swipe-hint">swipe →</p><div class="neigh" id="neigh"><div class="empty">loading vectors…</div></div>
    </div>`;
  const lc = await loadLC(o.id);
  const cv = $("#kin-canvas"), P = foldPeriod(o);
  let folded = false;
  if (lc) drawLC(cv, lc, P, 0, { r: 1.8 });
  $("#kin-fold").onclick = () => {
    folded = !folded; $("#kin-fold").textContent = folded ? "unfold" : "fold";
    if (lc) animateFold(cv, lc, P, folded ? 0 : 1, folded ? 1 : 0, 1200, { r: 1.8 });
    $("#kin-note").textContent = folded ? `folded on ${fmt(P)} h` : "";
  };
  await loadVec();
  const idx = DATA.objects.indexOf(o);
  const render = () => {
    const w = $("#wrot").value / 100;
    const nb = cosineNeighbors(idx, w, 8);
    const g = $("#neigh"); g.innerHTML = "";
    nb.forEach(n => g.appendChild(card(n, { small: true, showFold: false })));
  };
  render();
  let tmr; $("#wrot").oninput = () => { clearTimeout(tmr); tmr = setTimeout(render, 120); };
}
function roomII() {
  const inp = $("#search"), res = $("#search-results");
  inp.onfocus = () => inp.select();
  inp.oninput = () => {
    res.innerHTML = "";
    search(inp.value).forEach(o => {
      const b = document.createElement("button");
      b.textContent = `${label(o)} ${numLabel(o)}`;
      b.onclick = () => { res.innerHTML = ""; showKin(o); };
      res.appendChild(b);
    });
  };
  $("#random").onclick = () => {
    const pool = DATA.objects.filter(o => o.name && !o.bogus && o.lc);
    showKin(pool[Math.floor(Math.random() * pool.length)]);
  };
  
}

/* ---------- room III ---------- */
const ODD_NOTES = {
  tumblers: "Tumblers rotate without a fixed axis — the light curve never repeats cleanly. Ranked by the fusion score (classical features + signature), highest first. Bodies flagged as tumblers in the LCDB are marked; the rest are candidates for a human to check.",
  binaries: "Known binary asteroids from the LCDB: a satellite adds eclipses and a second rhythm. Shown with their folded curves — the model is not told these are binaries.",
  strange: "The most unusual bodies by unsupervised distance in signature space, after removing noisy data. No labels involved: this is simply what sits far from everything else.",
};
function roomIII() {
  const g = $("#oddities"), note = $("#odd-note");
  const render = tab => {
    g.innerHTML = ""; note.textContent = ODD_NOTES[tab];
    let list;
    if (tab === "tumblers") list = DATA.objects.filter(o => !o.bogus && o.lc).sort((a, b) => b.tscore - a.tscore).slice(0, 12);
    else if (tab === "binaries") list = DATA.objects.filter(o => o.bin && !o.bogus && o.lc && o.P_lcdb).sort((a, b) => b.nobs - a.nobs).slice(0, 12);
    else list = DATA.objects.filter(o => o.arank != null && o.lc).sort((a, b) => a.arank - b.arank).slice(0, 12);
    list.forEach(o => {
      const badges = [
        tab === "tumblers" ? `<span class="badge red">score ${fmt(o.tscore)}</span>` : "",
        tab === "strange" ? `<span class="badge red">rank ${o.arank} / ${DATA.n_clean.toLocaleString("en-US")}</span>` : "",
        o.tum ? `<span class="badge white">LCDB: tumbler</span>` : "",
        o.bin ? `<span class="badge white">LCDB: binary</span>` : "",
      ].join(" ");
      g.appendChild(card(o, { extra: `<div class="row"><span></span><span>${badges}</span></div>` }));
    });
  };
  document.querySelectorAll("#odd-tabs .tab").forEach(b => b.onclick = () => {
    document.querySelectorAll("#odd-tabs .tab").forEach(x => x.classList.remove("active"));
    b.classList.add("active"); render(b.dataset.tab);
  });
  render("tumblers");
}

/* ---------- game ---------- */
function game() {
  const box = $("#game-box");
  let score = 0, rounds = 0;
  const pool = DATA.objects.filter(o => !o.seen && o.P_lcdb && o.P_lcdb > 2.5 && o.P_lcdb < 40 && o.amp >= 0.2 && o.nobs >= 400 && !o.bogus && o.win && o.theta != null && o.theta < 0.35 && (o.nwin ?? 0) >= 100);
  const round = async () => {
    const o = pool[Math.floor(Math.random() * pool.length)];
    const P = o.P_lcdb;
    const opts = [P, P * (Math.random() < .5 ? 2.6 : 0.38), P * (Math.random() < .5 ? 5.5 : 0.18)]
      .sort(() => Math.random() - .5);
    box.innerHTML = `
      <div><p class="note">${label(o)} ${numLabel(o)} · ${o.nobs.toLocaleString("en-US")} observations over ${fmt(o.span / 365, 1)} years</p><canvas id="game-canvas"></canvas></div>
      <div><p class="eyebrow">// ONE ROTATION TAKES</p><div class="choices">${opts.map(p => `<button class="btn" data-p="${p}">${fmt(p, 1)} hours</button>`).join("")}</div>
      <p class="verdict" id="verdict"></p><p class="score" id="score">score ${score} / ${rounds}</p>
      <button class="btn small hidden" id="next">next body</button></div>`;
    const lc = await loadLC(o.id);
    const cv = $("#game-canvas");
    drawLC(cv, lc, P, 0, { r: 1.8 });
    document.querySelectorAll(".choices .btn").forEach(b => b.onclick = async () => {
      const p = +b.dataset.p; rounds++;
      document.querySelectorAll(".choices .btn").forEach(x => { x.disabled = true; x.classList.add(Math.abs(+x.dataset.p - P) < 1e-6 ? "right" : "wrong"); });
      if (Math.abs(p - P) < 1e-6) { score++; $("#verdict").textContent = `Yes — ${fmt(P)} hours. The model, never shown this value, estimated ${fmt(o.P_model, 1)} h.`; }
      else $("#verdict").textContent = `It is ${fmt(P)} hours. The model's own estimate was ${fmt(o.P_model, 1)} h.`;
      $("#score").textContent = `score ${score} / ${rounds}`;
      await animateFold(cv, lc, P, 0, 1, 1600, { r: 1.8 });
      $("#next").classList.remove("hidden"); $("#next").onclick = round;
    });
  };
  round();
}

/* ---------- object modal via #obj/<id> ---------- */
function modal(o) {
  const m = $("#modal"), body = $("#modal-body");
  body.innerHTML = `<p class="eyebrow">// OBJECT</p>
    <h2 style="margin-bottom:4px">${label(o)} <span class="num" style="font-family:var(--mono);font-size:1rem;color:var(--faint)">${numLabel(o)}</span></h2>
    <div class="passport" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
      <span>Catalogue period</span><b>${o.P_lcdb != null ? fmt(o.P_lcdb) + " h" : "unknown"}</b>
      <span>Classical</span><b>${fmt(o.P_classic)} h</b>
      <span>Model estimate</span><b>${fmt(o.P_model, 1)} h · ${DATA.bands[o.band]}</b>
      <span>Amplitude</span><b>${fmt(o.amp)} mag</b>
      <span>Tumbler score</span><b>${fmt(o.tscore)}</b>
      <span>Strangeness rank</span><b>${o.arank ?? "— (noisy)"}</b>
      <span>Taxonomy / albedo</span><b>${o.taxon ?? "—"} / ${fmt(o.albedo, 2)}</b>
      <span>Family</span><b>${o.fam ?? "—"}</b>
    </div>
    <div style="margin-top:14px"><canvas id="modal-canvas" style="width:100%;aspect-ratio:16/8;display:block;background:var(--bg2);border-radius:4px"></canvas></div>
    <div class="actions" style="margin-top:10px"><button class="btn small" id="modal-fold">fold</button><button class="btn small" id="modal-kin">look-alikes</button>${jplLink(o)}</div>`;
  m.classList.remove("hidden");
  const P = foldPeriod(o); let folded = false;
  loadLC(o.id).then(lc => {
    const cv = $("#modal-canvas"); if (lc) drawLC(cv, lc, P, 0, { r: 2 });
    $("#modal-fold").onclick = () => { folded = !folded; $("#modal-fold").textContent = folded ? "unfold" : "fold"; if (lc) animateFold(cv, lc, P, folded ? 0 : 1, folded ? 1 : 0, 1200, { r: 2 }); };
  });
  $("#modal-kin").onclick = () => { closeModal(); showKin(o); $("#ch4").scrollIntoView(); };
}
function closeModal() { $("#modal").classList.add("hidden"); if (location.hash.startsWith("#obj/")) history.replaceState(null, "", "#"); }
function route(initial = false) {
  const h = location.hash;
  if (h.startsWith("#obj/")) { const o = BY_ID.get(h.slice(5)); if (o) modal(o); }
  else if (h.startsWith("#kin/")) { const o = BY_ID.get(h.slice(5)); if (o) { showKin(o); if (!initial) $("#ch4").scrollIntoView({ behavior: "smooth" }); else $("#ch4").scrollIntoView(); } }
}


/* ---------- 01: simulated asteroid + live brightness ---------- */
function asteroid() {
  const cv = $("#rock-canvas"), tr = $("#rock-trace"), sl = $("#rock-elong");
  if (!cv) return;
  const N = 180;                       // render resolution
  let phi = 0, trace = [], last = 0;
  const L = (() => { const v = [-0.55, 0.35, 0.75]; const n = Math.hypot(...v); return v.map(x => x / n); })();
  const tiltY = 0.35;                  // viewing tilt of the spin axis
  const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
  const tilt = v => [v[0], v[1] * Math.cos(tiltY) - v[2] * Math.sin(tiltY), v[1] * Math.sin(tiltY) + v[2] * Math.cos(tiltY)];
  function frame(now) {
    const el = sl.value / 100;                       // 0 round … 1 elongated
    const A = 1.0, B = 1.0 - 0.55 * el, C = 0.8 - 0.25 * el;   // semi-axes
    if (now - last > 33) {
      last = now; phi += 0.028;
      const { ctx, w, h } = setupCanvas(cv);
      const img = ctx.createImageData(N, N);
      let flux = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const sx = (i / N) * 2.3 - 1.15, sy = (j / N) * 2.3 - 1.15;
        // orthographic ray along -z in view frame; go to body frame: untilt then unrotate
        const o = rot(tilt([sx, sy, 0]), -phi), d = rot(tilt([0, 0, -1]), -phi);
        const a2 = (d[0] * d[0]) / (A * A) + (d[1] * d[1]) / (B * B) + (d[2] * d[2]) / (C * C);
        const b2 = 2 * ((o[0] * d[0]) / (A * A) + (o[1] * d[1]) / (B * B) + (o[2] * d[2]) / (C * C));
        const c2 = (o[0] * o[0]) / (A * A) + (o[1] * o[1]) / (B * B) + (o[2] * o[2]) / (C * C) - 1;
        const disc = b2 * b2 - 4 * a2 * c2;
        const k = (j * N + i) * 4;
        if (disc < 0) { img.data[k + 3] = 0; continue; }
        const tt = (-b2 - Math.sqrt(disc)) / (2 * a2);
        const p = [o[0] + tt * d[0], o[1] + tt * d[1], o[2] + tt * d[2]];
        let n = [p[0] / (A * A), p[1] / (B * B), p[2] / (C * C)];
        // normal back to view frame: rotate then tilt
        n = rot(n, phi); n = [n[0], n[1] * Math.cos(-tiltY) - n[2] * Math.sin(-tiltY), n[1] * Math.sin(-tiltY) + n[2] * Math.cos(-tiltY)];
        const nn = Math.hypot(...n); n = n.map(x => x / nn);
        const lam = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
        // crude surface texture: a little noise by body coords
        const tex = 0.8 + 0.12 * Math.sin(p[0] * 9.1 + p[1] * 7.3) * Math.cos(p[2] * 11.7) + 0.08 * Math.sin(p[0] * 23 + p[2] * 17) * Math.sin(p[1] * 19);
        const v = Math.round(18 + 215 * lam * tex);
        img.data[k] = v; img.data[k + 1] = v; img.data[k + 2] = v - 6; img.data[k + 3] = 255;
        flux += lam;
      }
      ctx.clearRect(0, 0, w, h);
      const off = document.createElement("canvas"); off.width = N; off.height = N;
      off.getContext("2d").putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, w, h);
      $("#rock-phase").textContent = `φ ${Math.round(((phi / 6.283) % 1) * 360)}°`;
      trace.push(flux); if (trace.length > 360) trace.shift();
      // trace
      const T = setupCanvas(tr); const tc = T.ctx;
      tc.clearRect(0, 0, T.w, T.h);
      const mn = Math.min(...trace), mx = Math.max(...trace), sp = Math.max(mx - mn, 1);
      tc.strokeStyle = "#2a2a2a"; tc.lineWidth = 1;
      for (let g = 1; g < 4; g++) { tc.beginPath(); tc.moveTo(0, (T.h * g) / 4); tc.lineTo(T.w, (T.h * g) / 4); tc.stroke(); }
      tc.strokeStyle = "#e9e9e2"; tc.lineWidth = 1.6; tc.beginPath();
      trace.forEach((f, i) => { const x = (i / 359) * T.w, y = T.h - 12 - ((f - mn) / sp) * (T.h - 24); i ? tc.lineTo(x, y) : tc.moveTo(x, y); });
      tc.stroke();
      const lf = trace[trace.length - 1], lx = ((trace.length - 1) / 359) * T.w, ly = T.h - 12 - ((lf - mn) / sp) * (T.h - 24);
      tc.fillStyle = RED; tc.beginPath(); tc.arc(lx, ly, 3.5, 0, 6.283); tc.fill();
      tc.fillStyle = "#55554f"; tc.font = "10px IBM Plex Mono, monospace"; tc.fillText("brighter ↑", 6, 12); tc.fillText("time →", T.w - 48, T.h - 3);
    }
    if (!REDUCED) requestAnimationFrame(frame); else setTimeout(() => frame(performance.now()), 250);
  }
  requestAnimationFrame(frame);
}

/* ---------- 02: the belt, tonight ---------- */
function belt() {
  const cv = $("#map-canvas"), tip = $("#map-tip"); if (!cv) return;
  const now = (Date.now() / 86400000) + 40587;             // MJD now
  $("#map-date").textContent = new Date().toISOString().slice(0, 10);
  // planets: mean longitudes (deg) at J2000 and rates (deg/day) — schematic
  const PL = [["Mercury", .387, 252.25, 4.09235], ["Venus", .723, 181.98, 1.60213], ["Earth", 1, 100.46, .98561], ["Mars", 1.524, 355.45, .52403], ["Jupiter", 5.203, 34.40, .08309]];
  const J2000 = 51544.5;
  const bodies = DATA.objects.filter(o => o.orb && o.orb.a > 0.3 && o.orb.a < 6);
  const hot = new Set([...document.querySelectorAll("#gallery .card a, #oddities .card a")].map(a => a.getAttribute("href").slice(5)));
  let zoomBelt = true;
  const pos = o => { const n = 360 / (365.25 * Math.pow(o.orb.a, 1.5)); const th = (o.orb.lon + n * (now - o.orb.epoch)) * Math.PI / 180; return [o.orb.r * Math.cos(th), o.orb.r * Math.sin(th)]; };
  let pts = [];
  function draw() {
    const { ctx, w, h } = setupCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const R = zoomBelt ? 3.6 : 5.6, s = Math.min(w, h) / 2 / R * 0.96, cx = w / 2, cy = h / 2;
    // orbits
    ctx.strokeStyle = "#2b2b2b"; ctx.lineWidth = 1;
    PL.forEach(p => { ctx.beginPath(); ctx.arc(cx, cy, p[1] * s, 0, 6.283); ctx.stroke(); });
    // belt shading bands
    ctx.fillStyle = "rgba(255,255,255,.025)"; ctx.beginPath(); ctx.arc(cx, cy, 3.3 * s, 0, 6.283); ctx.arc(cx, cy, 2.0 * s, 0, 6.283, true); ctx.fill();
    // asteroids
    pts = [];
    for (const o of bodies) {
      const [x, y] = pos(o); const px = cx + x * s, py = cy - y * s;
      if (px < 0 || py < 0 || px > w || py > h) continue;
      const isHot = hot.has(o.id);
      ctx.fillStyle = isHot ? RED : "rgba(233,233,226,.55)";
      ctx.beginPath(); ctx.arc(px, py, isHot ? 2.6 : 1.1, 0, 6.283); ctx.fill();
      pts.push([px, py, o]);
    }
    // planets
    PL.forEach(p => { const th = (p[2] + p[3] * (now - J2000)) * Math.PI / 180; const px = cx + p[1] * s * Math.cos(th), py = cy - p[1] * s * Math.sin(th);
      ctx.fillStyle = "#dcdcd4"; ctx.beginPath(); ctx.arc(px, py, p[0] === "Jupiter" ? 4 : 2.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#8a8a82"; ctx.font = "10px IBM Plex Mono, monospace"; ctx.fillText(p[0].toUpperCase(), px + 6, py - 5); });
    // sun
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#55554f"; ctx.font = "10px IBM Plex Mono, monospace"; ctx.fillText(`${bodies.length.toLocaleString("en-US")} BODIES · ${R} AU RADIUS`, 10, h - 8);
  }
  draw(); addEventListener("resize", draw);
  $("#map-zoom").onclick = () => { zoomBelt = !zoomBelt; $("#map-zoom").textContent = zoomBelt ? "ZOOM: BELT" : "ZOOM: JUPITER"; draw(); };
  let hover = null;
  cv.onmousemove = e => {
    const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 64;
    for (const p of pts) { const d = (p[0] - mx) ** 2 + (p[1] - my) ** 2; if (d < bd) { bd = d; best = p; } }
    hover = best && best[2];
    if (hover) { tip.style.display = "block"; tip.style.left = (mx + 12) + "px"; tip.style.top = (my + 12) + "px";
      tip.textContent = `${label(hover)} ${numLabel(hover)} · a ${fmt(hover.orb.a)} AU · ${hover.P_lcdb ? fmt(hover.P_lcdb) + " h" : "P " + fmt(hover.P_model, 1) + " h (model)"}`; }
    else tip.style.display = "none";
  };
  cv.onmouseleave = () => { tip.style.display = "none"; hover = null; };
  cv.onclick = () => { if (hover) location.hash = `obj/${hover.id}`; };
}

/* ---------- boot ---------- */
(async () => {
  await loadIndex();
  hero(); gallery(); roomII(); roomIII(); game(); asteroid(); belt();
  const sb = $("#sig-bars");
  if (sb) { let s = ""; for (let i = 0; i < 48; i++) { const hgt = 6 + 22 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * .37)); s += `<rect class="${i >= 24 ? "rot" : ""}" x="${40 + i * 9}" y="${300 - hgt}" width="6" height="${hgt}"/>`; } sb.innerHTML = s; }
  $("#modal-close").onclick = closeModal;
  $("#modal").onclick = e => { if (e.target.id === "modal") closeModal(); };
  addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });
  addEventListener("hashchange", () => route(false));
  route(true);
  // Look-alikes never opens empty: Eros (433) — the asteroid from the photos in Chapter 1.
  if (!location.hash.startsWith("#kin/")) { const eros = BY_ID.get("00433"); if (eros) showKin(eros, false); }   // no hash on auto-preload: a reload must stay at the top
  const cta = $("#cta-explore");
  if (cta) cta.onclick = e => { e.preventDefault(); const o = BY_ID.get("00433"); if (o) showKin(o); $("#ch4").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth" }); };
})();
})();
