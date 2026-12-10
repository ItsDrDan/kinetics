#!/usr/bin/env node
/* Rate Race! CHEM 3A view check (v1.7).
   Usage: ~/.local/node/bin/node tools/check-3a.js [questionsPerMode]
   Loads the CORE block of index.html in Node (like tools/check.js) and generates many questions from each 3A mode
   (GEN3A: Collision Track, Rate Factors, Energy Hill). For every question it checks:
     · multiple choice with exactly one right choice: the keyed answer is among the options exactly once, the options are
       all different, every wrong option has its own why-not, and the right one has none; 4 choices each;
     · a prompt, a hint and a why; a known video or textbook section (the 3A links go to the CHEM 3A textbook, not OpenStax);
     · no CHEM 1B math anywhere a 3A student reads it: no rate laws, k, orders, half-lives, Arrhenius or e^(−Ea/RT);
     · the key, re-derived independently from the question's own data:
         energy diagrams: which arrow runs reactants → hilltop (Ea) or reactants → products (ΔH), and that the arrow drawn
         in the SVG really has those end points; exo/endo and "heat as a product/reactant" from products vs reactants;
         the faster of two reactions = the smaller climb (hilltop − reactants); the catalyzed hill is the lower one with
         the same ends;
         sim questions: the direction (faster/slower) from the setting change, confirmed by running the collision
         simulation headless; the "fastest settings" choice confirmed by simulating all four choices.
   Also checks the 3A view's mode list: the 1B math modes (rates, plots, arr, mech) are hidden and the 3A modes shown.
   Exit code 1 on any failure. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const core = html.slice(html.indexOf('/*CORE-START*/'), html.indexOf('/*CORE-END*/'));
const settings = html.slice(html.indexOf('const MODES='), html.indexOf('const REFERENCE='));
const N = +process.argv[2] || 600;

const sandbox = { console, Math, Number, String, Object, Array, Set, Map, JSON, isNaN, window: {} };
const cpPath = path.join(ROOT, '..', 'games', 'brand', 'chemparse.v2.js');
if (!fs.existsSync(cpPath)) { console.error('chemparse.v2.js not found next to this repo (../games/brand)'); process.exit(1); }
vm.runInNewContext(fs.readFileSync(cpPath, 'utf8'), sandbox);
const CP = sandbox.window.ChemParse || sandbox.ChemParse;
sandbox.fmt = (x, s = 3) => CP.fmt(x, s);
vm.runInNewContext(settings + core + '\n;Object.assign(globalThis,{MODES,GEN3A,TRACK3A,FACTORS3A,ENERGY3A,READ,VIDEO_FOR,SIM,simNew,simSet,simStep,ts,tsPlain});', sandbox);
const G = sandbox;

let fails = 0, checks = 0; const seen = new Set(), kinds = {}, topics = new Set();
function ok(cond, msg) { checks++; if (!cond) { fails++; if (!seen.has(msg) && seen.size < 60) { seen.add(msg); console.log('FAIL  ' + msg); } } }
const strip = s => String(s || '').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ');

/* ---------- the 3A mode list ---------- */
const m3 = G.MODES.filter(m => !m.c || m.c === '3A').map(m => m.id), m1 = G.MODES.filter(m => !m.c || m.c === '1B').map(m => m.id);
ok(JSON.stringify(m3) === JSON.stringify(['track', 'factors', 'energy', 'quiz']), '3A modes are ' + m3.join(','));
ok(JSON.stringify(m1) === JSON.stringify(['track', 'rates', 'plots', 'arr', 'mech', 'quiz']), '1B modes changed: ' + m1.join(','));
ok(Object.keys(G.GEN3A).join() === 'track,factors,energy', 'GEN3A modes: ' + Object.keys(G.GEN3A).join());
ok(/state\.course==='3A'\?GEN3A:GEN/.test(html), 'the page does not switch to GEN3A for ?course=3A');
ok(/state\.course==='3A'\?TOUR_STEPS_3A:TOUR_STEPS/.test(html), 'the 3A view does not use its own tour');
ok(/state\.course==='3A'\?REFERENCE_3A:REFERENCE/.test(html), 'the 3A view does not use its own reference cards');
const ref3 = html.slice(html.indexOf('const REFERENCE_3A='), html.indexOf('const TOUR_STEPS_3A='));
const tour3 = html.slice(html.indexOf('const TOUR_STEPS_3A='), html.indexOf('/* ============================ ENGINE'));

