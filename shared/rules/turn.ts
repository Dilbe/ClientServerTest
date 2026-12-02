// Resolving a turn (design.md, Turns, Entering the room, Planning, Doors and
// sleeping rooms, and Guards and alert range).
//
// `resolveTurn` is the heart of the rules layer: the game manager calls it
// when a character's turn fires, stores the events it returns and sends them
// to the clients. It is a pure function: it reads the state and the plans and
// returns a new state, without changing its input, looking at the clock or
// using randomness. The client runs the same function for the preview.

import { doorAround, isOnMap, isStartHex, roomAround, sleepsAtStart, type DungeonMap } from "./dungeon-map.ts";
import { applyEvent, type Actor, type CancelReason, type GameEvent } from "./events.ts";
import {
  isClosedDoor,
  isCreatedWall,
  isFree,
  monsterAt,
  trapAt,
  type CharacterId,
  type CharacterState,
  type GameState,
  type MonsterId,
  type MonsterState,
  type TrackSlot,
} from "./game-state.ts";
import { areNeighbours, distance, hexEquals, hexKey, type Hex } from "./hex.ts";
import { decideMonsterAction } from "./monsters.ts";
import {
  ABILITIES,
  AREA_ABILITIES,
  abilityCooldown,
  CREATED_WALL_LENGTH,
  CREATED_WALL_TURNS,
  blockAttack,
  anyMonsterAwake,
  chargesLeft,
  fullCharges,
  usedCharges,
  abilitiesOnCooldown,
  blockCharges,
  regenHealing,
  regenTurns,
  RENEW_HEALING,
  renewTurns,
  tauntRange,
  wardShield,
  HEAVY_STRIKE_DAMAGE_MULTIPLIER,
  TRAP_DAMAGE_MULTIPLIER,
  type AbilityId,
  type AbilityUpgradeCounts,
} from "./abilities.ts";
import { chargeMaxDistance, chargePath, chargeProblem } from "./charge.ts";
import { leapMaxDistance, leapProblem } from "./leap.ts";
import { fireballArea, fireballMaxDistance, fireballProblem, monstersIn } from "./fireball.ts";
import { frostWaveLength, lineFrom } from "./frost-wave.ts";
import { teleportProblem } from "./teleport.ts";
import { piercingDirection, piercingShotHexes, piercingShotLength } from "./piercing-shot.ts";
import { freeMovePath } from "./movement.ts";
import { healAmount, healingPower, healTarget } from "./heal.ts";
import { meteorHits, meteorProblem } from "./meteor.ts";
import { maxXp } from "./advancement.ts";
import { attackRange, CLASSES, meleeDamage, normalAttackDamage, type ClassId } from "./classes.ts";
import { shoots, shotProblem, volleyProblem } from "./shot.ts";
import { inLooseLineOfSight } from "./line-of-sight.ts";
import { DEFAULT_DIFFICULTY, monsterStats, monsterXp, type DifficultyId } from "./difficulties.ts";
import { xpAfterKills } from "./diminishing-returns.ts";
import { MONSTER_TYPES, type Stats } from "./stats.ts";

/**
 * One action a player plans for their character. Attacks and the abilities
 * that hit one monster target a hex, not a monster: they hit whichever
 * monster stands on `target` when they are carried out, so a player can plan
 * an attack on a monster that isn't there yet (design.md, Planning).
 */
export type PlannedAction =
  | { type: "place"; hex: Hex }
  | { type: "move"; to: Hex }
  | { type: "attack"; target: Hex }
  /** An attack for double damage, with a cooldown (design.md, Heavy strike). */
  | { type: "heavyStrike"; target: Hex }
  /**
   * A run in a straight line towards a hex 2 to 4 hexes away, then an
   * attack on the monster on it, as one action, with a cooldown (design.md,
   * Charge).
   */
  | { type: "charge"; target: Hex }
  /**
   * An attack on every monster next to the character, as one action, with a
   * cooldown (design.md, Cleave). It needs no target: which monsters it hits
   * is decided when it is carried out.
   */
  | { type: "cleave" }
  /**
   * Stuns the monster on a hex next to the character: it skips its next
   * turn. No damage, one action, with a cooldown (design.md, Stun).
   */
  | { type: "stun"; target: Hex }
  /**
   * Taunts every monster within the taunt's range that the character can
   * see: on its next turn each goes after the character. No damage, one
   * action, usable every turn (design.md, Taunt). Like a cleave it needs no
   * target: which monsters it reaches is decided when it is carried out.
   */
  | { type: "taunt" }
  /**
   * Protects the ally on a hex next to the character until the start of its
   * next turn: attacks on the ally hit the character instead. One action,
   * with a cooldown (design.md, Protect).
   */
  | { type: "protect"; target: Hex }
  /**
   * Jumps to a free hex up to 4 hexes away, in line of sight, over whatever
   * is in between. One action, no damage, with a cooldown (design.md, Leap).
   */
  | { type: "leap"; target: Hex }
  /**
   * Hits every monster on a hex up to 4 hexes away, in line of sight, and on
   * the 6 hexes around it. One action, with charges (design.md, Fireball).
   */
  | { type: "fireball"; target: Hex }
  /**
   * Gives back 1 used charge of each spell with charges, while a monster is
   * awake. One action, with a cooldown (design.md, Recall).
   */
  | { type: "recall" }
  /**
   * Takes 1 turn off the cooldown of each other ability on cooldown. One
   * action, with a cooldown (design.md, Focus).
   */
  | { type: "focus" }
  /**
   * A line of hexes in the direction of `target`, a hex next to the
   * character: every monster on it is hit and frozen. One action, with a
   * cooldown and charges (design.md, Frost wave).
   */
  | { type: "frostWave"; target: Hex }
  /**
   * Moves to a free hex up to 5 hexes away, without line of sight, but not
   * behind a closed door. One action, no damage, with a cooldown
   * (design.md, Teleport).
   */
  | { type: "teleport"; target: Hex }
  /**
   * A wall on the free hexes of a line of 3 in the direction of `target`, a
   * hex next to the character, for 3 of its turns. One action, with a
   * cooldown (design.md, Create wall).
   */
  | { type: "createWall"; target: Hex }
  /**
   * Hits every monster within 2 hexes of a hex up to 6 hexes away, in the
   * looser line of sight: double damage on the hex, full damage next to it,
   * half on the ring around that. One action, with charges (design.md, Meteor).
   */
  | { type: "meteor"; target: Hex }
  /**
   * Heals the character `target`, next to the healer or the healer itself,
   * for the healer's healing power. It targets a character, not a hex: the
   * heal follows it when it moves. One action, with a cooldown (design.md,
   * Healing touch).
   */
  | { type: "healingTouch"; target: CharacterId }
  /**
   * The character `target`, next to the healer or the healer itself, heals
   * 1 hit point at the start of each of its next turns, for the healer's
   * healing power + 3 turns. Targets a character, like healing touch. One
   * action, with a cooldown (design.md, Renew).
   */
  | { type: "renew"; target: CharacterId }
  /**
   * The character `target`, next to the healer or the healer itself, gets a
   * shield of twice the healer's healing power until the start of the
   * healer's next turn. Targets a character, like healing touch. One action,
   * with a cooldown (design.md, Ward).
   */
  | { type: "ward"; target: CharacterId }
  /**
   * Heals every living character on the map, the healer included, for the
   * healer's healing power. No target, range or line of sight. One action,
   * with a cooldown (design.md, Group heal).
   */
  | { type: "groupHeal" }
  /**
   * Brings the dead character `target` back onto `hex`, a free hex next to
   * the healer, with half its max hit points, rounded up. One action, with
   * charges (design.md, Revive).
   */
  | { type: "revive"; target: CharacterId; hex: Hex }
  /**
   * A shot at the monster on a hex within the ranger's range, in line of
   * sight, that also freezes it: on its next turn it can't move. One action,
   * with a cooldown (design.md, Pinning shot).
   */
  | { type: "pinningShot"; target: Hex }
  /**
   * A shot along the direction of `target`, a hex in a straight line 2 to 6
   * hexes away: every monster 2 to 6 hexes away on that line is hit. One
   * action, with a cooldown (design.md, Piercing shot).
   */
  | { type: "piercingShot"; target: Hex }
  /**
   * Sets a trap on `target`, a free hex next to the ranger: the first monster
   * that steps on it is hit and loses the rest of its turn. One action, with
   * a cooldown (design.md, Trap).
   */
  | { type: "trap"; target: Hex }
  /**
   * Hits every monster on a hex within the ranger's range, in line of sight,
   * and on the 6 hexes around it. One action, with a cooldown (design.md, Volley).
   */
  | { type: "volley"; target: Hex }
  /** Opens the closed door on the hex `door`, next to the character. */
  | { type: "openDoor"; door: Hex };

