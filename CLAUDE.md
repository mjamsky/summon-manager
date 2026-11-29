# SNA Combat Manager

PF1e Summon Nature's Ally combat tool.

## Project Structure

| File | Role |
|------|------|
| `README.md` | What this is, how to run it, rules implemented |
| `TODO.md` | Repo board: open designed code work only (build chunks); a chunk's line is deleted when it ships. Bugs, ideas, refactors, deployment and anything waiting on Jameson are notes in the vault `Projects/Summon Manager/Backlog/` |
| `CLAUDE.md` | Coding conventions, correctness constraints, gotchas (this file) |
| `test.js` | Zero-dependency test suite, run `node test.js` |
| `scripts/closeout-step.py` | Closeout step: counts open boxes on `TODO.md` for the rollup row; fails on any ticked box |
| `index.html` | HTML shell (~130 lines) — structure only, links to CSS/JS |
| `style.css` | All CSS — tokens, fonts (base64), component styles, animations, breakpoints |
| `app.js` | All JS — state, dice, buffs, rendering, interactions, persistence |
| `bestiary.js` | Embedded bestiary data + creature ratings (auto-generated from `statblocks/`) |
| `ABILITY-PLAN.md` | UI layer taxonomy, ability-to-layer mapping, tier roadmap |
| `ABILITY-AUDIT.md` | Full bestiary special abilities audit (read-only reference) |

### Workflow

- **Before starting work**: check `TODO.md` for the open build chunks, and `python3 ~/.claude/scripts/open-items.py "Summon Manager"` for bugs and other open items.
- **After completing a feature**: if it was a designed chunk on `TODO.md`, delete that line in the same commit; the commit is the record, and git history (`git log -p -- TODO.md`) holds everything finished. Never tick a box: `scripts/closeout-step.py` fails on any ticked box left on the board. Work that was never a designed chunk (a new ally, a small tweak, a bug fix) gets no board line; its commit message is the record, and a vault `Backlog/` note only if it is worth tracking.
- **New ideas and bugs during work**: file a note in the vault `Projects/Summon Manager/Backlog/` (`type: idea` or `type: bug`, template `Templates/Backlog Item.md`). Add to `TODO.md` only a chunk that `ABILITY-PLAN.md` or `RAW-CORRECTNESS-SPEC.md` already designs.
- **Design preferences** (layout philosophy, typography, interaction patterns) are in auto-memory, not in repo files.

## Path Constants

```
APP_ROOT     = /Users/jameson/Documents/Claude Projects/Serpents Skull/summon-manager
VAULT_ROOT   = /Users/jameson/Documents/Obsidian/Serpent's Skull
SRD_BESTIARY = $VAULT_ROOT/Assets/SRD/fantasy-bestiary
```

## Development

```bash
python3 -m http.server 8787          # serve at localhost:8787
python3 build_bestiary.py            # rebuild statblocks/ from SRD vault files
```

No build step, no npm, no bundler. Reload browser to test. Verify: summon a creature, toggle buffs, set AC, advance rounds. Pre-rolls must not change when toggling buffs (only computed bonuses change).

## File Structure

Split into 4 files. No build step — serve directory via `python3 -m http.server 8787`.

| File | Lines (approx) | Contents |
|------|-------|----------|
| `index.html` | ~130 | HTML shell: title bar, numpad popup, trays, dock. Links `style.css`, `bestiary.js`, `app.js` |
| `style.css` | ~570 | `:root` tokens, `@font-face` (base64 woff2), component styles, shimmer animations, breakpoints (1024/820/480) |
| `app.js` | ~1650 | State, dice, buffs, spell defs, melee parser, tier logic, pre-roll, render, spell cards, numpad, actions, buff popup, persistence, init |
| `bestiary.js` | ~5 (minified data) | `BESTIARY_DATA` + `RATINGS_DATA` — auto-generated from `statblocks/*.json` via `build_bestiary.py` |

