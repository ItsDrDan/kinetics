#!/usr/bin/env node
/* Rate Race! answer check.
   Usage: ~/.local/node/bin/node tools/check.js [questionsPerMode]
   Loads the CORE block of index.html (data, collision simulation, question makers) in Node, then re-derives every keyed
   answer with independent code written here, not the game's own helpers:
     · Initial Rates: reads the numbers off the table the student sees, finds each order from log(rate ratio)/log(conc ratio),
       k from every trial, and the predicted rate.
     · Straight-Line Plots: reads the data table, fits [A], ln[A] and 1/[A] vs t by least squares, picks the straightest,
       and checks half-lives, concentrations and times with its own integrated rate laws.
     · Arrhenius Hill: its own two-point Arrhenius equation, slope × R, and energy-diagram arithmetic (it also checks every
       energy the question uses is printed on the diagram).
     · Mechanism Builder: its own equation parser; adds the steps, cancels, finds intermediates (made then used) and
       catalysts (used then made), the slow-step rate law and molecularity. Also checks each step and each overall
       equation balances atoms and charge, and that the hand-written overall equation equals the sum of the steps.
     · Collision Track: the keyed factor (×2, ×4, …) from rate = k[A][B]; then runs the simulation itself and checks it
       agrees (×2 in [A] → ≈ ×2 rate, ×2 both → ≈ ×4, hotter → faster, catalyst → faster, collisions change little with T).
     · v1.3: reaction rates (12.1) from the table it reads, its own rate expressions; rate laws for every mechanism found
       NUMERICALLY (fast equilibria solved by bisection, exponents from doubling each concentration) and compared with the
       literature rate laws; energy-distribution fractions from the closed-form tail Q(3/2, x).
   Plus every question: answer among the options, no duplicate options, a why-not for every wrong option, a hint, a why,
   a known video or OpenStax section, and a numeric answer whose displayed form passes the sig-fig rule. Exit code 1 on failure. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const core = html.slice(html.indexOf('/*CORE-START*/'), html.indexOf('/*CORE-END*/'));
const settings = html.slice(html.indexOf('const READ='), html.indexOf('const REFERENCE='));
const N = +process.argv[2] || 1500;

const sandbox = { console, Math, Number, String, Object, Array, Set, Map, JSON, isNaN, window: {} };
const cpPath = path.join(ROOT, '..', 'games', 'brand', 'chemparse.v2.js');
if (!fs.existsSync(cpPath)) { console.error('chemparse.v2.js not found next to this repo (../games/brand)'); process.exit(1); }
vm.runInNewContext(fs.readFileSync(cpPath, 'utf8'), sandbox);
const CP = sandbox.window.ChemParse || sandbox.ChemParse;
sandbox.fmt = (x, s = 3) => CP.fmt(x, s);
vm.runInNewContext(settings + core + '\n;Object.assign(globalThis,{GEN,TRACK,RATES,PLOTS,ARR,MECHQ,MECH,RATE_RX,PLOT_RX,AVG_RX,STOICH,CATS,READ,VIDEO_FOR,SIM,simNew,simSet,simStep,simModel,sfAmbigOK,spU,eqStr,ts,tsPlain});', sandbox);
const G = sandbox;

