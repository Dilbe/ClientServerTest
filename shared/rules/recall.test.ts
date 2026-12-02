import { test } from "node:test";
import assert from "node:assert/strict";
import { abilitiesLine, abilitiesOf, abilityStats, planAbilityProblem, type AbilityId } from "./abilities.ts";
import { baseStats } from "./classes.ts";
import type { DungeonMap } from "./dungeon-map.ts";
import { applyEvents } from "./events.ts";
import type { CharacterId, GameState } from "./game-state.ts";
import { fromOffset, hex, rectangle, type Hex } from "./hex.ts";
import { previewCycle, recallFindsMonsterAwake } from "./preview.ts";
import { followUpPlan, newGameState, resolveTurn, type Plan, type PlannedAction } from "./turn.ts";
import { abilityUpgradeCost, nextAbilityUpgradeCost, type Upgrade } from "./upgrades.ts";

const C = 1;
const CENTRE = fromOffset(4, 4);
const up = (steps: number): Hex => hex(CENTRE.q, CENTRE.r - steps);

/** Monster 0 is awake, 2 hexes up; monster 1 is a guard, on guard, in a corner. */
const MAP: DungeonMap = {
  hexes: rectangle(9, 9),
  startHexes: [fromOffset(8, 8)],
  doors: [],
  monsters: [
    { type: "brute", position: up(2) },
    { type: "guard", position: fromOffset(0, 8) },
  ],
};

const recall: PlannedAction = { type: "recall" };
const fireball: PlannedAction = { type: "fireball", target: up(2) };

/** A caster of `rank` in the middle of the room, with `charges` left; the monsters never act. */
function game({
  rank = 6,
  actions = 1,
  charges,
}: { rank?: number; actions?: number; charges?: Partial<Record<AbilityId, number>> } = {}): GameState {
  const state = newGameState(
    MAP,
    [{ id: C, stats: { ...baseStats("caster"), actions }, abilities: abilitiesOf("caster", rank), classId: "caster" }],
    [{ characterId: C, monsterIds: [] }],
  );
  return {
    ...state,
    characters: state.characters.map((c) => ({
      ...c,
      position: CENTRE,
      ...(charges && { spellCharges: { ...c.spellCharges, ...charges } }),
    })),
  };
}

/** `state` with every monster asleep (on guard or behind a door), or dead. */
function noneAwake(state: GameState, dead = false): GameState {
  return { ...state, monsters: state.monsters.map((m) => (dead && m.id === 0 ? { ...m, hp: 0 } : { ...m, asleep: true })) };
}

function turn(state: GameState, ...plan: Plan) {
  const result = resolveTurn(state, C, new Map<CharacterId, Plan>([[C, plan]]));
  assert.deepEqual(applyEvents(state, result.events), result.newState, "replaying the events");
  return result;
}

const charges = (state: GameState) => state.characters[0]!.spellCharges;

test("a rank 6 caster has recall, with a cooldown of 4", () => {
  assert.deepEqual(abilitiesOf("caster", 6), ["fireball", "recall", "focus"]);
  assert.deepEqual(
    abilityStats("recall", baseStats("caster")).map((row) => row.value),
    ["1 used charge back of each spell with charges, while a monster is awake", "4 turns"],
  );
});

test("a recall gives back 1 used charge of each spell with charges, and starts its cooldown", () => {
  const { newState, events } = turn(game({ charges: { fireball: 1 } }), recall);
  assert.deepEqual(events, [
    { type: "chargesRecalled", characterId: C, abilities: ["fireball"] },
    { type: "cooldownStarted", characterId: C, ability: "recall", turns: 4 },
  ]);
  assert.deepEqual(charges(newState), { fireball: 2 });
  assert.equal(followUpPlan(newState, C, events), null);
  assert.equal(abilitiesLine(newState.characters[0]!, []), "Fireball 2/3 ✓ · Recall 4 · Focus ✓");
});

test("a recall with no charge used is cancelled, without the cooldown", () => {
  const { newState, events } = turn(game(), recall);
  assert.deepEqual(events, [{ type: "planCancelled", characterId: C, action: 0, reason: "no charges used" }]);
  assert.deepEqual(newState.characters[0]!.cooldowns, {});
});

test("a fireball earlier in the same plan uses the charge a recall then gives back", () => {
  const { newState, events } = turn(game({ actions: 2 }), fireball, recall);
  assert.deepEqual(charges(newState), { fireball: 3 });
  assert.ok(events.some((e) => e.type === "chargesRecalled"));
});

test("a recall needs a monster awake, when it is planned and when it is carried out", () => {
  const asleep = noneAwake(game({ charges: { fireball: 0 } }));
  assert.equal(planAbilityProblem(asleep, C, [recall]), undefined, "left to the preview");
  assert.equal(awakeForRecall(asleep, [C], new Map(), [recall]), false);
  assert.equal(awakeForRecall(game({ charges: { fireball: 0 } }), [C], new Map(), [recall]), true);
  // Sent anyway: cancelled, without the cooldown.
  const { newState, events } = turn(asleep, recall);
  assert.deepEqual(events, [{ type: "planCancelled", characterId: C, action: 0, reason: "no monsters awake" }]);
  assert.deepEqual(newState.characters[0]!.cooldowns, {});
  // A dead monster isn't awake either.
  assert.equal(awakeForRecall(noneAwake(game(), true), [C], new Map(), [recall]), false);
});