Section markers: `<!-- ═══ Section ═══ -->` in HTML, `// ═══ SECTION ═══` in JS.

## Coding Conventions

### CSS-First Principle

JS is the "backend" — it manages state and data. CSS handles all presentation. No exceptions.

- **Do**: set data attributes or CSS classes in JS, style them in CSS (e.g., `.chip.on`, `.ccard.dead`, `.casting`)
- **Do**: use CSS transitions/animations for visual state changes
- **Do**: pass dynamic values to CSS via custom properties (`style="--hp:${pct}%"` + CSS `width: var(--hp)`), not inline style rules
- **Don't**: use inline `style=` to set CSS properties directly (e.g., `style="width:42%"`, `style="color:red"`)
- **Why**: CSS custom properties keep presentation in CSS where it belongs. JS passes data, CSS decides how to render it. If the backend changes (React, Rust/WASM, server-rendered), the CSS works unchanged — only the data source swaps out.
- **Migrate**: dropdown `--name-col` custom property still set via `el.style.setProperty` (line ~764). Could move to CSS `ch` units.

### State & Render Cycle

- **`S`** = single mutable state: `{ round, groups[], effects[], feats{}, buffs{} }`
- **`B`** = bestiary (name→data), **`R`** = ratings (level→name→tier) — both read-only after init
- **`dismissed`** = dismissed creatures (separate from `S`, persisted in localStorage)
- **Cycle**: mutate `S` → call `render()` → DOM rebuilt via template literals → `saveState()` called automatically
- **Pre-roll strategy**: `preRoll(c)` stores raw d20s and damage dice at summon time — including rake, maintain, constrict, and haste rolls regardless of current toggle state. `computeRoll(c)` recalculates bonuses and filters visible rows based on current `S.buffs`/`S.feats`/pounce/grapple toggles at render time. All toggles (buff, feat, pounce, grapple) call `render()` only — never `preRoll()`. Rerolls happen only on RE-ROLL ALL or NEXT ROUND.

### Event Handling

- Static HTML elements: inline `onclick` calling named global functions
- Template-generated HTML (cards, roll tables): inline `onclick` in template literals
- Document-level: one `addEventListener('click')` for dropdown outside-click dismissal
- Keep this pattern. No event delegation framework.

### Icons

`IC` object returns inline SVG strings. All use `fill="currentColor"`. Special pips (grab, trip, poison, burn, disease, stun) are 8×8 colored circles. No CDN, no icon fonts — keep icons self-contained.

### Layout

CSS Grid (`repeat(auto-fill, 280px)`) with `justify-content: space-evenly` — cards stay 280px fixed, leftover space distributed evenly around columns. Full-width `.group-spacer` divs (`grid-column: 1 / -1`) between groups for visual separation without blocking flow. Group identity via groove+glow top borders. 5-color palette for creature groups, 4 warm ember shades for spell groups.

### Adding a Spell Effect

1. Add entry to `SE` object: `name, dmg, dmgType, spLv, save, note, dc(cl), dur(cl)` — optionally `count(cl)` for multi-entity spells
2. Add `<button onclick="addSpell('key')">Label</button>` to `.bar-spells` in the Summon tray
3. DC uses `castMod()` which reads the Cast Mod input in Setup tray
4. Spell cards auto re-roll damage on NEXT ROUND

### Adding a Buff

1. Add entry to `BD` object: `name: {a: atkBonus, d: dmgBonus, s: saveBonus, ac: acMod, ty: 'type'}` — types: `'morale'`/`'sacred'` (highest wins), `'u'` (untyped, stacks), `'haste'` (extra attack), `'sp'` (special handling)
2. Add `<span class="chip" data-buff="name" onclick="tBuff(this)">Label</span>` to `#tray-buffs` in HTML
3. Stacking math in `bTotal()` is automatic. `ac` field tracks AC modifiers (e.g. rage -2).
4. Per-creature local buffs: `c.buffOvr[id]=true` enables a non-global buff for one creature. `bTotal()` has a second pass for these. The `[+]` button on each card opens a popup to add local-only buffs.