let fails = 0, checks = 0, ambigN = 0, avg2 = 0; const seen = new Set();
function ok(cond, msg) { checks++; if (!cond) { fails++; if (!seen.has(msg) && seen.size < 60) { seen.add(msg); console.log('FAIL  ' + msg); } } }
/* v1.7: no regex lookbehind in the game (iOS Safari < 16.4 cannot parse one, so the whole script would fail); use lbReplace */
ok(!/\(\?<[=!]/.test(html), 'index.html has a regex lookbehind again: rewrite it with lbReplace (old iPhones cannot load the game)');
const close = (a, b, rel = 0.005) => Math.abs(a - b) <= Math.abs(b) * rel + 1e-12;
const strip = s => String(s).replace(/<[^>]+>/g, ' ');
const num = s => CP.parseValue(String(s).trim());

/* ---------- generic question checks ---------- */
function generic(q, tag) {
  ok(q.prompt && q.hint && q.why, tag + ': missing prompt/hint/why');
  /* v1.4 typesetting: ts() may only change how text looks, never what it says */
  const norm = x => String(x).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/[½⅓¼⅕⅙]/g, c => '1/' + { '½': 2, '⅓': 3, '¼': 4, '⅕': 5, '⅙': 6 }[c]).replace(/−/g, '-').replace(/[\s()]/g, '');
  const texts = [q.prompt, q.hint, q.why, q.html || '', ...(q.options || []), ...Object.values(q.whyNot || {})];
  texts.forEach(x => { const outSvg = String(x).replace(/<svg[\s\S]*?<\/svg>/g, ''); ok(norm(G.tsPlain(G.ts(outSvg))) === norm(outSvg), tag + ': typesetting changed the text: ' + strip(outSvg).slice(0, 80)); });
  ok(!/<(div|p|table|ol)\b/.test(q.prompt), tag + ': block element inside the <p class="prompt">');
  if (q.type === 'num' && q.sf) { const bs = [...String(q.why).matchAll(/<b>([\s\S]*?)<\/b>/g)], last = bs.length ? strip(bs[bs.length - 1][1]) : ''; ok(last.includes(CP.fmt(q.answer, q.sf)), tag + ': explanation does not end on the answer ' + CP.fmt(q.answer, q.sf) + ' (last bold: ' + last + ')'); }
  ok(G.READ[q.sec], tag + ': unknown section ' + q.sec);
  if (q.video) ok(G.VIDEO_FOR[q.video], tag + ': unknown video ' + q.video);
  if (q.type === 'mc') {
    ok(q.options.includes(q.answer), tag + ': answer not among options: ' + q.answer);
    ok(new Set(q.options).size === q.options.length, tag + ': duplicate options');
    ok(q.options.length >= 3, tag + ': fewer than 3 options');
    q.options.forEach(o => { if (o !== q.answer) ok(q.whyNot && q.whyNot[o], tag + ': no why-not for "' + o + '"'); });
  } else if (q.type === 'num') {
    ok(Number.isFinite(q.answer), tag + ': non-finite answer');
    if (q.sf) { const sh = CP.fmt(q.answer, q.sf); const passes = t => Math.abs(CP.parseValue(t) - q.answer) <= Math.max(Math.abs(q.answer) * (q.tol ?? 0.01), q.abs ?? 1e-9);
      ok(CP.sfCount(sh) === q.sf && passes(sh), tag + ': shown answer ' + sh + ' would not pass');
      (q.sfAlso || []).forEach(n => { const t = CP.fmt(q.answer, n); ok(passes(t), tag + ': ' + n + '-sf form ' + t + ' would not pass'); });
      if (q.chk && q.chk.kind === 'avg' && q.sf < 3) { avg2++;   /* subtraction rule: both ways of rounding the 2-sf result at a 5 pass */
        const e = Math.floor(Math.log10(q.answer)) - 1, lo = Math.floor(q.answer / 10 ** e) * 10 ** e, hi = lo + 10 ** e;
        [lo, hi].forEach(v => { if (Math.abs(v - q.answer) <= 0.5 * 10 ** e + 1e-15) ok(passes(String(v)), tag + ': 2-sf rounding ' + v + ' of ' + q.answer + ' is rejected'); }); } }
    else ok(Number.isInteger(q.answer), tag + ': answer without sig figs should be a whole number');
    if (q.sf && q.answer !== 0) {   /* v1.2 trailing zeros: a plain round number equal to the rounded answer counts */
      const r = Number(q.answer.toPrecision(q.sf)), plain = String(r);
      if (Number.isInteger(r) && /0$/.test(plain) && plain.replace(/^-/, '').length >= q.sf && Math.abs(r) < 1e21) { ambigN++;   /* 50 for 3 sf is not ambiguous: 50.0 shows them */
        ok(CP.sfCount(plain) === q.sf || G.sfAmbigOK(plain, q.sf, q.answer, CP.sfCount), tag + ': round answer ' + plain + ' typed plainly is not accepted (' + q.sf + ' sf)');
        ok(!G.sfAmbigOK(String(r + 10 ** Math.max(1, Math.floor(Math.log10(Math.abs(r))) - 1) * (r > 0 ? 1 : -1)), q.sf, q.answer, CP.sfCount), tag + ': a different round number was accepted');
        ok(!G.sfAmbigOK(plain + '.0', q.sf, q.answer, CP.sfCount), tag + ': too many sig figs was accepted'); }
    }
    (q.traps || []).forEach(([v]) => ok(!close(v, q.answer, (q.tol ?? 0.01) * 1.5), tag + ': a trap value equals the answer'));
  } else if (q.type === 'tap') {
    ok(q.answerSet.length && q.answerSet.every(a => q.chips.includes(a)), tag + ': tap answers not among chips');
    q.chips.forEach(c => ok(q.roles && q.roles[c], tag + ': no role text for chip ' + c));
  } else ok(false, tag + ': unknown type ' + q.type);
}

/* ---------- 📊 Initial Rates: read the table the student sees ---------- */
function readTable(h) {
  return [...h.matchAll(/<tr>(.*?)<\/tr>/g)].slice(1).map(m => [...m[1].matchAll(/<td>(.*?)<\/td>/g)].map(c => c[1]))
    .filter(r => r[3] !== '?').map(r => [num(r[1]), num(r[2]), num(r[3])]);
}
function orders(T) {
  const o = [null, null];
  for (let i = 0; i < T.length; i++) for (let j = 0; j < T.length; j++) {
    if (i === j) continue;
    for (const w of [0, 1]) { const other = 1 - w;
      if (close(T[i][other], T[j][other], 1e-9) && !close(T[i][w], T[j][w], 1e-9)) {
        const n = Math.log(T[j][2] / T[i][2]) / Math.log(T[j][w] / T[i][w]); ok(Math.abs(n - Math.round(n)) < 0.05, 'rates: non-integer order ' + n.toFixed(3));
        o[w] = Math.round(n); } } }
  return o;
}
const ORDW = ['zero', 'first', 'second', 'third'];
const UNIT = n => ['M/s', 's⁻¹', 'M⁻¹·s⁻¹', 'M⁻²·s⁻¹'][n];
function checkRates(q) {
  const T = readTable(q.html), o = orders(T); ok(o[0] != null && o[1] != null, 'rates: could not find both orders from the table');
  const sp = q.data.rx.sp, law = 'rate = k' + sp.map((s, i) => o[i] === 0 ? '' : `[${s}]${o[i] > 1 ? ['', '', '²', '³'][o[i]] : ''}`).join('');
  const ks = T.map(t => t[2] / (t[0] ** o[0] * t[1] ** o[1])); ks.forEach(k => ok(close(k, ks[0], 0.012), 'rates: k differs between trials (' + ks.map(x => x.toPrecision(4)).join(', ') + ')'));
  const c = q.chk;
  if (c.kind === 'order') ok(q.answer === `${ORDW[o[c.w]]} order (${o[c.w]})`, `rates order: keyed ${q.answer}, table says ${o[c.w]}`);
  if (c.kind === 'law') ok(q.answer === law, `rates law: keyed ${q.answer}, table says ${law}`);
  if (c.kind === 'k') { ok(close(q.answer, ks[0], 0.001), 'rates k: keyed ' + q.answer + ' vs ' + ks[0]); ok(q.unit === UNIT(o[0] + o[1]), 'rates k unit ' + q.unit);
    ok(strip(q.prompt).includes(law), 'rates k: prompt rate law does not match the table'); }
  if (c.kind === 'predict') { const r = ks[0] * c.na ** o[0] * c.nb ** o[1]; ok(close(q.answer, r, 0.001), 'rates predict: ' + q.answer + ' vs ' + r);
    ok(q.html.includes(CP.fmt(c.na, 3)) && q.html.includes(CP.fmt(c.nb, 3)), 'rates predict: new concentrations not shown'); }
  // the equation shown is the real reaction with its real experimental orders
  ok(JSON.stringify(q.data.rx.o) === JSON.stringify(o), 'rates: orders in the table differ from the reaction data');
}
const REAL_ORDERS = { 'NO,O₂': [2, 1], 'NO,Cl₂': [2, 1], 'NO,H₂': [2, 1], 'NO₂,CO': [2, 0], '(CH₃)₃CBr,OH⁻': [1, 0], 'CH₃Br,OH⁻': [1, 1], 'NO,O₃': [1, 1], 'S₂O₈²⁻,I⁻': [1, 1], 'HgCl₂,C₂O₄²⁻': [1, 2] };
G.RATE_RX.forEach(r => ok(JSON.stringify(REAL_ORDERS[r.sp.join()]) === JSON.stringify(r.o), 'rate data: orders for ' + r.eq + ' are not the literature values'));
function checkRatesSimple(q) {
  const rx = G.RATE_RX.find(r => strip(q.prompt).includes(r.eq) || strip(q.prompt).includes(rateLawOf(r)));
  ok(rx, 'rates units/overall: reaction not found'); if (!rx) return; const n = rx.o[0] + rx.o[1];
  if (q.chk.kind === 'units') ok(q.answer === UNIT(n), 'units: keyed ' + q.answer + ' for overall ' + n);
  if (q.chk.kind === 'overall') ok(q.answer === `${ORDW[n]} order (${n})`, 'overall: keyed ' + q.answer);
}
function rateLawOf(r) { return 'rate = k' + r.sp.map((s, i) => r.o[i] === 0 ? '' : `[${s}]${r.o[i] > 1 ? ['', '', '²', '³'][r.o[i]] : ''}`).join(''); }