/**
 * What a player plans for their character's next turn: its actions, in the
 * order they are carried out. At most as many as the character's actions
 * stat, not counting a placement, which is free (design.md, Actions); the
 * game manager refuses longer plans.
 */
export type Plan = PlannedAction[];

/**
 * How many of the character's actions a plan uses: every planned action but
 * a placement, which costs no action (design.md, Actions; issue #390).
 */
export function actionsUsed(plan: readonly PlannedAction[]): number {
  return plan.filter((a) => a.type !== "place").length;
}

/**
 * The current plan of each character. A character without an entry has no
 * plan. Plans are kept by the game manager; after a turn the plan of the
 * character that acted is used up, whether it was carried out or cancelled.
 */
export type Plans = ReadonlyMap<CharacterId, Plan>;

export interface NewCharacter {
  id: CharacterId;
  stats: Stats;
  /**
   * The most XP it can gain in the game (see CharacterState). Without it:
   * a rank 1 character with 0 XP.
   */
  maxXpGain?: number;
  /** Its earlier kills in this dungeon on this difficulty (see CharacterState). Without them: none. */
  earlierKills?: readonly number[];
  /** Its abilities (see CharacterState). Without them: none, as at rank 1. */
  abilities?: readonly AbilityId[];
  /** How often it upgraded its abilities (see CharacterState). Without them: never. */
  abilityUpgrades?: AbilityUpgradeCounts;
  /** Its class, for what the class does differently in a game (see CharacterState). Without it: an adventurer. */
  classId?: ClassId;
}

/**
 * The state at the start of a game: characters at full hit points and off
 * the map, the map's monsters in their places (asleep behind a closed door,
 * on guard if their type has an alert range, or awake), every door closed,
 * and the given track (see `createTrack`). The monsters' hit points are those
 * of the difficulty.
 */
export function newGameState(
  map: DungeonMap,
  characters: readonly NewCharacter[],
  track: TrackSlot[],
  difficulty: DifficultyId = DEFAULT_DIFFICULTY,
): GameState {
  return {
    map,
    difficulty,
    characters: characters.map((c) => ({
      id: c.id,
      stats: c.stats,
      hp: c.stats.hitPoints,
      position: null,
      xpGained: 0,
      maxXpGain: c.maxXpGain ?? maxXp("adventurer", 1),
      earlierKills: [...(c.earlierKills ?? [])],
      abilities: [...(c.abilities ?? [])],
      abilityUpgrades: structuredClone(c.abilityUpgrades ?? {}),
      cooldowns: {},
      ...(c.classId && CLASSES[c.classId].halfMeleeDamage && { halfMeleeDamage: true as const }),
      ...(c.classId && CLASSES[c.classId].shortestRange !== undefined && { shortestRange: CLASSES[c.classId].shortestRange }),
      ...(c.abilities?.some((a) => ABILITIES[a].charges !== undefined) && {
        spellCharges: fullCharges(c.abilities, c.abilityUpgrades ?? {}),
      }),
      // Block starts full: monsters may attack before the character's first turn.
      ...(c.abilities?.includes("block") && { blockCharges: blockCharges(c.abilityUpgrades ?? {}) }),
    })),
    monsters: map.monsters.map((m, id) => ({
      id,
      type: m.type,
      hp: monsterStats(m.type, difficulty).hitPoints,
      position: m.position,
      asleep: MONSTER_TYPES[m.type].alertRange !== undefined || sleepsAtStart(map, m.position),
      stunned: false,
    })),
    track,
    closedDoors: [...map.doors],
  };
}

/**
 * Won when every monster is dead, lost when every character is dead or the
 * game was abandoned (see GameState), otherwise `null`. Every monster means every one: also the ones asleep
 * behind a door that was never opened.
 */
export function gameResult(state: GameState): "won" | "lost" | null {
  if (state.abandoned) return "lost";
  if (state.monsters.every((m) => m.hp === 0)) return "won";
  if (state.characters.every((c) => c.hp === 0)) return "lost";
  return null;
}

/**
 * Resolves the turn of one character: its actions, and then the actions of
 * the monsters that follow it on the track.
 *
 * Next to the events, `actionEnds` says where each of the character's
 * actions ended: `actionEnds[i]` is the number of events emitted once action
 * `i` was carried out or cancelled, so its events are the ones before that
 * index (and after the action before it). An action that wasn't tried (the
 * game was won, or the character couldn't enter the room) has no entry. The
 * events alone don't say this: a move of 3 hexes is 3 "moved" events. The
 * server ignores it; the client uses it to remove a plan's arrows one
 * action at a time during the playback (architecture.md, Keeping the client
 * in sync).
 *
 * Throws when the turn can't be resolved at all (the game is over, or the
 * character isn't on the track): that is a mistake in the caller, not a
 * situation in the game.
 */
