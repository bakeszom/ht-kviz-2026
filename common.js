// H&T Karácsonyi Kvíz 2026 — közös kód (játékos, kivetítő, admin)

window.CFG = {
  SUPABASE_URL: "https://cvpbezjxybyofeoaenyk.supabase.co",
  SUPABASE_KEY: "sb_publishable_W_CWiioEbDv1xKyCzxHiug_boY4qpW0",
  ADMIN_PIN: "2026",
  Q_TIME_MS: 60000,
  BONUS_Q_TIME_MS: 90000,   // bónusz-tippes kérdések
  POLL_MS: 1500,
  PLAY_URL: "https://bakeszom.github.io/ht-kviz-2026/",
};

// ---- Pontszabályok ----
window.RULES = {
  typed: [100, 60],          // beírva: 1. / 2. próba
  options: [40, 15],         // 6 opcióból: 1. / 2. próba
  speedMax: 30, speedFullSec: 10, speedZeroSec: 60,
  doubleFail: -50,
  streak: [{ at: 5, bonus: 100 }, { at: 10, bonus: 300 }],
  tippBands: [{ pct: 0.10, pts: 100 }, { pct: 0.25, pts: 60 }, { pct: 0.50, pts: 30 }],
  tippClosest: 50,
  pairPts: 25,
  betWinner: 100, betLast: 80, betScore: 60,
};

const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, { auth: { persistSession: false } });
window.sb = sb;

// ---- Szerveridő ----
let serverOffset = 0;
window.syncClock = async function () {
  try {
    const t0 = Date.now();
    const { data } = await sb.rpc("kviz_now");
    const t1 = Date.now();
    if (data) serverOffset = new Date(data).getTime() - (t0 + t1) / 2;
  } catch (e) { /* marad a helyi óra */ }
};
window.now = () => Date.now() + serverOffset;