/* ---------- 📈 Plots ---------- */
function fit(x, y) { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0, syy = 0;
  x.forEach((xi, i) => { sxy += (xi - mx) * (y[i] - my); sxx += (xi - mx) ** 2; syy += (y[i] - my) ** 2; }); return { m: sxy / sxx, r2: sxy * sxy / (sxx * syy) }; }
const LAWS = { 0: (A0, k, t) => A0 - k * t, 1: (A0, k, t) => A0 * Math.exp(-k * t), 2: (A0, k, t) => A0 / (1 + k * t * A0) };
const T12 = { 0: (A0, k) => A0 / 2 / k, 1: (A0, k) => 0.693147 / k, 2: (A0, k) => 1 / (k * A0) };
function checkPlots(q) {
  const c = q.chk;
  if (c.kind === 'which' || c.kind === 'kslope') {
    const rows = [...q.html.matchAll(/<tr>(.*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[hd]>(.*?)<\/t[hd]>/g)].map(x => x[1]));
    const body = rows.slice(1), t = body.map(r => Number(r[0])), A = body.map(r => num(r[1]));
    const f = [fit(t, A), fit(t, A.map(Math.log)), fit(t, A.map(a => 1 / a))], best = f.map(x => x.r2).indexOf(Math.max(...f.map(x => x.r2)));
    ok(f[best].r2 > 0.9995, 'plots: best fit not straight, r² ' + f[best].r2);
    ok(f.filter((x, i) => i !== best).every(x => x.r2 < f[best].r2 - 0.0005), 'plots: two plots look equally straight (r² ' + f.map(x => x.r2.toFixed(5)).join(', ') + ')');
    if (c.kind === 'which') ok(q.answer.startsWith(['Zero', 'First', 'Second'][best]), 'plots which: keyed ' + q.answer + ', fit says ' + best);
    else { const k2 = best === 2 ? f[2].m : -f[best].m; ok(close(q.answer, k2, 0.02), `plots k: keyed ${q.answer}, least squares ${k2}`);
      ok(q.unit === [`M/${q.data.u}`, `${q.data.u}⁻¹`, `M⁻¹·${q.data.u}⁻¹`][best], 'plots k unit ' + q.unit); }
  }
  if (c.kind === 'half') { ok(close(q.answer, T12[c.o](c.A0, c.k), 0.001), 'half-life ' + q.answer); ok(strip(q.prompt).includes(CP.fmt(c.k, 3)), 'half-life: k not in prompt'); }
  if (c.kind === 'conc') { ok(close(q.answer, LAWS[c.o](c.A0, c.k, c.t), 1e-6), 'conc after t ' + q.answer); ok(strip(q.prompt).includes(` ${c.t} `), 'conc: t not in prompt'); ok(q.answer > 0, 'conc: negative concentration'); }
  if (c.kind === 'time') { const A = c.A0 * c.pc / 100; let t = 0; while (LAWS[c.o](c.A0, c.k, t) > A) t += T12[1](1, c.k) / 2000 * (c.o === 1 ? 1 : 1); /* brute-force march */
    const tt = c.o === 0 ? (c.A0 - A) / c.k : c.o === 1 ? Math.log(c.A0 / A) / c.k : (1 / A - 1 / c.A0) / c.k;
    ok(close(q.answer, tt, 1e-6), 'time to reach ' + q.answer + ' vs ' + tt); ok(close(LAWS[c.o](c.A0, c.k, q.answer), A, 1e-6), 'time: plugging back in fails'); }
  if (c.kind === 'frac') ok(q.answer.startsWith('1/' + 2 ** c.n), 'fraction after n half-lives');
}
G.PLOT_RX.forEach(r => { const real = { 'NH₃': 0, 'C₂H₅OH': 0, 'N₂O₅': 1, 'H₂O₂': 1, 'C₃H₆': 1, 'NO₂': 2, 'HI': 2, 'C₄H₆': 2 }[r.sp]; ok(real === r.o, 'plot data: order for ' + r.eq); });