export function resolveTurn(
  state: GameState,
  characterId: CharacterId,
  plans: Plans,
): { newState: GameState; events: GameEvent[]; actionEnds: number[] } {
  if (gameResult(state) !== null) throw new Error("The game is over.");
  if (!state.track.some((s) => s.characterId === characterId)) {
    throw new Error(`Character ${characterId} isn't on the initiative track.`);
  }

  // Every event is applied as soon as it happens, so each step sees the
  // result of the steps before it.
  let current = state;
  const events: GameEvent[] = [];
  const emit = (event: GameEvent) => {
    events.push(event);
    current = applyEvent(current, event);
  };

  // The character does as many actions as its actions stat says, one
  // planned action each. An action that can't be carried out is cancelled,
  // and the next one is still tried (design.md, Actions). Without a planned
  // action the character does nothing. A character that isn't on the map yet
  // first enters the room, on its planned start hex or automatically; that
  // costs no action (issue #390).
  const character = state.characters.find((c) => c.id === characterId)!;
  const plan = plans.get(characterId) ?? [];
  // Every own turn counts down the cooldowns, also when the character isn't
  // on the map (design.md, Heavy strike). An ability that was on cooldown at
  // the start of the turn can't be used in it, unless a focus readies it
  // (design.md, Focus): `waiting` holds those abilities, before the countdown.
  const waiting = new Set(character.abilities.filter((a) => (character.cooldowns[a] ?? 0) > 0));
  if (Object.values(character.cooldowns).some((turns) => turns > 0)) emit({ type: "cooldownsAdvanced", characterId });
  // A protect lasts until the start of the protector's next turn (design.md, Protect).
  const protectedAlly = state.characters.find((c) => c.protectedBy === characterId);
  if (protectedAlly) emit({ type: "protectEnded", characterId: protectedAlly.id });
  // So does a ward (design.md, Ward).
  for (const warded of state.characters.filter((c) => c.ward?.by === characterId)) {
    emit({ type: "wardEnded", characterId: warded.id });
  }
  // A created wall goes at the start of its creator's third turn after it
  // (design.md, Create wall); every own turn counts, also off the map.
  const wall = state.createdWalls?.find((w) => w.characterId === characterId);
  if (wall) emit({ type: wall.turnsLeft <= 1 ? "wallRemoved" : "wallCountedDown", characterId });
  // Block charges are back to full; unused ones don't carry over (design.md, Block).
  if (character.abilities.includes("block")) {
    const charges = blockCharges(character.abilityUpgrades);
    if (character.blockCharges !== charges) emit({ type: "blockRefilled", characterId, charges });
  }
  // Regen heals at the start of the turn, never above the max hit points
  // (design.md, Regen). A turn at full hit points still counts.
  if ((character.regenTurns ?? 0) > 0 && character.hp > 0) {
    const healed = Math.min(regenHealing(character.abilityUpgrades), character.stats.hitPoints - character.hp);
    emit({ type: "regenerated", characterId, healed: Math.max(0, healed) });
  }
  // So does renew, next to regen: both heal (design.md, Renew).
  if ((character.renewTurns ?? 0) > 0 && character.hp > 0) {
    const now = current.characters.find((c) => c.id === characterId)!;
    emit({ type: "renewHealed", characterId, healed: healAmount(now, RENEW_HEALING) });
  }
  const actionEnds: number[] = [];
  // The index in the plan of the next action to carry out.
  let index = 0;
  let onTheMap = character.position !== null;
  if (!onTheMap) {
    // A planned placement is the plan's first action; without one the
    // character is placed automatically, and the whole plan is still to come.
    const placement = plan[0]?.type === "place" ? plan[0] : undefined;
    onTheMap = enterTheRoom(current, characterId, placement, emit);
    if (placement) {
      actionEnds.push(events.length);
      index = 1;
    }
  }
  // No free start hex: it stays off the map, and without a hex on the map
  // none of its other actions can be carried out either.
  for (let used = 0; onTheMap && used < character.stats.actions; index++) {
    if (gameResult(current) !== null) break; // Won halfway: nothing left to do.
    const action = plan[index];
    // A placement costs no action, also one that is cancelled because the
    // character is on the map already.
    if (action?.type !== "place") used++;
    const position = current.characters.find((c) => c.id === characterId)!.position!;
    if (action) carryOutAction(current, waiting, characterId, position, action, index, emit);
    actionEnds.push(events.length);
  }

  // The monsters that follow the character at the start of the turn act,
  // even if a monster kills that character halfway (its remaining monsters
  // then move to another player on the track, but still act now). Sleeping
  // monsters skip their turn; a monster that the character just woke up by
  // opening a door or attacking it is awake now, so it acts. A monster on
  // guard first checks whether a character has come within its alert range.
  // A stunned monster skips this turn, and isn't stunned after it.
  const monsterIds = state.track.find((s) => s.characterId === characterId)!.monsterIds;
  for (const monsterId of monsterIds) {
    if (gameResult(current) !== null) break;
    if (current.monsters.find((m) => m.id === monsterId)!.asleep) checkAlert(current, monsterId, emit);
    const monster = current.monsters.find((m) => m.id === monsterId)!;
    if (monster.hp === 0 || monster.asleep) continue;
    // A stunned monster that is also taunted or frozen just skips its turn:
    // that was the turn of the taunt and the freeze too (design.md, Taunt
    // and Frost wave).
    if (monster.stunned) {
      emit({ type: "turnSkipped", monsterId });
      continue;
    }
    for (let i = 0; i < monsterStats(monster.type, current.difficulty).actions; i++) {
      if (gameResult(current) !== null) break; // Nobody left to fight.
      // A monster that waits would wait again: nothing has changed.
      if (!monsterAction(current, monsterId, emit)) break;
    }
    // The taunt and the freeze last one turn of the monster.
    const after = current.monsters.find((m) => m.id === monsterId)!;
    if (after.tauntedBy !== undefined && after.hp > 0) emit({ type: "tauntEnded", monsterId });
    if (after.frozen && after.hp > 0) emit({ type: "thawed", monsterId });
  }

  const result = gameResult(current);
  if (result !== null) emit({ type: "gameEnded", result });
  return { newState: current, events, actionEnds };
}

