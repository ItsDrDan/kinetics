# Rate Race! (CHEM 1B Chapter 12: Chemical Kinetics)

Study game for CHEM 1B, matched to OpenStax *Chemistry 2e* Chapter 12 (12.1–12.7: rates, factors, rate laws, integrated rate laws, collision theory, mechanisms, catalysis). Live at https://itsdrdan.github.io/kinetics/ (after it is published).

Current version: 1.0

- `index.html`: the whole game (standalone). Built from `Study Games/game-template.html` with Crystal Field Day!'s engine; loads the shared `chemparse.v2.js`, `tour.v2.js`, `games/track.js`, `present.js`, `icons.js`, `embed.js` (Canvas height + `ddView`) and `party.v1.js`.
- Modes:
  - 🏁 Collision Track: a live simulation of A + B → AB (rate = k[A][B]). Sliders for [A], [B] and temperature, plus a 🧪 catalyst switch. Particles have thermal speeds and bounce elastically; an A–B collision reacts only with energy ≥ Ea **and** a hit on A's dark (reactive) side. The meter shows 💥 A–B collisions per second, ⚡ the % with enough energy, ✅ reactions per second, and "× vs last setting". Questions are predictions the student can test: concentration ×2/×3/×½, both ×2, heating vs cooling, what a catalyst does, orientation, what changes k, surface area, which factor does not set the rate.
  - 📊 Initial Rates: tables of real reactions with their experimental orders (NO + O₂, NO + Cl₂, NO + H₂, NO₂ + CO, SN1 and SN2 with OH⁻, NO + O₃, persulfate + iodide, HgCl₂ + oxalate): order in each reactant, rate law (wrong choices include the "coefficients" mistake), k with units, predicted rate, units of k, overall order.
  - 📈 Straight-Line Plots: data plotted as [A], ln[A] and 1/[A] vs t; pick the straight one, k from the slope, half-life, [A] after time t, time to reach a %, half-life ideas (zero, first, second order). Includes ethanol cleared by the liver (zero order).
  - 🔥 Arrhenius Hill: energy diagrams (Ea, ΔH with sign, reverse Ea, catalyzed Ea, exo/endo), Ea from two temperatures (°C or K), k at a new temperature, Ea from the slope of ln k vs 1/T, temperature ideas.
  - 🧩 Mechanism Builder: 10 mechanisms (NO₂ + CO, Cl and NO destroying ozone, I⁻ + H₂O₂, NO₂Cl, SN1, H₂ + ICl, NO₂ + F₂, and two fast-equilibrium ones used only for non-rate-law questions): overall equation, tap the intermediates, find the catalyst, rate law from the slow step, molecularity, slow step and intermediates from a multi-step energy diagram.
  - 🎯 Skill Check: 10 questions (2 from each mode) and a study plan linking back to the mode for each missed topic.
- Typed answers: 3 sig figs where measured; energy-diagram answers are whole numbers. Targeted feedback for °C instead of K, J vs kJ, the wrong sign, s vs min, and reverse vs forward Ea.
- 🧭 First-time tour (shared `tour.v2.js`), never over a `?mode=` deep link. Deep links: `?mode=track|rates|plots|arr|mech|quiz`; `?course=3A` only labels the stats (for a CHEM 3A Ch 13.1 link to `?mode=track`).
- 📺 Present to class: `?present` or Shift+P sends multiple-choice questions (not Collision Track, which needs the live sim) to the Final Boss Class Game.
- Tests: `node tools/check.js [n]` loads the CORE block of `index.html` and re-derives every keyed answer with independent code: orders and k read off the displayed table, least-squares fits of the three plots, its own Arrhenius and energy-diagram arithmetic, a formula parser that balances every mechanism step and adds the steps, and the literature orders of every reaction. It also runs the collision simulation headless and checks it agrees with theory (×2 [A] → ×2 rate, ×2 both → ×4, hotter and catalyst faster, collisions rise only a little with T, energetic fraction ≈ e^(−Ea/kT)). ≈ 30,000 checks at n = 600.

Game design and chemistry by ItsDrDan. Code written with AI assistance (Claude) and checked by the author. © ItsDrDan, all rights reserved; free to play, reuse by permission only (see LICENSE).