/* ---------- 🔥 Arrhenius ---------- */
const R = 8.314;
function checkArr(q) {
  const c = q.chk;
  if (c.kind === 'hill') {
    const txt = [...q.html.matchAll(/>(-?\d+)<\/text>/g)].map(m => +m[1]);
    const need = [c.R, c.P, c.peak].concat(c.ask === 'cat' ? [c.cat] : []); need.forEach(v => ok(txt.includes(v), 'hill: energy ' + v + ' not labeled on the diagram'));
    ok(c.peak > Math.max(c.R, c.P), 'hill: peak not above both ends'); if (c.ask === 'cat') ok(c.cat < c.peak && c.cat > Math.max(c.R, c.P), 'hill: catalyzed peak out of place');
    const key = { ea: c.peak - c.R, dh: c.P - c.R, rev: c.peak - c.P, cat: c.cat - c.R }[c.ask];
    if (c.ask === 'ts') { /* checked in checkArr13 */ }
    else if (c.ask === 'exo') ok(q.answer.startsWith(c.P < c.R ? 'Exothermic' : 'Endothermic'), 'hill exo/endo');
    else ok(q.answer === key, `hill ${c.ask}: keyed ${q.answer}, diagram says ${key}`);
    if (q.trap) Object.keys(q.trap).forEach(v => ok(+v !== q.answer, 'hill: trap equals answer'));
  }
  if (c.kind === 'ea2') { const ea = R * Math.log(c.k2 / c.k1) / (1 / c.K1 - 1 / c.K2) / 1000; ok(close(q.answer, ea, 1e-6), 'Ea two temps ' + q.answer + ' vs ' + ea);
    ok(q.html.includes(CP.fmt(c.k1, 3)) && q.html.includes(CP.fmt(c.k2, 3)), 'Ea two temps: k values not shown'); }
  if (c.kind === 'k2') { const k2 = c.k1 * Math.exp(c.Ea * 1000 / R * (1 / c.T1 - 1 / c.T2)); ok(close(q.answer, k2, 1e-6), 'k2 ' + q.answer + ' vs ' + k2); ok(c.T2 > c.T1 ? k2 > c.k1 : k2 < c.k1, 'k2: wrong direction'); }
  if (c.kind === 'aplot') { ok(close(q.answer, -c.slope * R / 1000, 1e-6), 'Arrhenius plot Ea'); ok(c.slope < 0, 'Arrhenius plot slope must be negative'); }
  if (c.kind === 'sens') ok(q.answer.includes(String(c.b)), 'sensitivity: bigger Ea is the answer');
}

/* ---------- 🧩 Mechanisms ---------- */
function side(s) { const m = {}; s.split(' + ').forEach(t => { const x = t.trim().match(/^(\d+)\s+(.+)$/); const k = x ? x[2] : t.trim(); m[k] = (m[k] || 0) + (x ? +x[1] : 1); }); return m; }
function eq(s) { const [l, r] = s.split(/\s*(?:->|<=>)\s*/); return { l: side(l), r: side(r) }; }
function atoms(f) { /* element counts + charge for an ASCII formula like (CH3)3C^+ or S2O8^2- */
  const [b, ch] = f.split('^'); let q = 0; if (ch) { const m = ch.match(/^(\d*)([+-])$/); q = (m[2] === '+' ? 1 : -1) * (m[1] ? +m[1] : 1); }
  function parse(s) { const out = {}; let i = 0;
    while (i < s.length) { if (s[i] === '(') { let d = 1, j = i + 1; while (d) { if (s[j] === '(') d++; if (s[j] === ')') d--; j++; } const inner = parse(s.slice(i + 1, j - 1)); let k = j, n = ''; while (/\d/.test(s[k] || '')) n += s[k++]; for (const e in inner) out[e] = (out[e] || 0) + inner[e] * (n ? +n : 1); i = k; }
      else { const m = s.slice(i).match(/^([A-Z][a-z]?)(\d*)/); out[m[1]] = (out[m[1]] || 0) + (m[2] ? +m[2] : 1); i += m[0].length; } }
    return out; }
  const a = parse(b); a.q = q; return a; }
function balanced(e) { const tot = (sd) => { const t = {}; for (const k in sd) { const a = atoms(k); for (const x in a) t[x] = (t[x] || 0) + a[x] * sd[k]; } return t; };
  const L = tot(e.l), Rr = tot(e.r); return [...new Set([...Object.keys(L), ...Object.keys(Rr)])].every(x => (L[x] || 0) === (Rr[x] || 0)); }
