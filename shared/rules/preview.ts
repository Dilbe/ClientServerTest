// The preview: what will happen with the current plans (design.md, Planning
// and Monsters; architecture.md, Keeping the client in sync).
//
// The game is deterministic, so the preview needs no rules of its own: it
// runs the same `resolveTurn` the server runs, for each upcoming turn in
// order, on a copy of the state. As long as nobody changes a plan, what it
// shows is exactly what the server will do. If a player changes a plan, the
// client simply runs the preview again.
//
// It looks one cycle ahead: every character on the track acts once, and with
// it the monsters that follow it, so every monster gets its next turn.
//
// Because every turn of the cycle is resolved with everyone's plans, the
// preview also shows which planned actions will be cancelled: for example a
// move to a hex another character will have stepped onto first, or an
// attack on a monster another character will have killed.

import { AREA_ABILITIES, type AbilityId } from "./abilities.ts";
import { applyEvent, type GameEvent } from "./events.ts";
import type { CharacterId, GameState, MonsterId } from "./game-state.ts";
import type { Hex } from "./hex.ts";
import { decideMonsterAction } from "./monsters.ts";
import { gameResult, resolveTurn, type Plan, type Plans } from "./turn.ts";

/** One previewed turn: the character whose turn fires, and what happens in it. */
export interface PreviewTurn {
  characterId: CharacterId;
  events: GameEvent[];
}

/** One action of a monster, according to the preview. */
export type MonsterStep =
  | {
      type: "attack";
      target: CharacterId;
      /** Where the target stands when it is attacked (it may have moved first). */
      targetAt: Hex;
      damage: number;
      /** What the target's block took off the damage (design.md, Block), when it did. */
      blocked?: number;
      /** The ally the attack was aimed at, when `target` protected it and took the hit (design.md, Protect). */
      protecting?: CharacterId;
      /** What the target's ward took off the damage (design.md, Ward), when it did. */
      absorbed?: number;
      kills: boolean;
    }
  | { type: "move"; from: Hex; to: Hex; target: CharacterId }
  /**
   * It set off the trap of `by` on the hex it just moved to, took `damage`,
   * and lost the rest of its actions (design.md, Trap).
   */
  | { type: "trap"; by: CharacterId; damage: number; kills: boolean };

/** What a monster does on its next turn, according to the preview. */
export type MonsterPreview =
  /** `after` is the character whose turn it acts in; `steps` its actions, in order. */
  | { type: "acts"; after: CharacterId; steps: MonsterStep[] }
  /** It is killed in the turn of `after`, without having moved or attacked first. */
  | { type: "dies"; after: CharacterId }
  /** It is stunned, and skips its turn in the turn of `after` (design.md, Stun). */
  | { type: "stunned"; after: CharacterId }
  /**
   * It is frozen on its turn in the turn of `after`, and has no one to attack
   * from where it stands, so it does nothing (design.md, Frost wave).
   */
  | { type: "frozen"; after: CharacterId }
  /** It doesn't move: no target, or no free hex brings it closer. */
  | { type: "stays" }
  /**
   * It is asleep behind a closed door, or on guard, and nothing wakes it
   * this cycle.
   */
  | { type: "asleep" };

/** A planned action that the preview says will be cancelled. */
export type PreviewCancellation = Extract<GameEvent, { type: "planCancelled" }>;

/** A monster that a planned cleave or spell hits, and the hex it stands on then. */
export interface AreaHit {
  monsterId: MonsterId;
  at: Hex;
}

/**
 * A planned heal that goes through (design.md, The healer): whom it heals,
 * by how much, and the target's hit points after it.
 */
export interface PreviewHeal {
  ability: AbilityId;
  targetId: CharacterId;
  healed: number;
  hpAfter: number;
}

