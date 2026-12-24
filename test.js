// ═══════════════════════════════════════════════════════════════
//  SNA Combat Manager — Test Harness
//  Run: node test.js
//  Zero dependencies. Deterministic dice via _setDice().
// ═══════════════════════════════════════════════════════════════

// ── Minimal DOM stubs ──
globalThis.__TEST__ = true;
const _el = () => ({ value: '', classList: { toggle(){}, add(){}, remove(){}, contains(){ return false; } },
  textContent: '', innerHTML: '', style: {}, addEventListener(){}, setAttribute(){}, getAttribute(){ return null; },
  appendChild(){}, removeChild(){}, parentNode: null, children: [], querySelectorAll(){ return []; } });
globalThis.document = { getElementById: _el, querySelectorAll(){ return []; }, querySelector(){ return null; },
  addEventListener(){}, createElement: _el, body: { classList: { add(){}, remove(){} } } };
globalThis.localStorage = { getItem(){ return null; }, setItem(){}, removeItem(){}, clear(){} };
globalThis.window = { innerWidth: 1024 };
globalThis.alert = () => {};
globalThis.confirm = () => false;
globalThis.location = { reload(){} };

// ── Load bestiary globals ──
const fs = require('fs');
const fn = new Function(fs.readFileSync(__dirname + '/bestiary.js', 'utf8') + '; return { BESTIARY_DATA, RATINGS_DATA };');
const { BESTIARY_DATA, RATINGS_DATA } = fn();
globalThis.BESTIARY_DATA = BESTIARY_DATA;
globalThis.RATINGS_DATA = RATINGS_DATA;

// ── Load app ──
const app = require('./app.js');
app.loadBestiary();