const U = s => G.spU ? G.spU(s) : s;
function analyze(M) {
  const S = M.steps.map(eq), L = {}, Rr = {};
  S.forEach(e => { for (const k in e.l) L[k] = (L[k] || 0) + e.l[k]; for (const k in e.r) Rr[k] = (Rr[k] || 0) + e.r[k]; });
  const net = {}; new Set([...Object.keys(L), ...Object.keys(Rr)]).forEach(k => { const d = (Rr[k] || 0) - (L[k] || 0); if (d) net[k] = d; });
  const first = (k, where) => S.findIndex(e => e[where][k]);
  const inter = [], cat = [];
  new Set([...Object.keys(L), ...Object.keys(Rr)]).forEach(k => { if (net[k]) return; const made = first(k, 'r'), used = first(k, 'l'); if (made < 0 || used < 0) return; if (made < used) inter.push(k); else cat.push(k); });
  const slow = S[M.slow], law = 'rate = k' + Object.entries(slow.l).map(([s, n]) => `[${sandbox.spU(s)}]${n > 1 ? '²³'[n - 2] : ''}`).join('');
  return { S, net, inter, cat, law, slowOK: Object.keys(slow.l).every(k => !inter.includes(k)) };
}
G.MECH.forEach(M => {
  const A = analyze(M), ov = eq(M.overall);
  M.steps.forEach(s => ok(balanced(eq(s)), 'mechanism ' + M.id + ': step does not balance: ' + s));
  ok(balanced(ov), 'mechanism ' + M.id + ': overall does not balance');
  const want = {}; for (const k in ov.l) want[k] = -ov.l[k]; for (const k in ov.r) want[k] = ov.r[k];
  ok(JSON.stringify(Object.entries(want).sort()) === JSON.stringify(Object.entries(A.net).sort()), 'mechanism ' + M.id + ': steps do not add up to the overall equation');
  ok(JSON.stringify(A.inter.sort()) === JSON.stringify(M.inter.slice().sort()), 'mechanism ' + M.id + ': intermediates ' + A.inter + ' vs ' + M.inter);
  ok(JSON.stringify(A.cat.sort()) === JSON.stringify(M.cat.slice().sort()), 'mechanism ' + M.id + ': catalysts ' + A.cat + ' vs ' + M.cat);
  if (!M.fastEq) ok(A.slowOK, 'mechanism ' + M.id + ': slow step contains an intermediate but is not marked fastEq');
});
function checkMech(q) {
  const c = q.chk, M = G.MECH.find(m => m.id === c.id);
  if (c.kind === 'overall') ok(q.answer === sandbox.eqStr(eq(M.overall)), 'mech overall keyed ' + q.answer);
  if (!M) { if (c.kind === 'slowhill') { ok(q.answer === 'Step ' + (c.peaks.indexOf(Math.max(...c.peaks)) + 1), 'slow hill keyed ' + q.answer); ok(c.peaks.filter(p => p === Math.max(...c.peaks)).length === 1, 'slow hill: tie');
      const top = Math.max(...c.peaks), rest = c.peaks.filter((p, i) => i !== c.slow); ok(c.peaks[c.slow] === top && Math.max(...rest) <= top - 20, 'slow hill: slow peak not at least 20 above the others ' + c.peaks); }
    if (c.kind === 'valleys') ok(q.answer === String(c.n - 1), 'valleys'); return; }
  const A = analyze(M);
  if (c.kind === 'inter') ok(JSON.stringify(q.answerSet.slice().sort()) === JSON.stringify(A.inter.map(sandbox.spU).sort()), 'mech intermediates keyed ' + q.answerSet);
  if (c.kind === 'cat') ok(q.answer === (A.cat.length ? sandbox.spU(A.cat[0]) : 'There is no catalyst'), 'mech catalyst keyed ' + q.answer);
  if (c.kind === 'law') { ok(!M.fastEq, 'mech law asked for a fast-equilibrium mechanism'); ok(q.answer === A.law, 'mech law keyed ' + q.answer + ' vs ' + A.law); }
  if (c.kind === 'molec') { const n = Object.values(A.S[c.i].l).reduce((a, b) => a + b, 0); ok(q.answer.startsWith(['', 'Uni', 'Bi', 'Ter'][n]), 'molecularity keyed ' + q.answer); }
}

/* ---------- 📊 12.1 reaction rates (v1.3) ---------- */
const FRAC = { 1: '', 2: '½ ', 3: '⅓ ', 4: '¼ ', 5: '⅕ ', 6: '⅙ ' };
function myRateExpr(raw) { const e = eq(raw), t = (k, n, minus) => `${minus ? '−' : ''}${FRAC[n]}Δ[${U(k)}]/Δt`;
  return 'rate = ' + [...Object.entries(e.l).map(([k, n]) => t(k, n, true)), ...Object.entries(e.r).map(([k, n]) => t(k, n, false))].join(' = '); }
function checkRates12(q) {
  const c = q.chk;
  if (c.kind === 'rel') { const e = eq(c.eq), co = k => e.l[k] || e.r[k], role = k => e.l[k] ? 'used up' : 'formed';
    ok(balanced(e), 'rel: equation does not balance ' + c.eq); ok(close(q.answer, c.rx * co(c.Y) / co(c.X), 1e-9), 'rel: keyed ' + q.answer);
    ok(strip(q.prompt).includes(`${U(c.X)} is ${role(c.X)}`) && strip(q.prompt).includes(`${U(c.Y)} ${role(c.Y)}`), 'rel: prompt says used up/formed wrongly'); }
  if (c.kind === 'rexpr') { ok(balanced(eq(c.eq)), 'rexpr: equation does not balance'); ok(q.answer === myRateExpr(c.eq), 'rexpr: keyed ' + q.answer + ' vs ' + myRateExpr(c.eq)); }
  if (c.kind === 'avg') { const rows = [...q.html.matchAll(/<tr>(.*?)<\/tr>/g)].slice(1).map(m => [...m[1].matchAll(/<td>(.*?)<\/td>/g)].map(x => num(x[1])));
    const e = eq(c.eq), a = rows[c.i], b = rows[c.j], r = (a[1] - b[1]) / (b[0] - a[0]), cA = e.l[c.A];
    const want = c.ask === 'A' ? r : c.ask === 'P' ? r * e.r[c.P] / cA : r / cA; ok(close(q.answer, want, 1e-6), `avg rate (${c.ask}): keyed ${q.answer}, table gives ${want}`);
    ok(want > 0, 'avg: rate should be positive'); const o = { H2O2: 1, N2O5: 1, NO2: 2, HI: 2 }[c.A], t = rows.map(x => x[0]), A = rows.map(x => x[1]);
    ok(fit(t, o === 1 ? A.map(Math.log) : A.map(x => 1 / x)).r2 > 0.9995, 'avg: data do not follow the real order of ' + c.A); ok(balanced(e), 'avg: equation does not balance'); }
  if (c.kind === 'curve') ok(q.answer.startsWith({ inst: '② the tangent', init: 'The initial rate', flat: 'Less reactant' }[c.k]), 'curve ' + c.k + ': keyed ' + q.answer);
  if (c.kind === 'compare') { const rows = [...q.html.matchAll(/<tr>(.*?)<\/tr>/g)].slice(1).map(m => [...m[1].matchAll(/<td>(.*?)<\/td>/g)].map(x => num(x[1])));
    const early = rows[0][1] - rows[2][1], late = rows[2][1] - rows[4][1]; ok(early > late && q.answer.startsWith('From 0 '), 'compare: keyed ' + q.answer + ' (early ' + early + ', late ' + late + ')'); }
}
G.STOICH.forEach(r => ok(balanced(eq(r)), 'stoich data: ' + r + ' does not balance'));
G.AVG_RX.forEach(r => ok(balanced(eq(r.eq)), 'avg data: ' + r.eq + ' does not balance'));