/**
 * The plan a character starts its next turn with, after its turn resolved
 * with these events (design.md, Keeping a monster targeted): when the last
 * action it carried out was an attack on a monster that is still alive, as
 * many attacks on the hex it stands on as it takes to kill it, but no more
 * than its actions stat. Otherwise `null`: no plan. A heavy strike, a charge or a pinning shot counts
 * as an attack here, but the follow-up plan only has normal attacks. After a
 * cleave or a spell on an area there is none: it has no single monster to keep targeting. A stun,
 * a taunt, a protect, a recall, a focus or a heal isn't an attack, so after one there is none either.
 *
 * A pure function like `resolveTurn`. The game manager stores the result
 * with the turn, so rebuilding a game after a restart doesn't run it again.
 */
export function followUpPlan(state: GameState, characterId: CharacterId, events: readonly GameEvent[]): Plan | null {
  const character = state.characters.find((c) => c.id === characterId);
  if (!character || character.hp === 0) return null;

  // The character's own actions are the events about it; the monsters' come
  // after them, and a monster's attack on it doesn't count as its action.
  const lastAction = events.findLast(
    (e) =>
      // A trap going off isn't one of its actions: it was set on an earlier turn (design.md, Trap).
      (e.type === "attacked" && e.attacker.kind === "character" && e.attacker.id === characterId && e.ability !== "trap") ||
      (e.type === "trapSet" && e.characterId === characterId) ||
      (e.type === "stunned" && e.characterId === characterId) ||
      (e.type === "taunted" && e.characterId === characterId) ||
      (e.type === "protected" && e.characterId === characterId) ||
      (e.type === "healed" && e.characterId === characterId) ||
      (e.type === "renewStarted" && e.characterId === characterId) ||
      (e.type === "warded" && e.characterId === characterId) ||
      (e.type === "revived" && e.characterId === characterId) ||
      (e.type === "chargesRecalled" && e.characterId === characterId) ||
      (e.type === "cooldownsShortened" && e.characterId === characterId) ||
      (e.type === "moved" && e.actor.kind === "character" && e.actor.id === characterId) ||
      (e.type === "placed" && e.characterId === characterId) ||
      (e.type === "doorOpened" && e.characterId === characterId),
  );
  if (lastAction?.type !== "attacked" || lastAction.target.kind !== "monster") return null;
  if (lastAction.ability && AREA_ABILITIES.includes(lastAction.ability)) return null;

  const monsterId = lastAction.target.id;
  const monster = state.monsters.find((m) => m.id === monsterId);
  if (!monster || monster.hp === 0) return null;
  // Follow-up attacks are normal attacks: a caster's do half damage (design.md,
  // The caster); a ranger's are shots, cancelled like any shot if the monster
  // comes too close or goes out of sight (design.md, Ranged attacks for characters).
  const attacksToKill = Math.ceil(monster.hp / normalAttackDamage(character));
  const count = Math.min(attacksToKill, character.stats.actions);
  // Attacks target a hex: the one the monster stands on now, at the end of
  // the turn. If it moves away before the next turn, they are cancelled,
  // unless another monster has stepped onto the hex by then.
  return Array.from({ length: count }, () => ({ type: "attack", target: monster.position }) as const);
}

/**
 * A character that isn't on the map yet enters the room, which costs no
 * action (issue #390): it is placed on its planned start hex (`placement`,
 * the plan's first action) if that is still possible, and otherwise on the
 * first free one. A placement that can't be carried out is cancelled, and
 * the character is placed automatically, as without one. Returns whether
 * the character is on the map now.
 */
function enterTheRoom(
  state: GameState,
  characterId: CharacterId,
  placement: Extract<PlannedAction, { type: "place" }> | undefined,
  emit: Emit,
): boolean {
  if (placement) {
    const problem = placementProblem(state, placement.hex);
    if (problem === null) {
      emit({ type: "placed", characterId, position: placement.hex });
      return true;
    }
    emit({ type: "planCancelled", characterId, action: 0, reason: problem });
  }

  const free = state.map.startHexes.find((h) => isFree(state, h));
  emit(free ? { type: "placed", characterId, position: free } : { type: "notPlaced", characterId });
  return free !== undefined;
}

function placementProblem(state: GameState, h: Hex): CancelReason | null {
  if (!isStartHex(state.map, h)) return "not a start hex";
  if (!isFree(state, h)) return "hex taken";
  return null;
}

/**
 * One action of a character that is on the map. `state` is the state now;
 * `waiting` the abilities that were on cooldown at the start of the turn and
 * that no focus has readied since (see `abilityNotReady`).
 */