// ── Assertion helpers ──
let pass = 0, fail = 0, currentSuite = '';
function suite(name) { currentSuite = name; }
function assert(cond, msg) {
  if (cond) { pass++; }
  else { fail++; console.error(`  FAIL [${currentSuite}]: ${msg}`); }
}
function eq(a, b, msg) { assert(a === b, `${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function approx(a, b, msg) { assert(Math.abs(a - b) < 0.001, `${msg}: expected ~${b}, got ${a}`); }
function ok(v, msg) { assert(!!v, `${msg}: expected truthy, got ${JSON.stringify(v)}`); }
function notOk(v, msg) { assert(!v, `${msg}: expected falsy, got ${JSON.stringify(v)}`); }

// ── Deterministic dice ──
let diceSeq = [], diceIdx = 0;
function setDice(seq) { diceSeq = seq; diceIdx = 0; app._setDice(s => ((diceSeq[diceIdx++ % diceSeq.length] - 1) % s) + 1); }
function resetDice() { diceIdx = 0; }

// ═══════════════════════════════════════════════════════════════
//  TESTS
// ═══════════════════════════════════════════════════════════════

// ── parseMelee ──
suite('parseMelee');
{
  const r = app.parseMelee('bite +5 (1d6+3)');
  eq(r.length, 1, 'single attack count');
  eq(r[0].name, 'bite', 'attack name');
  eq(r[0].bonus, 5, 'attack bonus');
  eq(r[0].dmg, '1d6+3', 'damage dice');
}
{
  const r = app.parseMelee('2 claws +7 (1d4+3 plus grab), bite +7 (1d6+3)');
  eq(r.length, 3, 'multi attack count (2 claws + bite)');
  ok(r[0].sp.includes('grab'), 'claw 1 has grab');
  ok(r[1].sp.includes('grab'), 'claw 2 has grab');
  assert(!r[2].sp.includes('grab'), 'bite has no grab');
  eq(r[2].name, 'bite', 'bite name');
}
{
  const r = app.parseMelee('bite +2 (1d6 plus poison)');
  eq(r.length, 1, 'poison attack count');
  ok(r[0].sp.includes('poison'), 'has poison special');
}
{
  const r = app.parseMelee('');
  eq(r.length, 0, 'empty string → no attacks');
}

// ── rdice ──
suite('rdice');
{
  setDice([3, 4]);
  const r = app.rdice('2d6+3');
  eq(r.r[0], 3, 'first roll');
  eq(r.r[1], 4, 'second roll');
  eq(r.m, 3, 'modifier');
  eq(r.t, 10, 'total: 3+4+3=10');
}
{
  setDice([1]);
  const r = app.rdice('1d4-1');
  eq(r.t, 1, 'min floor: 1d4-1 with roll 1 → max(1, 1-1) = 1');
}
{
  const r = app.rdice('invalid');
  eq(r.t, 0, 'invalid dice string → 0');
}

// ── bTotal ──
suite('bTotal');
{
  // Set up buffs: two morale (highest wins), one sacred, one untyped
  const origBuffs = { ...app.S.buffs };
  app.S.buffs = {};
  app.BD.testMorale1 = { a: 1, d: 1, s: 0, ty: 'morale', name: 'M1' };
  app.BD.testMorale2 = { a: 2, d: 2, s: 0, ty: 'morale', name: 'M2' };
  app.BD.testSacred = { a: 1, d: 1, s: 1, ty: 'sacred', name: 'Sac' };
  app.BD.testUntyped = { a: 1, d: 1, s: 0, ty: 'u', name: 'Unt' };
  app.S.buffs = { testMorale1: true, testMorale2: true, testSacred: true, testUntyped: true };
  const b = app.bTotal();
  eq(b.a, 4, 'attack: morale 2 + sacred 1 + untyped 1 = 4');
  eq(b.d, 4, 'damage: morale 2 + sacred 1 + untyped 1 = 4');
  eq(b.s, 1, 'saves: sacred 1');
  // Cleanup
  delete app.BD.testMorale1; delete app.BD.testMorale2; delete app.BD.testSacred; delete app.BD.testUntyped;
  app.S.buffs = origBuffs;
}

// ── parseAbilityDmg ──
suite('parseAbilityDmg');
{
  eq(app.parseAbilityDmg('constrict (1d6+3)', 'constrict'), '1d6+3', 'direct: constrict (dice)');
  eq(app.parseAbilityDmg('rend (2 claws, 1d4+6)', 'rend'), '1d4+6', 'comma: rend (stuff, dice)');
  eq(app.parseAbilityDmg('death roll (1d8+6 plus trip)', 'death roll'), '1d8+6', 'plus-text: death roll');
  eq(app.parseAbilityDmg('powerful charge (gore, 4d6+12)', 'powerful charge'), '4d6+12', 'comma: powerful charge');
  eq(app.parseAbilityDmg('earth mastery', 'constrict'), '', 'no match → empty string');
  eq(app.parseAbilityDmg('', 'gnaw', { dataField: '1d8+6 plus trip' }), '1d8+6', 'dataField fallback extracts dice');
  eq(app.parseAbilityDmg('', 'gnaw', {
    abilities: [{ name: 'Gnaw (Ex)', desc: 'inflicts automatic bite damage (1d8+3).' }]
  }), '1d8+3', 'special_abilities fallback');
  eq(app.parseAbilityDmg('', 'whirlwind', {
    melee: 'slam +10 (2d8+5)', atkName: 'slam'
  }), '2d8+5', 'melee attack fallback');
}

// ── mkCreature — ability flags ──
suite('mkCreature flags');
{
  const c = app.mkCreature(app.B['giant spider'], false);
  ok(c.hasWeb, 'Giant Spider has web');
  eq(c.webAtk.bonus, 5, 'web bonus +5');
  eq(c.webAtk.dc, 12, 'web DC 12');
  eq(c.webAtk.hp, 2, 'web HP 2');
}
{
  const c = app.mkCreature(app.B['giant spider'], true);
  eq(c.webAtk.dc, 14, 'augmented web DC 14 (+2 Con)');
  eq(c.webAtk.bonus, 5, 'augmented web bonus unchanged (Dex-based)');
}
{
  const c = app.mkCreature(app.B['constrictor snake'], false);
  ok(c.constrictDmg, 'Constrictor Snake has constrict damage');
}
{
  const c = app.mkCreature(app.B['lion'], false);
  ok(c.hasPounce, 'Lion has pounce');
  ok(c.hasRake, 'Lion has rake');
  ok(c.rakeAtks.length > 0, 'Lion has rake attacks');
}
{
  const e = app.B['dire ape'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasRend, 'Dire Ape has rend');
    ok(c.rendDmg, 'Dire Ape has rend damage');
  }
}
{
  const e = app.B['crocodile'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasDeathRoll, 'Crocodile has death roll');
    ok(c.deathRollDmg, 'Crocodile has death roll damage');
  }
}
{
  const e = app.B['giant moray eel'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasGnaw, 'Giant Moray Eel has gnaw');
    ok(c.gnawDmg, 'Giant Moray Eel has gnaw damage');
  }
}
{
  const e = app.B['triceratops'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasPowerfulCharge, 'Triceratops has powerful charge');
    ok(c.powerfulChargeDmg, 'Triceratops has powerful charge damage');
    ok(c.hasTrample, 'Triceratops has trample');
    ok(c.trampleDmg, 'Triceratops has trample damage');
    ok(c.trampleDC > 0, 'Triceratops has trample DC');
  }
}
{
  const e = app.B['elder earth elemental'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasEarthMastery, 'Elder Earth Elemental has earth mastery');
  }
}
{
  const e = app.B['hill giant'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasRockThrowing, 'Hill Giant has rock throwing');
    ok(c.rockAtk, 'Hill Giant has rock attack data');
    ok(c.rockAtk.dmg, 'Hill Giant rock has damage string');
  }
}
{
  const e = app.B['huge air elemental'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasWhirlwind, 'Huge Air Elemental has whirlwind');
    ok(c.whirlwindDC > 0, 'Huge Air Elemental has whirlwind DC');
  }
}

// ── preRoll + computeRoll pipeline ──
suite('pipeline: Giant Spider');
{
  setDice([10, 5, 3, 4, 8, 12]); // bite d20=10, bite dmg rolls, web d20=8
  const c = app.mkCreature(app.B['giant spider'], false);
  app.preRoll(c);
  const pr = app.computeRoll(c);
  ok(pr, 'computeRoll returns result');
  eq(pr.rows.length, 2, '2 rows: bite + web');
  const webRow = pr.rows.find(r => r.isWeb);
  ok(webRow, 'web row exists');
  eq(webRow.dmg, 0, 'web row has no damage');
  eq(webRow.name, 'web (touch)', 'web row name');
  const biteRow = pr.rows.find(r => !r.isWeb);
  ok(biteRow, 'bite row exists');
  ok(biteRow.dmg > 0, 'bite has damage');
}

suite('pipeline: Constrictor Snake');
{
  setDice([15, 3, 4, 2, 6]);
  const e = app.B['constrictor snake'];
  if (e) {
    const c = app.mkCreature(e, false);
    app.preRoll(c);
    const pr = app.computeRoll(c);
    const constrictRow = pr.autoRows.find(r => r.isConstrict);
    ok(constrictRow, 'constrict auto-row exists');
    ok(constrictRow.dmg > 0, 'constrict has damage');
  }
}

suite('pipeline: Lion pounce');
{
  setDice([15, 4, 3, 12, 5, 2, 18, 6, 3, 10, 4, 2, 8, 3, 2, 14, 5, 3, 16, 4, 2]);
  const e = app.B['lion'];
  if (e) {
    const c = app.mkCreature(e, false);
    c.pouncing = true; // activate pounce
    app.preRoll(c);
    const pr = app.computeRoll(c);
    const rakeRows = pr.rows.filter(r => r.isRake);
    ok(rakeRows.length > 0, 'pouncing lion has rake rows');
  }
}

suite('pipeline: Hill Giant rock');
{
  setDice([15, 4, 3, 5, 6, 12, 3, 4, 5, 6, 10, 4, 5]);
  const e = app.B['hill giant'];
  if (e) {
    const c = app.mkCreature(e, false);
    app.preRoll(c);
    const pr = app.computeRoll(c);
    const rockRow = pr.rows.find(r => r.isRanged);
    ok(rockRow, 'rock throwing ranged row exists');
    ok(rockRow.dmg > 0, 'rock has damage');
  }
}

// ── Tier 2b/2c ability flags ──
suite('mkCreature Tier 2b/2c');
{
  const e = app.B['manticore'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasSpikes, 'Manticore has spikes');
    ok(c.spikesAtk, 'Manticore has spikes attack data');
    eq(c.spikesAtk.count, 4, 'Manticore has 4 spikes');
    ok(c.spikesAtk.dmg, 'spikes have damage string');
  }
}
{
  const e = app.B['giant skunk'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasMusk, 'Giant Skunk has musk');
    ok(c.muskAtk, 'Giant Skunk has musk attack data');
    eq(c.muskAtk.dc, 17, 'musk DC 17');
    eq(c.muskAtk.bonus, 5, 'musk ranged touch +5 (BAB 3 + Dex 3 - Large 1)');
    eq(c.muskAtk.range, '30 ft.', 'musk range 30 ft.');
  }
}
{
  const e = app.B['giant skunk'];
  if (e) {
    const c = app.mkCreature(e, true);
    eq(c.muskAtk.dc, 19, 'augmented musk DC 19 (+2 Con)');
    eq(c.muskAtk.bonus, 5, 'augmented musk bonus unchanged (Dex-based)');
  }
}
{
  const e = app.B['electric eel'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasElectricity, 'Electric Eel has electricity');
    eq(c.electricityDC, 15, 'electricity DC 15');
  }
}
{
  const e = app.B['electric eel'];
  if (e) {
    const c = app.mkCreature(e, true);
    eq(c.electricityDC, 17, 'augmented electricity DC 17 (+2 Con)');
  }
}
{
  const e = app.B['giant porcupine'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasQuills, 'Giant Porcupine has quills');
    ok(c.quillsDmg, 'Giant Porcupine has quills damage');
  }
}
{
  const e = app.B['huge water elemental'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasDrench, 'Huge Water Elemental has drench');
  }
}
{
  const e = app.B['giant frog'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasPull, 'Giant Frog has pull');
    ok(c.pullDist, 'Giant Frog has pull distance');
  }
}
{
  const e = app.B['fire giant'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasHeatedRock, 'Fire Giant has heated rock');
    ok(c.heatedRockDmg, 'Fire Giant has heated rock damage');
    ok(c.hasRockThrowing, 'Fire Giant has rock throwing');
  }
}
{
  const e = app.B['aurochs'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasStampede, 'Aurochs has stampede');
    ok(c.hasTrample, 'Aurochs has trample');
  }
}
{
  const e = app.B['stirge'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasAttach, 'Stirge has attach');
    ok(c.hasBloodDrain, 'Stirge has blood drain');
  }
}
{
  const e = app.B['mephit'];
  if (e) {
    const c = app.mkCreature(e, false);
    ok(c.hasBreathWeapon, 'Mephit has breath weapon');
    ok(c.breathDC > 0, 'Mephit has breath DC');
    ok(c.breathShape, 'Mephit has breath shape');
  }
}

suite('pipeline: Manticore spikes');
{
  setDice([15, 4, 3, 12, 5, 2, 18, 6, 3, 10, 4, 2, 8, 3, 14, 5, 16, 4, 11, 3, 2, 17, 5, 3, 9, 2, 1]);
  const e = app.B['manticore'];
  if (e) {
    const c = app.mkCreature(e, false);
    app.preRoll(c);
    const pr = app.computeRoll(c);
    const spikeRows = pr.rows.filter(r => r.name.includes('spike'));
    eq(spikeRows.length, 4, 'Manticore has 4 spike rows');
    ok(spikeRows[0].isRanged, 'spike rows are ranged');
    ok(spikeRows[0].dmg > 0, 'spike has damage');
  }
}

suite('pipeline: Fire Giant heated rock');
{
  setDice([15, 4, 3, 5, 6, 12, 3, 4, 5, 6, 10, 4, 5, 8, 3, 2, 14, 6, 4]);
  const e = app.B['fire giant'];
  if (e) {
    const c = app.mkCreature(e, false);
    app.preRoll(c);
    const pr = app.computeRoll(c);
    const rockRow = pr.rows.find(r => r.name.includes('rock'));
    ok(rockRow, 'Fire Giant has rock row');
    ok(rockRow.name.includes('+fire'), 'rock row includes +fire label');
    ok(rockRow.heatedRockDmg, 'rock row has heated rock damage');
  }
}

suite('pipeline: Giant Skunk musk');
{
  setDice([10, 3, 4, 5, 6, 14]);
  const e = app.B['giant skunk'];
  if (e) {
    const c = app.mkCreature(e, false);
    app.preRoll(c);
    const pr = app.computeRoll(c);
    const muskRow = pr.rows.find(r => r.isMusk);
    ok(muskRow, 'musk row exists');
    eq(muskRow.dmg, 0, 'musk row has no damage');
    ok(muskRow.isRanged, 'musk row is ranged');
    ok(muskRow.name.includes('musk'), 'musk row name');
  }
}

suite('pipeline: Electric Eel electricity');
{
  setDice([10, 3, 15, 4]);
  const e = app.B['electric eel'];
  if (e) {
    const c = app.mkCreature(e, false);
    app.preRoll(c);
    const pr = app.computeRoll(c);
    // Eel has bite + tail — both melee, no separate electricity row
    ok(pr.rows.length >= 2, 'Electric Eel has 2+ attack rows');
    const tailRow = pr.rows.find(r => r.name.includes('tail'));
    ok(tailRow, 'tail row exists');
  }
}

// ── Buff toggle invariant: no reroll ──
suite('buff toggle invariant');
{
  setDice([10, 3, 4, 8]);
  const c = app.mkCreature(app.B['giant spider'], false);
  app.preRoll(c);
  const rawBefore = JSON.stringify(c.rawRoll);
  // Compute with no buffs
  const pr1 = app.computeRoll(c);
  const bite1 = pr1.rows.find(r => !r.isWeb);
  // Simulate enabling a buff — compute again
  const origBuffs = { ...app.S.buffs };
  app.BD._testBuff = { a: 2, d: 2, s: 0, ty: 'u', name: 'Test' };
  app.S.buffs = { _testBuff: true };
  const pr2 = app.computeRoll(c);
  const bite2 = pr2.rows.find(r => !r.isWeb);
  // rawRoll must be identical
  eq(JSON.stringify(c.rawRoll), rawBefore, 'rawRoll unchanged after buff toggle');
  // bonus should differ by buff amount
  eq(bite2.bonus - bite1.bonus, 2, 'attack bonus increased by buff');
  // Cleanup
  delete app.BD._testBuff;
  app.S.buffs = origBuffs;
}

// ── Animal companions ──
suite('companions');
{
  const bE = app.B['zerda'];
  ok(bE, 'Zerda registered in B');
  eq(bE.sna_level, 0, 'Zerda sna_level 0 (out of summon dropdown)');
  const c = app.mkCreature(bE, false);
  eq(c.name, 'Zerda', 'name');
  eq(c.maxHp, 90, 'HP 90');
  eq(c.ac, 24, 'AC 24 (bracers of armor +1)');
  eq(c.cmb, 6, 'CMB +6');
  eq(c.cmd, 21, 'CMD 21');
  eq(c.fort, 8, 'Fort +8');
  eq(c.attacks.length, 2, 'two bite attacks (+11/+6)');
  eq(c.attacks[0].bonus, 11, 'first bite +11 (Weapon Finesse)');
  eq(c.attacks[1].bonus, 6, 'second bite +6');
  eq(c.attacks[0].dmg, '1d4+1', 'bite 1d4+1');
  eq(c.str, 12, 'Str 12 (no augment — addCompanion always passes aug=false)');
  // Matches vault Current Build.md (Zerda, ML10 / HD9)
  eq(app.hdCount(c.hd), 9, 'HD 9');
  const fs = bE.data.full_statblock, cc = bE.data.combat_card;
  ok(!/improved steal/i.test(fs.Feats), 'no Improved Steal (ruled illegal)');
  ok(/weapon finesse/i.test(fs.Feats) && /combat reflexes/i.test(fs.Feats), 'Weapon Finesse + Combat Reflexes');
  ok(!/scent/i.test(cc.Special_Qualities), 'no scent (fennec, not dog)');
  ok(/blindsense 10/i.test(cc.Special_Qualities), 'blindsense 10 ft.');
  ok(/touch 16, flat-footed 19/.test(cc.AC_breakdown), 'touch 16, flat-footed 19 (bracers are an armor bonus)');
  eq(app.aooCount(c), 5, 'Combat Reflexes: 1 + Dex bonus 4 = 5 AoOs');
  eq(app.aooCount({ dex: 9 }), 1, 'Combat Reflexes never drops below the normal 1 AoO');
}

// ── Greater Magic Fang ──
suite('Greater Magic Fang');
{
  const origBuffs = { ...app.S.buffs };
  // Pin caster level to 10 so gmfBonus() = floor(10/4) = +2 (stub elements default to value '').
  const origGetById = globalThis.document.getElementById;
  globalThis.document.getElementById = (id) => id === 'inp-cl' ? { value: '10' } : origGetById(id);

  // gmfAll (all natural weapons, flat +1) is a uniform enhancement — stays in bTotal.
  app.S.buffs = { gmfAll: true };
  let t = app.bTotal({});
  eq(t.a, 1, 'GMF-all flat +1 attack (uniform)');
  eq(t.d, 1, 'GMF-all flat +1 damage (uniform)');
  // gmf (one weapon) is pulled OUT of the uniform total — applied per-weapon in computeRoll.
  app.S.buffs = { gmf: true };
  eq(app.bTotal({}).a, 0, 'GMF primary mode is not in the uniform bTotal (handled per-weapon)');

  const claws = pr => pr.rows.filter(r => /claw/i.test(r.name));
  const bite = pr => pr.rows.find(r => /^bite/i.test(r.name));

  // Zerda: one natural weapon (bite) → BOTH bites get +2 and are flagged gmfHit.
  setDice([10]);
  const z = app.mkCreature(app.B['zerda'], false);
  app.preRoll(z);
  app.S.buffs = {};
  const zBase = app.computeRoll(z).rows.filter(r => /bite/i.test(r.name)).sort((a, b) => b.baseBonus - a.baseBonus);
  app.S.buffs = { gmf: true };
  const zBuff = app.computeRoll(z).rows.filter(r => /bite/i.test(r.name)).sort((a, b) => b.baseBonus - a.baseBonus);
  eq(zBuff.length, 2, 'Zerda two bite rows under GMF');
  for (let i = 0; i < 2; i++) {
    eq(zBuff[i].bonus - zBase[i].bonus, 2, `Zerda bite ${i + 1} attack +2`);
    ok(zBuff[i].gmfHit, `Zerda bite ${i + 1} flagged gmfHit`);
  }

  // Lion: bite + 2 claws. Each claw is a SEPARATE natural weapon, so GMF enhances exactly ONE
  // attack — the single best (bite: same +7 bonus, bigger die). Neither claw gets it.
  setDice([10]);
  const lion = app.mkCreature(app.B['lion'], false);
  app.preRoll(lion);
  app.S.buffs = {};
  const lBase = app.computeRoll(lion);
  app.S.buffs = { gmf: true };
  const lBuff = app.computeRoll(lion);
  const c0 = claws(lBase), c1 = claws(lBuff);
  eq(c1.length, 2, 'lion two claw rows');
  for (let i = 0; i < 2; i++) {
    eq(c1[i].bonus - c0[i].bonus, 0, `lion claw ${i + 1} NOT buffed (separate appendage)`);
    notOk(c1[i].gmfHit, `lion claw ${i + 1} not flagged gmfHit`);
  }
  eq(bite(lBuff).bonus - bite(lBase).bonus, 2, 'lion bite +2 from GMF (best single weapon)');
  ok(bite(lBuff).gmfHit, 'lion bite flagged gmfHit');
  eq(lBuff.rows.filter(r => r.gmfHit).length, 1, 'exactly ONE appendage benefits');

  // Enhancement non-stack: gmf + gmfAll → bite max(2,1)=+2, claws get the uniform +1.
  app.S.buffs = { gmf: true, gmfAll: true };
  const lBoth = app.computeRoll(lion);
  eq(bite(lBoth).bonus - bite(lBase).bonus, 2, 'bite +2 (max of gmf +2 / all +1, no stack)');
  eq(claws(lBoth)[0].bonus - c0[0].bonus, 1, 'claws +1 from gmfAll only');

  // Cross-type stack: gmf (enhancement) + prayer (luck) → bite +3, claws +1.
  app.S.buffs = { gmf: true, prayer: true };
  const lPray = app.computeRoll(lion);
  eq(bite(lPray).bonus - bite(lBase).bonus, 3, 'bite +3 (enh +2 + luck +1)');
  eq(claws(lPray)[0].bonus - c0[0].bonus, 1, 'claws +1 (luck only, no GMF)');

  // gmfBestWeapon picks: one weapon name. Lion → bite; two-claw creature → ONE claw; Zerda → bite.
  eq(app.gmfBestWeapon(lion), 'bite', 'best weapon for lion is the bite');
  eq(app.gmfBestWeapon(z), 'bite', 'best weapon for Zerda is the bite (both attacks, one weapon)');
  const twoClaws = { attacks: [ {name:'claw 1',bonus:9,dmg:'1d6+5'}, {name:'claw 2',bonus:9,dmg:'1d6+5'} ] };
  eq(app.gmfBestWeapon(twoClaws), 'claw 1', 'claws-only creature → exactly one claw');

  app.S.buffs = origBuffs;
  globalThis.document.getElementById = origGetById;
}

// ── Buff stacking by bonus type ──
// PF1e: same-typed bonuses (morale, sacred, luck, enhancement) DON'T stack — take highest.
// Different types stack additively. Untyped (rage) and haste stack with everything.
suite('buff stacking types');
{
  const orig = { ...app.S.buffs };
  const A = buffs => { app.S.buffs = buffs; return app.bTotal({}); };

  // Single buffs — correct values & stats.
  let t = A({ prayer: true });   eq(t.a, 1, 'prayer +1 atk'); eq(t.d, 1, 'prayer +1 dmg'); eq(t.s, 1, 'prayer +1 save');
  t = A({ heroism: true });      eq(t.a, 2, 'heroism +2 atk'); eq(t.d, 0, 'heroism no dmg'); eq(t.s, 2, 'heroism +2 save');
  t = A({ bless: true });        eq(t.a, 1, 'bless +1 atk'); eq(t.d, 0, 'bless no dmg');

  // Prayer is LUCK, Heroism is MORALE → they STACK (the bug this guards against).
  t = A({ prayer: true, heroism: true });
  eq(t.a, 3, 'prayer(luck)+heroism(morale) atk = 3'); eq(t.s, 3, 'luck+morale saves = 3'); eq(t.d, 1, 'only prayer adds dmg');

  // Bless + Heroism are BOTH morale → highest wins, no stack.
  t = A({ bless: true, heroism: true });
  eq(t.a, 2, 'bless+heroism both morale → max(1,2)=2');

  // Prayer (luck) + Bless (morale) → stack.
  t = A({ prayer: true, bless: true });
  eq(t.a, 2, 'prayer(luck)+bless(morale) atk = 2');

  // Justice + Destruction are both sacred but hit different stats → both apply.
  t = A({ justice: true, destruction: true });
  eq(t.a, 3, 'justice +3 sacred atk'); eq(t.d, 4, 'destruction +4 sacred dmg');

  // Sacred + morale stack.
  t = A({ justice: true, heroism: true });
  eq(t.a, 5, 'justice(sacred 3)+heroism(morale 2) atk = 5');

  // Untyped (rage) and haste stack with morale and add their extra effects.
  t = A({ rage: true, heroism: true });
  eq(t.a, 3, 'rage(u 1)+heroism(morale 2) atk = 3'); eq(t.d, 1, 'rage +1 dmg'); eq(t.ac, -2, 'rage -2 AC');
  t = A({ haste: true, heroism: true });
  eq(t.a, 3, 'haste(1)+heroism(2) atk = 3'); eq(t.extra, 1, 'haste grants extra attack');

  // Kitchen sink: luck + sacred + morale + untyped + haste all stack.
  t = A({ prayer: true, justice: true, heroism: true, rage: true, haste: true });
  eq(t.a, 8, 'luck1+sacred3+morale2+rage1+haste1 = 8 atk');
  eq(t.d, 2, 'prayer(luck)1 + rage(u)1 = 2 dmg');
  eq(t.s, 3, 'prayer(luck)1 + heroism(morale)2 = 3 save');
  eq(t.extra, 1, 'haste extra attack present');

  app.S.buffs = orig;
}

// ── Power Attack damage multiplies on a crit ──
suite('Power Attack crit');
{
  const origBuffs = { ...app.S.buffs };
  app.S.buffs = {};
  // Find a Power Attack creature with at least one melee attack.
  let key = null;
  for (const k of Object.keys(app.B)) {
    const cc = app.mkCreature(app.B[k], false);
    if (cc.hasPowerAttack && cc.attacks.length >= 1) { key = k; break; }
  }
  ok(key, 'found a Power Attack creature: ' + key);
  // Force the first attack to threaten (d20 = 20) so the crit path runs.
  setDice([20]);
  const c = app.mkCreature(app.B[key], false);
  app.preRoll(c);
  // Same pre-rolled dice for both — only the PA toggle differs.
  c.powerAttacking = false;
  const off = app.computeRoll(c).rows.find(r => r.threat && !r.isRake && !r.isHaste);
  ok(off, 'a threatening melee row exists');
  c.powerAttacking = true;
  const on = app.computeRoll(c).rows.find(r => r.name === off.name && r.threat);
  ok(on.paDmg > 0, 'Power Attack adds damage when toggled on');
  // On a crit, the PA bonus must scale by the crit multiplier (×2 etc.), not stay flat.
  eq(on.dmg - off.dmg, on.paDmg * on.cm, `PA damage ×${on.cm} on crit (whole bonus multiplies)`);
  app.S.buffs = origBuffs;
}

// ── Animal Growth ──
suite('Animal Growth: dice/label helpers');
{
  eq(app.growDice('1d6'), '1d8', '1d6 → 1d8');
  eq(app.growDice('1d4+3'), '1d6+3', '1d4+3 → 1d6+3 (flat mod preserved)');
  eq(app.growDice('1d8+7'), '2d6+7', '1d8+7 → 2d6+7');
  eq(app.growDice('2d6'), '3d6', '2d6 → 3d6');
  eq(app.growDice('1d10'), '2d8', '1d10 → 2d8');
  eq(app.growDice(''), '', 'empty passes through');
  eq(app.growDice('5'), '5', 'non-dice passes through');
  eq(app.growSizeLabel('Large'), 'Huge', 'Large → Huge');
  eq(app.growSizeLabel('Medium'), 'Large', 'Medium → Large');
  eq(app.growSizeLabel('Colossal'), 'Colossal', 'Colossal is capped');
  eq(app.growFeet('5 ft.', 5), '10 ft.', 'reach 5 → 10 ft.');
  eq(app.hdCount('10d10+30'), 10, 'HD count from "10d10+30"');
  eq(app.hdCount('7'), 7, 'HD count from bare number');
}

suite('Animal Growth: pipeline (+3 atk net, dice step-up)');
{
  setDice([12, 5, 3, 4, 8, 6, 2, 7, 3, 5, 9, 4]);
  const c = app.mkCreature(app.B['constrictor snake'], false);
  app.preRoll(c);
  const base = app.computeRoll(c);
  const baseRow = base.rows.find(r => !r.isWeb && !r.isRanged);
  ok(baseRow, 'baseline melee row exists');
  // Same raw rolls — do NOT re-preRoll; growth only changes the render-time compute.
  c.growth = true;
  const grown = app.computeRoll(c);
  const grownRow = grown.rows.find(r => r.name === baseRow.name);
  ok(grownRow, 'grown melee row exists');
  eq(grownRow.total, baseRow.total + 3, 'attack roll +3 net (+4 Str, -1 size)');
  eq(grownRow.dmgDice, app.growDice(baseRow.dmgDice), 'damage dice stepped up one size');
  ok(grownRow.dmg > baseRow.dmg, 'grown damage exceeds base (bigger dice + Str)');
  // Grown constrict auto-row also steps up its dice.
  const baseCon = base.autoRows.find(r => r.isConstrict);
  const grownCon = grown.autoRows.find(r => r.isConstrict);
  if (baseCon && grownCon) eq(grownCon.dmgDice, app.growDice(baseCon.dmgDice), 'constrict dice stepped up');
}

// ── Flanking is melee-only ──
suite('Flanking +2 excluded from ranged rows');
{
  setDice([10, 5, 3, 4, 8, 12]);
  const c = app.mkCreature(app.B['giant spider'], false);
  c.flanking = true;
  app.preRoll(c);
  const pr = app.computeRoll(c);
  const bite = pr.rows.find(r => !r.isWeb && !r.isRanged);
  const web = pr.rows.find(r => r.isWeb);
  ok(bite && web, 'bite (melee) and web (ranged) rows exist');
  eq(bite.buffAtk, 2, 'melee bite gets the +2 flanking bonus');
  eq(web.buffAtk, 0, 'ranged web does NOT get the +2 flanking bonus');
}

// ── Buff AC mods ──
suite('Buff AC: haste dodge + rage stacking');
{
  const orig = app.S.buffs;
  app.S.buffs = { haste: true };
  eq(app.bTotal({}).ac, 1, 'haste grants +1 dodge AC');
  app.S.buffs = { rage: true };
  eq(app.bTotal({}).ac, -2, 'rage imposes -2 AC');
  app.S.buffs = { rage: true, haste: true };
  eq(app.bTotal({}).ac, -1, 'rage -2 + haste +1 dodge nets -1 (dodge stacks)');
  app.S.buffs = orig;
}

// ── Str-to-damage multiplier (RAW) ──
suite('Str multiplier: helpers');
{
  eq(app.strContrib(5, 1), 5, 'primary = full Str');
  eq(app.strContrib(5, 0.5), 2, 'secondary = floor(5/2) = 2');
  eq(app.strContrib(5, 1.5), 7, 'lone natural = floor(5*1.5) = 7');
  // Increment diffs handle rounding against the base Str mod:
  eq(app.strInc(3, 1, 0.5), 1, 'base +3, +1 mod, secondary → +1 (floor 4/2 − floor 3/2)');
  eq(app.strInc(4, 1, 0.5), 0, 'base +4, +1 mod, secondary → +0 (rounding)');
  eq(app.strInc(5, 4, 1), 4, 'primary → full delta');
  eq(app.strInc(5, 4, 1.5), 6, 'base +5, +4 mod, lone natural → +6');
  // Classification:
  const claws = app.strMultipliers({ attacks: [{name:'claw 1'},{name:'claw 2'},{name:'bite'},{name:'tail slap'}] });
  eq(claws['claw'], 1, 'claw primary'); eq(claws['bite'], 1, 'bite primary'); eq(claws['tail slap'], 0.5, 'tail slap secondary');
  eq(app.strMultipliers({ attacks: [{name:'bite'}] })['bite'], 1.5, 'lone natural attack → 1.5x');
  eq(app.strMultipliers({ attacks: [{name:'wing 1'},{name:'wing 2'}] })['wing'], 1, 'only one type (2 wings) → primary');
  eq(app.strMultipliers({ attacks: [{name:'dagger'}] })['dagger'], 1, 'lone manufactured 1-hander → x1 (not 1.5)');
}

suite('Str multiplier: pipeline (Crocodile bite vs tail slap under Animal Growth)');
{
  setDice([12, 6, 4, 8, 5, 3, 10, 7, 2, 9]);
  const c = app.mkCreature(app.B['crocodile'], false);
  app.preRoll(c);
  const base = app.computeRoll(c);
  const bite0 = base.rows.find(r => r.name === 'bite');
  const tail0 = base.rows.find(r => r.name === 'tail slap');
  ok(bite0 && tail0, 'crocodile has bite (primary) + tail slap (secondary)');
  eq(bite0.buffDmg, 0, 'no buff → bite gets +0');
  eq(tail0.buffDmg, 0, 'no buff → tail slap gets +0');
  // Same raw rolls; growth only changes the compute.
  c.growth = true;
  const g = app.computeRoll(c);
  const bite1 = g.rows.find(r => r.name === 'bite');
  const tail1 = g.rows.find(r => r.name === 'tail slap');
  eq(bite1.buffDmg, 4, 'grown bite (primary) gets full +4 Str');
  ok(tail1.buffDmg < bite1.buffDmg, 'grown tail slap (secondary) gets LESS Str than the primary bite');
  eq(tail1.buffDmg, 2, 'grown tail slap gets half Str (+2)');
}

// ── Spectre (stop-gap ally for a wizard) ──
suite('spectre');
{
  const bE = app.B['spectre'];
  ok(bE, 'Spectre registered in B');
  eq(bE.sna_level, 0, 'Spectre sna_level 0 (out of summon dropdown)');
  const c = app.mkCreature(bE, false);
  eq(c.name, 'Spectre', 'name');
  eq(c.maxHp, 52, 'HP 52');
  eq(c.ac, 15, 'AC 15');
  eq(c.cmd, 21, 'CMD 21');
  eq(c.attacks.length, 1, 'one incorporeal touch');
  eq(c.attacks[0].bonus, 10, 'touch +10');
  eq(c.attacks[0].dmg, '1d8', 'touch 1d8');
  eq(app.hdCount(c.hd), 8, 'HD 8');
  const html = require('fs').readFileSync(__dirname + '/index.html', 'utf8');
  ok(html.includes("addCompanion('spectre')"), 'Spectre button in Allies row');
}

// ── Spectre spawn (Create Spawn: -2 d20, -2 hp/HD, 1 level drain) ──
suite('spectre spawn');
{
  const bE = app.B['spectrespawn'], base = app.B['spectre'];
  ok(bE, 'Spectre Spawn registered in B');
  eq(bE.sna_level, 0, 'sna_level 0 (out of summon dropdown)');
  const c = app.mkCreature(bE, false), b = app.mkCreature(base, false);
  eq(app.hdCount(c.hd), app.hdCount(b.hd), 'same HD as the spectre');
  eq(c.maxHp, b.maxHp - 2 * app.hdCount(b.hd), 'HP is -2 per HD');
  eq(c.attacks[0].bonus, b.attacks[0].bonus - 2, 'touch -2');
  eq(c.fort, b.fort - 2, 'Fort -2'); eq(c.ref, b.ref - 2, 'Ref -2'); eq(c.will, b.will - 2, 'Will -2');
  eq(c.cmb, b.cmb - 2, 'CMB -2 (d20 roll)');
  eq(c.ac, b.ac, 'AC unchanged'); eq(c.cmd, b.cmd, 'CMD unchanged (not a roll)');
  eq(c.attacks[0].dmg, b.attacks[0].dmg, 'touch damage unchanged');
  ok(/1 level/.test(bE.data.combat_card.Special_Attacks), 'energy drain is 1 level');
  const html = require('fs').readFileSync(__dirname + '/index.html', 'utf8');
  ok(html.includes("addCompanion('spectrespawn')"), 'Spectre Spawn button in Allies row');
}

// ── Cait Sith familiar (ally) ──
suite('cait sith');
{
  const bE = app.B['caitsith'];
  ok(bE, 'Cait Sith registered in B');
  eq(bE.sna_level, 0, 'sna_level 0 (out of summon dropdown)');
  const c = app.mkCreature(bE, false);
  eq(c.name, 'Cait Sith', 'name');
  eq(c.maxHp, 30, 'HP 30 (half of master 60)');
  eq(c.ac, 20, 'AC 20 (+5 natural at master level 10)');
  eq(c.cmd, 15, 'CMD 15 (BAB 5)');
  eq(c.fort, 4, 'Fort +4 (master base 3 + Con 1)'); eq(c.ref, 6, 'Ref +6 (base 3 either way + Dex 3)'); eq(c.will, 8, 'Will +8 (master base 7 + Wis 1)');
  eq(c.attacks.length, 3, 'two claws + bite');
  ok(c.attacks.every(a => a.bonus === 6), 'all attacks +6 (BAB 5, Str -1, Tiny +2)');
  eq(app.hdCount(c.hd), 10, 'HD counts as master level 10');
  const html = require('fs').readFileSync(__dirname + '/index.html', 'utf8');
  ok(html.includes("addCompanion('caitsith')"), 'Cait Sith button in Allies row');
}

// ── Trample adds Str buffs at 1½× ──
suite('Trample Str multiplier');
{
  const origBuffs = { ...app.S.buffs };
  const trampleDelta = (name, buffs, grow) => {
    setDice([3]);
    const c = app.mkCreature(app.B[name.toLowerCase()], false);
    c.trampling = true;
    app.preRoll(c);
    const dmg = () => app.computeRoll(c).autoRows.find(r => r.isTrample).dmg;
    app.S.buffs = {};
    const plain = dmg();
    app.S.buffs = buffs; c.growth = grow;
    if (grow) c.rawRoll.trampleRawG = c.rawRoll.trampleRaw; // same dice total: compare bonuses only
    return dmg() - plain;
  };
  // Woolly Rhinoceros Str 28 (+9): printed +13 → raged floor(10×1.5) = +15
  eq(trampleDelta('Woolly Rhinoceros', { rage: true }, false), 2, 'rage, odd Str mod: +2');
  // Triceratops Str 26 (+8): floor(9×1.5) - 12 = +1
  eq(trampleDelta('Triceratops', { rage: true }, false), 1, 'rage, even Str mod: +1');
  // Aurochs Str 23 (+6): Animal Growth +4 mod → 15 - 9 = +6
  eq(trampleDelta('Aurochs', {}, true), 6, 'Animal Growth: +6');
  eq(trampleDelta('Aurochs', { rage: true }, true), 7, 'rage + Animal Growth (mod +11): +7');
  // Non-Str damage bonuses are not multiplied
  eq(trampleDelta('Aurochs', { prayer: true }, false), 1, 'prayer stays +1');
  app.S.buffs = origBuffs;
}

// ── Power Attack multiplies on a powerful-charge gore crit ──
suite('Power Attack crit on powerful charge');
{
  const origBuffs = { ...app.S.buffs };
  app.S.buffs = {};
  setDice([20]); // every d20 threatens
  const c = app.mkCreature(app.B['triceratops'], false);
  app.preRoll(c);
  c.charging = true;
  const gore = () => app.computeRoll(c).rows.find(r => r.name.startsWith('gore'));
  const off = gore();
  c.powerAttacking = true;
  const on = gore();
  ok(on.isCharge && on.critOk, 'charging gore threatens');
  ok(on.paDmg > 0, 'Power Attack adds damage');
  eq(on.dmgNoCrit - off.dmgNoCrit, on.paDmg, 'PA once without a crit');
  eq(on.dmg - off.dmg, on.paDmg * on.cm, 'PA multiplied on the crit');
  app.S.buffs = origBuffs;
}

// ── Augment Summoning reaches special-attack damage ──
suite('Augment Summoning special attacks');
{
  const mk = n => app.mkCreature(app.B[n], true);
  const tr = { 'aurochs':'2d6+12', 'bison':'2d6+15', 'giant stag beetle':'1d6+9', 'woolly rhinoceros':'2d6+16',
    'triceratops':'1d8+15', 'brachiosaurus':'2d6+22', 'mastodon':'2d8+21' };
  for (const [n, d] of Object.entries(tr)) eq(mk(n).trampleDmg, d, n + ' augmented trample');
  eq(mk('constrictor snake').constrictDmg, '1d4+7', 'constrict at 1½×');
  eq(mk('giant crab').constrictDmg, '1d4+4', 'constrict at 1×');
  eq(mk('dire ape').rendDmg, '1d4+9', 'rend');
  eq(mk('crocodile').deathRollDmg, '1d8+9', 'death roll');
  eq(mk('giant moray eel').gnawDmg, '2d6+12', 'gnaw');
  eq(mk('lion').rakeAtks[0].dmg, '1d4+7', 'rake damage');
  eq(mk('lion').rakeAtks[0].bonus, 9, 'rake attack');
  eq(app.mkCreature(app.B['dire ape'], false).rendDmg, '1d4+6', 'unaugmented unchanged');
}

// ── Rend adds Str buffs at 1½× ──
suite('Rend Str multiplier');
{
  const origBuffs = { ...app.S.buffs };
  for (const n of ['dire ape', 'girallon']) {
    setDice([3]);
    app.S.buffs = {};
    const c = app.mkCreature(app.B[n], false);
    app.preRoll(c);
    const rend = () => app.computeRoll(c).autoRows.find(r => r.isRend).dmg;
    const plain = rend();
    c.growth = true; c.rawRoll.rendRawG = c.rawRoll.rendRaw;
    eq(rend() - plain, 6, n + ' Animal Growth: +6');
  }
  app.S.buffs = origBuffs;
}

// ── Elephant trample parses from statblock text ──
suite('Elephant trample');
{
  const c = app.mkCreature(app.B['elephant'], false);
  eq(c.trampleDmg, '2d8+15', 'dice');
  eq(c.trampleDC, 25, 'DC');
  eq(app.mkCreature(app.B['elephant'], true).trampleDmg, '2d8+18', 'augmented dice');
}

// ── Augmented trample DC is Str-based ──
suite('Augmented trample DC');
{
  eq(app.mkCreature(app.B['aurochs'], true).trampleDC, 19, 'aurochs 17 + 2');
  eq(app.mkCreature(app.B['elephant'], true).trampleDC, 27, 'elephant 25 + 2');
  eq(app.mkCreature(app.B['aurochs'], false).trampleDC, 17, 'unaugmented unchanged');
}

// ── Haste keeps a lone attacker's 1½× Power Attack ──
suite('Power Attack with haste');
{
  const origBuffs = { ...app.S.buffs };
  for (const n of ['bison', 'brachiosaurus']) {
    const c = app.mkCreature(app.B[n], false);
    app.preRoll(c);
    c.powerAttacking = true;
    app.S.buffs = { haste: true };
    const rows = app.computeRoll(c).rows;
    eq(rows.length, 2, n + ' has attack plus haste');
    for (const r of rows) eq(r.paDmg, c.paX * 3, n + ' ' + r.name + ' PA ×3');
  }
  app.S.buffs = origBuffs;
}

// ── Greater Magic Fang stays on a charging gore ──
suite('Magic Fang on powerful charge');
{
  const origBuffs = { ...app.S.buffs };
  app.S.buffs = {};
  setDice([20]);
  const c = app.mkCreature(app.B['rhinoceros'], false);
  app.preRoll(c);
  c.charging = true;
  const gore = () => app.computeRoll(c).rows.find(r => r.name.startsWith('gore'));
  const off = gore();
  app.S.buffs = { gmf: true };
  const on = gore();
  ok(on.isCharge && on.critOk && on.gmfHit, 'charging gore threatens with GMF');
  eq(on.dmgNoCrit - off.dmgNoCrit, 1, 'GMF +1 damage');
  eq(on.dmg - off.dmg, 2, 'GMF multiplied on the crit');
  eq(on.dmgMod - off.dmgMod, 1, 'GMF shown in the modifier');
  app.S.buffs = origBuffs;
}

// ═══════════════════════════════════════════════════════════════
//  SUMMARY
// ═══════════════════════════════════════════════════════════════
console.log(`\n${'═'.repeat(40)}`);
if (fail === 0) {
  console.log(`  ALL ${pass} TESTS PASSED`);
} else {
  console.log(`  ${pass} passed, ${fail} FAILED`);
}
console.log('═'.repeat(40));
process.exit(fail > 0 ? 1 : 0);