/* ---------- 🧩 rate law a mechanism predicts, found numerically (v1.3) ----------
   Independent of the game's algebra: give every measurable species a concentration, solve each fast equilibrium for its
   intermediate by bisection (k1·Π[left] = k−1·Π[right]), compute the slow step's rate, then double each concentration in
   turn: the exponent is log2(rate ratio). */
const prodC = (side, c) => Object.entries(side).reduce((p, [k, n]) => p * c[k] ** n, 1);
function solveInter(M, c, I) { const S = M.steps.map(eq), i = S.findIndex((e, j) => j < M.slow && /<=>/.test(M.steps[j]) && e.r[I]); if (i < 0) return NaN;
  const e = S[i], k1 = 2.7, km1 = 0.9; let lo = 1e-15, hi = 1e9;
  for (let it = 0; it < 300; it++) { const mid = Math.sqrt(lo * hi); const cc = Object.assign({}, c, { [I]: mid }); if (k1 * prodC(e.l, cc) - km1 * prodC(e.r, cc) > 0) lo = mid; else hi = mid; }
  return Math.sqrt(lo * hi); }
function numLaw(M) { const A = analyze(M), S = A.S, slow = S[M.slow], sp = new Set(); S.forEach(e => [...Object.keys(e.l), ...Object.keys(e.r)].forEach(k => sp.add(k)));
  const meas = [...sp].filter(k => !A.inter.includes(k)), base = {}; meas.forEach((k, i) => base[k] = 0.13 + 0.17 * i);
  const rate = c => { const cc = Object.assign({}, c); for (const I of Object.keys(slow.l)) if (A.inter.includes(I)) cc[I] = solveInter(M, c, I); return 3.3 * prodC(slow.l, cc); };
  const r0 = rate(base), ex = {}; meas.forEach(k => { const n = Math.log2(rate(Object.assign({}, base, { [k]: base[k] * 2 })) / r0); ok(Math.abs(n - Math.round(n)) < 1e-6, 'numLaw: non-integer exponent for ' + k + ' in ' + M.id); if (Math.round(n)) ex[U(k)] = Math.round(n); });
  return ex; }
function interExps(M, I) { const A = analyze(M), sp = new Set(); A.S.forEach(e => [...Object.keys(e.l), ...Object.keys(e.r)].forEach(k => sp.add(k)));
  const meas = [...sp].filter(k => !A.inter.includes(k)), base = {}, e = A.S[M.steps.findIndex(s => /<=>/.test(s))], cI = e.r[I]; meas.forEach((k, i) => base[k] = 0.11 + 0.19 * i);
  const i0 = solveInter(M, base, I), ex = {}; meas.forEach(k => { const n = cI * Math.log2(solveInter(M, Object.assign({}, base, { [k]: base[k] * 2 }), I) / i0); if (Math.abs(n) > 1e-6) { ok(Math.abs(n - Math.round(n)) < 1e-6, 'interExps: non-integer'); ex[U(k)] = Math.round(n); } });
  return { ex, cI }; }
const SUPN = { '²': 2, '³': 3, '⁴': 4 };
function parseLaw(str) { /* 'rate = k[NO]²[Br₂]/[O₂]' → {NO:2, Br₂:1, O₂:-1} (keys as displayed) */
  const body = str.replace(/^.*?=\s*k[₂]?K?/, ''), [top, bot = ''] = body.split('/'), out = {};
  for (const [part, sgn] of [[top, 1], [bot, -1]]) for (const m of part.matchAll(/\[([^\]]+)\]([²³⁴]?)/g)) out[m[1]] = (out[m[1]] || 0) + sgn * (m[2] ? SUPN[m[2]] : 1);
  return out; }