function carryOutAction(
  state: GameState,
  waiting: Set<AbilityId>,
  characterId: CharacterId,
  position: Hex,
  action: PlannedAction,
  index: number,
  emit: Emit,
) {
  const cancel = (reason: CancelReason) => emit({ type: "planCancelled", characterId, action: index, reason });
  const actor = { kind: "character", id: characterId } as const;

  switch (action.type) {
    case "place":
      return cancel("already placed");

    case "move": {
      // Up to the character's movement in hexes, along the shortest free
      // path now; all or nothing (design.md, Moving more than 1 hex).
      const { movement } = state.characters.find((c) => c.id === characterId)!.stats;
      if (distance(position, action.to) > movement || hexEquals(position, action.to)) {
        return cancel(movement === 1 ? "not a neighbour" : "out of range");
      }
      if (!isOnMap(state.map, action.to)) return cancel("not on the map");
      if (isClosedDoor(state, action.to)) return cancel("door closed");
      if (isCreatedWall(state, action.to)) return cancel("created wall");
      if (!isFree(state, action.to)) return cancel("hex taken");
      const path = freeMovePath(state, position, action.to, movement);
      if (!path) return cancel("path blocked");
      // One event per hex, so the preview and the playback show each step.
      let from = position;
      for (const to of path) {
        emit({ type: "moved", actor, from, to });
        from = to;
      }
      return;
    }

    case "attack":
    case "heavyStrike": {
      const ability = action.type === "heavyStrike" ? action.type : undefined;
      const notReady = ability && abilityNotReady(state, waiting, characterId, ability);
      if (notReady) return cancel(notReady);
      const character = state.characters.find((c) => c.id === characterId)!;
      // A ranger's attack is a shot (design.md, Ranged attacks for
      // characters): within its range, in line of sight, for its full attack damage.
      if (!ability && shoots(character)) {
        const problem = shotProblem(state, position, action.target, attackRange(character));
        if (problem) return cancel(problem);
        return attackMonsters(state, characterId, [monsterAt(state, action.target)!], character.stats.attackDamage, undefined, emit);
      }
      // A cancelled heavy strike wasn't carried out, so its cooldown doesn't start.
      if (!areNeighbours(position, action.target)) return cancel("not a neighbour");
      const monster = monsterAt(state, action.target);
      if (!monster) return cancel("target gone");
      const damage = meleeDamage(character) * (ability === "heavyStrike" ? HEAVY_STRIKE_DAMAGE_MULTIPLIER : 1);
      return attackMonsters(state, characterId, [monster], damage, ability, emit);
    }

    case "pinningShot": {
      const notReady = abilityNotReady(state, waiting, characterId, "pinningShot");
      if (notReady) return cancel(notReady);
      // Cancelled like a normal shot, without starting the cooldown (design.md, Pinning shot).
      const character = state.characters.find((c) => c.id === characterId)!;
      const problem = shotProblem(state, position, action.target, attackRange(character));
      if (problem) return cancel(problem);
      const monster = monsterAt(state, action.target)!;
      const damage = character.stats.attackDamage;
      attackMonsters(state, characterId, [monster], damage, "pinningShot", emit);
      // If it survives, it is frozen, with frost wave's rules (design.md, Frost wave).
      if (monster.hp - damage > 0) emit({ type: "frozen", characterId, monsterIds: [monster.id], ability: "pinningShot" });
      return;
    }

    case "piercingShot": {
      const notReady = abilityNotReady(state, waiting, characterId, "piercingShot");
      if (notReady) return cancel(notReady);
      const character = state.characters.find((c) => c.id === characterId)!;
      const length = piercingShotLength(character.abilityUpgrades);
      if (!piercingDirection(position, action.target, length)) return cancel("not in line");
      // Every monster on the line, at the same time; with none it is
      // cancelled, without starting the cooldown (design.md, Piercing shot).
      const monsters = monstersIn(state, piercingShotHexes(state, position, action.target, length));
      if (monsters.length === 0) return cancel("no monster in area");
      return attackMonsters(state, characterId, monsters, character.stats.attackDamage, "piercingShot", emit);
    }

    case "charge": {
      const notReady = abilityNotReady(state, waiting, characterId, "charge");
      if (notReady) return cancel(notReady);
      // All or nothing (design.md, Charge): a charge that can't reach its
      // monster isn't carried out at all, so its cooldown doesn't start.
      const character = state.characters.find((c) => c.id === characterId)!;
      const maxDistance = chargeMaxDistance(character.abilityUpgrades);
      const problem = chargeProblem(state, position, action.target, maxDistance);
      if (problem) return cancel(problem);
      const monster = monsterAt(state, action.target)!;
      const stop = chargePath(position, action.target, maxDistance)!.at(-1)!;
      emit({ type: "moved", actor, from: position, to: stop, ability: "charge" });
      // The run changes nothing about the monster or anyone's XP, so `state`
      // still says all the attack needs.
      return attackMonsters(state, characterId, [monster], meleeDamage(character), "charge", emit);
    }

    case "cleave": {
      const notReady = abilityNotReady(state, waiting, characterId, "cleave");
      if (notReady) return cancel(notReady);
      // Every monster next to the character now (design.md, Cleave). With
      // none, it isn't carried out at all, so its cooldown doesn't start.
      const monsters = state.monsters.filter((m) => m.hp > 0 && areNeighbours(position, m.position));
      if (monsters.length === 0) return cancel("no monster adjacent");
      const character = state.characters.find((c) => c.id === characterId)!;
      return attackMonsters(state, characterId, monsters, meleeDamage(character), "cleave", emit);
    }

    case "stun": {
      const notReady = abilityNotReady(state, waiting, characterId, "stun");
      if (notReady) return cancel(notReady);
      // A cancelled stun wasn't carried out, so its cooldown doesn't start.
      if (!areNeighbours(position, action.target)) return cancel("not a neighbour");
      const monster = monsterAt(state, action.target);
      if (!monster) return cancel("target gone");
      const character = state.characters.find((c) => c.id === characterId)!;
      emit({ type: "stunned", characterId, monsterId: monster.id });
      emit({ type: "cooldownStarted", characterId, ability: "stun", turns: abilityCooldown("stun", character.abilityUpgrades) });
      // Being stunned wakes a monster, like being attacked (design.md, Stun):
      // it skips its next turn as an awake monster, not one it would have
      // slept through anyway.
      if (monster.asleep) emit({ type: "monstersWoke", monsterIds: [monster.id] });
      return;
    }

    case "taunt": {
      const notReady = abilityNotReady(state, waiting, characterId, "taunt");
      if (notReady) return cancel(notReady);
      // Every living monster within range that the character can see now
      // (design.md, Taunt). Only walls, pillars, closed doors and created
      // walls block the view, as for a meteor: it is a shout, not a shot.
      const character = state.characters.find((c) => c.id === characterId)!;
      const range = tauntRange(character.abilityUpgrades);
      const monsters = state.monsters.filter(
        (m) => m.hp > 0 && distance(position, m.position) <= range && inLooseLineOfSight(state, position, m.position),
      );
      if (monsters.length === 0) return cancel("no monster in area");
      for (const monster of monsters) emit({ type: "taunted", characterId, monsterId: monster.id });
      abilityUsed(state, characterId, "taunt", emit);
      // A taunt wakes a monster, like an attack (design.md, Taunt).
      const asleep = monsters.filter((m) => m.asleep).map((m) => m.id);
      if (asleep.length > 0) emit({ type: "monstersWoke", monsterIds: asleep });
      return;
    }

    case "leap": {
      const notReady = abilityNotReady(state, waiting, characterId, "leap");
      if (notReady) return cancel(notReady);
      // All or nothing (design.md, Leap): a leap that can't land isn't
      // carried out at all, so its cooldown doesn't start.
      const character = state.characters.find((c) => c.id === characterId)!;
      const problem = leapProblem(state, position, action.target, leapMaxDistance(character.abilityUpgrades));
      if (problem) return cancel(problem);
      emit({ type: "moved", actor, from: position, to: action.target, ability: "leap" });
      emit({ type: "cooldownStarted", characterId, ability: "leap", turns: abilityCooldown("leap", character.abilityUpgrades) });
      return;
    }

    case "fireball": {
      const notReady = abilityNotReady(state, waiting, characterId, "fireball");
      if (notReady) return cancel(notReady);
      // A cancelled fireball wasn't cast, so it uses no charge (design.md, Fireball).
      const character = state.characters.find((c) => c.id === characterId)!;
      const maxDistance = fireballMaxDistance(character.abilityUpgrades);
      const problem = fireballProblem(state, position, action.target, maxDistance);
      if (problem) return cancel(problem);
      // Spells use the full attack damage, and never hurt characters.
      const monsters = monstersIn(state, fireballArea(action.target));
      return attackMonsters(state, characterId, monsters, character.stats.attackDamage, "fireball", emit);
    }

    case "volley": {
      const notReady = abilityNotReady(state, waiting, characterId, "volley");
      if (notReady) return cancel(notReady);
      // A cancelled volley doesn't start the cooldown (design.md, Volley).
      const character = state.characters.find((c) => c.id === characterId)!;
      const problem = volleyProblem(state, position, action.target, attackRange(character));
      if (problem) return cancel(problem);
      // Never hurts characters, like a fireball.
      const monsters = monstersIn(state, fireballArea(action.target));
      return attackMonsters(state, characterId, monsters, character.stats.attackDamage, "volley", emit);
    }

    case "teleport": {
      const notReady = abilityNotReady(state, waiting, characterId, "teleport");
      if (notReady) return cancel(notReady);
      // All or nothing (design.md, Teleport): a teleport to a taken hex
      // isn't carried out at all, so its cooldown doesn't start.
      const problem = teleportProblem(state, position, action.target);
      if (problem) return cancel(problem);
      emit({ type: "moved", actor, from: position, to: action.target, ability: "teleport" });
      return abilityUsed(state, characterId, "teleport", emit);
    }

    case "meteor": {
      const notReady = abilityNotReady(state, waiting, characterId, "meteor");
      if (notReady) return cancel(notReady);
      // A cancelled meteor wasn't cast, so it uses no charge (design.md, Meteor).
      const problem = meteorProblem(state, position, action.target);
      if (problem) return cancel(problem);
      const character = state.characters.find((c) => c.id === characterId)!;
      const hits = meteorHits(state, action.target, character.stats.attackDamage);
      return hitMonsters(state, characterId, hits, "meteor", emit);
    }

    case "trap": {
      const notReady = abilityNotReady(state, waiting, characterId, "trap");
      if (notReady) return cancel(notReady);
      // Only on a free hex next to the ranger; a cancelled trap doesn't start
      // the cooldown (design.md, Trap).
      if (!areNeighbours(position, action.target)) return cancel("not a neighbour");
      if (!isOnMap(state.map, action.target)) return cancel("not on the map");
      if (isClosedDoor(state, action.target)) return cancel("door closed");
      if (isCreatedWall(state, action.target)) return cancel("created wall");
      // Another ranger's trap there counts as taken too: one trap per hex.
      const trapThere = trapAt(state, action.target);
      if (!isFree(state, action.target) || (trapThere && trapThere.characterId !== characterId)) return cancel("hex taken");
      emit({ type: "trapSet", characterId, hex: action.target });
      return abilityUsed(state, characterId, "trap", emit);
    }

    case "createWall": {
      const notReady = abilityNotReady(state, waiting, characterId, "createWall");
      if (notReady) return cancel(notReady);
      if (!areNeighbours(position, action.target)) return cancel("not a neighbour");
      // Only on free hexes: someone standing there leaves a gap (design.md, Create wall).
      const hexes = lineFrom(state, position, action.target, CREATED_WALL_LENGTH).filter((h) => isFree(state, h));
      // A cancelled create wall doesn't start the cooldown.
      if (hexes.length === 0) return cancel("no free hex");
      emit({ type: "wallCreated", characterId, hexes, turns: CREATED_WALL_TURNS });
      return abilityUsed(state, characterId, "createWall", emit);
    }

    case "frostWave": {
      const notReady = abilityNotReady(state, waiting, characterId, "frostWave");
      if (notReady) return cancel(notReady);
      if (!areNeighbours(position, action.target)) return cancel("not a neighbour");
      const character = state.characters.find((c) => c.id === characterId)!;
      const line = lineFrom(state, position, action.target, frostWaveLength(character.abilityUpgrades));
      const monsters = monstersIn(state, line);
      // A cancelled frost wave uses no charge and doesn't start the cooldown.
      if (monsters.length === 0) return cancel("no monster in area");
      const damage = character.stats.attackDamage;
      attackMonsters(state, characterId, monsters, damage, "frostWave", emit);
      // The ones that survive are frozen (design.md, Frost wave).
      const survivors = monsters.filter((m) => m.hp - damage > 0).map((m) => m.id);
      if (survivors.length > 0) emit({ type: "frozen", characterId, monsterIds: survivors });
      return;
    }

    case "recall": {
      const notReady = abilityNotReady(state, waiting, characterId, "recall");
      if (notReady) return cancel(notReady);
      // A cancelled recall doesn't start its cooldown (design.md, Recall).
      if (!anyMonsterAwake(state)) return cancel("no monsters awake");
      const character = state.characters.find((c) => c.id === characterId)!;
      const abilities = usedCharges(character);
      if (abilities.length === 0) return cancel("no charges used");
      emit({ type: "chargesRecalled", characterId, abilities });
      return abilityUsed(state, characterId, "recall", emit);
    }

    case "focus": {
      const notReady = abilityNotReady(state, waiting, characterId, "focus");
      if (notReady) return cancel(notReady);
      // It shortens the cooldowns running now, also one started earlier in
      // this turn. A cancelled focus doesn't start its cooldown (design.md, Focus).
      // A spell whose wait it takes to 0 can be used later in this turn, also
      // one used earlier in it (issue #447): a cooldown that is at 0 now but
      // was running at the start of the turn only blocked this turn.
      const character = state.characters.find((c) => c.id === characterId)!;
      const abilities = abilitiesOnCooldown(character, waiting);
      if (abilities.length === 0) return cancel("nothing on cooldown");
      for (const ability of abilities) if ((character.cooldowns[ability] ?? 0) === 0) waiting.delete(ability);
      emit({ type: "cooldownsShortened", characterId, abilities });
      return abilityUsed(state, characterId, "focus", emit);
    }

    case "healingTouch": {
      const notReady = abilityNotReady(state, waiting, characterId, "healingTouch");
      if (notReady) return cancel(notReady);
      // A cancelled heal doesn't start the cooldown (design.md, The healer).
      const target = healTarget(state, characterId, position, action.target);
      if (typeof target === "string") return cancel(target);
      // A heal planned just in case costs nothing (design.md, Healing touch).
      if (target.hp >= target.stats.hitPoints) return cancel("full hit points");
      const character = state.characters.find((c) => c.id === characterId)!;
      const healed = healAmount(target, healingPower(character));
      emit({ type: "healed", characterId, targetId: target.id, healed, ability: "healingTouch" });
      return abilityUsed(state, characterId, "healingTouch", emit);
    }

    case "revive": {
      const notReady = abilityNotReady(state, waiting, characterId, "revive");
      if (notReady) return cancel(notReady);
      // A cancelled revive uses no charge (design.md, Revive).
      if (!areNeighbours(position, action.hex)) return cancel("not a neighbour");
      const target = state.characters.find((c) => c.id === action.target);
      if (!target || target.hp > 0) return cancel("not dead");
      if (!isOnMap(state.map, action.hex)) return cancel("not on the map");
      if (isClosedDoor(state, action.hex)) return cancel("door closed");
      if (isCreatedWall(state, action.hex)) return cancel("created wall");
      if (!isFree(state, action.hex)) return cancel("hex taken");
      const hp = Math.ceil(target.stats.hitPoints / 2);
      emit({ type: "revived", characterId, targetId: target.id, position: action.hex, hp });
      return abilityUsed(state, characterId, "revive", emit);
    }

    case "groupHeal": {
      const notReady = abilityNotReady(state, waiting, characterId, "groupHeal");
      if (notReady) return cancel(notReady);
      // Every living character on the map that is hurt; with none it is
      // cancelled, without starting the cooldown (design.md, Group heal).
      const hurt = state.characters.filter((c) => c.hp > 0 && c.position !== null && c.hp < c.stats.hitPoints);
      if (hurt.length === 0) return cancel("nobody hurt");
      const power = healingPower(state.characters.find((c) => c.id === characterId)!);
      for (const target of hurt) {
        emit({ type: "healed", characterId, targetId: target.id, healed: healAmount(target, power), ability: "groupHeal" });
      }
      return abilityUsed(state, characterId, "groupHeal", emit);
    }

    case "ward": {
      const notReady = abilityNotReady(state, waiting, characterId, "ward");
      if (notReady) return cancel(notReady);
      // Not cancelled at full hit points: a shield is useful on anyone (design.md, Ward).
      const target = healTarget(state, characterId, position, action.target);
      if (typeof target === "string") return cancel(target);
      const character = state.characters.find((c) => c.id === characterId)!;
      emit({ type: "warded", characterId, targetId: target.id, shield: wardShield(healingPower(character)) });
      return abilityUsed(state, characterId, "ward", emit);
    }

    case "renew": {
      const notReady = abilityNotReady(state, waiting, characterId, "renew");
      if (notReady) return cancel(notReady);
      // Not cancelled at full hit points: it can be cast before the fight (design.md, Renew).
      const target = healTarget(state, characterId, position, action.target);
      if (typeof target === "string") return cancel(target);
      // The healing power now counts; a later upgrade doesn't change a running renew.
      const character = state.characters.find((c) => c.id === characterId)!;
      emit({ type: "renewStarted", characterId, targetId: target.id, turns: renewTurns(healingPower(character)) });
      return abilityUsed(state, characterId, "renew", emit);
    }

    case "protect": {
      const notReady = abilityNotReady(state, waiting, characterId, "protect");
      if (notReady) return cancel(notReady);
      // A cancelled protect wasn't carried out, so its cooldown doesn't start.
      if (!areNeighbours(position, action.target)) return cancel("not a neighbour");
      // A living ally on the map: never the character itself, which isn't next to itself.
      const ally = state.characters.find((c) => c.hp > 0 && c.position !== null && hexEquals(c.position, action.target));
      if (!ally) return cancel("no ally");
      const character = state.characters.find((c) => c.id === characterId)!;
      emit({ type: "protected", characterId, allyId: ally.id });
      emit({ type: "cooldownStarted", characterId, ability: "protect", turns: abilityCooldown("protect", character.abilityUpgrades) });
      return;
    }

    case "openDoor": {
      if (!areNeighbours(position, action.door)) return cancel("not a neighbour");
      // Already opened, for example by another character earlier in the cycle.
      if (!isClosedDoor(state, action.door)) return cancel("no closed door");
      emit({ type: "doorOpened", characterId, position: action.door });
      wakeRoom(state, action.door, emit);
      return;
    }
  }
}