// Two rooms, with a door between them in column 5; the brute sleeps in the
// right-hand room.
const B = 2;
const DOOR = fromOffset(5, 4);
const ROOMS: DungeonMap = {
  hexes: rectangle(9, 9).filter((h) => h.q !== DOOR.q || h.r === DOOR.r),
  startHexes: [fromOffset(0, 0), fromOffset(0, 1)],
  doors: [DOOR],
  monsters: [{ type: "brute", position: fromOffset(7, 4) }],
};
const openDoor: PlannedAction = { type: "openDoor", door: DOOR };

/** The caster with a fireball charge used, and B; B starts next to the door. The monsters never act. */
function rooms(casterAt = fromOffset(2, 4), bAt = fromOffset(4, 4)): GameState {
  const state = newGameState(
    ROOMS,
    [
      { id: C, stats: { ...baseStats("caster"), actions: 2 }, abilities: abilitiesOf("caster", 6), classId: "caster" },
      { id: B, stats: baseStats("adventurer"), abilities: [], classId: "adventurer" },
    ],
    [
      { characterId: C, monsterIds: [] },
      { characterId: B, monsterIds: [] },
    ],
  );
  assert.ok(state.monsters[0]!.asleep);
  const at = new Map([[C, casterAt], [B, bAt]]);
  return {
    ...state,
    characters: state.characters.map((c) => ({
      ...c,
      position: at.get(c.id)!,
      ...(c.id === C && { spellCharges: { ...c.spellCharges, fireball: 2 } }),
    })),
  };
}

function awakeForRecall(state: GameState, order: CharacterId[], plans: Map<CharacterId, Plan>, plan: Plan): boolean {
  return recallFindsMonsterAwake(state, order, plans, C, plan);
}

test("a recall can be planned when another character opens a door to a sleeping room before it", () => {
  const state = rooms();
  const others = new Map<CharacterId, Plan>([[B, [openDoor]]]);
  assert.equal(awakeForRecall(state, [B, C], others, [recall]), true);
  // Not when the door is only opened after the caster's turn, or not at all.
  assert.equal(awakeForRecall(state, [C, B], others, [recall]), false);
  assert.equal(awakeForRecall(state, [B, C], new Map(), [recall]), false);
});

test("a recall can be planned after the caster opens a door earlier in the same plan", () => {
  const state = rooms(fromOffset(4, 4), fromOffset(2, 4));
  assert.equal(awakeForRecall(state, [C], new Map(), [openDoor, recall]), true);
  assert.equal(awakeForRecall(state, [C], new Map(), [recall]), false);
  const { newState, events } = turn(state, openDoor, recall);
  assert.ok(events.some((e) => e.type === "chargesRecalled"));
  assert.equal(newState.characters.find((c) => c.id === C)!.cooldowns.recall, 4);
});

test("a recall planned on another character's door is cancelled, without the cooldown, when that plan changes", () => {
  const state = rooms();
  assert.equal(awakeForRecall(state, [B, C], new Map([[B, [openDoor]]]), [recall]), true);
  // B changes its plan: its turn opens no door, and the recall finds no monster awake.
  const afterB = resolveTurn(state, B, new Map([[C, [recall]]])).newState;
  const { newState, events } = turn(afterB, recall);
  assert.deepEqual(events, [{ type: "planCancelled", characterId: C, action: 0, reason: "no monsters awake" }]);
  assert.deepEqual(newState.characters.find((c) => c.id === C)!.cooldowns, {});
});

test("a fireball that kills the last awake monster cancels the recall after it", () => {
  // The brute is the only monster awake; with attack damage 20 the fireball kills it.
  const base = game({ actions: 2 });
  const state = {
    ...base,
    characters: base.characters.map((c) => ({ ...c, stats: { ...c.stats, attackDamage: 20 } })),
  };
  const { events } = turn(state, fireball, recall);
  assert.deepEqual(events.at(-1), { type: "planCancelled", characterId: C, action: 1, reason: "no monsters awake" });
});

test("the server checks the rank, the cooldown and at most one per plan", () => {
  const state = game({ actions: 2, charges: { fireball: 0 } });
  assert.equal(planAbilityProblem(state, C, [recall, recall]), "Recall can't be planned: already planned.");
  const after = turn(state, recall).newState;
  assert.equal(planAbilityProblem(after, C, [recall]), "Recall can't be planned: ready in 4 turns.");
  const adventurer = { ...state, characters: state.characters.map((c) => ({ ...c, abilities: [] })) };
  assert.equal(planAbilityProblem(adventurer, C, [recall]), "Recall can't be planned: needs a higher rank.");
});

test("the preview shows a recall that won't go through", () => {
  const preview = previewCycle(game(), [C], new Map([[C, [recall]]]));
  assert.deepEqual(preview.cancellations, [{ type: "planCancelled", characterId: C, action: 0, reason: "no charges used" }]);
});

test("the cooldown upgrade costs 10, 30, 60, down to 1", () => {
  assert.deepEqual([1, 2, 3].map((n) => abilityUpgradeCost("recall", "cooldown", n)), [10, 30, 60]);
  const three: Upgrade[] = [1, 2, 3].map(() => ({ ability: "recall", upgrade: "cooldown", paid: 1 }));
  assert.equal(nextAbilityUpgradeCost(three, "recall", "cooldown"), undefined);
  assert.equal(abilityStats("recall", baseStats("caster"), { recall: { cooldown: 3 } }).at(-1)!.value, "1 turn");
});
