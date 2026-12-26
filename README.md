# Inline RPG Tools

An Obsidian plugin that brings interactive, clickable inline RPG elements directly into your notes: **Dice Rolls**, **Cards and Dominoes**, **Counters**, **Progress Boxes**, **Ironsworn Progress Tracks**, **Clocks**, and **Tab Stops**.

Inline elements are the primary feature and are enabled by default in both Live Preview and Reading views.

Inline RPG Tools is a fork of this wonderful plugin (https://github.com/alexkurowski/solo-toolkit) by Alex Kurowski. It removes features not related to inline elements, improves performance and fixes a few issues that Solo RPG Toolkit has.

---

## Features

### 🎲 Dice (Clickable Rolls)
Write dice notation in inline code, and it renders as an interactive dice button you can click to roll directly in your note:

- Dice with any positive number of sides: `` `d3` ``, `` `d4` ``, `` `d14` ``, `` `d100` ``, `` `d534` ``
- Multiple dice: `` `2d6` ``, `` `3d8` ``
- Modifiers: `` `d20+5` ``, `` `2d6-2` ``
- Advantage & Disadvantage:
  - Advantage (roll multiple, take highest): `` `2d20/a` ``
  - Disadvantage (roll multiple, take lowest): `` `2d20/d` ``
- Custom colors: `` `d20,red` ``, `` `d6,#fb464c` ``
- Fudge / Fate dice: `` `4dF` ``
- Keep / drop dice:
  - Keep highest: `` `4d6kh3` `` (roll four d6, keep the three highest)
  - Keep lowest: `` `2d20kl1` ``
  - Drop lowest: `` `3d6dl1` ``
  - Drop highest: `` `4d10dh2` ``
- Exploding dice: `` `1d4!` `` (re-roll and add on the maximum, up to 100 explosions), capped: `` `1d4!2` ``, multiple: `` `3d6!` ``
- Dice pools: `` `3d6sa3` `` (each die strictly above 3 is a success), `` `3d20sb12` `` (each die strictly below 12 is a success). Results are shown as `1` (success) and `0` (failure).
- Versus checks: `` `d20 > 10` ``, `` `2d6>=7` ``, `` `d20 < 5` ``, `` `3d6 <= -2` `` — shows `Pass` or `Fail` (in parentheses after the dice when several dice are rolled).
- Compound formulas: `` `2 + 2d6 + 1d4 + 8` ``, `` `2d6 - 1d4 - 2 > 3` `` — every die is listed, followed by the modifiers, then the total in parentheses.
- Saved results may be any text, e.g. `` `d20: Critical!` ``.
- An unrolled die is blank (only the die graphic is shown, in its configured color).
- Lock a die with a leading `!`: `` `!d20` ``.
- Left click rolls a new value.
- Right click / long-press opens a menu with additional options (reroll, color selection, advantage toggle, modifiers).

#### Keep adding dice
Put a `+` at the end when you don't know yet how many dice you need. Every click then rolls one more, and the earlier results stay:

| Write | Every click |
| --- | --- |
| `` `d6+` `` | Rolls one more d6 |
| `` `d20+5+` `` | Rolls one more d20 with +5 |
| `` `4d6kh3+` `` | Rolls the whole formula once more, for example for ability scores |

- Click anywhere in the row. The light die with a plus shows where the next one lands.
- Shift-click takes the last die back.
- Right-click / long-press a die to roll only that one again or to remove it, to start over, or to show the total: `` `d6+,total: 4, 2, 6` ``
- **Roll one more** in the menu of a single die adds the `+` for you.
- Lock the row when you are done: `` `!d6+: 4, 2, 6` ``. The light die disappears.
- The note saves `` `d6+: 4, 2, 6` ``. When a result lists its rolls, a `;` separates the results: `` `4d6kh3+: 6, 4, 3 (13); 5, 5, 2 (12)` ``

---

### 🃏 Cards and Dominoes (Clickable Draws)
Written like dice, but drawn from a shuffled deck or a set of dominoes. Every card is in the deck once, so cards drawn together are always different:

| Write | To draw |
| --- | --- |
| `` `dC` `` | A card from a deck of 52 |
| `` `3dC` `` | Three cards from the same deck |
| `` `dC54` `` | A card from a deck with two jokers |
| `` `dD` `` | A domino from a double-six set |
| `` `3dD` `` | Three dominoes from the same set |
| `` `dD9` ``, `` `dD12` `` | A domino from a double-nine or double-twelve set |

- Click to draw. Every click shuffles everything back in first, so two separate draws in a note can show the same card.
- The note saves what was drawn: `` `3dC: K♥, 7♠, 10♦` ``, `` `dD: 3-5` ``. To type cards yourself, letters work too: `` `2dC: KH, 10S` ``.
- Right-click / long-press opens a menu:
  - **Draw one more** keeps your cards and adds one that isn't there yet. From then on, every click adds one (see below).
  - **Turn face down** puts everything back.
  - **With jokers** (cards) and **Set** (dominoes) choose what is in the set.
- Hearts and diamonds are red. A chosen color is used for all cards: `` `3dC,blue` ``
- Cards and dominoes fit inside a line of text. **Large** in the menu makes them, and their line, taller. Any larger size in pixels works too: `` `dC,80` ``
- Pointing at a draw shows it in words, and the total of all dots on dominoes.
- Lock a draw with a leading `!`: `` `!dC: K♥` `` (or use **Lock** in its context menu).

#### Keep adding cards
With a `+` at the end, every click draws one more, just like with dice: `` `dC+` ``, `` `dD+` ``, `` `dC54+` ``. A number in front is for the first click, so `` `2dC+` `` deals two cards and then one at a time, as in Blackjack.

- A card never repeats in the same row, until the deck is empty.
- Shift-click takes the last one back. Right-click / long-press to remove a card, or to start over.

---

### 🔢 Counters (Clickable +/-)
Quick dynamic counters for tracking HP, spell slots, currency, resources, and modifiers:

- Simple counter: `` `5` `` — renders with clickable `−` and `+` buttons.
  - Normal click: ±1
  - Shift-click or Right-click: ±10
- Counter with a maximum limit: `` `3/10` ``
  - Right-click / context menu allows adding/subtracting value or max, resetting to max, draining to 0, or converting into boxes/clocks.
- Lock a counter with a leading `!`: `` `!5` ``, `` `!3/10` `` (or use **Lock** in its context menu; for simple counters right-click the value). A locked counter shows only its number, without the buttons.

---

### 📦 Progress Boxes (Trackers)
Visual checkable box tracks for tracking damage, harm, conditions, or clocks:

- Boxes tracker: `` `boxes: 1/5` `` or `` `b:1/5` ``
- Circle tracker: `` `circles: 2/6` ``
- Click any box to fill or empty up to that position. Pointing at a box shows which boxes a click will change.
- Right-click context menu lets you reset, clear, adjust maximum, or change colors.
- By default, there is a small gap after every 5th box, so long rows are easier to count (can be toggled in settings).
- Lock a track with a leading `!`: `` `!boxes: 1/5` `` (or use **Lock** in its context menu).

---

### ⚔️ Ironsworn Progress Tracks
Progress tracks for vows, journeys and fights, as in Ironsworn and Starforged. Every track has ten boxes. One line in a box is a **tick**, and four ticks fill the box, which is one **progress**.

- Write the rank and the number of ticks (0 to 40): `` `dangerous: 0` `` or `` `dangerous: 8/40` ``
- The rank decides how much one click marks:

  | Rank | One click marks |
  | --- | --- |
  | `` `troublesome: 0/40` `` | 3 progress (12 ticks) |
  | `` `dangerous: 0/40` `` | 2 progress (8 ticks) |
  | `` `formidable: 0/40` `` | 1 progress (4 ticks) |
  | `` `extreme: 0/40` `` | 2 ticks |
  | `` `epic: 0/40` `` | 1 tick |

- Click any box that isn't full to mark progress. Quick clicks on the same box keep marking.
- Click a full box to clear that box and everything after it: the first box clears the whole track, the second one leaves 1 progress. With a finger, the first tap shows what will be cleared, and a second tap clears it.
- Shift-click takes one mark back.
- Click the name of the rank to change it, or to clear the track. The progress stays the same when the rank changes.
- Right-click context menu adds or removes single ticks, and changes the color and size: `` `dangerous,red,30: 8/40` ``
- Full boxes are solid, because only those count when you roll against your progress.
- Lock a track with a leading `!`: `` `!dangerous: 8/40` `` (or use **Lock** in its context menu).

---

### ⏰ Progress Clocks
PbtA / Blades in the Dark style circular segmented countdown clocks:

- Standard clock: `` `clock: 1/6` `` or `` `c:1/6` ``
- Small clock: `` `smclock: 1/4` `` or `` `sc:1/4` ``
- Large clock: `` `lgclock: 0/8` `` or `` `lc:0/8` ``
- Click to fill the next segment, Shift-click to empty the last filled one. Pointing at a clock shows which segment a click will change.
- Right-click context menu to fill or reset the clock, or change its color and size.
- Clocks fit inside a line of text. Large ones make their line taller. Any size in pixels works too: `` `clock,60: 1/6` ``
- Lock a clock with a leading `!`: `` `!clock: 1/6` `` (or use **Lock** in its context menu).

---

### ␣ Tab Stops (Alignment Spacers)
Inline code with only spaces works like the Tab key in a word processor: each space jumps to the next tab stop, and there is one every 30 pixels (**Tab stop width** in the settings changes this). The text after it lines up across lines, and stays lined up when the text before it changes. Ideal for character sheets without markdown tables:

```markdown
HP `  ` `12/20`
Armor ` ` `16`
```

---

## Settings

- **Enable inline elements**: Toggle inline processing on or off (Enabled by default).
- **Enable inline dice / counters / progress tracks / clocks / tab stops**: Toggle each element type individually (all enabled by default). Cards and dominoes belong to the dice.
- **Lock all inline elements**: Prevent every interactive element from changing, without adding `!` to the markdown (Disabled by default).
- **Group progress boxes by five**: Leave a small gap after every 5th box, so long rows are easier to count (Enabled by default).
- **Tab stop width**: How far each space in a tab stop jumps, from 10 to 100 pixels. A larger number makes wider columns (30 by default).

---

## Installation

### From Source
1. Clone or copy this repository into your vault's plugins folder: `<vault>/.obsidian/plugins/inline-rpg-tools`
2. Install dependencies and build (needs Node.js 22.13 or newer):
   ```bash
   npm install
   npm run build
   ```
3. Enable **Inline RPG Tools** in Obsidian's Community Plugins settings.