/**
 * Why a character can't use an ability now, or `undefined` when it can: it
 * doesn't have it, it is a spell without charges left, it was on cooldown at
 * the start of the turn and no focus has readied it since (`waiting`), or it
 * was used earlier in this turn and its cooldown is still running (`state`).
 * A focus can take that cooldown back to 0, and then the ability can be used
 * again (issue #447).
 */
function abilityNotReady(
  state: GameState,
  waiting: ReadonlySet<AbilityId>,
  characterId: CharacterId,
  ability: AbilityId,
): CancelReason | undefined {
  const character = state.characters.find((c) => c.id === characterId)!;
  if (!character.abilities.includes(ability)) return "no ability";
  if (ABILITIES[ability].charges !== undefined && chargesLeft(character, ability) === 0) return "no charges";
  if (waiting.has(ability) || (character.cooldowns[ability] ?? 0) > 0) return "not ready";
  return undefined;
}

/**
 * A character attacks one or more monsters at the same time, each for
 * `damage`, with an ability or without (see `hitMonsters`). Only a cleave
 * and the spells on an area hit more than one (design.md, Cleave and Spells).
 */
function attackMonsters(
  state: GameState,
  characterId: CharacterId,
  monsters: readonly MonsterState[],
  damage: number,
  ability: AbilityId | undefined,
  emit: Emit,
) {
  hitMonsters(state, characterId, monsters.map((monster) => ({ monster, damage })), ability, emit);
}