// ---- Szöveg-egyezés ----
function norm(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function tokenOk(need, toks, joined) {
  if (/^\d+$/.test(need)) return toks.some(t => t.split(/\D+/).includes(need));
  if (need.length >= 3 && joined.includes(need)) return true;
  if (toks.includes(need)) return true;
  const tol = need.length >= 6 ? 2 : need.length >= 4 ? 1 : 0;   // 1–2 karakter elütés belefér
  return toks.some(t => lev(t, need) <= tol || (need.length >= 4 && t.length > need.length && lev(t.slice(0, need.length), need) <= tol));
}
window.norm = norm;
// „25 000”, „25.000”, „25e”, „25 ezer”, „1,2 millió” → szám
function parseNum(input) {
  const m = String(input || "").toLowerCase().match(/(\d[\d\s.]*(?:,\d+)?)\s*(millió|millio|ezer|m\b|e\b|k\b)?/);
  if (!m) return null;
  const num = Number(m[1].replace(/[\s.]/g, "").replace(",", "."));
  if (isNaN(num)) return null;
  const mult = !m[2] ? 1 : /^m/.test(m[2]) ? 1e6 : 1e3;
  return Math.round(num * mult);
}
window.parseNum = parseNum;
window.checkTyped = function (q, input) {
  const s = norm(input);
  if (!s) return false;
  if (q.numeric) {
    const n = parseNum(input);
    return n !== null && q.accept.some(a => Number(a) === n);
  }
  const toks = s.split(" "), joined = s.replace(/ /g, "");
  if (q.reject && q.reject.some(r => joined.includes(norm(r).replace(/ /g, "")))) return false;
  return q.accept.some(a => norm(a).split(" ").every(need => tokenOk(need, toks, joined)));
};

// ---- Pontszámítás ----
window.speedBonus = function (ms) {
  const s = ms / 1000;
  if (s <= RULES.speedFullSec) return RULES.speedMax;
  if (s >= RULES.speedZeroSec) return 0;
  return Math.round(RULES.speedMax * (RULES.speedZeroSec - s) / (RULES.speedZeroSec - RULES.speedFullSec));
};
window.tippBase = function (q, v) {
  if (v === null || v === undefined || v === "" || isNaN(v)) return 0;
  const d = Math.abs(Number(v) - q.value) / Math.abs(q.value);
  for (const b of RULES.tippBands) if (d <= b.pct + 1e-9) return b.pts;
  return 0;
};

// Végeredmény: kvízpont + tippek + legközelebbi + fogadások
window.computeResults = function (players, answers) {
  const active = players.filter(p => !p.kicked);
  const byP = {}; active.forEach(p => byP[p.id] = { p, quiz: 0, tipp: 0, closest: 0, bets: 0, streak: p.streak_bonus || 0, tippDetail: {} });
  answers.forEach(a => {
    const r = byP[a.player_id]; if (!r) return;
    if (a.kind !== "tipp") r.quiz += a.points || 0;
  });
  const tippQs = QUESTIONS.filter(q => q.type === "tipp");
  const tippReveal = [];
  tippQs.forEach(q => {
    const rows = answers.filter(a => a.q_id === q.id && a.kind === "tipp" && byP[a.player_id]);
    let best = Infinity;
    rows.forEach(a => {
      if (a.tipp_value === null || a.tipp_value === undefined) return;
      const d = Math.abs(Number(a.tipp_value) - q.value); if (d < best) best = d;
    });
    const list = [];
    Object.values(byP).forEach(r => {
      const a = rows.find(x => x.player_id === r.p.id);
      let base = a ? tippBase(q, a.tipp_value) : 0;
      let pts = base;
      if (a && a.doubled) pts = base > 0 ? base * 2 : RULES.doubleFail;
      const closest = a && a.tipp_value !== null && a.tipp_value !== undefined && Math.abs(Number(a.tipp_value) - q.value) === best;
      r.tipp += pts; if (closest) r.closest += RULES.tippClosest;
      r.tippDetail[q.id] = { value: a ? a.tipp_value : null, pts, closest };
      list.push({ name: r.p.name, value: a ? a.tipp_value : null, pts, closest });
    });
    tippReveal.push({ q, list: list.sort((x, y) => (x.value == null) - (y.value == null) || Math.abs(x.value - q.value) - Math.abs(y.value - q.value)) });
  });
  const rows = Object.values(byP).map(r => ({ ...r, pre: r.quiz + r.streak + r.tipp + r.closest }));
  rows.sort((a, b) => b.pre - a.pre);
  const winnerScore = rows.length ? rows[0].pre : 0;
  const winnerIds = rows.filter(r => r.pre === winnerScore).map(r => r.p.id);
  const lastScore = rows.length ? rows[rows.length - 1].pre : 0;
  const lastIds = rows.filter(r => r.pre === lastScore).map(r => r.p.id);
  let bestGap = Infinity;
  rows.forEach(r => { const b = r.p.bets; if (b && b.score != null && b.score !== "") bestGap = Math.min(bestGap, Math.abs(Number(b.score) - winnerScore)); });
  const betReveal = [];
  rows.forEach(r => {
    const b = r.p.bets || {}; const hit = [];
    if (b.winner && winnerIds.includes(b.winner)) { r.bets += RULES.betWinner; hit.push("győztes"); }
    if (b.last && lastIds.includes(b.last)) { r.bets += RULES.betLast; hit.push("utolsó"); }
    if (b.score != null && b.score !== "" && Math.abs(Number(b.score) - winnerScore) === bestGap) { r.bets += RULES.betScore; hit.push("győztes pontszám"); }
    betReveal.push({ name: r.p.name, hit, pts: r.bets });
  });
  rows.forEach(r => r.total = r.pre + r.bets);
  rows.sort((a, b) => b.total - a.total || (new Date(a.p.finished_at || 8e15) - new Date(b.p.finished_at || 8e15)));
  let rank = 0, prev = null;
  rows.forEach((r, i) => { if (r.total !== prev) rank = i + 1; r.rank = rank; prev = r.total; });
  return { rows, tippReveal, betReveal, winnerScore };
};

// ---- Segédek ----
window.devPct = (v, correct) => { if (v === null || v === undefined || v === "" || !correct) return "";
  const d = (Number(v) - correct) / Math.abs(correct) * 100;
  return (d > 0 ? "+" : d < 0 ? "−" : "±") + Math.abs(d).toLocaleString("hu-HU", { maximumFractionDigits: Math.abs(d) < 10 ? 1 : 0 }) + "%"; };
window.fmt = n => (n === null || n === undefined || n === "" ? "–" : Number(n).toLocaleString("hu-HU"));
window.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.qById = id => QUESTIONS.find(q => q.id === id);
window.qTime = q => q.time || (q.bonus ? CFG.BONUS_Q_TIME_MS : CFG.Q_TIME_MS);
window.totalTimeMs = () => QUESTIONS.reduce((a, q) => a + qTime(q), 0);
window.roundOf = q => ROUNDS.find(r => r.id === q.round);

window.loadGame = async () => (await sb.from("kviz_game").select("*").eq("id", 1).single()).data;
window.loadPlayers = async () => (await sb.from("kviz_players").select("*").order("joined_at")).data || [];
window.loadAllAnswers = async () => (await sb.from("kviz_answers").select("*")).data || [];
window.loadAnswers = async () => (await loadAllAnswers()).filter(a => a.kind !== "mini");   // csak a kvíz válaszai
const HIDDEN_KINDS = ["statskey", "pong"];
window.loadEvents = async (n = 12) => ((await sb.from("kviz_events").select("*").order("id", { ascending: false }).limit(n + 40)).data || []).filter(e => !HIDDEN_KINDS.includes(e.kind)).slice(0, n);
window.pushEvent = async (text, kind) => { try { await sb.from("kviz_events").insert({ text, kind }); } catch (e) {} };

// Játékidő a közös órán (szünetekkel)
window.gameElapsed = g => {
  if (!g || !g.start_at) return 0;
  const start = new Date(g.start_at).getTime();
  let pausedMs = Number(g.pause_total_ms || 0);
  if (g.paused && g.pause_started) pausedMs += now() - new Date(g.pause_started).getTime();
  return Math.max(0, now() - start - pausedMs);
};

// Hópelyhek háttér
window.snow = function (canvas, count = 90) {
  const ctx = canvas.getContext("2d"); let W, H, flakes = [];
  const dpr = Math.min(devicePixelRatio || 1, 1.25);
  const resize = () => { W = canvas.width = canvas.offsetWidth * dpr; H = canvas.height = canvas.offsetHeight * dpr; };
  resize(); addEventListener("resize", resize);
  for (let i = 0; i < count; i++) flakes.push({ x: Math.random(), y: Math.random(), r: Math.random() * 2.2 + .6, s: Math.random() * .0012 + .0004, w: Math.random() * 6.28 });
  (function tick() {
    ctx.clearRect(0, 0, W, H);
    flakes.forEach(f => {
      f.y += f.s; f.w += .01; if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
      ctx.beginPath(); ctx.arc((f.x + Math.sin(f.w) * .01) * W, f.y * H, f.r * dpr, 0, 6.28);
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fill();
    });
    requestAnimationFrame(tick);
  })();
};

window.confetti = function (n = 60) {
  const box = document.createElement("div"); box.className = "confetti"; document.body.appendChild(box);
  const colors = ["#f5c542", "#e23b3b", "#2fbf71", "#ffffff", "#5aa9ff"];
  for (let i = 0; i < n; i++) {
    const c = document.createElement("i");
    c.style.left = Math.random() * 100 + "vw"; c.style.background = colors[i % colors.length];
    c.style.animationDelay = Math.random() * .4 + "s"; c.style.animationDuration = 1.6 + Math.random() * 1.4 + "s";
    c.style.transform = `rotate(${Math.random() * 360}deg)`; box.appendChild(c);
  }
  setTimeout(() => box.remove(), 3600);
};

// Nagy forintos tippeknél millióban kérjük a számot (pl. 258,6 → 258 600 000 Ft)
window.tippScale = q => (q && q.unit === "Ft" && q.value >= 1e7 ? 1e6 : 1);
window.tippUnit = q => (tippScale(q) > 1 ? "millió Ft" : (q.unit || ""));
window.parseTipp = (q, str) => { const t = String(str).replace(/\s/g, "").replace(",", "."); const n = parseFloat(t); return isNaN(n) ? null : Math.round(n * tippScale(q)); };
window.fmtTipp = (q, v) => v == null ? "–" : tippScale(q) > 1 ? (v / 1e6).toLocaleString("hu-HU", { maximumFractionDigits: 1 }) + " M Ft" : fmt(v) + " " + (q.unit || "");

// Az eredményhirdetés idővonala (ms a reveal_at-tól) — a kivetítő és a játékos oldal is ezt használja
window.revealTimeline = function (results) {
  const T = [], n = results.rows.length;
  let t = 0;
  T.push({ t, k: "cd" }); t += 3600;
  T.push({ t, k: "intro", txt: "Először a tippkérdések…" }); t += 3000;
  T.push({ t, k: "tippgrid" }); t += 28000;
  T.push({ t, k: "bets" }); t += 9000;
  T.push({ t, k: "intro", txt: "És most… a végeredmény!" }); t += 3500;
  const rest = results.rows.filter(r => r.rank > 3).reverse();
  if (rest.length) { rest.forEach((r, i) => T.push({ t: t + i * 1100, k: "rest", upto: i + 1 })); t += rest.length * 1100 + 2600; }
  T.push({ t, k: "pod", show: 3 }); t += 3500;
  T.push({ t, k: "pod", show: 2 }); t += 3800;
  T.push({ t, k: "drum" }); t += 3000;
  T.push({ t, k: "pod", show: 1 }); t += 9000;
  T.push({ t, k: "final" });
  return T;
};

// Elméleti maximum (tökéletes játék) — a szabályoknál és a fogadásnál mutatjuk
window.maxPoints = function () {
  let m = 0, best = 0, tud = 0;
  QUESTIONS.forEach(q => {
    let p = q.type === "tudas" ? RULES.typed[0] + RULES.speedMax : q.type === "valaszt" ? (q.points || 60) : q.type === "parosit" ? RULES.pairPts * q.pairs.length : RULES.tippBands[0].pts + RULES.tippClosest;
    if (q.type === "tudas") tud++;
    if (q.type !== "tipp") best = Math.max(best, p);
    m += p + (q.bonus ? q.bonus.pts : 0);
  });
  RULES.streak.forEach(x => { if (tud >= x.at) m += x.bonus; });
  return m + best + RULES.betWinner + RULES.betLast + RULES.betScore;
};

// ---------- visszalépő kód: a játékos azonosítójából számolt 4 számjegy (nem kell külön tárolni) ----------
window.playerCode = id => String((parseInt(String(id).replace(/-/g, "").slice(0, 8), 16) % 9000) + 1000);

// ---------- titkosított adat (statisztika, minijátékok) ----------
const _b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
window.decryptBlob = async function (E, pw) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: _b64(E.s), iterations: 150000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const gz = await crypto.subtle.decrypt({ name: "AES-GCM", iv: _b64(E.i) }, key, _b64(E.d));
  return JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
};
// a kulcs: amit a játékmester feloldott (vagy ami már megvan a telefonon)
window.sharedKey = async function () {
  try { const r = await sb.from("kviz_events").select("text").eq("kind", "statskey").order("id", { ascending: false }).limit(1); const k = r.data && r.data[0] && r.data[0].text; if (k) { try { localStorage.setItem("ht_stats_pw", k); } catch (e) {} return k; } } catch (e) {}
  try { return localStorage.getItem("ht_stats_pw"); } catch (e) { return null; }
};