export interface Preview {
  turns: PreviewTurn[];
  /** For every monster that is alive now. */
  monsters: Map<MonsterId, MonsterPreview>;
  /** Every planned action that won't go through, in the order the turns fire. */
  cancellations: PreviewCancellation[];
  /**
   * For every character whose planned cleave, fireball or other ability on
   * an area goes through: the monsters each hits, or for a taunt reaches
   * (design.md, Cleave, Fireball and Taunt). Monsters may move
   * into the area, or out of it, before the character's turn, so this can
   * differ from who is there now.
   */
  areaHits: Map<CharacterId, Partial<Record<AbilityId, AreaHit[]>>>;
  /** For every character whose planned heals go through: what each heals, in order. */
  heals: Map<CharacterId, PreviewHeal[]>;
  /**
   * For every character whose turn the preview reaches: where every
   * character on the map stands when that turn fires. A heal follows its
   * target, so the map draws it to where the target stands then, also when
   * the heal is cancelled (design.md, The healer; issue #451). Only the
   * character whose turn it is moves in its turn, so for the others this is
   * also where they stand when its heals are carried out.
   */
  positionsAtTurn: Map<CharacterId, Map<CharacterId, Hex>>;
}

/**
 * Resolves the upcoming turns in `turnOrder` (soonest first, as the server's
 * "next turns" lists them) with the given plans. Stops when the game ends; a
 * character that dies before its turn is skipped, as the server would.
 */
export function previewCycle(state: GameState, turnOrder: readonly CharacterId[], plans: Plans): Preview {
  const turns: PreviewTurn[] = [];
  const monsters = new Map<MonsterId, MonsterPreview>();
  for (const m of state.monsters) if (m.hp > 0) monsters.set(m.id, { type: m.asleep ? "asleep" : "stays" });
  const cancellations: PreviewCancellation[] = [];
  const areaHits = new Map<CharacterId, Partial<Record<AbilityId, AreaHit[]>>>();
  const heals = new Map<CharacterId, PreviewHeal[]>();
  const positionsAtTurn = new Map<CharacterId, Map<CharacterId, Hex>>();
  /** The monsters whose next turn is known: their first event in the cycle decides. */
  const known = new Set<MonsterId>();

  let current = state;
  for (const characterId of turnOrder) {
    if (gameResult(current) !== null) break;
    if (!current.track.some((s) => s.characterId === characterId)) continue; // Died this cycle.
    positionsAtTurn.set(
      characterId,
      new Map(current.characters.flatMap((c) => (c.position === null ? [] : [[c.id, c.position] as const]))),
    );
    const { events } = resolveTurn(current, characterId, plans);
    turns.push({ characterId, events });
    /** The steps of the monsters whose next turn is this one. */
    const actingNow = new Map<MonsterId, MonsterStep[]>();

    // Walk through the events one by one, so each monster's action can be
    // looked at in the state the monster saw when it decided.
    for (const event of events) {
      if (event.type === "planCancelled") cancellations.push(event);
      const { ability } = event.type === "attacked" ? event : {};
      if (event.type === "attacked" && ability && AREA_ABILITIES.includes(ability) && event.attacker.kind === "character") {
        const monster = current.monsters.find((m) => m.id === event.target.id)!;
        const ofCharacter = areaHits.get(event.attacker.id) ?? {};
        (ofCharacter[ability] ??= []).push({ monsterId: monster.id, at: monster.position });
        areaHits.set(event.attacker.id, ofCharacter);
      }
      // The monsters a taunt reaches, shown like a cleave's hits (design.md, Taunt).
      if (event.type === "taunted") {
        const monster = current.monsters.find((m) => m.id === event.monsterId)!;
        const ofCharacter = areaHits.get(event.characterId) ?? {};
        (ofCharacter.taunt ??= []).push({ monsterId: monster.id, at: monster.position });
        areaHits.set(event.characterId, ofCharacter);
      }
      // Only the healer's own heals: a turn's healed events are all by the character whose turn it is.
      if (event.type === "healed" && event.characterId === characterId) {
        const target = current.characters.find((c) => c.id === event.targetId)!;
        const ofHealer = heals.get(characterId) ?? [];
        ofHealer.push({ ability: event.ability, targetId: event.targetId, healed: event.healed, hpAfter: target.hp + event.healed });
        heals.set(characterId, ofHealer);
      }
      // Woken up this cycle: awake, though it may not get to act before the cycle ends.
      if (event.type === "monstersWoke") for (const id of event.monsterIds) monsters.set(id, { type: "stays" });
      if (event.type === "died" && event.who.kind === "monster" && !known.has(event.who.id)) {
        known.add(event.who.id);
        monsters.set(event.who.id, { type: "dies", after: characterId });
      }
      if (event.type === "thawed" && !known.has(event.monsterId)) {
        known.add(event.monsterId);
        monsters.set(event.monsterId, { type: "frozen", after: characterId });
      }
      if (event.type === "turnSkipped" && !known.has(event.monsterId)) {
        known.add(event.monsterId);
        monsters.set(event.monsterId, { type: "stunned", after: characterId });
      }
      // A trap going off is part of the monster's turn: it moved onto it (design.md, Trap).
      if (event.type === "attacked" && event.ability === "trap" && event.attacker.kind === "character") {
        const monster = current.monsters.find((m) => m.id === event.target.id)!;
        actingNow
          .get(monster.id)
          ?.push({ type: "trap", by: event.attacker.id, damage: event.damage, kills: monster.hp - event.damage <= 0 });
      }
      const step = monsterStep(current, event);
      if (step && !known.has(step.id)) {
        known.add(step.id);
        const steps: MonsterStep[] = [];
        actingNow.set(step.id, steps);
        monsters.set(step.id, { type: "acts", after: characterId, steps });
      }
      if (step) actingNow.get(step.id)?.push(step.step);
      current = applyEvent(current, event);
    }
  }
  return { turns, monsters, cancellations, areaHits, heals, positionsAtTurn };
}