/**
 * A character hits one or more monsters at the same time, each for its own
 * damage, as a meteor does (design.md, Meteor): first every hit, then the
 * ability's cooldown or charge, and then for each monster its death and the
 * XP for it, or waking it up.
 */
function hitMonsters(
  state: GameState,
  characterId: CharacterId,
  hits: readonly { monster: MonsterState; damage: number }[],
  ability: AbilityId | undefined,
  emit: Emit,
  /** False for a trap going off: the ranger set it on an earlier turn, and its cooldown started then. */
  usesAbility = true,
) {
  // The XP of each kill depends on the XP gained before it (a character
  // gains no more than its max level needs), so this follows the events.
  let current = state;
  const emitHere = (event: GameEvent) => {
    emit(event);
    current = applyEvent(current, event);
  };
  const attacker = { kind: "character", id: characterId } as const;
  for (const { monster, damage } of hits) {
    const target = { kind: "monster", id: monster.id } as const;
    emitHere({ type: "attacked", attacker, target, damage, ...(ability && { ability }) });
  }
  if (ability !== undefined && usesAbility) abilityUsed(state, characterId, ability, emitHere);
  for (const { monster } of hits.filter(({ monster, damage }) => monster.hp - damage <= 0)) {
    emitHere({ type: "died", who: { kind: "monster", id: monster.id } });
    gainXp(current, monster, emitHere);
  }
  // Being attacked wakes any monster (design.md, Guards and alert range).
  const woken = hits
    .filter(({ monster, damage }) => monster.asleep && monster.hp - damage > 0)
    .map(({ monster }) => monster.id);
  if (woken.length > 0) emitHere({ type: "monstersWoke", monsterIds: woken });
}

/**
 * A character carried out an ability: its cooldown starts, if it has one,
 * and a spell with charges uses one (design.md, Spells).
 */