/* ---------- no 1B math in what a 3A student reads ---------- */
const MATH = [/rate\s*=\s*k/i, /\bk\[/, /\brate constant\b/i, /\b(zero|first|second|third|overall)[- ]order\b/i, /half-life|t½/i, /Arrhenius/i, /e<sup>/i, /\bln\b/, /\bOpenStax\b/, /√/, /mechanism/i, /intermediate/i];
function noMath(text, tag) { const t = strip(text); MATH.forEach(re => ok(!re.test(t), tag + ': 1B content (' + re + ') in: ' + t.trim().slice(0, 90))); }
noMath(ref3, 'reference card'); noMath(tour3, 'tour');

/* ---------- independent keys ---------- */
const circ = ['①', '②', '③'];
function arrowsInSvg(svg) {   /* the arrows as drawn: label + the two y values of the line, from the SVG itself */
  const out = []; const re = /<line x1="([\d.]+)" x2="[\d.]+" y1="([\d.]+)" y2="([\d.]+)" stroke="(#[0-9a-f]+)" stroke-width="2.6"\/><path[^>]*\/><text[^>]*>([①②③])<\/text>/g; let m;
  while ((m = re.exec(svg))) out.push({ t: m[5], y1: +m[2], y2: +m[3] }); return out;
}
function levelYs(svg) {   /* dashed guide lines: their y values, top to bottom */
  return [...svg.matchAll(/<line x1="44" x2="[\d.]+" y1="([\d.]+)" y2="[\d.]+" stroke="#cfdbe5" stroke-dasharray="3 4"\/>/g)].map(m => +m[1]);
}
function checkKey(q, tag) {
  const c = q.chk || {}; kinds[c.kind] = (kinds[c.kind] || 0) + 1;
  if (c.kind === 'arrow3') {
    const want = c.ask === 'ea' ? [c.R, c.peak] : [c.R, c.P];
    const hit = c.arrows.filter(a => a.a === want[0] && a.b === want[1]); ok(hit.length === 1, tag + ': not exactly one arrow from ' + want.join(' to '));
    if (hit.length === 1) ok(q.answer === 'Arrow ' + hit[0].t, tag + ': keyed ' + q.answer + ', the ' + c.ask + ' arrow is ' + hit[0].t);
    /* the SVG: three arrows; the keyed one starts on the reactants line and ends on the peak/products line */
    const drawn = arrowsInSvg(q.html), ys = levelYs(q.html); ok(drawn.length === 3, tag + ': ' + drawn.length + ' arrows drawn');
    ok(ys.length === 3, tag + ': expected 3 guide lines (reactants, products, peak), found ' + ys.length);
    const yR = q.html.match(/<path d="M56 ([\d.]+) h18/); const key = drawn.find(d => 'Arrow ' + d.t === q.answer);
    if (yR && key) { const yr = +yR[1], yEnd = c.ask === 'ea' ? Math.min(...ys) : ys.find(y => Math.abs(y - yr) > 0.5 && y !== Math.min(...ys));
      ok(Math.abs(key.y1 - yr) < 0.6, tag + ': keyed arrow does not start on the reactants line');
      ok(Math.abs(key.y2 - yEnd) < 8, tag + ': keyed arrow does not end on the ' + (c.ask === 'ea' ? 'hilltop' : 'products') + ' line'); }
  }
  if (c.kind === 'exo3') ok(q.answer.startsWith(c.P < c.R ? 'Exothermic' : 'Endothermic'), tag + ': exo/endo key');
  if (c.kind === 'heat3') ok(q.answer.startsWith(c.P < c.R ? 'On the products side' : 'On the reactants side'), tag + ': heat side key');
  if (c.kind === 'cmp3') { const fast = c.Ea[0] < c.Ea[1] ? 1 : 2; ok(c.Ea[0] !== c.Ea[1], tag + ': equal barriers');
    ok(q.answer.startsWith('Reaction ' + fast + ':'), tag + ': faster reaction key'); ok((q.html.match(/<svg/g) || []).length === 2, tag + ': two diagrams expected');
    /* both drawn on one scale: the same lo/hi means a level maps to the same y in both */
    const pts = q.html.split('<figure').slice(1).flatMap((f, i) => { const ys = levelYs(f).sort((a, b) => a - b), es = [...c.lv[i]].sort((a, b) => b - a); return ys.map((y, k) => [es[k], y]); });
    ok(pts.length === 6, tag + ': expected 3 guide lines in each diagram');
    const [p0, p1] = [pts[0], pts.find(p => p[0] !== pts[0][0])], sl = (p1[1] - p0[1]) / (p1[0] - p0[0]);
    pts.forEach(([e, y]) => ok(Math.abs(p0[1] + sl * (e - p0[0]) - y) < 0.6, tag + ': the two diagrams are not drawn on the same energy scale')); }
  if (c.kind === 'cat3d') ok(c.cat < c.peak && c.cat > Math.max(c.R, c.P), tag + ': catalyzed hilltop not between the ends and the solid hilltop');
  if (c.kind === 'catwhich3') { ok(c.cat < c.peak, tag + ': catalyzed hill not lower'); ok(q.answer.startsWith('The dashed path'), tag + ': key'); ok(!/with catalyst/.test(q.html), tag + ': the label gives the answer away'); }
  if (c.kind === 'conc3' || c.kind === 'temp3') ok(q.answer.startsWith(c.up ? 'Faster' : 'Slower'), tag + ': direction key');
  if (c.kind === 'barrier3') ok(q.answer.startsWith('Reaction ' + c.lo + ':'), tag + ': lower barrier = faster');
  if (c.kind === 'best3') ok(q.answer === c.opts[0][0], tag + ': best settings key');
  if (q.sim) { const s = q.sim; ok(s.nA >= G.SIM.nMin && s.nA <= G.SIM.nMax && s.nB >= G.SIM.nMin && s.nB <= G.SIM.nMax && s.T >= G.SIM.tMin && s.T <= G.SIM.tMax && (s.T - G.SIM.tMin) % 25 === 0, tag + ': start settings off the sliders');
    if (c.kind === 'conc3') ok(c.to >= G.SIM.nMin && c.to <= G.SIM.nMax, tag + ': asks for a slider value it cannot reach');
    if (c.kind === 'temp3') ok(c.T1 >= G.SIM.tMin && c.T1 <= G.SIM.tMax, tag + ': temperature off the slider'); }
}

/* ---------- every question ---------- */
function generic(q, tag) {
  ok(q.type === 'mc', tag + ': not multiple choice');
  ok(q.prompt && q.hint && q.why, tag + ': missing prompt/hint/why');
  ok(G.READ[q.sec] && G.READ[q.sec][2] === 'the CHEM 3A textbook', tag + ': section ' + q.sec + ' is not a CHEM 3A textbook section');
  if (q.video) ok(G.VIDEO_FOR[q.video], tag + ': unknown video ' + q.video);
  ok(Array.isArray(q.options) && q.options.length === 4, tag + ': ' + (q.options || []).length + ' choices, want 4');
  ok(q.options.filter(o => o === q.answer).length === 1, tag + ': the right answer is not among the choices exactly once');
  ok(new Set(q.options).size === q.options.length, tag + ': two choices are the same');
  q.options.forEach(o => { if (o !== q.answer) ok(q.whyNot && typeof q.whyNot[o] === 'string' && q.whyNot[o].length > 15, tag + ': no why-not for "' + o + '"'); });
  ok(!(q.whyNot && q.whyNot[q.answer]), tag + ': the right answer has a why-not');
  ok(Object.keys(q.whyNot || {}).every(k => q.options.includes(k)), tag + ': a why-not for a choice that is not shown');
  /* typesetting may only change how text looks */
  const norm = x => String(x).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/−/g, '-').replace(/[\s()]/g, '');
  [q.prompt, q.hint, q.why, ...q.options, ...Object.values(q.whyNot || {})].forEach(x => ok(norm(G.tsPlain(G.ts(x))) === norm(x), tag + ': typesetting changed: ' + strip(x).slice(0, 60)));
  ok(!/<(div|p|table|ol)\b/.test(q.prompt), tag + ': block element inside the prompt');
  [q.prompt, q.hint, q.why, ...q.options, ...Object.values(q.whyNot || {})].forEach(x => noMath(x, tag));
  topics.add(q.topic);
}
for (const m of Object.keys(G.GEN3A)) for (let i = 0; i < N; i++) {
  let q; try { q = G.GEN3A[m](); } catch (e) { ok(false, m + ': throws ' + e.stack.split('\n').slice(0, 2).join(' ')); continue; }
  const tag = '3A ' + m + '/' + (q.topic || '?'); generic(q, tag); try { checkKey(q, tag); } catch (e) { ok(false, tag + ' key check throws ' + e.message); }
}
/* every item in every bank comes up (the pickers reach them all) */
[['track', G.TRACK3A], ['factors', G.FACTORS3A], ['energy', G.ENERGY3A]].forEach(([m, bank]) => bank.forEach((f, i) => { let q; try { q = f(); } catch (e) { ok(false, m + ' item ' + i + ' throws ' + e.message); return; } generic(q, '3A ' + m + ' item ' + i); checkKey(q, '3A ' + m + ' item ' + i); }));

/* ---------- the sim agrees with the keyed directions ---------- */
function simRate(cfg, sec, seed) { const st = G.simNew(cfg, seed); for (let t = 0; t < sec; t += 1 / 60) G.simStep(st, 1 / 60); return st.m.x / st.m.t; }
const S = 600, base = simRate({ nA: 12, nB: 12, T: 300 }, S, 21);
ok(simRate({ nA: 24, nB: 12, T: 300 }, S, 22) > base * 1.4, 'sim: more A should be faster (conc3 key "Faster")');
ok(simRate({ nA: 12, nB: 12, T: 300 }, S, 23) > simRate({ nA: 20, nB: 12, T: 300 }, S, 24) * 0.5 && simRate({ nA: 10, nB: 12, T: 300 }, S, 25) < simRate({ nA: 20, nB: 12, T: 300 }, S, 26) * 0.75, 'sim: fewer A should be slower (conc3 key "Slower")');
ok(simRate({ nA: 12, nB: 12, T: 400 }, S, 27) > base * 1.4, 'sim: 300 → 400 K should be faster (temp3)');
ok(simRate({ nA: 12, nB: 12, T: 300, cat: true }, S, 28) > base * 1.8, 'sim: catalyst should be faster (cat3)');
{ const q = G.TRACK3A[7](), r = q.chk.opts.map(([o, cfg], i) => [o, simRate(cfg, 300, 40 + i)]); const best = r.reduce((a, b) => b[1] > a[1] ? b : a);
  console.log('fastest-settings sim: ' + r.map(([o, x]) => x.toFixed(2) + '/s').join(' · '));
  ok(best[0] === q.answer, 'sim: the keyed fastest settings are not the fastest in the sim (' + best[0] + ')'); }

console.log(`3A questions by kind: ${Object.entries(kinds).map(([k, n]) => k + ' ' + n).join(' · ')}`);
console.log(`3A topics (${topics.size}): ${[...topics].join(' · ')}`);
console.log(`3A items: Collision Track ${G.TRACK3A.length}, Rate Factors ${G.FACTORS3A.length}, Energy Hill ${G.ENERGY3A.length} = ${G.TRACK3A.length + G.FACTORS3A.length + G.ENERGY3A.length}`);
console.log(`${fails ? '❌' : '✅'} ${checks} checks, ${fails} failed (${N} questions per 3A mode)`);
process.exit(fails ? 1 : 0);