const sameLaw = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
/* literature rate laws for the fast-equilibrium mechanisms (the mechanism must reproduce the experiment) */
const REAL_FE = { nobr: { NO: 2, 'Br₂': 1 }, noh2: { NO: 2, 'H₂': 1 }, nocl: { NO: 2, 'Cl₂': 1 }, noox: { NO: 2, 'O₂': 1 }, hi: { 'H₂': 1, 'I₂': 1 }, o3: { 'O₃': 2, 'O₂': -1 } };
G.MECH.filter(M => M.fastEq).forEach(M => { ok(REAL_FE[M.id], 'fast-eq mechanism ' + M.id + ' has no literature rate law here'); if (REAL_FE[M.id]) ok(sameLaw(numLaw(M), REAL_FE[M.id]), 'fast-eq mechanism ' + M.id + ' predicts ' + JSON.stringify(numLaw(M)) + ', experiment ' + JSON.stringify(REAL_FE[M.id])); });
const HET_ORDER = ['Adsorption', 'Activation', 'Reaction', 'Desorption'];
function checkMech13(q) { const c = q.chk, M = G.MECH.find(m => m.id === c.id);
  if (c.kind === 'felaw') { ok(M && M.fastEq, 'felaw: not a fast-equilibrium mechanism'); ok(sameLaw(parseLaw(q.answer), numLaw(M)), 'felaw ' + M.id + ': keyed ' + q.answer + ' vs ' + JSON.stringify(numLaw(M)));
    q.options.filter(o => o !== q.answer).forEach(o => ok(!sameLaw(parseLaw(o), numLaw(M)), 'felaw: a wrong option is also right: ' + o)); }
  if (c.kind === 'law') ok(sameLaw(parseLaw(q.answer), numLaw(M)), 'law ' + M.id + ': keyed ' + q.answer + ' vs numeric ' + JSON.stringify(numLaw(M)));
  if (c.kind === 'consistent') { const fits = sameLaw(parseLaw(c.given), numLaw(M)); ok(q.answer.startsWith(fits ? 'Yes: the steps add up' : 'No: the mechanism predicts'), 'consistent ' + M.id + ': given ' + c.given + ', keyed ' + q.answer); }
  if (c.kind === 'iexpr') { const I = analyze(M).inter.find(k => q.answer.startsWith('[' + U(k) + ']')); ok(I, 'iexpr: answer does not start with an intermediate'); if (!I) return;
    const { ex, cI } = interExps(M, I), [lhs, rhs] = q.answer.split(' = '); ok(lhs === `[${U(I)}]${cI > 1 ? '²³'[cI - 2] : ''}`, 'iexpr: left side ' + lhs);
    ok(/^K\[/.test(rhs) && sameLaw(parseLaw('rate = k' + rhs.slice(1)), ex), 'iexpr ' + M.id + ': keyed ' + rhs + ' vs ' + JSON.stringify(ex));
    q.options.filter(o => o !== q.answer).forEach(o => ok(o.split(' = ')[1] !== rhs, 'iexpr: duplicate right side')); }
  if (c.kind === 'cattype') ok(q.answer.startsWith(c.c === c.r ? 'Homogeneous' : 'Heterogeneous'), 'catalyst type: ' + c.c + '/' + c.r + ' keyed ' + q.answer);
  if (c.kind === 'surface') ok(q.answer.startsWith(HET_ORDER[c.i]), 'surface panel ' + c.i + ' keyed ' + q.answer);
  if (c.kind === 'enzyme') ok(['The active site', 'It holds the substrate in a good position, giving a path with a lower Ea'].includes(q.answer), 'enzyme keyed ' + q.answer);
}
G.CATS.forEach(C => ok(['s', 'l', 'g', 'aq'].includes(C.c) && ['s', 'l', 'g', 'aq'].includes(C.r), 'catalyst data phases'));

/* ---------- 🔥 energy distribution (v1.3): fraction past Ea from the closed form Q(3/2, x) = erfc(√x) + 2√(x/π)·e^(−x) ---------- */
function erfc(x) { const t = 1 / (1 + 0.5 * x), y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return y; }
const tail = x => erfc(Math.sqrt(x)) + 2 * Math.sqrt(x / Math.PI) * Math.exp(-x);
function checkArr13(q) { const c = q.chk;
  if (c.kind === 'mb') { ok(close(c.fa, tail(5), 0.03), 'mb: cool fraction ' + c.fa + ' vs ' + tail(5));
    if (c.k === 'heat') { ok(close(c.fb, tail(5 / 1.6), 0.03), 'mb: hot fraction'); ok(c.fb > 2 * c.fa && q.answer.startsWith('A much bigger share'), 'mb heat keyed ' + q.answer); }
    if (c.k === 'cat') { ok(close(c.fc, tail(3), 0.03), 'mb: catalyst fraction'); ok(c.fc > c.fa && q.answer.startsWith('It moves the Ea line left'), 'mb cat keyed ' + q.answer); } }
  if (c.kind === 'mbwhich') ok(q.answer.startsWith('Curve ' + '①②'[c.hot - 1]), 'mb which curve keyed ' + q.answer);
  if (c.kind === 'hill' && c.ask === 'ts') ok(q.answer.startsWith('The activated complex'), 'hill ts keyed ' + q.answer);
}

/* ---------- 🏁 Collision Track ---------- */
function checkTrack(q) {
  const c = q.chk, lab = { 2: '×2', 4: '×4', 9: '×9', 0.5: '×½', 0.25: '×¼', 3: '×3' };
  if (c.kind === 'conc') ok(q.answer === 'about ' + lab[c.f], 'track conc keyed ' + q.answer + ' for ×' + c.f);   /* rate = k[A][B]: first order in each */
  if (c.kind === 'both') ok(q.answer === 'about ' + lab[c.f * c.f], 'track both keyed ' + q.answer);
  if (c.kind === 'temp') ok(q.answer.startsWith(c.up ? 'Up' : 'Down'), 'track temperature direction');
  if (q.sim) { const s = q.sim; ok(s.nA >= G.SIM.nMin && s.nA <= G.SIM.nMax && s.nB >= G.SIM.nMin && s.nB <= G.SIM.nMax && s.T >= G.SIM.tMin && s.T <= G.SIM.tMax, 'track: start settings off the sliders');
    const nums = (strip(q.prompt).match(/\d+/g) || []).map(Number); nums.forEach(n => { if (/particles|K\b/.test(q.prompt) && n > 20 && n !== 300 && n !== 400) ok(n <= G.SIM.nMax || (n >= G.SIM.tMin && n <= G.SIM.tMax), 'track: prompt asks for a value the slider cannot reach: ' + n); }); }
}
function simRate(cfg, sec, seed) { const st = G.simNew(cfg, seed); for (let t = 0; t < sec; t += 1 / 60) G.simStep(st, 1 / 60); return { x: st.m.x / st.m.t, c: st.m.c / st.m.t, h: st.m.h / st.m.c }; }
function simSuite() {
  const S = 1200, base = simRate({ nA: 12, nB: 12, T: 300 }, S, 11), twoA = simRate({ nA: 24, nB: 12, T: 300 }, S, 12), twoB = simRate({ nA: 12, nB: 24, T: 300 }, S, 13),
    both = simRate({ nA: 24, nB: 24, T: 300 }, S, 14), hot = simRate({ nA: 12, nB: 12, T: 400 }, S, 15), cat = simRate({ nA: 12, nB: 12, T: 300, cat: true }, S, 16), cold = simRate({ nA: 12, nB: 12, T: 250 }, S, 17);
  const r = (a, b) => a.x / b.x;
  console.log(`sim (${S} s each): base ${base.x.toFixed(2)}/s · 2A ×${r(twoA, base).toFixed(2)} · 2B ×${r(twoB, base).toFixed(2)} · both ×${r(both, base).toFixed(2)} · 400 K ×${r(hot, base).toFixed(2)} (collisions ×${(hot.c / base.c).toFixed(2)}, ⚡ ${Math.round(100 * base.h)}% → ${Math.round(100 * hot.h)}%) · 250 K ×${r(cold, base).toFixed(2)} · catalyst ×${r(cat, base).toFixed(2)}`);
  ok(Math.abs(r(twoA, base) - 2) < 0.3, 'sim: doubling A should double the rate'); ok(Math.abs(r(twoB, base) - 2) < 0.3, 'sim: doubling B should double the rate');
  ok(Math.abs(r(both, base) - 4) < 0.6, 'sim: doubling both should give ×4'); ok(r(hot, base) > 1.3, 'sim: hotter should be clearly faster'); ok(r(cold, base) < 0.9, 'sim: colder should be slower');
  ok(r(cat, base) > 2, 'sim: catalyst should be much faster'); ok(hot.c / base.c < 1.3, 'sim: collisions should rise only a little with T'); ok(hot.h > base.h * 1.2, 'sim: the ⚡ fraction should rise with T');
  ok(Math.abs(cat.c / base.c - 1) < 0.15, 'sim: a catalyst should not change the collision count much');
  ok(r(hot, base) > 1.8, 'sim: 300 → 400 K should give a clearly large rise (×' + r(hot, base).toFixed(2) + ')'); ok(hot.h > base.h * 1.6, 'sim: ⚡ should rise a lot from 300 to 400 K');
  /* the meter's long-run model should match what the box really does (within 40%: it uses the ideal e^(−Ea/kT)) */
  [[{ nA: 12, nB: 12, T: 300 }, base], [{ nA: 24, nB: 12, T: 300 }, twoA], [{ nA: 12, nB: 12, T: 400 }, hot], [{ nA: 12, nB: 12, T: 300, cat: true }, cat]].forEach(([cfg, m]) => {
    const st = G.simNew(cfg, 1), M = G.simModel(st); ok(Math.abs(M.c / m.c - 1) < 0.15, 'meter model collisions off: ' + JSON.stringify(cfg)); ok(M.x / m.x > 0.7 && M.x / m.x < 1.6, 'meter model rate off: ' + JSON.stringify(cfg) + ' ' + (M.x / m.x).toFixed(2)); });
  /* meter "× vs last setting": run 4 s, change one setting, run 3 s, read the ratio; must land on the right side every time */
  const reads = { A2: [], both2: [], hot: [], halfB: [] }, cases = { A2: [{ nA: 12, nB: 12, T: 300 }, { nA: 24 }], both2: [{ nA: 10, nB: 10, T: 300 }, { nA: 20, nB: 20 }], hot: [{ nA: 12, nB: 12, T: 300 }, { T: 400 }], halfB: [{ nA: 12, nB: 20, T: 300 }, { nB: 10 }] };
  for (let k = 0; k < 300; k++) for (const [n, [c0, c1]] of Object.entries(cases)) { const st = G.simNew(c0, 100 + k); for (let t = 0; t < 4; t += 1 / 60) G.simStep(st, 1 / 60); G.simSet(st, c1); for (let t = 0; t < 3; t += 1 / 60) G.simStep(st, 1 / 60);
    ok(st.prev && st.cur, 'meter: no last setting saved'); if (st.prev) reads[n].push(+(st.cur.x * st.cur.j / (st.prev.x * st.prev.j)).toFixed(1)); }
  const rng = a => '×' + Math.min(...a) + '–×' + Math.max(...a); console.log(`meter reads (300 runs each): [A]×2 ${rng(reads.A2)} · both×2 ${rng(reads.both2)} · 300→400 K ${rng(reads.hot)} · [B]×½ ${rng(reads.halfB)}`);
  ok(reads.A2.every(x => x >= 1.9 && x <= 2.1), 'meter: doubling A should read ×1.9–×2.1'); ok(reads.both2.every(x => x >= 3.8 && x <= 4.2), 'meter: doubling both should read ×3.8–×4.2');
  ok(reads.halfB.every(x => x >= 0.45 && x <= 0.55), 'meter: halving B should read ×0.5'); ok(reads.hot.every(x => x >= 1.8), 'meter: 300 → 400 K should read at least ×1.8');
  ok(Math.abs(base.h - Math.exp(-G.SIM.eps)) < 0.05, 'sim: energetic fraction should match e^(−Ea/kT) (' + base.h.toFixed(3) + ' vs ' + Math.exp(-G.SIM.eps).toFixed(3) + ')');
}

/* ---------- run ---------- */
const per = { track: checkTrack, rates: q => (q.chk.kind === 'units' || q.chk.kind === 'overall') ? checkRatesSimple(q) : ['rel', 'rexpr', 'avg', 'curve', 'compare'].includes(q.chk.kind) ? checkRates12(q) : checkRates(q), plots: checkPlots, arr: q => { checkArr(q); checkArr13(q); }, mech: q => { checkMech(q); checkMech13(q); } };
for (const m of Object.keys(G.GEN)) for (let i = 0; i < N; i++) { let q; try { q = G.GEN[m](); } catch (e) { ok(false, m + ': throws ' + e.stack.split('\n').slice(0, 2).join(' ')); continue; } generic(q, m + '/' + (q.topic || '?')); try { per[m](q); } catch (e) { ok(false, m + ' check throws ' + e.message); } }
simSuite();
console.log(`trailing-zero answers checked: ${ambigN} · 2-sf average-rate answers checked: ${avg2}`);
console.log(`${fails ? '❌' : '✅'} ${checks} checks, ${fails} failed (${N} questions per mode)`);
process.exit(fails ? 1 : 0);
