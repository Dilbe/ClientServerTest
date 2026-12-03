// The rules for all the healer's heals (design.md, The healer, Abilities).
//
// Healing touch, renew and ward target a character, not a hex: attacks
// target a hex because monsters move, but a heal follows the ally it was
// meant for, also when that ally moved in its own turn. The target must be
// next to the healer when the heal is carried out, or be the healer itself.
// A heal never goes above the target's max hit points.
//
// Planning (issue #451): a heal can be planned on the hex an ally stands on
// now, and on the hex the ally's own plan leaves it on. Both plan the same
// action, a heal on that character; the preview shows where it stands when
// the heal is carried out, and whether it is next to the healer then.

import type { CancelReason } from "./events.ts";
import type { CharacterId, CharacterState, GameState } from "./game-state.ts";
import { areNeighbours, hexEquals, type Hex } from "./hex.ts";
import { stateAfterPlan } from "./planning.ts";
import type { Plans } from "./turn.ts";

/** The healer's healing power: 0 for a character without it (design.md, The healer). */
export function healingPower(character: CharacterState): number {
  return character.stats.healingPower ?? 0;
}

/** The hit points a heal of `amount` restores: never above the target's max hit points. */
export function healAmount(target: CharacterState, amount: number): number {
  return Math.max(0, Math.min(amount, target.stats.hitPoints - target.hp));
}

/**
 * The character a heal by `healerId`, standing on `position`, can target
 * now, or why it can't: the target has to be a living character on the map
 * (of any player), next to `position` or the healer itself.
 */
export function healTarget(
  state: GameState,
  healerId: CharacterId,
  position: Hex,
  targetId: CharacterId,
): CharacterState | CancelReason {
  const target = state.characters.find((c) => c.id === targetId);
  if (!target || target.hp === 0 || target.position === null) return "no ally";
  if (target.id !== healerId && !areNeighbours(position, target.position)) return "not a neighbour";
  return target;
}

/**
 * The characters a heal by `healerId` can be planned on from hex `h`
 * (design.md, The healer, Planning), with the healer standing on `position`,
 * where its plan so far leaves it. On that hex: the healer itself. On a hex
 * next to it: every other living character on the map that stands there
 * now, or that its own plan in `plans` leaves there. Whether it really
 * stands next to the healer when the heal is carried out is up to the
 * preview. Empty on any other hex.
 */
export function healCandidates(
  state: GameState,
  plans: Plans,
  healerId: CharacterId,
  position: Hex,
  h: Hex,
): CharacterState[] {
  const healer = state.characters.find((c) => c.id === healerId);
  if (!healer) return [];
  if (hexEquals(position, h)) return [healer];
  if (!areNeighbours(position, h)) return [];
  return state.characters.filter((c) => {
    if (c.id === healerId || c.hp === 0 || c.position === null) return false;
    if (hexEquals(c.position, h)) return true;
    const plan = plans.get(c.id);
    if (!plan || plan.length === 0) return false;
    const planned = stateAfterPlan(state, c.id, plan).characters.find((p) => p.id === c.id)!.position;
    return planned !== null && hexEquals(planned, h);
  });
}