// ---------- buli-pontok ----------
window.PONG_PTS = 100;                       // egy megnyert sörpong-meccs ennyi buli-pontot ér fejenként
window.LADDER_PTS = [10, 20, 30, 40, 50, 60, 70, 80, 100, 140];
window.MINI_TIPP_MAX = 50;                   // tippjáték: kérdésenként legfeljebb ennyi
window.miniTippPts = (v, correct) => { if (v == null || isNaN(v) || !correct) return 0; const e = Math.abs(v - correct) / Math.abs(correct); return Math.max(0, Math.round(MINI_TIPP_MAX * (1 - e / 0.5))); };
window.loadMini = async () => (await loadAllAnswers()).filter(a => a.kind === "mini");
window.loadPong = async () => ((await sb.from("kviz_events").select("*").eq("kind", "pong").order("id", { ascending: false }).limit(300)).data || []).map(e => { try { return { id: e.id, at: e.created_at, ...JSON.parse(e.text) }; } catch (x) { return null; } }).filter(Boolean);
window.buliBoard = function (players, allAnswers, pong) {
  const res = computeResults(players, allAnswers.filter(a => a.kind !== "mini"));
  const rows = res.rows.map(r => ({ id: r.p.id, name: r.p.name, quiz: r.total, quizRank: r.rank, mini: 0, games: {}, pongW: 0, pongL: 0 }));
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  allAnswers.filter(a => a.kind === "mini" && a.status === "final").forEach(a => { const r = by[a.player_id]; if (r) { r.mini += a.points || 0; r.games[a.q_id] = a.points || 0; } });
  pong.forEach(m => { (m.w === "a" ? m.a : m.b).forEach(id => by[id] && by[id].pongW++); (m.w === "a" ? m.b : m.a).forEach(id => by[id] && by[id].pongL++); });
  rows.forEach(r => { r.pong = r.pongW * PONG_PTS; r.total = r.quiz + r.mini + r.pong; });
  rows.sort((a, b) => b.total - a.total);
  rows.forEach((r, i) => r.rank = i && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1);
  return rows;
};