function abilityUsed(state: GameState, characterId: CharacterId, ability: AbilityId, emit: Emit) {
  const character = state.characters.find((c) => c.id === characterId)!;
  // A fully upgraded focus has a cooldown of 0: nothing to start (design.md, Focus).
  const turns = abilityCooldown(ability, character.abilityUpgrades);
  if (turns > 0) emit({ type: "cooldownStarted", characterId, ability, turns });
  if (ABILITIES[ability].charges !== undefined) emit({ type: "chargeUsed", characterId, ability });
}

/**
 * A door was just opened (`state` is from before that), with every door hex
 * joined to it: every sleeping
 * monster in the room the door now opens onto wakes up. That room is
 * worked out with the door open, so it includes the rooms on both sides.
 * Monsters on guard ignore doors: they wait for a character to come close.
 */
function wakeRoom(state: GameState, door: Hex, emit: Emit) {
  const opened = doorAround(state.map, door);
  const closedDoors = state.closedDoors.filter((d) => !opened.has(hexKey(d)));
  const room = roomAround(state.map, closedDoors, door);
  const monsterIds = state.monsters
    .filter((m) => m.asleep && m.hp > 0 && room.has(hexKey(m.position)))
    .filter((m) => MONSTER_TYPES[m.type].alertRange === undefined)
    .map((m) => m.id);
  if (monsterIds.length > 0) emit({ type: "monstersWoke", monsterIds });
}

/**
 * The start of the turn of a monster that is asleep: if its type has an
 * alert range and a character on the map is within that range, in a straight
 * line (walls, pillars and closed doors don't matter), it wakes up
 * (design.md, Guards and alert range).
 */
function checkAlert(state: GameState, monsterId: MonsterId, emit: Emit) {
  const monster = state.monsters.find((m) => m.id === monsterId)!;
  const range = MONSTER_TYPES[monster.type].alertRange;
  if (monster.hp === 0 || range === undefined) return;
  const seen = state.characters.some(
    (c) => c.hp > 0 && c.position !== null && distance(c.position, monster.position) <= range,
  );
  if (seen) emit({ type: "monstersWoke", monsterIds: [monsterId] });
}

/**
 * One action of a monster. It decides anew for every action, so it can for
 * example move next to its target and then attack it. Returns `false` when it
 * waits, or set off a trap and loses the rest of its actions (design.md, Trap).
 */
function monsterAction(state: GameState, monsterId: MonsterId, emit: Emit): boolean {
  const monster = state.monsters.find((m) => m.id === monsterId)!;
  const actor = { kind: "monster", id: monsterId } as const;
  const action = decideMonsterAction(state, monsterId);

  switch (action.type) {
    case "wait":
      return false;
    case "move": {
      const moved = { type: "moved", actor, from: monster.position, to: action.to } as const;
      emit(moved);
      // A monster doesn't know about traps: the first one that steps on a
      // trap sets it off, and loses the rest of its actions (design.md, Trap).
      const trap = trapAt(state, action.to);
      if (!trap) return true;
      const after = applyEvent(state, moved);
      emit({ type: "trapTriggered", characterId: trap.characterId, monsterId });
      // The ranger's attack damage now; it works also when the ranger is dead.
      const ranger = after.characters.find((c) => c.id === trap.characterId)!;
      const hit = { monster: after.monsters.find((m) => m.id === monsterId)!, damage: ranger.stats.attackDamage * TRAP_DAMAGE_MULTIPLIER };
      hitMonsters(after, trap.characterId, [hit], "trap", emit, false);
      return false;
    }
    case "attack": {
      hitCharacter(state, actor, action.target, monsterStats(monster.type, state.difficulty).attackDamage, emit);
      return true;
    }
  }
}

/**
 * An attack on a character, for `damage` before its block takes damage off
 * (design.md, Block) and its ward's shield takes the rest it can (design.md,
 * Ward), and its death if it brings the character to 0 hit points.
 * Characters are only ever attacked by monsters.
 *
 * An attack on a protected ally hits its protector instead, as long as the
 * protector is alive and next to the ally now (design.md, Protect): then
 * the protector's block and shield count, not the ally's.
 */
function hitCharacter(state: GameState, attacker: Actor, aimedAt: CharacterId, damage: number, emit: Emit) {
  const protector = protectorOf(state, aimedAt);
  const characterId = protector?.id ?? aimedAt;
  const character = state.characters.find((c) => c.id === characterId)!;
  const hit = blockAttack(character, damage);
  const absorbed = Math.min(character.ward?.shield ?? 0, hit.damage);
  const taken = hit.damage - absorbed;
  const target = { kind: "character", id: characterId } as const;
  emit({
    type: "attacked",
    attacker,
    target,
    damage: taken,
    ...(hit.blocked > 0 && { blocked: hit.blocked }),
    ...(protector && { protecting: aimedAt }),
    ...(absorbed > 0 && { absorbed }),
  });
  if (character.hp - taken <= 0) {
    emit({ type: "died", who: target });
    // A dead character has no turns left to count its wall down, so the wall goes with it.
    if (state.createdWalls?.some((w) => w.characterId === characterId)) emit({ type: "wallRemoved", characterId });
  }
  // Any attack starts regen, also one that was blocked completely; another
  // one while it runs sets it back to the full duration (design.md, Regen).
  else if (character.abilities.includes("regen")) {
    emit({ type: "regenStarted", characterId, turns: regenTurns(character.abilityUpgrades) });
  }
}

/** The living character next to `characterId` that protects it now, if any (design.md, Protect). */
export function protectorOf(state: GameState, characterId: CharacterId): CharacterState | undefined {
  const ally = state.characters.find((c) => c.id === characterId)!;
  if (ally.protectedBy === undefined || ally.position === null) return undefined;
  const protector = state.characters.find((c) => c.id === ally.protectedBy);
  if (!protector || protector.hp === 0 || protector.position === null) return undefined;
  return areNeighbours(protector.position, ally.position) ? protector : undefined;
}

/**
 * A monster died: every character in the game gains its XP, alive or dead,
 * placed or not, but never more than its max level needs (design.md,
 * Rewards). The full XP is the type's, times the difficulty's multiplier;
 * each character gets less of it the more often it killed this monster
 * before (design.md, Diminishing returns). Only characters that gain
 * something are in the event.
 */
function gainXp(state: GameState, monster: MonsterState, emit: Emit) {
  const fullXp = monsterXp(monster.type, state.difficulty);
  const gains = state.characters
    .map((c) => {
      const xp = xpAfterKills(fullXp, c.earlierKills[monster.id] ?? 0);
      return { characterId: c.id, xp: Math.min(xp, c.maxXpGain - c.xpGained) };
    })
    .filter((g) => g.xp > 0);
  if (gains.length > 0) emit({ type: "xpGained", gains });
}

type Emit = (event: GameEvent) => void;