/** The monster step an event gives, if it is about a monster acting. */
function monsterStep(before: GameState, event: GameEvent): { id: MonsterId; step: MonsterStep } | undefined {
  if (event.type === "moved" && event.actor.kind === "monster") {
    // The events don't say whom the monster is after; asking the rules again
    // in the same state gives the same decision.
    const decision = decideMonsterAction(before, event.actor.id);
    if (decision.type !== "move") throw new Error("The preview doesn't match the monster's decision.");
    return { id: event.actor.id, step: { type: "move", from: event.from, to: event.to, target: decision.target } };
  }
  if (event.type === "attacked" && event.attacker.kind === "monster" && event.target.kind === "character") {
    const target = before.characters.find((c) => c.id === event.target.id)!;
    return {
      id: event.attacker.id,
      step: {
        type: "attack",
        target: target.id,
        targetAt: target.position!,
        damage: event.damage,
        ...(event.blocked && { blocked: event.blocked }),
        ...(event.protecting !== undefined && { protecting: event.protecting }),
        ...(event.absorbed && { absorbed: event.absorbed }),
        kills: target.hp - event.damage <= 0,
      },
    };
  }
  return undefined;
}

/**
 * Whether a recall in `plan` would find a monster awake when it is carried
 * out, going by everyone's plans (design.md, Recall): the preview runs the
 * cycle with `plan` as the character's plan, and the recall only counts as
 * planned in vain when the preview cancels it for "no monsters awake". So a
 * door another character opens before the caster's turn, or the caster
 * itself earlier in the plan, counts. Plans may still change before the turn
 * fires; then the rules cancel the recall, without its cooldown.
 */
export function recallFindsMonsterAwake(
  state: GameState,
  turnOrder: readonly CharacterId[],
  plans: Plans,
  characterId: CharacterId,
  plan: Plan,
): boolean {
  const withPlan = new Map(plans);
  withPlan.set(characterId, plan);
  const { cancellations } = previewCycle(state, turnOrder, withPlan);
  return !cancellations.some(
    (c) => c.characterId === characterId && plan[c.action]?.type === "recall" && c.reason === "no monsters awake",
  );
}