### Adding a UI Section

1. Add HTML inside the appropriate `<!-- ═══ Section ═══ -->` block
2. Add CSS rules in the corresponding area (keep CSS order matching HTML order)
3. If it needs state, add a field to `S` and handle in `saveState()`/`loadState()`

### Adding an Ally (companion, familiar, controlled undead)

For a creature the player brings in directly, not summoned. Entries are hand-authored in `COMPANION_DATA` (`app.js`), shaped like a bestiary entry so `mkCreature()` handles them unchanged.

1. Add `key: { sna_level:0, data:{ name, type, size, cr, source:'companion', is_alternate:false, pfsrd_url, special_abilities[], combat_card{}, full_statblock{} } }` to `COMPANION_DATA`; copy the closest existing entry (`caitsith`) as the template. `sna_level:0` keeps it out of the summon dropdown. Existing entries: `zerda`, `spectre`, `spectrespawn`, `caitsith`.
2. Add `<button onclick="addCompanion('key')">Label</button>` after the others in the Allies row in `index.html`. `addCompanion()` makes a non-expiring group with no duration countdown and never applies Augment Summoning.
3. Source the statblock from Archives of Nethys (or vault `Assets/SRD/`), never from memory. Cite the book and page in a comment above the entry (`zerda` is the one exception, built from the player's own sheet).
4. Special abilities are legend text only (`special_abilities` entries). Automate only what an existing layer already handles.
5. Write numbers as the table-ready final values, since `combat_card` is read as is. Where a rule modifies a base statblock, apply it in the entry and say so in the comment:
   - **Familiar:** HP is half the master's, attacks use the master's BAB, each save is the better of the two base saves plus the familiar's own ability modifier, natural armor is +1 per two master levels, Int comes from the master-level table, and HD counts as the master's level. The master's saves given in conversation may be totals, so confirm they are base saves.
   - **Create Spawn:** -2 on every d20 roll and check (attack, saves, CMB, skills), -2 HP per HD, energy drain reduced to 1 level. AC, CMD and DCs are unchanged.
6. Add a suite to `test.js` (registered in `B`, `sna_level` 0, key numbers, button present in `index.html`).

### Adding a Creature Ability

Consult `ABILITY-PLAN.md` for which UI layer the ability belongs to (badge, toggle, auto-row, pip, etc.). Use the extracted helpers — each new ability should be ~10 lines across all layers.

1. **Parse** in `mkCreature()` — use `parseAbilityDmg(specials, keyword, opts)` to extract damage dice. Detect flags from `specials.includes()`. Store as flag + data on creature object (e.g. `hasRend`, `rendDmg`).
2. **Pre-roll** in `preRoll()` — add entry to the auto-damage table `[key, flag, dmgField]` for simple `rdice()` rolls. For ranged attacks (d20 + damage), stay manual.
3. **Compute** in `computeRoll()` — use `buildAutoRow(raw, dmgDice, buffDmg, name, extras)` for auto-damage rows, `buildRangedRow(raw, atkBonus, b, name, opts)` for ranged attack rows (set `opts.noDamage` for touch attacks).
4. **Render** in `renderRollTable()` (auto-rows, attack rows), `renderDecisions()` (toggles, badges), `renderSpecialsLegend()` (add to `EXTRA_LEGENDS` array), or `renderAbilities()` (ability section lines).
5. **Toggle function** — if interactive, add `togX(id)` that mutates creature state and calls `render()`. Never call `preRoll()` from a toggle.
6. **Filter** in `renderAbilities()` — add the ability keyword to `meleeSpecials` set if it's handled elsewhere (auto-row, pip, toggle) to avoid double-display.
7. **Test** — add test in `test.js` for the creature with the new ability. Run `node test.js`.

### Testing

Run `node test.js` — zero dependencies, 70+ tests. Uses `_setDice()` for deterministic rolls. Add tests for new abilities before committing.

## PF1e Correctness Constraints

Wrong implementation = wrong combat results. Verify against `Assets/SRD/` when uncertain.

| Rule | Correct Implementation |
|------|----------------------|
| Buff stacking | Same named type (morale, sacred) → highest only. Untyped always stacks. |
| Pounce + rake | Charge → all natural attacks + rake. No grapple needed. |
| Grapple rake | Only if creature started turn already grappling AND succeeds maintain CMB. |
| Grab | Only on attacks listing "plus grab" (lion: bite only, not claws). CMB +4 for grab, +4 grab +5 circ for maintain. |
| Constrict | Auto-damage on ANY successful grapple check (initial grab + maintain). No attack roll. Shown as no-roll row in attack table. |
| Maintain grapple | Standard action. On success: auto grab-attack damage + constrict (if any) + rake attacks (if any). Normal attacks suppressed (standard action consumed). |
| Crit | Confirm roll vs AC. Per-attack multiplier (×2 default, ×3 for some). |
| Fumble | House rule: nat 1 → reroll → miss = crit fail. Not RAW. |
| Damage types | Per UMR: bite=B/P/S, claw=B/S, gore=P, slam=B, etc. See `DMG_TYPE` object. |
| Augment Summoning | +4 Str/+4 Con at creature creation, not as a runtime buff. Affects HP, atk, dmg, CMB, CMD, Fort. |
| Power Attack | NOT baked into statblock numbers (verified against AoN). Toggle applies -X atk / +2X dmg. Single natural attack = +3X (two-handed). X = 1+floor(BAB/4). |
| Flanking | Per-creature toggle, +2 untyped attack. Not a global buff. |

## Gotchas

- **Smart quote in vault path**: `Serpent's Skull` — use glob patterns (`Serpent*`) in Python, not hardcoded apostrophe strings
- **Naz cannot cast spells** — Fighter class, no exceptions
- **Lion figurines**: 1hr/day duration, not permanent. `rl:600` in code.
- **Zerda's two bites (+11/+6) are RAW** — the animal-companion *Multiattack class feature* grants a 2nd attack with the primary natural weapon at −5 when the companion has fewer than 3 natural attacks. This is NOT BAB iteration (natural weapons never iterate) and NOT the Multiattack monster feat (which needs 3+ natural attacks and grants no extra attack). Do not "correct" `COMPANION_DATA.zerda` to a single bite.
- **Branch is `main`**, remote: `origin` → `github.com/mjamsky/summon-manager`. GitHub Pages live at `https://mjamsky.github.io/summon-manager/`.
- **`preRoll` vs `render()`**: calling `preRoll` changes dice. If you only need to update bonuses or toggle visibility, call `render()`. ALL toggles (`tBuff`, `tFeat`, `togPounce`, `togGrapple`, `togFlanking`, `togPA`, `togMastery`, `togCharge`) → `render()`. Only `reroll()` and `nextRound()` call `preRoll`.
- **Creature card layout**: decisions row (Flank / Pounce / Charge / E. Mastery / Pwr Atk / Grapple) above attack table. Feat badges (Cleave, CE, Lunge) + tactical badges (Flyby, Sprint, Earth Glide, Diehard, N AoO) below toggles. Buff chips muted at card bottom with `[+]` for local-only buffs.
- **Grapple round tracking**: `c.grappleRound` records when grapple toggled. Same round = initial grab (constrict active, all attacks visible). Next round = maintain mode (normal attacks suppressed, auto-dmg + rake only).
- **Shimmer animations**: `.legend-active` (green/gold), `.shimmer-blue` (maintain text), `.shimmer-red` (confirmed crits). All use same `legend-shimmer` keyframes with different gradient colors.

## Do Not

- Add frameworks, libraries, or `package.json`
- Add a build step (webpack, vite, esbuild)
- Recombine the split files back into a single HTML file (use the 4-file structure)
- Use `el.style.*` or inline `style=` for things CSS classes can handle
- Add icon fonts or CDN dependencies
