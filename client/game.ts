// The game screen: the hex map, the initiative track with its countdown, and
// the playback of resolved turns (design.md, Showing what happens;
// architecture.md, Keeping the client in sync).
//
// ## Staying in sync
//
// The server sends a full snapshot ("game") on every connect, and after that
// one "turn" message per resolved turn, numbered 1, 2, 3, ... If a number is
// skipped, a turn got lost and the state on screen can no longer be trusted,
// so the client asks for a new snapshot ("get-game") and ignores turns until
// it arrives. A reconnect needs nothing special: the server sends a snapshot
// anyway.
//
// ## Playback
//
// A turn arrives as a list of events at once, but the player should see them
// one by one. So the events go into a queue, and a timer takes one out every
// STEP_MS: it applies the event to the state on screen with the shared rules'
// `applyEvents` (the same function the server uses), and redraws. The map's
// tokens move smoothly because CSS animates the change (see style.css).
// The hits of a cleave are one step, so they are shown at the same time, as
// they happen in the game (design.md, Cleave).
//
// The countdown doesn't wait for the playback: it always counts down from the
// newest "next turns" the server sent.
//
// The order of the track does wait for it (issue #128). In a turn, the
// character acts first and then each of its monsters. While one of them acts,
// its chip stays at the front; after its last event, a "done" item in the
// queue slides that chip to the end of the track. A monster that does nothing
// gets its "done" right after the one before it. So the client keeps the
// order on screen itself (`trackOrder`), instead of working it out from the
// newest "next turns", which would jump ahead of the board. When the queue
// is empty, the order is the same as the rotated track again. Catching up
// (a hidden tab, a snapshot) puts the chips in place without animation.
//
// ## Pace
//
// The server fires turns on its own clock; the playback has to keep up with
// it (design.md, Showing what happens; issue #334). When a turn arrives, the
// playback gets a deadline: halfway to the next turn, so the other half is a
// quiet moment with the board up to date. Before every step, playback-pace.ts
// works out how fast to go to show what is left in the queue by then: the
// normal pace when there's time, faster when there isn't. Every duration of
// the playback is multiplied by that `pace`: the step timers here, the chip
// slides, and the CSS animations through the `--pace` variable. The deadline
// is fixed per turn: aiming for "half of what is left" again at every step
// would only ever finish just as the next turn arrives.
//
// A step never gets shorter than a minimum, because faster can't be
// followed. When even that is too slow, the turns before the newest one are
// applied at once, as catching up does, and only the newest is played back.
// A "turn" item in the queue marks where each turn starts, for that.
//
// ## Arrows
//
// Plans and the monster preview are worked out against the latest state,
// but their arrows follow the playback, per character and monster:
// - A character whose turn is still waiting in the queue keeps the plan that
//   turn used (the "done" item carries it), and loses its arrows one action
//   at a time (issue #336): each playback step of the character knows the
//   action it belongs to (turn-actions.ts works that out with the shared
//   rules), and an action's arrow goes once none of its steps are waiting
//   and its last step has been shown (`showing` is the step on screen).
//   The remaining arrows start where their action starts, worked out from
//   the turn, not where the token is now, so they don't move while the token
//   walks along them. If the client can't tell the actions apart, the used
//   plan stays until the character starts acting, and then goes at once.
//   Its new plan is drawn once its "done" item has been played back: its
//   token is then where the latest state has it.
// - A monster's preview, and a heal's numbers, wait the same way while the
//   monster (or the healer or its target) has a "done" item in the queue.
// So arrows come back one by one as each actor finishes, instead of all at
// once when the whole queue is empty.
//
// The slide is a "FLIP" animation: note where every chip is (First), put
// them in the new order (Last), move each chip back to where it was with a
// CSS transform (Invert), and let the browser animate the transform away
// (Play). The list itself only changes once, and every chip stays the same
// element, so tapping a chip keeps working while it moves (issue #73).
//
// ## Planning
//
// The player plans by tapping the map (design.md, Planning and Mobile). A
// plan is a list of actions, as many as the character's actions stat, and
// each tap adds one. The hexes that make sense for the next action are
// highlighted, seen from where the actions planned so far leave the
// character: the free start hexes before it is placed, and afterwards its
// free neighbours (move) and its neighbours with a monster (attack). When
// the plan is full, a tap replaces its last action. Attacks target a hex,
// not a monster: they hit whichever monster stands there when the turn
// fires.
//
// A tap never takes an action back; only the buttons do: "Undo last action"
// and "Clear all actions" (issue #91). A monster can be attacked more than
// once in a turn, so tapping a monster that is already attacked adds another
// attack while the plan has room. When the plan is full, that tap changes
// nothing and only shows a short hint. (It used to take the attacks back,
// which players did by accident without noticing.)
//
// A tap plans the obvious action for the hex as it is now. Pressing and
// holding a hex, or right-clicking it, opens the action menu (design.md,
// The action menu) with every action that fits the hex, also the ones a tap
// can't plan: a move onto a hex that is taken now (it may be free by the
// time the turn fires), an attack on a hex where no monster stands yet, and
// the abilities: heavy strike, stun, charge and cleave. An ability that fits
// but can't be planned now (on cooldown, or already in the plan) is greyed
// out with the reason, worked out by the same shared function the server
// checks plans with. So is an ability that doesn't fit this hex, and on a
// hex where nothing fits, a greyed-out first line says why: the menu opens
// on every hex, so it never seems broken (issue #231). Choosing an entry
// adds it to the plan like a tap; a tap
// outside the menu closes it without planning anything. The preview then
// says whether the action will go through.
//
// A cleave is drawn as a ring around the hex the character will stand on,
// with a burst on every monster the preview says it will hit. A stunned
// monster has a dashed outline on the map and says "(stunned)" on the track.
//
// Every planned move, attack and door opening is drawn as a thick arrow from
// where the character will stand to the target hex, numbered when the plan
// has more than one action, so a player can see what each character will do
// and what a tap just changed.
//
// With more than one own character, the player chooses which one to plan
// for by tapping its chip on the track, or its token on the map. A tap that
// plans something always wins; only a tap that wouldn't plan anything can
// select. That never clashes in practice: a hex with a character on it is
// never a plan target. Planned positions (the dashed rings) can't be tapped
// to select, because a planned placement can sit on a start hex that is a
// target for another unplaced character.
//
// A tap that neither plans nor selects, on a monster that is on guard,
// shows that monster's alert range (design.md, Guards and alert range), and
// on a monster with a ranged attack, the hexes it can hit right now
// (design.md, Ranged attacks). Any other such tap hides it again.
//
// Plans are always worked out against the *latest* state: the snapshot plus
// every event received, also the ones still waiting to be played back. The
// playback can run a few seconds behind, and a plan is about the next turn,
// not about what the screen happens to show.
//
// A tap only sends a message; the plan on screen changes when the server's
// "plan" message comes back, the same message the other players get. So what
// a player sees is what the server has, and not what they hoped to set. With
// a round trip of tens of milliseconds, that is quick enough.
//
// ## Upgrades
//
// A player can upgrade their characters during the game on the character
// page (issue #153). Every player in the game then gets an "upgraded"
// message and applies it with the shared rules' `applyUpgrade`, as the
// server did. Planning uses it at once (the latest state); the screen shows
// it in turn with the playback, after the turns that came before it, so the
// state on screen never mixes up the order.
//
// ## The details card
//
// A card above the planning buttons shows one character or monster at a
// time, with its stats (design.md, The details card). The map is for acting
// and the track for looking: tapping any chip on the track shows it, and so
// does every tap on a token on the map, next to what the tap already does. A
// mouse shows a token while hovering over it, and a long press with a
// finger or a right click shows it without planning, next to opening the
// action menu (map-view.ts tells a long press from a tap). When
// nothing else is shown, or what was shown dies, the card shows the
// selected character. A character's card also has a line with its abilities
// and whether each is ready, on cooldown or planned (`abilitiesLine`), now
// that the abilities have no buttons of their own.
//
// ## The monster preview
//
// The game is deterministic, so the client can show exactly what the
// monsters will do with the current plans (design.md, Planning). It runs the
// shared rules' `previewCycle` on the latest state, the plans and the order
// of the next turns: the same `resolveTurn` the server will run when the
// turns fire. The server isn't involved. Whenever a plan changes or a turn
// arrives, the preview is simply worked out again; on a map this small that
// takes well under a millisecond.
//
// The same preview says which planned actions won't go through, for example
// because another character will have stepped onto the hex first. Those
// actions are drawn in red and listed under the map.

import { characterLetter, monsterLetter } from "../shared/actor-letters.ts";
import type { GameMessage, PlanMessage, TurnDurationMessage, TurnMessage, UpgradedMessage } from "../shared/protocol.ts";
import { describeTurnDuration, type TurnDurationId } from "../shared/turn-durations.ts";
import { fillTurnDurations } from "./turn-duration-select.ts";
import {
  ABILITIES,
  abilitiesLine,
  abilityProblem,
  AREA_ABILITIES,
  CREATED_WALL_LENGTH,
  type AbilityId,
} from "../shared/rules/abilities.ts";
import { CHARGE_MIN_DISTANCE, chargeMaxDistance, chargePath } from "../shared/rules/charge.ts";
import { inLeapRange, leapMaxDistance } from "../shared/rules/leap.ts";
import { fireballArea, fireballMaxDistance, inFireballRange } from "../shared/rules/fireball.ts";
import { inMeteorRange, METEOR_MAX_DISTANCE } from "../shared/rules/meteor.ts";
import { frostWaveLength, lineFrom } from "../shared/rules/frost-wave.ts";
import { inSameRoom, inTeleportRange, TELEPORT_MAX_DISTANCE } from "../shared/rules/teleport.ts";
import { healCandidates } from "../shared/rules/heal.ts";
import { positionAfter, stateAfterPlan } from "../shared/rules/planning.ts";
import { rangeProblem, shoots, shotProblem } from "../shared/rules/shot.ts";
import {
  PIERCING_SHOT_MIN_DISTANCE,
  piercingDirection,
  piercingShotHexes,
  piercingShotLength,
} from "../shared/rules/piercing-shot.ts";
import { freeMovePath, inMoveRange, mapPath, reachableHexes } from "../shared/rules/movement.ts";
import { levelInGame, levelsGained, progressInGame } from "../shared/rules/advancement.ts";
import { attackRange, CLASS_NAMES, isRangedAttack, meleeDamage, rangeText, type ClassId } from "../shared/rules/classes.ts";
import { DIFFICULTIES, monsterStats } from "../shared/rules/difficulties.ts";
import { isOnMap, isStartHex, winRewardText, type OneTimeReward, type WinReward } from "../shared/rules/dungeon-map.ts";
import { applyEvents, type Actor, type GameEvent } from "../shared/rules/events.ts";
import {
  isClosedDoor,
  isFree,
  monsterAt,
  type CharacterId,
  type CharacterState,
  type GameState,
  type MonsterId,
} from "../shared/rules/game-state.ts";
import { areNeighbours, distance, hexEquals, hexKey, neighbours, type Hex } from "../shared/rules/hex.ts";
import { canHit } from "../shared/rules/monsters.ts";
import { previewCycle, recallFindsMonsterAwake, type Preview } from "../shared/rules/preview.ts";
import {
  COMMON_STAT_IDS,
  MONSTER_TYPES,
  STATS,
  TARGET_RULES,
  type MonsterType,
  type TargetRuleId,
} from "../shared/rules/stats.ts";
import { rotateTrack } from "../shared/rules/track.ts";
import { actionsUsed, gameResult, type Plan, type PlannedAction } from "../shared/rules/turn.ts";
import { applyUpgrade, type UpgradeChoice } from "../shared/rules/upgrades.ts";
import { drawHexes, floorTile, hexAt, hexCentre, hexCorners, hexElement, HEX_SIZE, setDoorClosed, svgElement } from "./hex-map.ts";
import { MapView } from "./map-view.ts";
import { characterArt, monsterArt, tokenBadge } from "./token-art.ts";
import { playbackPace, SLIDE_MS, STEP_MS } from "./playback-pace.ts";
import { actionOfEvent, turnActions, type TurnActions } from "./turn-actions.ts";
import { describeOneTimeReward } from "./rewards.ts";

/** How long the level-up arrow stays above a character (issue #154). */
const LEVEL_UP_MS = 1500;
/** The same width as the wide-screen layout in style.css, where the game screen fills the window. */
const WIDE_SCREEN = "(min-width: 64rem)";

/** How often the countdown is redrawn. */
const COUNTDOWN_MS = 250;
/** How many lines of "what happened" to keep on screen. */
const LOG_LINES = 6;
/** How long a hint under the map stays, such as "Already attacking Rat D". */
const HINT_MS = 3000;

/** Why a ranger can't attack a hex next to it, in the action menu (design.md, Ranged attacks for characters). */
const TOO_CLOSE_TO_SHOOT = "Too close: a ranger can't hit a monster next to it";
/** Space between a hex and the action menu next to it, in screen pixels. */
const MENU_GAP = 4;

/**
 * One entry of the action menu: what it adds to the plan, and why it can't
 * be planned now, if it can't. An entry without an action only says why
 * nothing can be planned on the hex (issue #231).
 */
interface MenuEntry {
  label: string;
  action?: PlannedAction;
  problem?: string;
}

export interface GameScreenActions {
  /** Asks the server for a new snapshot of the game. */
  requestSnapshot(): void;
  /** Asks the server to set (or, with `null`, clear) the plan of one of the player's characters. */
  sendPlan(characterId: CharacterId, plan: Plan | null): void;
  /**
   * The result screen is shown: the rewards have been written, so the silver
   * total has changed. Also says whether any of the player's characters
   * gained a level, or reached a max level it can rank up from, for the
   * one-time hints (design.md, Rewards).
   */
  resultShown(progress: { levelledUp: boolean; reachedMaxLevel: boolean }): void;
  /** The player pressed Start in a game that waits for them (design.md, The first game). */
  unpause(): void;
  /** The host chose another turn duration (design.md, Turns; issue #372). */
  setTurnDuration(turnDuration: TurnDurationId): void;
}

function element<T extends Element = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`missing element ${selector}`);
  return found;
}

export class GameScreen {
  private readonly actions: GameScreenActions;
  private readonly svg = element<SVGSVGElement>("#map");
  /**
   * Zooming and moving the map. A long press or a right click opens the
   * action menu, and shows the token on the hex in the details card.
   */
  private readonly mapView = new MapView(this.svg, element<HTMLButtonElement>("#fit-map-button"), (target) => {
    const h = hexAt(target);
    const token = h && this.tokenAt(h);
    if (token) this.showInCard(token);
    this.openMenu(h);
  });
  private readonly menu = element("#action-menu");

  private gameId: string | undefined;
  /** The number of the last turn received (not necessarily shown yet). */
  private sequence = 0;
  /** A turn went missing: ignore turns until the new snapshot arrives. */
  private waitingForSnapshot = false;

  /** The state as drawn now: the snapshot plus the events played back so far. */
  private shown: GameState | undefined;
  /** The snapshot plus every event received, played back or not: what plans are made against. */
  private latest: GameState | undefined;
  /** The current plan of every character that has one, as the server last said. */
  private plans = new Map<CharacterId, Plan>();
  /** The player's own character that taps plan for. */
  private selected: CharacterId | undefined;
  /** The hex the action menu is open for. `undefined`: the menu is closed. */
  private menuHex: Hex | undefined;
  /** The press that started this click closed the action menu, so the click plans nothing. */
  private pressClosedMenu = false;
  /**
   * The monster whose range is highlighted, after a tap on it: its alert
   * range while it is on guard, or the hexes its ranged attack can hit.
   */
  private rangeShown: MonsterId | undefined;
  /**
   * What the details card shows instead of the selected character, after a
   * tap on it. `undefined`: the selected character.
   */
  private cardShows: Actor | undefined;
  /** The token the mouse is over: the card shows it for as long as that lasts. */
  private hovered: Actor | undefined;
  /** Hides the hint under the map again (see `showHint`). */
  private hintTimer: number | undefined;
  /** Events received but not played back yet, oldest first, with when each actor is done. */
  private queue: PlaybackItem[] = [];
  /**
   * The chips on the track in the order shown now, as `chipKey`s. Follows the
   * playback, not the newest "next turns" (see Playback above).
   */
  private trackOrder: string[] = [];
  /** The next `drawTrack` puts the chips in place without animation. */
  private trackJumps = true;
  /** The tallest the track has been in this game and window size, in pixels (see `keepTrackHeight`). */
  private trackHeight = 0;
  private stepTimer: number | undefined;
  /**
   * What every playback duration is multiplied by now: 1 at normal pace,
   * less while the playback hurries to keep up (see Pace above).
   */
  private pace = 1;
  /**
   * When the playback should be done (`performance.now()`): halfway to the
   * next turn, as the server last said. `undefined`: no deadline.
   */
  private playbackDeadline: number | undefined;
  /** The step being shown now, until the next one: its action keeps its arrow until then (see Arrows above). */
  private showing: PlaybackItem | undefined;
  /** Who is doing something in the event being shown, to highlight them. */
  private acting: Actor | undefined;
  private result: "won" | "lost" | null = null;
  /** Whether the result screen is on screen now, so `resultShown` is called once per game. */
  private resultOnScreen = false;
  /** The player pressed "Leave the game": the leave screen shows the XP so far (issue #286). */
  private leaving = false;
  /** What every player gets when the game is won. */
  private winReward: WinReward = { silver: 0, wood: 0, stone: 0 };
  /** What this player gets on top of the silver for a win: their first win of this dungeon. */
  private oneTimeRewards: OneTimeReward[] = [];
  private log: string[] = [];

  private names = new Map<CharacterId, GameMessage["players"][number]>();
  private mine = new Set<CharacterId>();
  /** The newest turn times from the server, and when they arrived (`performance.now()`). */
  private nextTurns: GameMessage["nextTurns"] = [];
  private nextTurnsReceivedAt = 0;
  private countdownTimer: number | undefined;
  /** The game waits for its player to press Start: the countdowns stand still (design.md, The first game). */
  private paused = false;
  /** The game's turn duration now, and whether this player may change it (issue #372). */
  private turnDuration: TurnDurationId | null = null;
  private youAreHost = false;
  private readonly turnDurationSelect = element<HTMLSelectElement>("#game-turn-duration-select");
  /** A game just came on screen: put the map in the middle of the screen once it is visible (see `centerMap`). */
  private centerPending = false;

  constructor(actions: GameScreenActions) {
    this.actions = actions;
    element("#unpause-button").addEventListener("click", () => this.actions.unpause());
    fillTurnDurations(this.turnDurationSelect);
    // Sent at once; the list shows the server's choice again when the
    // answer comes, also when it was refused (see `drawTurnDuration`).
    this.turnDurationSelect.addEventListener("change", () => {
      this.actions.setTurnDuration(this.turnDurationSelect.value as TurnDurationId);
      this.drawTurnDuration();
    });
    // One listener for the whole map instead of one per hex ("event
    // delegation"): a click on a child element bubbles up to the <svg>, and
    // `event.target` says which hex it was. Like handling a click on a
    // WinForms container and asking which control is under the mouse.
    // A drag or pinch ends with a click too, but that one never plans.
    // A drag, a pinch or a long press ends with a click too, but that one never plans.
    this.svg.addEventListener("click", (event) => {
      if (this.mapView.wasNoTap || this.pressClosedMenu) return;
      const h = hexAt(event.target);
      if (h) this.tapHex(h);
    });
    // Hovering with a mouse: the token under it, if any. Tokens let the
    // pointer through to their hex (see style.css), so the target is a hex.
    this.svg.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const h = event.buttons === 0 ? hexAt(event.target) : undefined;
      this.hover(h && this.tokenAt(h));
    });
    this.svg.addEventListener("pointerleave", () => this.hover(undefined));
    element("#track").addEventListener("click", (event) => {
      const item = (event.target as Element).closest<HTMLElement>("li[data-character], li[data-monster]");
      if (!item) return;
      if (item.dataset.monster !== undefined) return this.showInCard({ kind: "monster", id: Number(item.dataset.monster) });
      const id = Number(item.dataset.character);
      // The player's own characters are selected, as before; that shows them too.
      if (this.mine.has(id)) this.select(id);
      else this.showInCard({ kind: "character", id });
    });
    element("#clear-plan-button").addEventListener("click", () => {
      if (this.selected !== undefined) this.actions.sendPlan(this.selected, null);
    });
    element("#undo-plan-button").addEventListener("click", () => {
      if (this.selected === undefined) return;
      const plan = this.plans.get(this.selected) ?? [];
      this.actions.sendPlan(this.selected, plan.length > 1 ? plan.slice(0, -1) : null);
    });
    // The action menu: choosing an entry plans it. A press anywhere else
    // closes it, and the click that follows that press plans nothing (see
    // above). `capture: true` hears about the press on its way down to the
    // element that was pressed, before any handler on that element: like a
    // WinForms form with KeyPreview, but for pointer presses.
    this.menu.addEventListener("click", (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>("button[data-index]");
      if (button && !button.disabled) this.chooseMenuEntry(Number(button.dataset.index));
    });
    document.addEventListener(
      "pointerdown",
      (event) => {
        this.pressClosedMenu = false;
        if (this.menuHex === undefined || this.menu.contains(event.target as Node)) return;
        this.pressClosedMenu = true;
        this.closeMenu();
      },
      { capture: true },
    );
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.closeMenu();
    });
    // Zooming or resizing moves the hex away from under the menu.
    this.svg.addEventListener("wheel", () => this.closeMenu());
    window.addEventListener("resize", () => {
      this.closeMenu();
      // Another width can need fewer lines of chips: let the track find its height again.
      this.trackHeight = 0;
      this.drawTrack();
    });
  }

  /** A full snapshot: start over from it, without playback. */
  showSnapshot(message: GameMessage): void {
    this.stopPlayback();
    const sameGame = message.gameId === this.gameId;
    if (!sameGame) this.log = [];
    this.gameId = message.gameId;
    this.sequence = message.sequence;
    this.waitingForSnapshot = false;
    this.names = new Map(message.players.map((p) => [p.characterId, p]));
    this.mine = new Set(message.yourCharacters);
    this.paused = message.paused;
    this.turnDuration = message.turnDuration;
    this.youAreHost = message.youAreHost;
    this.setNextTurns(message.nextTurns);
    this.result = message.result;
    this.resultOnScreen = false;
    element("#game-paused").hidden = !this.paused || this.result !== null;
    this.winReward = message.winReward;
    this.oneTimeRewards = message.oneTimeRewards;
    this.shown = message.state;
    this.latest = message.state;
    this.resetTrackOrder();
    this.plans = new Map(message.plans.map((p) => [p.characterId, p.plan]));
    this.rangeShown = undefined;
    if (!sameGame) {
      this.leaving = false;
      this.cardShows = undefined;
      this.hovered = undefined;
      this.centerPending = true;
      this.trackHeight = 0;
      // The chips of the previous game go (issue #395). Within a game they
      // are kept for the slide animation, by character letter and monster
      // id; a new game has other characters and monsters behind those, and
      // a kept chip would show the old class, rank or monster type.
      const track = element("#track");
      track.replaceChildren();
      delete track.dataset.layout;
    }
    this.selectDefault();

    const map = message.state.map;
    // A new game gets its starting view (around the start hexes when zoomed
    // in); a new snapshot of the same one keeps the zoom.
    const bounds = drawHexes(this.svg, map.hexes, map.startHexes, map.doors);
    const starts = map.startHexes.map(hexCentre);
    const startFocus = {
      x: starts.reduce((sum, c) => sum + c.x, 0) / starts.length,
      y: starts.reduce((sum, c) => sum + c.y, 0) / starts.length,
    };
    this.mapView.setBounds(bounds, startFocus, sameGame);
    element("#game-difficulty").textContent = `Difficulty: ${DIFFICULTIES[message.state.difficulty].name}`;
    this.drawMonsterRules(message.state);
    this.drawTurnDuration();
    this.draw([]);
    this.drawLog();

    window.clearInterval(this.countdownTimer);
    this.countdownTimer = window.setInterval(() => this.drawTrack(), COUNTDOWN_MS);
    this.centerMap();
  }

  /**
   * Scrolls the page so the map is in the middle of the screen, once per
   * game that comes on screen (design.md, Mobile): on a phone the track is
   * above the map and a lot of text below it, and the map is what the
   * player needs. The browser does the scrolling (`scrollIntoView`), like
   * ScrollControlIntoView on a WinForms panel. It only works while the game
   * screen is visible, and the snapshot can arrive before the lobby message
   * that shows it, so main.ts calls this again after every lobby message.
   * A wide screen needs nothing: there the game screen fills the window.
   */
  centerMap(): void {
    if (!this.centerPending || element("#game").hidden) return;
    this.centerPending = false;
    if (matchMedia(WIDE_SCREEN).matches) return;
    element(".game-map").scrollIntoView({ block: "center" });
  }

  /** One resolved turn: queue its events for playback, or ask for a snapshot when a turn is missing. */
  receiveTurn(message: TurnMessage): void {
    if (message.gameId !== this.gameId || this.waitingForSnapshot) return;
    if (message.sequence <= this.sequence) return; // Already have it.
    if (message.sequence !== this.sequence + 1) {
      this.waitingForSnapshot = true;
      this.actions.requestSnapshot();
      return;
    }
    const before = this.latest!;
    try {
      this.latest = applyEvents(before, message.events);
    } catch (error) {
      console.warn("Couldn't apply a turn; asking for a new snapshot.", error);
      this.waitingForSnapshot = true;
      this.actions.requestSnapshot();
      return;
    }
    this.sequence = message.sequence;
    this.setNextTurns(message.nextTurns);
    // The plan the turn used stays drawn until the playback shows the
    // character acting (see Arrows above).
    const usedPlan = this.plans.get(message.characterId);
    // Which events belong to which of its actions, so the arrows can go one by one.
    const actions = usedPlan && turnActions(before, message.characterId, usedPlan, message.events);
    this.queue.push(...playbackItems(before, message.characterId, message.events, usedPlan, actions));

    // The turn used up the plan of the character that acted, which may get a
    // follow-up plan instead, and the dead have no plans: the same as the
    // server does (server/game-manager.ts).
    if (message.nextPlan) this.plans.set(message.characterId, message.nextPlan);
    else this.plans.delete(message.characterId);
    for (const id of this.plans.keys()) if (!this.isOnTrack(id)) this.plans.delete(id);
    this.selectDefault();
    this.drawTrack();
    this.drawPlanning();
    this.drawCard();

    // A hidden tab gets its timers slowed down by the browser, so the queue
    // would only grow. Nobody is watching anyway: catch up at once.
    if (document.visibilityState === "hidden") this.catchUp();
    else if (this.stepTimer === undefined) this.step();
  }

  /** A character's plan changed (also the player's own: the server echoes it). */
  receivePlan(message: PlanMessage): void {
    if (message.gameId !== this.gameId) return;
    if (message.plan === null) this.plans.delete(message.characterId);
    else this.plans.set(message.characterId, message.plan);
    if (message.characterId === this.selected) this.hideHint();
    this.drawTrack();
    this.drawPlanning();
    this.drawCard();
  }

  /**
   * The host changed the turn duration (design.md, Turns; issue #372). The
   * turns that are already due keep their times, so the countdowns don't
   * jump; the new times only show after each character's next turn.
   */
  receiveTurnDuration(message: TurnDurationMessage): void {
    if (message.gameId !== this.gameId) return;
    this.turnDuration = message.turnDuration;
    this.setNextTurns(message.nextTurns);
    this.addLog(`${message.by} changed the turns to ${describeTurnDuration(message.turnDuration)}.`);
    this.drawTurnDuration();
    this.drawTrack();
  }

  /**
   * The turn duration above the track: a list for the host while the game
   * is going, plain text for everyone else.
   */
  private drawTurnDuration(): void {
    const canChange = this.youAreHost && this.turnDuration !== null && this.result === null;
    element("#game-turn-duration").hidden = this.turnDuration === null;
    element("#game-turn-duration-select").closest("label")!.hidden = !canChange;
    if (this.turnDuration !== null) this.turnDurationSelect.value = this.turnDuration;
    element("#game-turn-duration-text").textContent =
      canChange || this.turnDuration === null ? "" : `Turns: ${describeTurnDuration(this.turnDuration)}`;
  }

  /**
   * A character was upgraded during the game (see Upgrades above). It counts
   * for planning at once; the screen shows it after the turns still being
   * played back.
   */
  receiveUpgrade(message: UpgradedMessage): void {
    if (message.gameId !== this.gameId || this.waitingForSnapshot || !this.latest) return;
    try {
      this.latest = applyUpgrade(this.latest, message.characterId, this.classOf(message.characterId), message.upgrade);
    } catch (error) {
      console.warn("Couldn't apply an upgrade; asking for a new snapshot.", error);
      this.waitingForSnapshot = true;
      this.actions.requestSnapshot();
      return;
    }
    this.queue.push({ kind: "upgrade", characterId: message.characterId, upgrade: message.upgrade });
    this.drawPlanning();
    if (document.visibilityState === "hidden") this.catchUp();
    else if (this.stepTimer === undefined) this.step();
  }

  /** Leaves the game screen (the game ended for this player, or they left it). */
  stop(): void {
    this.stopPlayback();
    this.paused = false;
    this.centerPending = false;
    element("#game-paused").hidden = true;
    window.clearInterval(this.countdownTimer);
    this.countdownTimer = undefined;
    this.gameId = undefined;
    this.shown = undefined;
    this.latest = undefined;
    this.plans.clear();
    this.selected = undefined;
    this.closeMenu();
    this.rangeShown = undefined;
    this.cardShows = undefined;
    this.hovered = undefined;
    this.hideHint();
  }

  // ---- Planning ----

  /** How many actions a character has per turn. */
  private actionsOf(id: CharacterId): number {
    return this.latest?.characters.find((c) => c.id === id)?.stats.actions ?? 1;
  }

  /**
   * The planned actions of the selected character that the next tap builds
   * on: all of them while the plan isn't full, and otherwise all but the
   * last, which the tap then replaces. A placement costs no action (issue
   * #390), so a plan that only places the character isn't full.
   */
  private basePlan(): Plan {
    if (this.selected === undefined) return [];
    const plan = this.plans.get(this.selected) ?? [];
    return actionsUsed(plan) < this.actionsOf(this.selected) ? plan : plan.slice(0, -1);
  }

  /**
   * Why the selected character can't plan an ability with the next tap, or
   * `undefined` when it can. Its own plan so far counts: one plan holds at
   * most one of each.
   */
  private abilityProblem(ability: AbilityId): string | undefined {
    const latest = this.latest;
    const character = latest?.characters.find((c) => c.id === this.selected);
    if (!latest || !character) return "No character";
    const problem = abilityProblem(character, ability, this.basePlan());
    if (
      problem !== undefined ||
      (ability !== "cleave" && ability !== "taunt" && ability !== "recall" && ability !== "focus" && ability !== "groupHeal")
    ) {
      return problem;
    }
    // A cleave swings from where the plan places the character: it has to
    // be on the map by then, as the server checks too. So must a taunt, a recall,
    // a focus and a group heal.
    const planned = stateAfterPlan(latest, character.id, this.basePlan());
    if (planned.characters.find((c) => c.id === character.id)!.position === null) return "Not on the map yet";
    if (ability !== "recall") return undefined;
    // A recall also needs a monster awake when it fires: going by the
    // preview of everyone's plans, as the server checks (design.md, Recall).
    const plan = [...this.basePlan(), { type: "recall" } as const];
    const order = this.nextTurns.map((t) => t.characterId);
    try {
      return recallFindsMonsterAwake(latest, order, this.plans, character.id, plan) ? undefined : "No monsters awake";
    } catch (error) {
      // As with the preview: rather leave the entry open and let the server decide.
      console.warn("Couldn't work out whether a monster will be awake.", error);
      return undefined;
    }
  }

  /** What tapping each hex would add to the selected character's plan, by hex key. */
  private tapTargets(): Map<string, PlannedAction> {
    const targets = new Map<string, PlannedAction>();
    const latest = this.latest;
    if (!latest || gameResult(latest) !== null || this.selected === undefined) return targets;
    const character = latest.characters.find((c) => c.id === this.selected);
    if (!character || character.hp === 0) return targets;

    // Seen from where the actions planned so far leave the character, with
    // the doors they open. Only its own actions count: what the others do is
    // up to the preview.
    const state = stateAfterPlan(latest, character.id, this.basePlan());
    const position = state.characters.find((c) => c.id === character.id)!.position;

    // Before placement: the free start hexes.
    if (position === null) {
      for (const h of state.map.startHexes) {
        if (isFree(state, h)) targets.set(hexKey(h), { type: "place", hex: h });
      }
      return targets;
    }

    // After placement: every hex a free path of at most the character's
    // movement reaches is a move (design.md, Moving more than 1 hex), a
    // neighbour with a monster an attack on its hex, and a closed door next
    // to it is opening that door. Everything else is in the action menu.
    for (const h of reachableHexes(state, position, character.stats.movement)) {
      targets.set(hexKey(h), { type: "move", to: h });
    }
    // A ranger shoots instead: every monster it can shoot from there, within
    // its range and in sight now (design.md, Ranged attacks for characters).
    const ranged = shoots(character);
    if (ranged) {
      for (const m of state.monsters) {
        if (m.hp > 0 && shotProblem(state, position, m.position, attackRange(character)) === undefined) {
          targets.set(hexKey(m.position), { type: "attack", target: m.position });
        }
      }
    }
    for (const h of neighbours(position)) {
      if (!isOnMap(state.map, h)) continue;
      if (monsterAt(state, h)) {
        if (!ranged) targets.set(hexKey(h), { type: "attack", target: h });
      } else if (isClosedDoor(state, h)) targets.set(hexKey(h), { type: "openDoor", door: h });
    }
    return targets;
  }

  /**
   * Every action the selected character can plan on `h`, for the action menu
   * (design.md, The action menu), seen from where its plan so far leaves it.
   * Unlike a tap, it doesn't look at who stands where now: that may change
   * before the turn fires, and the preview shows whether it does. Abilities
   * only for a character that has them, with the reason when they can't be
   * planned now.
   *
   * The menu opens on every hex of the map (issue #231): an ability that
   * doesn't fit the hex is greyed out with the reason, and a hex where
   * nothing fits gets one line saying why. A menu that stayed closed looked
   * broken, for example on a monster too far away to charge.
   */
  private menuEntries(h: Hex): MenuEntry[] {
    const latest = this.latest;
    if (!latest || gameResult(latest) !== null || this.selected === undefined) return [];
    const character = latest.characters.find((c) => c.id === this.selected);
    if (!character || character.hp === 0 || !isOnMap(latest.map, h)) return [];
    const basePlan = this.basePlan();
    const state = stateAfterPlan(latest, character.id, basePlan);
    const position = state.characters.find((c) => c.id === character.id)!.position;

    if (position === null) {
      if (isStartHex(state.map, h)) return [{ label: "Place", action: { type: "place", hex: h } }];
      return [{ label: "Not on the map yet: choose a start hex first" }];
    }

    const entries: MenuEntry[] = [];
    // An ability the character has is always listed: greyed out with
    // `misfit` when it doesn't fit this hex, else with why it can't be
    // planned now, if it can't.
    const ability = (id: AbilityId, action: PlannedAction, misfit: string | undefined) => {
      if (!character.abilities.includes(id)) return;
      entries.push({ label: ABILITIES[id].name, action, problem: misfit ?? this.abilityProblem(id) });
    };
    // Seen from where the plan leaves the character, which isn't its token
    // once the plan moves it.
    const where = basePlan.length === 0 ? "the character" : "the character's planned position";
    const next = areNeighbours(position, h);
    const notNext = next ? undefined : `Not next to ${where}`;
    // A move to every hex a path of at most the movement reaches over the
    // map, also one that is taken now: that may change before the turn fires
    // (design.md, Moving more than 1 hex).
    if (inMoveRange(state.map, position, h, character.stats.movement)) {
      entries.push({ label: "Move", action: { type: "move", to: h } });
    }
    const range = attackRange(character);
    const outOfRange = rangeProblem(range, position, h);
    if (shoots(character)) {
      // A shot on every hex within range, also one out of sight or empty now:
      // that may change before the turn fires (design.md, Ranged attacks for characters).
      if (outOfRange === undefined) entries.push({ label: "Attack", action: { type: "attack", target: h } });
      else if (next) entries.push({ label: "Attack", action: { type: "attack", target: h }, problem: TOO_CLOSE_TO_SHOOT });
    } else if (next) entries.push({ label: "Attack", action: { type: "attack", target: h } });
    // A piercing shot on every hex in a straight line within its reach: the
    // hex picks the direction (design.md, Piercing shot).
    const piercingLength = piercingShotLength(character.abilityUpgrades);
    ability(
      "piercingShot",
      { type: "piercingShot", target: h },
      piercingDirection(position, h, piercingLength)
        ? undefined
        : `Not in a straight line ${PIERCING_SHOT_MIN_DISTANCE} to ${piercingLength} hexes away`,
    );
    // A pinning shot and a volley on the same hexes as a shot, also one empty
    // or out of sight now (design.md, Pinning shot and Volley).
    const shotMisfit =
      outOfRange === undefined
        ? undefined
        : outOfRange === "too close"
          ? TOO_CLOSE_TO_SHOOT
          : `Not ${range.shortest} to ${range.longest} hexes away`;
    ability("pinningShot", { type: "pinningShot", target: h }, shotMisfit);
    ability("volley", { type: "volley", target: h }, shotMisfit);
    ability("heavyStrike", { type: "heavyStrike", target: h }, notNext);
    // The hex next to the caster picks the direction (design.md, Frost wave and Create wall).
    ability("frostWave", { type: "frostWave", target: h }, notNext);
    ability("createWall", { type: "createWall", target: h }, notNext);
    ability("stun", { type: "stun", target: h }, notNext);
    // On every hex next to the ranger, also one that is taken now (design.md, Trap).
    ability("trap", { type: "trap", target: h }, notNext);
    ability("protect", { type: "protect", target: h }, notNext);
    // Every hex within range, also one that is taken or out of sight now:
    // that may change before the turn fires (design.md, Leap).
    const leapDistance = leapMaxDistance(character.abilityUpgrades);
    ability(
      "leap",
      { type: "leap", target: h },
      inLeapRange(position, h, leapDistance) ? undefined : `Not 1 to ${leapDistance} hexes away`,
    );
    // Every hex within range, also one out of sight or without a monster
    // around it now: that may change before the turn fires (design.md, Fireball).
    const fireballDistance = fireballMaxDistance(character.abilityUpgrades);
    ability(
      "fireball",
      { type: "fireball", target: h },
      inFireballRange(position, h, fireballDistance) ? undefined : `More than ${fireballDistance} hexes away`,
    );
    ability(
      "meteor",
      { type: "meteor", target: h },
      inMeteorRange(position, h) ? undefined : `More than ${METEOR_MAX_DISTANCE} hexes away`,
    );
    // Every hex within range, also one that is taken now, but not one behind
    // a closed door (design.md, Teleport).
    ability(
      "teleport",
      { type: "teleport", target: h },
      !inTeleportRange(position, h)
        ? `Not 1 to ${TELEPORT_MAX_DISTANCE} hexes away`
        : !inSameRoom(state, position, h)
          ? "Behind a closed door"
          : undefined,
    );
    const chargeDistance = chargeMaxDistance(character.abilityUpgrades);
    const inLine = chargePath(position, h, chargeDistance) !== undefined;
    ability(
      "charge",
      { type: "charge", target: h },
      inLine ? undefined : `Not in a straight line ${CHARGE_MIN_DISTANCE} to ${chargeDistance} hexes away`,
    );
    // A cleave needs no target, so it is the same on the character's own hex
    // and on every hex next to it, where players look for it (design.md, Cleave).
    ability("cleave", { type: "cleave" }, next || hexEquals(position, h) ? undefined : notNext);
    // So does a taunt: it reaches every monster in range (design.md, Taunt).
    ability("taunt", { type: "taunt" }, next || hexEquals(position, h) ? undefined : notNext);
    // A recall needs no target either: on the hex the plan leaves the caster on (design.md, Recall).
    const ownHex = basePlan.length === 0 ? "the character's own hex" : "the character's planned position";
    ability("recall", { type: "recall" }, hexEquals(position, h) ? undefined : `Only on ${ownHex}`);
    // So does a focus (design.md, Focus).
    ability("focus", { type: "focus" }, hexEquals(position, h) ? undefined : `Only on ${ownHex}`);
    // So does a group heal (design.md, Group heal).
    ability("groupHeal", { type: "groupHeal" }, hexEquals(position, h) ? undefined : `Only on ${ownHex}`);
    // A heal targets a character (design.md, The healer): the healer itself
    // on the hex the plan leaves it on, and on a hex next to that every
    // living character that stands there now or that its own plan leaves
    // there (issue #451). With more than one, an entry for each, by name.
    const healTargets = healCandidates(latest, this.plans, character.id, position, h);
    const healMisfit = hexEquals(position, h) || next ? (healTargets.length > 0 ? undefined : "No character here") : notNext;
    const heal = (type: "healingTouch" | "renew" | "ward") => {
      if (!character.abilities.includes(type)) return;
      if (healTargets.length <= 1) {
        ability(type, { type, target: healTargets[0]?.id ?? character.id }, healMisfit);
        return;
      }
      for (const target of healTargets) {
        entries.push({
          label: `${ABILITIES[type].name} ${this.characterName(target.id)}`,
          action: { type, target: target.id },
          problem: this.abilityProblem(type),
        });
      }
    };
    heal("healingTouch");
    heal("renew");
    heal("ward");
    // A revive for every dead character, on every hex next to where the plan
    // leaves the healer: the hex is where it comes back (design.md, Revive).
    if (character.abilities.includes("revive")) {
      for (const dead of latest.characters.filter((c) => c.hp === 0)) {
        entries.push({
          label: `Revive ${this.characterName(dead.id)}`,
          action: { type: "revive", target: dead.id, hex: h },
          problem: notNext ?? this.abilityProblem("revive"),
        });
      }
    }
    if (next && isClosedDoor(state, h)) entries.push({ label: "Open door", action: { type: "openDoor", door: h } });

    if (entries.some((e) => e.action !== undefined && e.problem === undefined)) return entries;
    // Nothing can be planned here: say why, first.
    const why = !hexEquals(position, h)
      ? `Nothing to plan here: ${(notNext ?? `out of reach of ${where}`).toLowerCase()}`
      : basePlan.length === 0
        ? "Nothing to plan on the character's own hex"
        : "Nothing to plan on the character's planned position";
    return [{ label: why }, ...entries];
  }

  /** Opens the action menu for `h`, if anything can be planned there; otherwise closes it. */
  private openMenu(h: Hex | undefined): void {
    this.menuHex = h;
    this.hideHint();
    this.drawMenu();
    // With a keyboard, the first entry that can be chosen gets the focus.
    this.menu.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }

  private closeMenu(): void {
    if (this.menuHex === undefined) return;
    this.menuHex = undefined;
    this.drawMenu();
  }

  /**
   * Draws the action menu next to its hex, or hides it. Called again
   * whenever the plans or the state change, so the entries stay up to date
   * while it is open.
   */
  private drawMenu(): void {
    const h = this.menuHex;
    const entries = h ? this.menuEntries(h) : [];
    if (entries.length === 0) this.menuHex = undefined;
    const key = this.menuHex && hexKey(this.menuHex);
    for (const polygon of this.svg.querySelectorAll<SVGPolygonElement>("polygon.hex")) {
      polygon.classList.toggle("menu-hex", `${polygon.dataset.q},${polygon.dataset.r}` === key);
    }
    const polygon = h && hexElement(this.svg, h);
    if (entries.length === 0 || !polygon) {
      this.menu.hidden = true;
      this.menu.replaceChildren();
      return;
    }

    this.menu.replaceChildren(
      ...entries.map((entry, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("role", "menuitem");
        button.dataset.index = String(index);
        button.disabled = entry.action === undefined || entry.problem !== undefined;
        button.textContent = entry.problem === undefined ? entry.label : `${entry.label}: ${entry.problem}`;
        return button;
      }),
    );
    this.menu.hidden = false;

    // Next to the hex, on the right if it fits and otherwise on the left,
    // and always inside the map area. The menu is placed relative to the box
    // around the map (style.css), which also holds the "Fit" button above it.
    const box = this.menu.offsetParent?.getBoundingClientRect();
    if (!box) return;
    const map = this.svg.getBoundingClientRect();
    const hex = polygon.getBoundingClientRect();
    const width = this.menu.offsetWidth;
    const height = this.menu.offsetHeight;
    let left = hex.right + MENU_GAP;
    if (left + width > map.right) left = hex.left - MENU_GAP - width;
    left = Math.max(map.left, Math.min(left, map.right - width));
    const top = Math.max(map.top, Math.min(hex.top, map.bottom - height));
    this.menu.style.left = `${left - box.left}px`;
    this.menu.style.top = `${top - box.top}px`;
  }

  /** An entry of the action menu was chosen: it is added to the plan like a tap, and the menu closes. */
  private chooseMenuEntry(index: number): void {
    const entry = this.menuHex && this.menuEntries(this.menuHex)[index];
    this.closeMenu();
    if (!entry?.action || entry.problem !== undefined || this.selected === undefined) return;
    this.actions.sendPlan(this.selected, [...this.basePlan(), entry.action]);
  }

  private tapHex(h: Hex): void {
    // A tap on a token always shows it in the card, whatever else it does:
    // the target of an attack, or a token a tap can't plan anything with.
    const token = this.tokenAt(h);
    if (token) this.showInCard(token);
    if (this.selected === undefined) return;
    const plan = this.plans.get(this.selected) ?? [];
    // A full plan that already attacks the tapped monster: a tap never takes
    // an action back (issue #91), so leave the plan as it is and say why.
    const monster = this.latest && monsterAt(this.latest, h);
    const attacksIt = (a: PlannedAction) => a.type === "attack" && hexEquals(a.target, h);
    if (monster && actionsUsed(plan) >= this.actionsOf(this.selected) && plan.some(attacksIt)) {
      this.showHint(`Already attacking ${this.monsterName(monster.id)}. Use "Undo last action" to change the plan.`);
      return;
    }
    const action = this.tapTargets().get(hexKey(h));
    if (action) {
      this.actions.sendPlan(this.selected, [...this.basePlan(), action]);
      return;
    }
    // A monster next to a ranger: it can't shoot it, so say so instead of
    // doing nothing (design.md, Ranged attacks for characters).
    if (monster && this.tooCloseToShoot(h)) {
      this.showHint("Too close to shoot");
      return;
    }
    // Not a plan target: maybe the token of another of the player's own characters.
    const own = this.ownTokenAt(h);
    if (own !== undefined && own !== this.selected) {
      this.select(own);
      return;
    }
    // Or a monster with a range to show: show it, or hide it on a second tap.
    const monsterWithRange = this.monsterWithRangeAt(h);
    this.rangeShown = monsterWithRange === this.rangeShown ? undefined : monsterWithRange;
    this.drawPlanning();
  }

  /** Whether `h` is next to where the plan so far leaves the selected character, and that character shoots. */
  private tooCloseToShoot(h: Hex): boolean {
    const latest = this.latest;
    const character = latest?.characters.find((c) => c.id === this.selected);
    if (!latest || !character || !shoots(character)) return false;
    const position = stateAfterPlan(latest, character.id, this.basePlan()).characters.find((c) => c.id === character.id)!.position;
    return position !== null && rangeProblem(attackRange(character), position, h) === "too close";
  }

  /** Whether the character's attacks are shots (design.md, Ranged attacks for characters). */
  private shoots(characterId: CharacterId): boolean {
    const character = (this.latest ?? this.shown)?.characters.find((c) => c.id === characterId);
    return character !== undefined && shoots(character);
  }

  /**
   * The monster drawn on a hex, if it has a range worth showing: on guard
   * (asleep, with an alert range), or with a ranged attack. Like
   * `ownTokenAt`, from the state on screen.
   */
  private monsterWithRangeAt(h: Hex): MonsterId | undefined {
    return this.shown?.monsters.find((m) => {
      const type = MONSTER_TYPES[m.type];
      const onGuard = m.asleep && type.alertRange !== undefined;
      return m.hp > 0 && (onGuard || type.range > 1) && hexEquals(m.position, h);
    })?.id;
  }

  /**
   * The character or monster whose token is drawn on a hex, if any. Like
   * `ownTokenAt`, from the state on screen.
   */
  private tokenAt(h: Hex): Actor | undefined {
    const state = this.shown;
    const character = state?.characters.find((c) => c.hp > 0 && c.position !== null && hexEquals(c.position, h));
    if (character) return { kind: "character", id: character.id };
    const monster = state?.monsters.find((m) => m.hp > 0 && hexEquals(m.position, h));
    return monster && { kind: "monster", id: monster.id };
  }

  /**
   * The player's own character whose token is drawn on a hex, if any. Tokens
   * are drawn from the state on screen, not the latest one: the player taps
   * what they see, even while the playback is a turn behind.
   */
  private ownTokenAt(h: Hex): CharacterId | undefined {
    return this.shown?.characters.find(
      (c) =>
        this.mine.has(c.id) && c.hp > 0 && c.position !== null && hexEquals(c.position, h) && this.isOnTrack(c.id),
    )?.id;
  }

  /** The hex a planned action points at, in the latest state. A cleave points at no single hex. */
  private actionHex(action: PlannedAction): Hex | undefined {
    switch (action.type) {
      case "place":
        return action.hex;
      case "move":
        return action.to;
      case "attack":
      case "heavyStrike":
      case "charge":
      case "stun":
      case "protect":
      case "leap":
      case "fireball":
      case "frostWave":
      case "teleport":
      case "createWall":
      case "meteor":
      case "pinningShot":
      case "piercingShot":
      case "trap":
      case "volley":
        return action.target;
      case "openDoor":
        return action.door;
      case "revive":
        return action.hex;
      case "healingTouch":
      case "renew":
      case "ward":
        // A heal follows its target: the hex it stands on now.
        return this.latest?.characters.find((c) => c.id === action.target)?.position ?? undefined;
      case "cleave":
      case "taunt":
      case "recall":
      case "focus":
      case "groupHeal":
        return undefined;
    }
  }

  /**
   * A short message next to the plan buttons, for a tap that changed nothing.
   * It goes away after HINT_MS, or as soon as the plan changes.
   */
  private showHint(text: string): void {
    const hint = element("#plan-hint");
    hint.textContent = text;
    hint.hidden = false;
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => this.hideHint(), HINT_MS);
  }

  private hideHint(): void {
    window.clearTimeout(this.hintTimer);
    this.hintTimer = undefined;
    element("#plan-hint").hidden = true;
  }

  private select(id: CharacterId): void {
    if (id !== this.selected) this.closeMenu();
    this.selected = id;
    // Selecting shows the selected character in the card again.
    this.cardShows = undefined;
    this.hideHint();
    this.drawTokens([]);
    this.drawTrack();
    this.drawPlanning();
    this.drawCard();
  }

  /** Shows a character or monster in the details card, until something else is shown. */
  private showInCard(actor: Actor): void {
    const isSelected = actor.kind === "character" && actor.id === this.selected;
    this.cardShows = isSelected ? undefined : actor;
    this.drawTokens([]);
    this.drawTrack();
    this.drawCard();
  }

  /** The mouse moved onto a token, or off one (`undefined`). */
  private hover(actor: Actor | undefined): void {
    if (actor === this.hovered || sameActor(actor, this.hovered)) return;
    this.hovered = actor;
    this.drawTokens([]);
    this.drawTrack();
    this.drawCard();
  }

  /**
   * What the details card shows: the token under the mouse, else what was
   * last tapped, else the selected character. Whoever has died (on screen)
   * is dropped, so the card goes back to the selected character.
   */
  private cardActor(): Actor | undefined {
    const alive = (a: Actor | undefined) => {
      if (!a || !this.shown) return false;
      const list = a.kind === "character" ? this.shown.characters : this.shown.monsters;
      return (list.find((x) => x.id === a.id)?.hp ?? 0) > 0;
    };
    if (!alive(this.hovered)) this.hovered = undefined;
    if (!alive(this.cardShows)) this.cardShows = undefined;
    const selected: Actor | undefined = this.selected === undefined ? undefined : { kind: "character", id: this.selected };
    return this.hovered ?? this.cardShows ?? (alive(selected) ? selected : undefined);
  }

  /**
   * Whose token and chip are marked as the one in the card: only when that
   * isn't the selected character, which has its own mark.
   */
  private cardMarked(): Actor | undefined {
    const actor = this.cardActor();
    return actor?.kind === "character" && actor.id === this.selected ? undefined : actor;
  }

  /** Keeps the selection on one of the player's characters that is still in the game. */
  private selectDefault(): void {
    if (this.selected !== undefined && this.mine.has(this.selected) && this.isOnTrack(this.selected)) return;
    this.closeMenu();
    this.selected = this.latest?.track.find((s) => this.mine.has(s.characterId))?.characterId;
  }

  private isOnTrack(id: CharacterId): boolean {
    return this.latest?.track.some((s) => s.characterId === id) ?? false;
  }

  // ---- Playback ----

  private step(): void {
    this.setPace();
    const item = this.queue.shift();
    this.showing = item?.kind === "events" ? item : undefined;
    if (item === undefined || this.shown === undefined) {
      // Done: draw once more without highlights. The track is normally in
      // order already; this only fixes it up where a death changed it.
      this.stepTimer = undefined;
      this.acting = undefined;
      this.resetTrackOrder(false);
      this.draw([]);
      return;
    }
    if (item.kind === "turn") return this.step();
    if (item.kind === "upgrade") {
      // Nothing to animate: on to the next item, which redraws at the end.
      if (!this.applyUpgrade(item.characterId, item.upgrade)) return;
      return this.step();
    }
    if (item.kind === "done") {
      const key = chipKey(item.actor);
      // It died during its turn: its chip is gone, so there is nothing to slide.
      if (!this.trackOrder.includes(key)) return this.step();
      this.trackOrder = [...this.trackOrder.filter((k) => k !== key), key];
      this.acting = undefined;
      this.draw([]);
      this.stepTimer = window.setTimeout(() => this.step(), SLIDE_MS * this.pace);
      return;
    }
    const events = item.events;
    if (!this.apply(events, item.plan)) return;
    // Events that only change bookkeeping, such as cooldowns, show nothing:
    // don't make the player wait for them.
    if (this.describe(events, item.plan) === undefined) return this.step();
    this.acting = actorOf(events[0]!);
    this.draw(events);
    this.stepTimer = window.setTimeout(() => this.step(), STEP_MS * this.pace);
  }

  /**
   * Works out how fast to show what is left in the queue (see Pace above).
   * When even the fastest pace is too slow, the turns before the newest one
   * are applied at once first, and the newest is played back from the start.
   */
  private setPace(): void {
    const budgetMs = this.playbackDeadline === undefined ? undefined : this.playbackDeadline - performance.now();
    let pace = playbackPace({ budgetMs, ...this.queuedWork() });
    if (pace.jump && this.jumpToNewestTurn()) pace = playbackPace({ budgetMs, ...this.queuedWork() });
    this.setPaceScale(pace.scale);
  }

  /** Sets the pace for the CSS animations too: style.css multiplies their durations by `--pace`. */
  private setPaceScale(scale: number): void {
    this.pace = scale;
    // Through `style` (CSSOM): our Content Security Policy blocks style="" attributes, not this.
    document.documentElement.style.setProperty("--pace", String(scale));
  }

  /** How much is still in the queue: the steps that show something, and the chip slides. */
  private queuedWork(): { steps: number; slides: number } {
    let steps = 0;
    let slides = 0;
    for (const item of this.queue) {
      if (item.kind === "events" && this.describe(item.events, item.plan) !== undefined) steps++;
      if (item.kind === "done") slides++;
    }
    return { steps, slides };
  }

  /**
   * Applies everything in the queue before the newest turn at once, without
   * animation, as catching up does (design.md, Showing what happens). The log
   * still gets every line. Returns whether there was anything to jump over.
   */
  private jumpToNewestTurn(): boolean {
    const newest = this.queue.findLastIndex((item) => item.kind === "turn");
    if (newest <= 0) return false;
    this.showing = undefined;
    for (const item of this.queue.splice(0, newest)) {
      if (item.kind === "events" && !this.apply(item.events, item.plan)) return true;
      if (item.kind === "upgrade" && !this.applyUpgrade(item.characterId, item.upgrade)) return true;
      if (item.kind === "done") {
        const key = chipKey(item.actor);
        if (this.trackOrder.includes(key)) this.trackOrder = [...this.trackOrder.filter((k) => k !== key), key];
      }
    }
    this.acting = undefined;
    this.trackJumps = true;
    return true;
  }

  /** Applies all queued events at once, without animation. */
  private catchUp(): void {
    window.clearTimeout(this.stepTimer);
    this.stepTimer = undefined;
    this.acting = undefined;
    this.showing = undefined;
    for (let item = this.queue.shift(); item !== undefined; item = this.queue.shift()) {
      if (item.kind === "events" && !this.apply(item.events, item.plan)) return;
      if (item.kind === "upgrade" && !this.applyUpgrade(item.characterId, item.upgrade)) return;
    }
    this.setPaceScale(1);
    this.resetTrackOrder();
    this.draw([]);
  }

  /**
   * Applies one playback step's events to the state on screen. If that
   * fails, the client's state doesn't match the server's: get a fresh
   * snapshot.
   */
  private apply(events: readonly GameEvent[], plan?: Plan): boolean {
    try {
      this.shown = applyEvents(this.shown!, events);
    } catch (error) {
      console.warn("Couldn't apply an event; asking for a new snapshot.", error);
      this.stopPlayback();
      this.waitingForSnapshot = true;
      this.actions.requestSnapshot();
      return false;
    }
    for (const event of events) if (event.type === "gameEnded") this.result = event.result;
    if (this.result !== null) this.drawTurnDuration(); // Nothing to change any more.
    this.addLog(this.describe(events, plan));
    return true;
  }

  /** A character's class, for what an upgrade adds; the snapshot names every character. */
  private classOf(characterId: CharacterId): ClassId {
    const names = this.names.get(characterId);
    if (!names) throw new Error(`Character ${characterId} isn't in this game.`);
    return names.class;
  }

  /** Applies an upgrade to the state on screen, like `apply`. */
  private applyUpgrade(characterId: CharacterId, upgrade: UpgradeChoice): boolean {
    try {
      this.shown = applyUpgrade(this.shown!, characterId, this.classOf(characterId), upgrade);
    } catch (error) {
      console.warn("Couldn't apply an upgrade; asking for a new snapshot.", error);
      this.stopPlayback();
      this.waitingForSnapshot = true;
      this.actions.requestSnapshot();
      return false;
    }
    return true;
  }

  private stopPlayback(): void {
    window.clearTimeout(this.stepTimer);
    this.stepTimer = undefined;
    this.queue = [];
    this.showing = undefined;
    this.acting = undefined;
    this.setPaceScale(1);
  }

  /**
   * Puts the track in its order without playback: the rotated track, starting
   * with the next to act. `jump`: without animation.
   */
  private resetTrackOrder(jump = true): void {
    if (!this.shown) return;
    this.trackOrder = rotateTrack(this.shown.track, this.nextTurns[0]?.characterId).flatMap((slot) => [
      chipKey({ kind: "character", id: slot.characterId }),
      ...slot.monsterIds.map((id) => chipKey({ kind: "monster", id })),
    ]);
    if (jump) this.trackJumps = true;
  }

  private setNextTurns(nextTurns: GameMessage["nextTurns"]): void {
    this.nextTurns = nextTurns;
    this.nextTurnsReceivedAt = performance.now();
    // The playback has half the time until the next turn (see Pace above).
    // A paused game has no clock running, so no deadline either.
    const next = Math.min(...nextTurns.map((t) => t.inSeconds));
    this.playbackDeadline =
      this.paused || !Number.isFinite(next) ? undefined : this.nextTurnsReceivedAt + (next * 1000) / 2;
  }

  // ---- Drawing ----

  /** Redraws everything that follows from the state. `events` are the ones just played back, to animate them. */
  private draw(events: readonly GameEvent[]): void {
    this.drawDoors();
    this.drawCreatedWalls();
    this.drawTraps();
    this.drawTokens(events);
    this.drawTrack();
    this.drawPlanning();
    this.drawCard();
    this.drawResult();
    this.drawLeaving();
  }

  /**
   * The details card (design.md, The details card): the stats of one
   * character or monster, as on screen now. Hidden when there is nothing to
   * show, for example once all of the player's characters have died.
   */
  private drawCard(): void {
    const card = element("#details-card");
    const state = this.shown;
    const actor = this.cardActor();
    card.hidden = !state || !actor || this.result !== null;
    if (!state || !actor) return;
    const abilities = element("#details-abilities");
    abilities.hidden = true;
    // Each name and value in a <div> of their own, so the grid in style.css
    // keeps them together. textContent only: names come from other players.
    const fact = (name: string, value: string | number) => {
      const pair = document.createElement("div");
      pair.append(textElement("dt", name), textElement("dd", String(value)));
      return pair;
    };

    if (actor.kind === "character") {
      const character = state.characters.find((c) => c.id === actor.id)!;
      const names = this.names.get(actor.id);
      const level = names && levelInGame(names.class, names.rank, character.maxXpGain, character.xpGained);
      const stats = character.stats;
      card.className = `details-card character${this.mine.has(actor.id) ? " mine" : ""}`;
      element("#details-name").textContent = this.characterName(actor.id);
      element("#details-kind").textContent = names
        ? `${CLASS_NAMES[names.class]} · rank ${names.rank} · level ${level}` +
          (character.position === null ? " · not on the map yet" : "") +
          (character.protectedBy !== undefined ? ` · protected by ${this.characterName(character.protectedBy)}` : "") +
          // A renew on it (design.md, Renew): also on a character without abilities of its own.
          ((character.renewTurns ?? 0) > 0 ? ` · renew ${character.renewTurns} ${character.renewTurns === 1 ? "turn" : "turns"} left` : "") +
          (character.ward ? ` · ward ${character.ward.shield} by ${this.characterName(character.ward.by)}` : "")
        : "";
      element("#details-stats").replaceChildren(
        fact("HP", `${character.hp}/${stats.hitPoints}`),
        fact(STATS.actions.name, stats.actions),
        fact(STATS.movement.name, stats.movement),
        // A caster's melee attacks do half damage (design.md, The caster): both values.
        fact(
          STATS.attackDamage.name,
          character.halfMeleeDamage ? `${stats.attackDamage} (melee ${meleeDamage(character)})` : stats.attackDamage,
        ),
        // Only a healer has healing power (design.md, The healer).
        ...(stats.healingPower !== undefined ? [fact(STATS.healingPower.name, stats.healingPower)] : []),
        // Only a range that isn't 1 to 1, like a ranger's "2–3" (design.md, Ranged attacks for characters).
        ...(isRangedAttack(attackRange(character)) ? [fact(STATS.range.name, rangeText(attackRange(character)))] : []),
        fact("Planned", `${actionsUsed(this.plans.get(actor.id) ?? [])}/${stats.actions}`),
      );
      // Also for other players' characters: their plans come in live too.
      const line = abilitiesLine(character, this.plans.get(actor.id) ?? []);
      abilities.hidden = line === undefined;
      abilities.textContent = line === undefined ? "" : `Abilities: ${line}`;
      return;
    }

    const monster = state.monsters.find((m) => m.id === actor.id)!;
    const type = MONSTER_TYPES[monster.type];
    const stats = monsterStats(monster.type, state.difficulty);
    card.className = `details-card monster${monster.asleep ? " asleep" : ""}`;
    element("#details-name").textContent = this.monsterName(actor.id);
    element("#details-kind").textContent = !monster.asleep
      ? monster.stunned
        ? "Stunned: skips its next turn"
        : monster.frozen
          ? "Frozen: can't move on its next turn, but still attacks"
          : monster.tauntedBy !== undefined
            ? `Taunted by ${this.characterName(monster.tauntedBy)}: goes after it on its next turn`
            : "Awake"
      : type.alertRange !== undefined
        ? `On guard: wakes when a character comes within ${type.alertRange} hexes`
        : "Asleep behind a closed door";
    element("#details-stats").replaceChildren(
      fact("HP", `${monster.hp}/${stats.hitPoints}`),
      fact(STATS.actions.name, stats.actions),
      fact(STATS.movement.name, stats.movement),
      fact(STATS.attackDamage.name, stats.attackDamage),
      fact("Range", type.range),
    );
  }

  /**
   * The win or loss screen, once the playback has reached the end. Going back
   * to the lobby replaces leaving: the game is over for everyone anyway.
   */
  private drawResult(): void {
    element("#game-result").hidden = this.result === null;
    if (this.result === null || !this.shown) return;
    const won = this.result === "won";
    element("#result-title").textContent = won ? "Victory!" : "Defeat";
    const difficulty = DIFFICULTIES[this.shown.difficulty].name;
    element("#result-text").textContent = won
      ? `All monsters are dead. The party won the dungeon on ${difficulty}.`
      : this.shown.abandoned
        ? `Nobody was connected for 30 minutes, so the dungeon ended. The party lost it on ${difficulty}.`
        : `All characters are dead. The party lost the dungeon on ${difficulty}.`;
    // The rewards (design.md, Rewards): the XP is kept either way, the
    // silver, wood and stone only come with a win.
    element("#result-rewards").replaceChildren(
      ...this.shown.characters.map((c) => textElement("li", this.rewardText(c))),
      textElement(
        "li",
        won
          ? `Every player earned ${winRewardText(this.winReward)}.`
          : "No silver, wood or stone: those only come with a win.",
      ),
      // Only shown to the players who get them, on their first win of the dungeon on this difficulty.
      ...(won
        ? this.oneTimeRewards.map((r) =>
            textElement("li", `Your first win of this dungeon on ${difficulty}: ${describeOneTimeReward(r)}.`),
          )
        : []),
    );
    if (!this.resultOnScreen) {
      this.resultOnScreen = true;
      this.actions.resultShown(this.myProgress(this.shown));
    }
  }

  /**
   * Shows or hides the leave screen (design.md, Leaving a running game). The
   * player is still in the game until they press "Back to Find a game" there.
   */
  setLeaving(leaving: boolean): void {
    this.leaving = leaving;
    this.drawLeaving();
  }

  /**
   * The leave screen: the XP each character has gained so far, as on the
   * result screen. Redrawn with every turn, since the game goes on while it
   * shows. Once the game has ended, the result screen takes its place.
   */
  private drawLeaving(): void {
    const shown = this.leaving && this.result === null && this.shown !== undefined;
    element("#game-leaving").hidden = !shown;
    element("#leave-game").hidden = shown || this.result !== null;
    if (!shown) return;
    element("#leaving-rewards").replaceChildren(
      ...this.shown!.characters.map((c) => textElement("li", this.rewardText(c))),
    );
  }

  /** "Name: +12 XP", with the levels it gained if any (issue #154): "Name: +12 XP, +1 level". */
  private rewardText(c: CharacterState): string {
    const names = this.names.get(c.id);
    const levels = names ? levelsGained(names.class, names.rank, c.maxXpGain, 0, c.xpGained) : 0;
    const levelText = levels > 0 ? `, +${levels} ${levels === 1 ? "level" : "levels"}` : "";
    return `${this.characterName(c.id)}: +${c.xpGained} XP${levelText}`;
  }

  /** Whether the game gave any of the player's own characters a level, or a max level to rank up from. */
  private myProgress(state: GameState): { levelledUp: boolean; reachedMaxLevel: boolean } {
    const progress = { levelledUp: false, reachedMaxLevel: false };
    for (const c of state.characters) {
      const names = this.names.get(c.id);
      if (!this.mine.has(c.id) || !names) continue;
      const own = progressInGame(names.class, names.rank, c.maxXpGain, c.xpGained);
      progress.levelledUp ||= own.levelledUp;
      progress.reachedMaxLevel ||= own.reachedMaxLevel;
    }
    return progress;
  }

  /** Marks the doors that are closed in the state on screen. */
  private drawDoors(): void {
    const state = this.shown;
    if (!state) return;
    for (const polygon of this.svg.querySelectorAll<SVGPolygonElement>("polygon.hex.door")) {
      const h = { q: Number(polygon.dataset.q), r: Number(polygon.dataset.r) };
      setDoorClosed(this.svg, h, isClosedDoor(state, h));
    }
  }

  /**
   * The walls characters created (design.md, Create wall): like a wall, with
   * a glowing edge and the turns it still stands.
   */
  /** The rangers' traps, as a small jagged mark on their hexes, visible to everyone (design.md, Trap). */
  private drawTraps(): void {
    const layer = this.svg.querySelector("g.traps");
    const state = this.shown;
    if (!layer || !state) return;
    layer.replaceChildren(...(state.traps ?? []).map((trap) => trapMark(trap.hex, "trap")));
  }

  private drawCreatedWalls(): void {
    const layer = this.svg.querySelector("g.created-walls");
    const state = this.shown;
    if (!layer || !state) return;
    const shapes: SVGElement[] = [];
    for (const wall of state.createdWalls ?? []) {
      for (const h of wall.hexes) {
        shapes.push(svgElement("polygon", { class: "created-wall", points: hexCorners(h) }));
        const { x, y } = hexCentre(h);
        const left = svgElement("text", { class: "created-wall-turns", x, y });
        left.textContent = String(wall.turnsLeft);
        shapes.push(left);
      }
    }
    layer.replaceChildren(...shapes);
  }

  /**
   * The characters and monsters on the map. Tokens are kept between redraws
   * and only moved, so CSS can animate the move; that's why this updates the
   * existing elements instead of drawing everything anew.
   */
  private drawTokens(events: readonly GameEvent[]): void {
    const state = this.shown;
    const layer = this.svg.querySelector("g.tokens");
    if (!state || !layer) return;

    const wanted: {
      key: string;
      actor: Actor;
      position: Hex;
      hp: number;
      asleep: boolean;
      stunned: boolean;
      frozen: boolean;
    }[] = [
      ...state.characters
        .filter((c) => c.hp > 0 && c.position !== null)
        .map((c) => ({
          key: `c${c.id}`,
          actor: { kind: "character", id: c.id } as Actor,
          position: c.position!,
          hp: c.hp,
          asleep: false,
          stunned: false,
          frozen: false,
        })),
      ...state.monsters
        .filter((m) => m.hp > 0)
        .map((m) => ({
          key: `m${m.id}`,
          actor: { kind: "monster", id: m.id } as Actor,
          position: m.position,
          hp: m.hp,
          asleep: m.asleep,
          stunned: m.stunned,
          frozen: m.frozen ?? false,
        })),
    ];

    const marked = this.cardMarked();
    const existing = new Map<string, SVGGElement>();
    for (const token of layer.querySelectorAll<SVGGElement>("g.token:not(.dying)")) {
      existing.set(token.dataset.key!, token);
    }

    for (const { key, actor, position, hp, asleep, stunned, frozen } of wanted) {
      let token = existing.get(key);
      existing.delete(key);
      if (!token) {
        token = this.createToken(key, actor);
        if (events.some((e) => e.type === "placed" || e.type === "revived")) token.classList.add("appearing");
        layer.append(token);
      }
      const { x, y } = hexCentre(position);
      // Set through `style` (CSSOM), not a style="" attribute: our Content
      // Security Policy blocks inline style attributes, but not this.
      token.style.transform = `translate(${x}px, ${y}px)`;
      // A leap is a jump (design.md, Leap): the token grows and shrinks again while it slides there.
      if (events.some((e) => e.type === "moved" && e.ability === "leap" && sameActor(e.actor, actor))) {
        token.querySelector(".body")?.animate(
          [{ transform: "scale(1)" }, { transform: "scale(1.5)" }, { transform: "scale(1)" }],
          { duration: 450 * this.pace, easing: "ease-in-out" },
        );
      }
      // A teleport (design.md, Teleport): the token vanishes, and appears again on its new hex.
      if (events.some((e) => e.type === "moved" && e.ability === "teleport" && sameActor(e.actor, actor))) {
        token.animate([{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], {
          duration: 600 * this.pace,
        });
      }
      token.querySelector(".hp")!.textContent = String(hp);
      this.showTokenState(token, actor, marked, { asleep, stunned, frozen });
      for (const e of events) {
        if (e.type === "attacked" && sameActor(e.target, actor)) this.showHit(token, e.damage, e.absorbed);
      }
      if (actor.kind === "character" && this.levelledUpBy(state, actor.id, events)) this.showLevelUp(token);
    }

    // Whoever is no longer on the map (died) fades out, then is removed.
    for (const token of existing.values()) {
      token.classList.add("dying");
      window.setTimeout(() => token.remove(), STEP_MS * this.pace);
    }
  }

  private createToken(key: string, actor: Actor): SVGGElement {
    const token = this.tokenGroup(actor);
    token.dataset.key = key;
    token.append(svgElement("text", { class: "hp", y: HEX_SIZE * 0.72 }));
    return token;
  }

  /**
   * A token without its HP: the disc in its colour, the picture of its class
   * or monster type (token-art.ts) and its letter in a small badge. The map
   * and the initiative track both draw tokens with this, so they always look
   * the same (issue #350).
   */
  private tokenGroup(actor: Actor): SVGGElement {
    const isCharacter = actor.kind === "character";
    const token = svgElement("g", { class: `token ${actor.kind}` });
    if (isCharacter && this.mine.has(actor.id)) token.classList.add("mine");
    // The class and rank of a character come with the game; should they be
    // missing, it shows as a rank 1 adventurer rather than breaking the map.
    const names = isCharacter ? this.names.get(actor.id) : undefined;
    // The selection ring is always there, and only shown on the selected token (see style.css).
    token.append(
      svgElement("circle", { class: "selection", r: HEX_SIZE * 0.68 }),
      svgElement("circle", { class: "body", r: TOKEN_RADIUS }),
      isCharacter ? characterArt(names?.class ?? "adventurer", names?.rank ?? 1) : monsterArt(this.monsterType(actor.id).id),
      tokenBadge(isCharacter ? characterLetter(actor.id) : this.monsterLetter(actor.id)),
    );
    return token;
  }

  /** The states a token shows, on the map and on the track alike (see style.css). */
  private showTokenState(
    token: SVGGElement,
    actor: Actor,
    marked: Actor | undefined,
    { asleep, stunned, frozen }: { asleep: boolean; stunned: boolean; frozen: boolean },
  ): void {
    token.classList.toggle("acting", sameActor(this.acting, actor));
    // Greyed out until its room wakes up (design.md, Doors and sleeping rooms).
    token.classList.toggle("asleep", asleep);
    // A dashed outline until it has skipped its turn (design.md, Stun).
    token.classList.toggle("stunned", stunned);
    // A pale blue outline until its frozen turn is over (design.md, Frost wave).
    token.classList.toggle("frozen", frozen);
    // A halo on the own character that taps plan for, when there is a choice.
    token.classList.toggle("selected", actor.kind === "character" && this.mine.size > 1 && actor.id === this.selected);
    // A dashed ring on the one in the details card, if it isn't the selected character.
    token.classList.toggle("in-card", sameActor(marked, actor));
  }

  /**
   * Whether these events gave a character a level (issue #154). `state` is
   * the state after them, so its XP gained before is that minus the gain.
   */
  private levelledUpBy(state: GameState, id: CharacterId, events: readonly GameEvent[]): boolean {
    const names = this.names.get(id);
    const character = state.characters.find((c) => c.id === id);
    if (!names || !character) return false;
    return events.some((e) => {
      const gain = e.type === "xpGained" ? e.gains.find((g) => g.characterId === id) : undefined;
      return (
        gain !== undefined &&
        levelsGained(names.class, names.rank, character.maxXpGain, character.xpGained - gain.xp, character.xpGained) > 0
      );
    });
  }

  /** An arrow above the character that floats up and fades out (issue #154). */
  private showLevelUp(token: SVGGElement): void {
    token.querySelector(".level-up")?.remove();
    // An upward arrow: a triangle head on a short shaft, above the token.
    const arrow = svgElement("polygon", {
      class: "level-up",
      points: "0,-40 -9,-30 -4,-30 -4,-20 4,-20 4,-30 9,-30",
    });
    token.append(arrow);
    window.setTimeout(() => arrow.remove(), LEVEL_UP_MS * this.pace);
  }

  /** A short flash and the damage floating up from the target, with what its ward absorbed (design.md, Ward). */
  private showHit(token: SVGGElement, damage: number, absorbed = 0): void {
    token.classList.remove("hit");
    // Reading the size forces the browser to notice the class was removed,
    // so adding it again restarts the animation.
    void token.getBoundingClientRect();
    token.classList.add("hit");
    const text = svgElement("text", { class: "damage", y: -HEX_SIZE * 0.6 });
    text.textContent = absorbed > 0 ? `-${damage} (${absorbed} absorbed)` : `-${damage}`;
    token.append(text);
    window.setTimeout(() => {
      text.remove();
      token.classList.remove("hit");
    }, STEP_MS * this.pace);
  }

  /**
   * The initiative track: each character in turn order, followed by its
   * monsters, with how many of its actions are planned and the time until
   * its next turn. It starts with the next to act, so the group that just
   * acted is at the end. The player's own characters that still need an
   * action stand out (design.md, Turns: the initiative track).
   *
   * This runs every COUNTDOWN_MS, so it keeps the chips and only updates
   * them. Replacing them would break clicks: the browser fires `click` only
   * when the button goes down and up on the same element, and a chip that was
   * swapped out in between is no longer the same element (issue #73). Moving
   * a chip to another place in the list keeps it the same element. When a
   * character or monster leaves the track, the other chips are kept too.
   */
  private drawTrack(): void {
    const state = this.shown;
    if (!state) return;
    const next = this.result === null ? this.nextTurns[0]?.characterId : undefined;
    const track = element("#track");

    // Build new chips only when what is on the track changes.
    const layout = state.track
      .map((slot) => `${slot.characterId}:${this.characterName(slot.characterId)}:${slot.monsterIds.join(",")}`)
      .join("|");
    const jump = this.trackJumps || matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.trackJumps = false;
    const before = jump ? undefined : chipPositions(track);
    let moved = false;
    if (track.dataset.layout !== layout) {
      track.dataset.layout = layout;
      track.replaceChildren(...this.trackChips(state, track));
      moved = true;
    }
    if (this.orderTrackChips(track)) moved = true;
    if (before && moved) slideChips(track, before, SLIDE_MS * this.pace);
    const marked = this.cardMarked();

    for (const item of track.querySelectorAll<HTMLLIElement>("li.character")) {
      const id = Number(item.dataset.character);
      const character = state.characters.find((c) => c.id === id);
      const plan = this.plans.get(id);
      // A placement costs no action (issue #390), so it doesn't count here.
      const planned = actionsUsed(plan ?? []);
      const actions = this.actionsOf(id);
      const mine = this.mine.has(id);
      item.classList.toggle("mine", mine);
      // Colour is never the only signal: the count below says the same.
      item.classList.toggle("needs-plan", mine && planned < actions);
      item.classList.toggle("planned", mine && planned >= actions);
      item.classList.toggle("next", id === next);
      // The token shows acting, the halo of the selected character (tapping a
      // chip chooses which one to plan for) and the details card ring.
      this.showTokenState(item.querySelector("g.token")!, { kind: "character", id }, marked, {
        asleep: false,
        stunned: false,
        frozen: false,
      });
      const name = this.characterName(id);
      item.title = plan
        ? `${name}: plans to ${plan.map((a) => a.type).join(", then ")}`
        : character?.position === null
          ? `${name}: not on the map yet`
          : name;
      item.querySelector(".entered")!.textContent =
        character?.position === null ? "(not entered)" : character?.protectedBy !== undefined ? "(protected)" : "";
      item.querySelector(".passives")!.textContent = character ? passivesText(character).trim() : "";
      item.querySelector(".planned-count")!.textContent = `${planned}/${actions}`;
      const seconds = this.secondsUntil(id);
      item.querySelector(".countdown")!.textContent = seconds === undefined ? "" : seconds === 0 ? "now" : `${seconds} s`;
    }
    for (const item of track.querySelectorAll<HTMLLIElement>("li.monster")) {
      const id = Number(item.dataset.monster);
      const monster = state.monsters.find((m) => m.id === id);
      const asleep = monster?.asleep ?? false;
      const stunned = monster?.stunned ?? false;
      const frozen = monster?.frozen ?? false;
      const taunted = monster?.tauntedBy;
      const range = this.monsterType(id).alertRange;
      this.showTokenState(item.querySelector("g.token")!, { kind: "monster", id }, marked, { asleep, stunned, frozen });
      const name = this.monsterName(id);
      item.title = !asleep
        ? stunned
          ? `${name}, stunned: skips its next turn`
          : frozen
            ? `${name}, frozen: can't move on its next turn, but still attacks`
            : taunted !== undefined
            ? `${name}, taunted by ${this.characterName(taunted)}: goes after it on its next turn`
            : name
        : range !== undefined
          ? `${name}, on guard: skips its turns until a character comes within ${range} hexes or attacks it`
          : `${name}, asleep behind a closed door: skips its turns until the door opens`;
      // Asleep or on guard shows as the greyed-out token, as on the map; the
      // effects that wear off after one turn are spelled out next to it.
      item.querySelector(".status")!.textContent = asleep
        ? ""
        : stunned
          ? "(stunned)"
          : frozen
            ? "(frozen)"
            : taunted !== undefined
              ? "(taunted)"
              : "";
    }

    const nextLine = element("#next-turn");
    const seconds = next === undefined ? undefined : this.secondsUntil(next);
    nextLine.textContent =
      next === undefined || seconds === undefined
        ? ""
        : this.paused
          ? `Waiting for you to press Start. The first turn comes ${seconds} s after that.`
          : `Next turn: ${this.characterName(next)}, ${seconds === 0 ? "now" : `in ${seconds} s`}`;
    this.keepTrackHeight(track);
  }

  /**
   * Keeps the track from getting lower during a game (issue #229). Its chips
   * wrap onto as many lines as they need, and that changes all the time: the
   * order rotates, the countdowns change the width of the chips, monsters
   * die. On a phone the map is right below the track, so every change moved
   * the map. This measures the height the chips need now and sets the
   * min-height to the tallest so far.
   *
   * It measures from the chips themselves: from the top of the highest to
   * the bottom of the lowest. An earlier version took the min-height away
   * for a moment to measure the track itself, but the page was then shorter
   * for that moment, and the browser moved a scrolled page back up to fit
   * it, four times a second (issue #378). `offsetTop` and `offsetHeight`
   * are the chips' place in the layout, without the slide of `slideChips`,
   * which moves them on screen only (a CSS transform).
   */
  private keepTrackHeight(track: HTMLElement): void {
    const chips = [...track.children] as HTMLElement[];
    const needed =
      chips.length === 0
        ? 0
        : Math.max(...chips.map((chip) => chip.offsetTop + chip.offsetHeight)) -
          Math.min(...chips.map((chip) => chip.offsetTop));
    this.trackHeight = Math.max(this.trackHeight, needed);
    track.style.minHeight = `${this.trackHeight}px`;
  }

  /**
   * Puts the chips in the order of `trackOrder` (see Playback above). Chips
   * that it doesn't know yet go at the end. `append` of a chip that is
   * already in the list moves it, so only the order changes and every chip
   * stays the same element. Returns whether any chip moved.
   */
  private orderTrackChips(track: HTMLElement): boolean {
    const chips = new Map([...track.children].map((chip) => [chipKeyOf(chip as HTMLElement), chip]));
    this.trackOrder = this.trackOrder.filter((key) => chips.has(key));
    for (const key of chips.keys()) if (!this.trackOrder.includes(key)) this.trackOrder.push(key);
    const ordered = this.trackOrder.map((key) => chips.get(key)!);
    if (!ordered.some((chip, i) => track.children[i] !== chip)) return false;
    track.append(...ordered);
    return true;
  }

  /**
   * The chips for the track: the ones already in `track` where they are
   * still on it, and new, empty ones for the rest; `drawTrack` fills in what
   * changes.
   */
  private trackChips(state: GameState, track: HTMLElement): HTMLLIElement[] {
    const existing = new Map([...track.children].map((chip) => [chipKeyOf(chip as HTMLElement), chip as HTMLLIElement]));
    const items: HTMLLIElement[] = [];
    for (const slot of state.track) {
      const kept = existing.get(chipKey({ kind: "character", id: slot.characterId }));
      if (kept) {
        kept.querySelector(".name")!.textContent = this.characterName(slot.characterId);
        items.push(kept);
      } else {
        items.push(this.characterChip(slot.characterId));
      }
      for (const monsterId of slot.monsterIds) {
        items.push(existing.get(chipKey({ kind: "monster", id: monsterId })) ?? this.monsterChip(monsterId));
      }
    }
    return items;
  }

  /**
   * A chip for the track (issue #350): the same token as on the map, then
   * the short status that `drawTrack` fills in. The name is in the chip too,
   * hidden, for screen readers; the hover title has it for mouse users.
   */
  private characterChip(id: CharacterId): HTMLLIElement {
    const item = document.createElement("li");
    item.className = "character";
    item.dataset.character = String(id);
    item.append(this.chipToken({ kind: "character", id }));
    for (const className of ["name visually-hidden", "entered", "passives", "planned-count", "countdown"]) {
      const span = document.createElement("span");
      span.className = className;
      item.append(span);
    }
    // textContent, never innerHTML: names come from other players.
    item.querySelector(".name")!.textContent = this.characterName(id);
    return item;
  }

  private monsterChip(monsterId: MonsterId): HTMLLIElement {
    const item = document.createElement("li");
    item.className = "monster";
    item.dataset.monster = String(monsterId);
    const name = document.createElement("span");
    name.className = "name visually-hidden";
    name.textContent = this.monsterName(monsterId);
    const status = document.createElement("span");
    status.className = "status";
    item.append(this.chipToken({ kind: "monster", id: monsterId }), name, status);
    return item;
  }

  /** The token on a track chip: an SVG of its own, at the same size as on the map. */
  private chipToken(actor: Actor): SVGSVGElement {
    // Room for the selection halo around the disc.
    const edge = HEX_SIZE * 0.7;
    const svg = svgElement("svg", {
      class: "chip-token",
      viewBox: `${-edge} ${-edge} ${2 * edge} ${2 * edge}`,
      "aria-hidden": "true",
    });
    svg.append(this.tokenGroup(actor));
    return svg;
  }

  /**
   * Everything about plans: the highlighted hexes the selected character can
   * tap, a marker for every planned action of every character, the monster
   * preview, and the line under the map that says what the player's own
   * character will do.
   */
  private drawPlanning(): void {
    const layer = this.svg.querySelector("g.plans");
    const state = this.latest;
    if (!state || !layer) return;
    const preview = this.result === null && gameResult(state) === null ? this.runPreview(state) : undefined;
    const cancelled = new Map(
      (preview?.cancellations ?? []).map((c) => [`${c.characterId}:${c.action}`, c] as const),
    );

    const targets = this.tapTargets();
    const range = this.rangeHexes(state);
    for (const polygon of this.svg.querySelectorAll<SVGPolygonElement>("polygon.hex")) {
      const key = `${polygon.dataset.q},${polygon.dataset.r}`;
      const action = targets.get(key);
      polygon.classList.toggle("target", action !== undefined);
      polygon.classList.toggle(
        "attack",
        action?.type === "attack" ||
          action?.type === "heavyStrike" ||
          action?.type === "charge" ||
          action?.type === "stun",
      );
      polygon.classList.toggle("open-door", action?.type === "openDoor");
      polygon.classList.toggle("alert-range", range.kind === "alert" && range.hexes.has(key));
      polygon.classList.toggle("hit-range", range.kind === "hit" && range.hexes.has(key));
    }

    // Plan markers are cheap and don't animate: draw them anew each time.
    // Every move, attack and door opening is an arrow from where the action
    // before it leaves the character; a placement is a dashed ring on its
    // start hex. Two attacks on the same monster from the same hex would be
    // the same arrow, so they become one arrow with both numbers ("1,2").
    const markers: SVGElement[] = [];
    for (const [characterId, { plan, used, firstAction, start }] of this.drawnPlans()) {
      const mine = this.mine.has(characterId) ? " mine" : "";
      const arrows = new Map<
        string,
        { from: Hex; to: Hex; via: Hex[]; type: PlannedAction["type"]; failing: string; numbers: number[] }
      >();
      // The first action starts where the character is now (as drawn), or
      // for a used plan halfway through, where its first remaining action started.
      const shownCharacter = this.shown?.characters.find((c) => c.id === characterId);
      let from = start !== undefined ? start : (shownCharacter?.position ?? null);
      const counts = shownCharacter?.abilityUpgrades ?? {};
      // Only actions that cost one are numbered: a placement is free, so the
      // first action after it is 1 (design.md, Planning; issue #404).
      const numbered = actionsUsed(plan) > 1;
      plan.forEach((action, index) => {
        if (index < firstAction) return; // Already shown: its arrow is gone.
        const actionNo = actionNumber(plan, index);
        const to = this.actionHex(action);
        const start = from;
        from = positionAfter(from, action, counts);
        // The preview is about the latest plans, not about a used one still waiting in the playback.
        const failing = !used && cancelled.has(`${characterId}:${index}`) ? " cancelled" : "";
        if (action.type === "protect") {
          // A shield on the ally's hex (design.md, Protect).
          if (!to || !hexElement(this.svg, to)) return;
          markers.push(shieldMarker(to, `${mine}${failing}`, numbered ? String(actionNo) : ""));
          return;
        }
        if (action.type === "healingTouch" || action.type === "renew" || action.type === "ward") {
          // A green arrow to the ally's token with a plus at the tip, or a
          // green ring on the healer's own hex (design.md, The healer).
          if (!start) return;
          const number = numbered ? String(actionNo) : "";
          // To where the target stands when the heal is carried out, as the
          // preview of the latest plans says; a used plan's heal to where it stands now (issue #451).
          const target =
            (used ? undefined : preview?.positionsAtTurn.get(characterId)?.get(action.target)) ??
            this.shown?.characters.find((c) => c.id === action.target)?.position;
          if (action.target === characterId || !target) {
            markers.push(ringMarker("heal", start, [], `${mine}${failing}`, number));
          } else {
            markers.push(planArrow(start, target, "heal", `${mine}${failing}`, number));
          }
          return;
        }
        if (action.type === "cleave" || action.type === "taunt") {
          // A ring around where the character will stand, with a burst (an
          // exclamation mark for a taunt) on every monster the preview says
          // it reaches.
          if (!start || !hexElement(this.svg, start)) return;
          const hits = (preview?.areaHits.get(characterId)?.[action.type] ?? []).map((hit) => hit.at);
          const number = numbered ? String(actionNo) : "";
          markers.push(ringMarker(action.type, start, hits, `${mine}${failing}`, number));
          return;
        }
        if (action.type === "revive") {
          // A dashed ring on the hex, labelled with the character, like a placement (design.md, Revive).
          if (!hexElement(this.svg, action.hex)) return;
          const label = numbered ? `${action.target}·${actionNo}` : String(action.target);
          markers.push(placementMarker(action.hex, `${mine}${failing}`, label));
          return;
        }
        if (action.type === "groupHeal") {
          // A green ring on the healer's hex (design.md, Group heal).
          if (!start || !hexElement(this.svg, start)) return;
          const number = numbered ? String(actionNo) : "";
          markers.push(ringMarker("groupHeal", start, [], `${mine}${failing}`, number));
          return;
        }
        if (action.type === "recall" || action.type === "focus") {
          // A ring on the caster's hex (design.md, Recall and Focus).
          if (!start || !hexElement(this.svg, start)) return;
          const number = numbered ? String(actionNo) : "";
          markers.push(ringMarker(action.type, start, [], `${mine}${failing}`, number));
          return;
        }
        if (action.type === "frostWave") {
          // A pale blue band along the hexes it covers, cut short where a
          // wall stops it (design.md, Frost wave).
          if (!start || !state) return;
          const length = frostWaveLength(counts);
          const line = lineFrom(stateAfterPlan(state, characterId, plan.slice(0, index)), start, action.target, length);
          const number = numbered ? String(actionNo) : "";
          if (line.length > 0) markers.push(bandMarker("frostWave", line, `${mine}${failing}`, number));
          return;
        }
        if (action.type === "trap") {
          // The trap's jagged mark on its hex, in the player's colour (design.md, Trap).
          if (!hexElement(this.svg, action.target)) return;
          markers.push(trapMarker(action.target, `${mine}${failing}`, numbered ? String(actionNo) : ""));
          return;
        }
        if (action.type === "piercingShot") {
          // A long red band along the hexes it covers, cut short where a wall
          // stops it, with a burst on every monster the preview says it hits
          // (design.md, Piercing shot).
          if (!start || !state) return;
          const planned = stateAfterPlan(state, characterId, plan.slice(0, index));
          const line = piercingShotHexes(planned, start, action.target, piercingShotLength(counts));
          const hits = (preview?.areaHits.get(characterId)?.piercingShot ?? []).map((hit) => hit.at);
          const number = numbered ? String(actionNo) : "";
          if (line.length > 0) markers.push(bandMarker("piercingShot", line, `${mine}${failing}`, number, start, hits));
          return;
        }
        if (action.type === "createWall") {
          // The hexes it goes up on, as the state is now: someone standing
          // on one leaves a gap (design.md, Create wall).
          if (!start || !state) return;
          const planned = stateAfterPlan(state, characterId, plan.slice(0, index));
          const line = lineFrom(planned, start, action.target, CREATED_WALL_LENGTH).filter((h) => isFree(planned, h));
          const number = numbered ? String(actionNo) : "";
          if (line.length > 0) markers.push(bandMarker("createWall", line, `${mine}${failing}`, number));
          return;
        }
        if (action.type === "fireball" || action.type === "meteor" || action.type === "volley") {
          // An arc to the target hex with a burst over the whole area, and on
          // every monster the preview says it hits (design.md, Fireball and
          // Meteor). A meteor's area is two rings around the hex.
          if (!start || !hexElement(this.svg, action.target)) return;
          const hits = (preview?.areaHits.get(characterId)?.[action.type] ?? []).map((hit) => hit.at);
          const number = numbered ? String(actionNo) : "";
          // A volley's area is a fireball's (design.md, Volley).
          const area =
            action.type === "meteor"
              ? state.map.hexes.filter((h) => distance(h, action.target) <= 2)
              : fireballArea(action.target);
          markers.push(spellMarker(start, action.target, area, hits, action.type, `${mine}${failing}`, number));
          return;
        }
        if (!to || !hexElement(this.svg, to)) return;
        if (action.type === "place" || !start) {
          // The placement costs no action, so it has no number (issue #404).
          markers.push(placementMarker(to, `${mine}${failing}`, String(characterId)));
          return;
        }
        // A move of more than 1 hex follows its path (design.md, Moving more
        // than 1 hex): the free one now, else the one over the map.
        let via: Hex[] = [];
        if (action.type === "move" && state && distance(start, to) > 1) {
          const movement = shownCharacter?.stats.movement ?? 1;
          const planned = stateAfterPlan(state, characterId, plan.slice(0, index));
          const path = freeMovePath(planned, start, to, movement) ?? mapPath(state.map, start, to, movement);
          via = path?.slice(0, -1) ?? [];
        }
        // A shot's arrow has a dashed shaft (design.md, Ranged attacks for characters).
        const shot = (action.type === "attack" && this.shoots(characterId)) || action.type === "pinningShot" ? " shot" : "";
        const key = `${hexKey(start)}>${hexKey(to)}:${action.type}${failing}`;
        const arrow = arrows.get(key) ?? { from: start, to, via, type: action.type, failing: `${shot}${failing}`, numbers: [] };
        arrow.numbers.push(actionNo);
        arrows.set(key, arrow);
      });
      for (const arrow of arrows.values()) {
        const number = numbered ? numbersLabel(arrow.numbers) : "";
        markers.push(
          planArrow(arrow.from, arrow.to, arrow.type, `${mine}${arrow.failing}`, number, this.tokenAt(arrow.to) !== undefined, arrow.via),
        );
      }
    }
    // Actions that won't go through are drawn on top, so they stay visible
    // when another character's arrow points at the same hex: that is
    // usually why they fail.
    const onTop = (m: SVGElement) => (m.classList.contains("cancelled") ? 1 : 0);
    layer.replaceChildren(...markers.sort((a, b) => onTop(a) - onTop(b)));

    this.drawPlanButtons();
    this.drawPreview(state, preview);
    this.drawMenu();
  }

  /**
   * The range of the monster whose range was tapped open, as hex keys:
   *
   * - On guard: its alert range, every hex of the map within that many hexes
   *   in a straight line, pillars and walls or not, like the rule itself.
   * - With a ranged attack: the hexes it can hit right now, within its range
   *   and in line of sight. A character in the way hides the hexes behind it.
   *
   * Empty when none is shown. Once that monster is dead, or a guard without
   * a ranged attack is awake, its range is hidden.
   */
  private rangeHexes(state: GameState): { kind: "alert" | "hit"; hexes: Set<string> } {
    const monster = state.monsters.find((m) => m.id === this.rangeShown);
    const type = monster && MONSTER_TYPES[monster.type];
    if (monster && type && monster.hp > 0) {
      if (monster.asleep && type.alertRange !== undefined) {
        const alert = type.alertRange;
        const hexes = state.map.hexes.filter((h) => distance(h, monster.position) <= alert);
        return { kind: "alert", hexes: new Set(hexes.map(hexKey)) };
      }
      if (type.range > 1) {
        const hexes = state.map.hexes.filter((h) => canHit(state, monster, h));
        return { kind: "hit", hexes: new Set(hexes.map(hexKey)) };
      }
    }
    this.rangeShown = undefined;
    return { kind: "hit", hexes: new Set() };
  }

  /**
   * The characters and monsters (as `chipKey`s) that still have a part of a
   * turn waiting in the playback: their tokens aren't where the latest state
   * has them yet, so their new arrows wait (see Arrows above).
   */
  private waitingActors(): Set<string> {
    return new Set(this.queue.flatMap((item) => (item.kind === "done" ? [chipKey(item.actor)] : [])));
  }

  /**
   * The plan to draw for each character (see Arrows above). One with a turn
   * waiting in the playback keeps the plan that turn used until it is shown
   * acting, and has none while it acts. One with nothing waiting has its
   * latest plan. `used`: the plan is a used one, not the latest.
   */
  private drawnPlans(): Map<CharacterId, DrawnPlan> {
    const drawn = new Map<CharacterId, DrawnPlan>();
    for (const [id, plan] of this.plans) drawn.set(id, { plan, used: false, firstAction: 0 });
    const seen = new Set<CharacterId>();
    // Per turn in the queue: how many steps of each actor are still waiting,
    // and the first action of the turn's character that still has a step waiting.
    let stepsWaiting = new Map<string, number>();
    let firstWaitingAction: number | undefined;
    // The step on screen now counts as waiting: an action's arrow goes once its last step is over.
    for (const item of [...(this.showing ? [this.showing] : []), ...this.queue]) {
      if (item.kind === "turn") {
        stepsWaiting = new Map();
        firstWaitingAction = undefined;
      }
      if (item.kind === "events") {
        const key = chipKey(item.owner);
        // The step on screen has started: it doesn't count for "hasn't started acting yet".
        if (item !== this.showing) stepsWaiting.set(key, (stepsWaiting.get(key) ?? 0) + 1);
        if (item.action !== undefined) firstWaitingAction = Math.min(firstWaitingAction ?? item.action, item.action);
      }
      if (item.kind !== "done" || item.actor.kind !== "character" || seen.has(item.actor.id)) continue;
      // Only its oldest turn in the queue counts: that is the one on screen next.
      const id = item.actor.id;
      seen.add(id);
      drawn.delete(id);
      const used = item.used;
      if (!used) continue; // It had no plan: nothing to draw until it is done.
      if (used.actions) {
        // Only the actions that still have a step waiting keep their arrows.
        if (firstWaitingAction === undefined) continue;
        const start = used.actions.starts[firstWaitingAction] ?? null;
        drawn.set(id, { plan: used.plan, used: true, firstAction: firstWaitingAction, start });
      } else if ((stepsWaiting.get(chipKey(item.actor)) ?? 0) === used.steps) {
        // Without knowing the actions: the whole plan until it starts acting.
        drawn.set(id, { plan: used.plan, used: true, firstAction: 0 });
      }
    }
    return drawn;
  }

  /**
   * What will happen with the current plans: arrows for the monsters on the
   * map. Like the plans, the preview is worked out against the latest state.
   * A monster's arrows (and a heal's numbers) wait while it still has a part
   * of a turn waiting in the playback, because until then its token isn't
   * where the arrows would start (see Arrows above).
   */
  private drawPreview(state: GameState, preview: Preview | undefined): void {
    const layer = this.svg.querySelector("g.preview");
    layer?.replaceChildren();
    if (!preview || !layer) return;

    const waiting = this.waitingActors();
    const isWaiting = (actor: Actor) => waiting.has(chipKey(actor));
    const shapes: SVGElement[] = [];
    // What each planned heal heals, and the hit points after it, on the
    // target's hex: bottom left, as the monsters' damage is top left.
    for (const [healerId, heals] of preview.heals) {
      if (isWaiting({ kind: "character", id: healerId })) continue;
      for (const heal of heals) {
        if (isWaiting({ kind: "character", id: heal.targetId })) continue;
        const at = state.characters.find((c) => c.id === heal.targetId)?.position;
        if (!at) continue;
        const { x, y } = hexCentre(at);
        const text = svgElement("text", { class: "preview-heal", x: x - HEX_SIZE * 0.45, y: y + HEX_SIZE * 0.5 });
        text.textContent = `+${heal.healed}→${heal.hpAfter}`;
        shapes.push(text);
      }
    }
    for (const [id, p] of preview.monsters) {
      if (p.type !== "acts" || isWaiting({ kind: "monster", id })) continue;
      let from = state.monsters.find((m) => m.id === id)!.position;
      for (const step of p.steps) {
        if (step.type === "trap") {
          // It set off a trap where it stands now (design.md, Trap).
          const { x, y } = hexCentre(from);
          const damage = svgElement("text", { class: "preview-damage", x: x - HEX_SIZE * 0.45, y: y - HEX_SIZE * 0.45 });
          damage.textContent = `-${step.damage}`;
          shapes.push(damage);
        } else if (step.type === "move") {
          shapes.push(previewLine(step.from, step.to, "preview-line"));
          const { x, y } = hexCentre(step.to);
          shapes.push(svgElement("circle", { class: "preview-ghost", cx: x, cy: y, r: HEX_SIZE * 0.5 }));
          from = step.to;
        } else {
          const ranged = distance(from, step.targetAt) > 1 ? " ranged" : "";
          shapes.push(previewAttackLine(from, step.targetAt, `preview-line attack${ranged}`));
          const { x, y } = hexCentre(step.targetAt);
          // Top left inside the hex: plan markers use the top right.
          const damage = svgElement("text", { class: "preview-damage", x: x - HEX_SIZE * 0.45, y: y - HEX_SIZE * 0.45 });
          damage.textContent = `-${step.damage}`;
          shapes.push(damage);
        }
      }
    }
    layer.replaceChildren(...shapes);
  }

  /** The preview for the coming cycle, or `undefined` if the rules couldn't work it out. */
  private runPreview(state: GameState): Preview | undefined {
    try {
      return previewCycle(
        state,
        this.nextTurns.map((t) => t.characterId),
        this.plans,
      );
    } catch (error) {
      // A preview is a nice-to-have: better none than a broken game screen.
      console.warn("Couldn't work out the preview.", error);
      return undefined;
    }
  }

  /**
   * The rules of each monster type in this game (design.md, Monsters): its
   * stats from the monster type's data on the game's difficulty, and how it
   * chooses a target and a route.
   */
  private drawMonsterRules(state: GameState): void {
    const parts: HTMLElement[] = [];
    for (const typeId of new Set(state.monsters.map((m) => m.type))) {
      const type = MONSTER_TYPES[typeId];
      const ruleList = (rules: readonly TargetRuleId[]) => {
        const list = document.createElement("ol");
        list.append(...rules.map((rule) => textElement("li", TARGET_RULES[rule].description)));
        return list;
      };
      const typeStats = monsterStats(typeId, state.difficulty);
      const stats = COMMON_STAT_IDS.map((stat) => `${STATS[stat].name}: ${typeStats[stat]}`);
      parts.push(
        textElement("h4", type.name),
        textElement("p", [...stats, `Range: ${type.range}`].join(", ") + "."),
      );
      if (type.rangedTargetRules) {
        parts.push(
          textElement(
            "p",
            `For each of its actions: if one or more players are within ${type.range} hexes and in line of sight, it shoots one of them, without moving, chosen with these rules, in order, until one player is left:`,
          ),
          ruleList(type.rangedTargetRules),
          textElement(
            "p",
            "Otherwise it moves 1 hex towards its target, chosen with these rules, in order, until one player is left:",
          ),
        );
      } else {
        parts.push(
          textElement(
            "p",
            type.range > 1
              ? `For each of its actions it attacks its target if the target is within ${type.range} hexes and in line of sight, and otherwise moves 1 hex towards it. It chooses its target again for every action.`
              : "For each of its actions it attacks its target if the target is next to it, and otherwise moves 1 hex towards it. It chooses its target again for every action.",
          ),
          textElement("p", "It chooses its target with these rules, in order, until one player is left:"),
        );
      }
      parts.push(
        ruleList(type.targetRules),
        textElement(
          "p",
          "Characters, other monsters and closed doors block its way. When several moves get it equally close, it takes the first of them going clockwise, starting at straight up.",
        ),
        textElement(
          "p",
          type.alertRange !== undefined
            ? `It starts on guard (greyed out): it skips its turns until, at the start of its turn, a character is within ${type.alertRange} hexes in a straight line, or until it is attacked. After that it stays awake. Doors don't wake it. Tap it to see its alert range.`
            : "Monsters never open doors. A monster in a room behind a closed door is asleep (greyed out): it skips its turns until a door into its room is opened.",
        ),
      );
      if (type.range > 1) {
        parts.push(
          textElement(
            "p",
            "Line of sight: the straight line between the centres of the two hexes doesn't pass a wall, pillar, closed door or character. Monsters don't block it. When the line runs exactly along the border between two hexes, it is only blocked if both of them block it. Tap it to see the hexes it can hit right now.",
          ),
        );
      }
    }
    element("#monster-rules-body").replaceChildren(...parts);
  }

  private drawPlanButtons(): void {
    const clear = element<HTMLButtonElement>("#clear-plan-button");
    const undo = element<HTMLButtonElement>("#undo-plan-button");
    const id = this.selected;
    const plan = id === undefined ? undefined : this.plans.get(id);
    // Disabled rather than hidden, so the buttons stay in the same place.
    clear.disabled = plan === undefined;
    undo.disabled = plan === undefined;
    element("#planning").hidden = id === undefined || this.result !== null;
  }

  /** "itself" for the healer's own heal, otherwise the character's name. */
  private healTargetName(targetId: CharacterId, healerId: CharacterId | undefined): string {
    return targetId === healerId ? "itself" : this.characterName(targetId);
  }

  /**
   * "Its plan" with 1 action per turn, otherwise "action 2 of its plan", or
   * "its placement". For the log, which also shows other players'
   * characters. `index` is the action's index in `plan`, the plan the turn
   * used; a placement costs no action, so it isn't counted (issue #404).
   */
  private actionName(characterId: CharacterId, index: number, plan: Plan | undefined): string {
    if (plan?.[index]?.type === "place") return "its placement";
    const number = plan ? actionNumber(plan, index) : index + 1;
    return this.actionsOf(characterId) > 1 ? `action ${number} of its plan` : "its plan";
  }

  /** Whole seconds until the character's next turn, counted down from when the server said it. */
  private secondsUntil(characterId: CharacterId): number | undefined {
    const entry = this.nextTurns.find((t) => t.characterId === characterId);
    if (!entry) return undefined;
    // A paused game's clock stands still, so the countdown does too.
    const elapsed = this.paused ? 0 : (performance.now() - this.nextTurnsReceivedAt) / 1000;
    return Math.ceil(Math.max(0, entry.inSeconds - elapsed));
  }

  private addLog(line: string | undefined): void {
    if (line === undefined) return;
    this.log = [line, ...this.log].slice(0, LOG_LINES);
    this.drawLog();
  }

  private drawLog(): void {
    element("#game-log").replaceChildren(
      ...this.log.map((line) => {
        const item = document.createElement("li");
        item.textContent = line;
        return item;
      }),
    );
  }

  // ---- Text ----

  /** "A Runner (Ann)": the character's letter in the game (actor-letters.ts), its name, and its player. */
  private characterName(id: CharacterId): string {
    const letter = characterLetter(id);
    const names = this.names.get(id);
    if (!names) return `${letter} ?`;
    return `${letter} ${names.characterName} (${this.mine.has(id) ? "you" : names.displayName})`;
  }

  /** "Rat D": the monster's type and its letter in the game. A named monster only has its name: "Tessa". */
  private monsterName(id: MonsterId): string {
    const type = this.monsterType(id);
    return type.named ? type.name : `${type.name} ${this.monsterLetter(id)}`;
  }

  /**
   * The monster's letter, after the letters of all characters
   * (actor-letters.ts). The characters of a game never change, so any copy
   * of the state will do.
   */
  private monsterLetter(id: MonsterId): string {
    return monsterLetter(id, (this.latest ?? this.shown)?.characters.length ?? 0);
  }

  /** A monster's type never changes during a game, so any copy of the state will do. */
  private monsterType(id: MonsterId): MonsterType {
    const monster = (this.latest ?? this.shown)?.monsters.find((m) => m.id === id);
    return MONSTER_TYPES[monster?.type ?? "basic"];
  }

  /** "a", "a and b", "a, b and c". */
  private list(items: readonly string[]): string {
    return items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");
  }

  /** "Rat D", "Rat D and Rat E", "Rat D, Rat E and Rat F". */
  private monsterNames(ids: readonly MonsterId[]): string {
    const names = ids.map((id) => this.monsterName(id));
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
  }

  private actorName(actor: Actor): string {
    return actor.kind === "character" ? this.characterName(actor.id) : this.monsterName(actor.id);
  }

  /**
   * One line for the log about a playback step: one event, or the hits of a
   * cleave, which are one step (see Playback above). `undefined`: nothing
   * worth showing.
   */
  /** `plan`: the plan of the turn the events are from, to name a cancelled action. */
  private describe(events: readonly GameEvent[], plan?: Plan): string | undefined {
    const event = events[0]!;
    if (event.type === "attacked" && event.ability === "cleave") {
      const targets = events.flatMap((e) => (e.type === "attacked" ? [e.target.id] : []));
      const each = targets.length > 1 ? " each" : "";
      return `${this.actorName(event.attacker)} cleaved ${this.monsterNames(targets)} for ${event.damage}${each}.`;
    }
    if (event.type === "taunted") {
      // Every monster one taunt reaches, in one line (design.md, Taunt).
      const targets = events.flatMap((e) => (e.type === "taunted" ? [e.monsterId] : []));
      return `${this.characterName(event.characterId)} taunted ${this.monsterNames(targets)}.`;
    }
    if (event.type === "healed" && event.ability === "groupHeal") {
      // Everyone it heals, in one line (design.md, Group heal).
      const healed = events.flatMap((e) =>
        e.type === "healed" ? [`${this.healTargetName(e.targetId, e.characterId)} for ${e.healed}`] : [],
      );
      return `${this.characterName(event.characterId)}'s group heal healed ${this.list(healed)}.`;
    }
    if (event.type === "attacked" && event.ability === "meteor") {
      // Each monster takes what its ring does (design.md, Meteor).
      const hits = events.flatMap((e) => (e.type === "attacked" ? [`${this.actorName(e.target)} for ${e.damage}`] : []));
      const list = hits.length > 1 ? `${hits.slice(0, -1).join(", ")} and ${hits.at(-1)}` : hits[0];
      return `${this.actorName(event.attacker)}'s meteor hit ${list}.`;
    }
    if (
      event.type === "attacked" &&
      (event.ability === "fireball" ||
        event.ability === "frostWave" ||
        event.ability === "piercingShot" ||
        event.ability === "volley")
    ) {
      const targets = events.flatMap((e) => (e.type === "attacked" ? [e.target.id] : []));
      const each = targets.length > 1 ? " each" : "";
      const spell = ABILITIES[event.ability].name.toLowerCase();
      return `${this.actorName(event.attacker)}'s ${spell} hit ${this.monsterNames(targets)} for ${event.damage}${each}.`;
    }
    switch (event.type) {
      case "placed":
        return `${this.characterName(event.characterId)} entered the room.`;
      case "notPlaced":
        return `${this.characterName(event.characterId)} couldn't enter: no start hex is free.`;
      case "moved":
        return event.ability === "charge"
          ? `${this.actorName(event.actor)} charged.`
          : event.ability === "leap"
            ? `${this.actorName(event.actor)} leapt.`
            : event.ability === "teleport"
              ? `${this.actorName(event.actor)} teleported.`
              : `${this.actorName(event.actor)} moved.`;
      case "trapSet":
        return `${this.characterName(event.characterId)} set a trap.`;
      case "trapTriggered":
        return `${this.monsterName(event.monsterId)} set off the trap of ${this.characterName(event.characterId)}!`;
      case "attacked": {
        if (event.ability === "trap") return `The trap hit ${this.actorName(event.target)} for ${event.damage}.`;
        // A ranger shoots, as an archer does (design.md, Ranged attacks for characters).
        const ranged =
          event.attacker.kind === "monster"
            ? this.monsterType(event.attacker.id).range > 1
            : (event.ability === undefined || event.ability === "pinningShot") && this.shoots(event.attacker.id);
        const how =
          event.ability === "heavyStrike"
            ? " with a heavy strike"
            : event.ability === "charge"
              ? " with a charge"
              : event.ability === "pinningShot"
                ? " with a pinning shot"
                : "";
        const blocked = (event.blocked ? `, ${event.blocked} blocked` : "") + (event.absorbed ? `, ${event.absorbed} absorbed` : "");
        const attacker = this.actorName(event.attacker);
        const verb = ranged ? "shot" : "hit";
        // An attack on a protected ally: the protector took it (design.md, Protect).
        if (event.protecting !== undefined) {
          const target = this.actorName(event.target);
          return `${attacker} ${verb} ${this.characterName(event.protecting)}, ${target} takes it for ${event.damage}${blocked}.`;
        }
        return `${attacker} ${verb} ${this.actorName(event.target)}${how} for ${event.damage}${blocked}.`;
      }
      case "stunned":
        return `${this.characterName(event.characterId)} stunned ${this.monsterName(event.monsterId)}.`;
      case "turnSkipped":
        return `${this.monsterName(event.monsterId)} is stunned and skips its turn.`;
      case "protected":
        return `${this.characterName(event.characterId)} protects ${this.characterName(event.allyId)}.`;
      case "frozen":
        // A pinning shot pins its monster (design.md, Pinning shot).
        return event.ability === "pinningShot"
          ? `${this.characterName(event.characterId)} pinned ${this.monsterNames(event.monsterIds)}.`
          : `${this.characterName(event.characterId)} froze ${this.monsterNames(event.monsterIds)}.`;
      case "wallCreated":
        return `${this.characterName(event.characterId)} created a wall.`;
      case "wallCountedDown":
        // Bookkeeping: the wall on the map shows the turns it still stands.
        return undefined;
      case "wallRemoved":
        return `The wall of ${this.characterName(event.characterId)} is gone.`;
      case "thawed":
        // Bookkeeping: the track and the details card stop saying "(frozen)".
        return undefined;
      case "chargesRecalled":
        return `${this.characterName(event.characterId)} recalled a charge of ${abilityList(event.abilities)}.`;
      case "cooldownsShortened":
        return `${this.characterName(event.characterId)} focused: 1 turn off the cooldown of ${abilityList(event.abilities)}.`;
      case "protectEnded":
        // Bookkeeping: the track and the details card stop saying "(protected)".
        return undefined;
      case "tauntEnded":
        // Bookkeeping: the track and the details card stop saying "(taunted)".
        return undefined;
      case "cooldownStarted":
      case "cooldownsAdvanced":
      case "chargeUsed":
      case "blockRefilled":
      case "regenStarted":
        // Bookkeeping: the details card shows the cooldown, the charges and regen.
        return undefined;
      case "healed":
        return `${this.characterName(event.characterId)} heals ${this.healTargetName(event.targetId, event.characterId)} for ${event.healed}.`;
      case "revived":
        return `${this.characterName(event.characterId)} revived ${this.characterName(event.targetId)}.`;
      case "warded":
        return `${this.characterName(event.characterId)} wards ${this.healTargetName(event.targetId, event.characterId)}: a shield of ${event.shield}.`;
      case "wardEnded":
        // Bookkeeping: the track and the details card stop showing the ward.
        return undefined;
      case "renewStarted": {
        const target = this.healTargetName(event.targetId, event.characterId);
        return `${this.characterName(event.characterId)} renews ${target}, for ${event.turns} turns.`;
      }
      case "renewHealed":
        return event.healed === 0
          ? undefined
          : `${this.characterName(event.characterId)} renews ${event.healed} hit ${event.healed === 1 ? "point" : "points"}.`;
      case "regenerated":
        return event.healed === 0
          ? undefined
          : `${this.characterName(event.characterId)} regenerates ${event.healed} hit ${event.healed === 1 ? "point" : "points"}.`;
      case "died":
        return `${this.actorName(event.who)} died.`;
      case "doorOpened":
        return `${this.characterName(event.characterId)} opened a door.`;
      case "monstersWoke":
        return `${this.monsterNames(event.monsterIds)} woke up!`;
      case "xpGained":
        return `XP: ${event.gains.map((g) => `${this.characterName(g.characterId)} +${g.xp}`).join(", ")}.`;
      case "planCancelled":
        return `${this.characterName(event.characterId)}: ${this.actionName(event.characterId, event.action, plan)} was cancelled (${event.reason}).`;
      case "gameEnded":
        return event.result === "won" ? "The party won!" : "The party lost.";
    }
  }
}

/** Abilities by name for the log, like "fireball, frost wave and meteor". */
function abilityList(abilities: readonly AbilityId[]): string {
  const names = abilities.map((a) => ABILITIES[a].name.toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}

/** An HTML element with plain text in it (textContent, never innerHTML). */
function textElement<K extends keyof HTMLElementTagNameMap>(tag: K, text: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

/** A line from one hex towards another, stopping short of both centres so it doesn't cover the tokens. */
function previewLine(from: Hex, to: Hex, className: string): SVGLineElement {
  const a = hexCentre(from);
  const b = hexCentre(to);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const inset = (HEX_SIZE * 0.5) / length;
  return svgElement("line", {
    class: className,
    x1: a.x + (b.x - a.x) * inset,
    y1: a.y + (b.y - a.y) * inset,
    x2: b.x - (b.x - a.x) * inset,
    y2: b.y - (b.y - a.y) * inset,
  });
}

/** How far a move or door arrow sits to the right of the line between the two hex centres. */
const ARROW_OFFSET = HEX_SIZE * 0.12;

/**
 * How far an attack line sits to the right of the line between the two token
 * centres, seen from the attacker (design.md, Planning). Far enough that an
 * attack back the other way passes beside it instead of under it, and that a
 * line from below passes beside the HP under a token instead of through it.
 */
const ATTACK_OFFSET = HEX_SIZE * 0.38;

/** The radius of a token's circle (see `createToken`). */
const TOKEN_RADIUS = HEX_SIZE * 0.5;

/**
 * Positions along a line from one hex to another, shifted `offset` to its
 * right: `at(along, side)` is `along` from the centre of `from` towards `to`,
 * and `side` further to the right (negative: to the left). In SVG y points
 * down, so turning the direction (x, y) into (-y, x) turns it clockwise on
 * screen: to the right, seen from `from`.
 */
function sideLine(from: Hex, to: Hex, offset: number) {
  const a = hexCentre(from);
  const b = hexCentre(to);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const n = { x: -u.y, y: u.x };
  const at = (along: number, side = 0) => ({
    x: a.x + u.x * along + n.x * (side + offset),
    y: a.y + u.y * along + n.y * (side + offset),
  });
  return { length, at };
}

/**
 * How far along the line between two token centres a line `offset` to the
 * side of it crosses the edge of the token: a bit clockwise of the point
 * straight between the centres.
 */
function tokenEdge(offset: number): number {
  return Math.sqrt(TOKEN_RADIUS ** 2 - offset ** 2);
}

/**
 * A monster's attack in the preview: a thin line from token edge to token
 * edge, kept to its right like the players' attack arrows, with a small
 * arrowhead at the target so it's clear whose line it is when an attack
 * back the other way runs beside it.
 */
function previewAttackLine(from: Hex, to: Hex, className: string): SVGGElement {
  const { length, at } = sideLine(from, to, ATTACK_OFFSET);
  const tip = length - tokenEdge(ATTACK_OFFSET);
  const base = tip - HEX_SIZE * 0.25;
  const head = HEX_SIZE * 0.13;
  const s0 = at(tokenEdge(ATTACK_OFFSET));
  const s1 = at(base);
  const group = svgElement("g", { class: className });
  group.append(
    svgElement("line", { x1: s0.x, y1: s0.y, x2: s1.x, y2: s1.y }),
    svgElement("polygon", { class: "head", points: points(at(tip), at(base, head), at(base, -head)) }),
  );
  return group;
}

/** Points as the `points` attribute of an SVG polygon. */
function points(...ps: { x: number; y: number }[]): string {
  return ps.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
}

/**
 * A planned action as a thick arrow (design.md, Planning), from the hex where
 * the character will stand to the target hex. The shape says what it is, not
 * only the colour:
 *
 * - a move: a solid arrowhead on the empty hex it moves to; a move of more
 *   than 1 hex bends through `via`, the hexes it passes on the way;
 * - an attack: a red arrow with a burst at the tip, on the monster's edge;
 * - a heavy strike: like an attack, with a double shaft and a bigger burst;
 * - a charge: a long attack arrow along the whole run, from the character to
 *   the monster, with a chevron (">") on every hex it runs through;
 * - a pinning shot: like a shot, with a pale blue burst (style.css);
 * - a stun: like an attack, with a hollow ring at the tip instead of a burst:
 *   it does no damage;
 * - a heal on an ally (`"heal"`): like an attack on the ally's token, in
 *   green, with a plus at the tip;
 * - a leap: a curved arrow, bending over whatever is in between, with a
 *   solid arrowhead like a move;
 * - a teleport: like a leap, with a dotted curve;
 * - opening a door: a flat bar at the tip, like a door being pushed.
 *
 * Each arrow sits a little to the right of the line between the centres, so
 * an arrow back ("move there, then back") doesn't hide the one going out.
 * Attacks sit further to the right and run from token edge to token edge, so
 * a monster attacking back passes beside them (see `ATTACK_OFFSET`).
 * `number` is put in a small badge on the shaft; `classes` adds " mine" and
 * " cancelled" (see style.css).
 */
function planArrow(
  from: Hex,
  to: Hex,
  type: PlannedAction["type"] | "heal",
  classes: string,
  number: string,
  toToken = true,
  via: readonly Hex[] = [],
): SVGGElement {
  // A stun points at a monster like an attack does, so it has the same shape
  // apart from its tip.
  // A heal points at an ally's token as an attack points at a monster's.
  const isAttack =
    type === "attack" ||
    type === "heavyStrike" ||
    type === "charge" ||
    type === "stun" ||
    type === "heal" ||
    type === "pinningShot";
  const heavy = type === "heavyStrike";
  // With `via`, the arrowhead is on the last leg; the legs before it are plain lines.
  const { length, at } = sideLine(via.at(-1) ?? from, to, isAttack ? ATTACK_OFFSET : ARROW_OFFSET);

  // The shaft starts at the edge of the token. A move ends near the centre
  // of its empty hex, a door at the edge of the hex. An attack runs from
  // token edge to token edge, with its burst against the monster's token,
  // which is drawn on top of it. An attack on a hex without a token (yet)
  // has its burst in the middle of that hex (`toToken` false).
  const start = isAttack ? tokenEdge(ATTACK_OFFSET) : via.length > 0 ? 0 : HEX_SIZE * 0.5;
  const burst = HEX_SIZE * (heavy ? 0.42 : 0.3);
  const tip = isAttack
    ? length - (toToken ? tokenEdge(ATTACK_OFFSET) + burst * 0.5 : 0)
    : length - HEX_SIZE * (type === "move" ? 0.1 : 0.3);
  const shaftEnd = type === "move" ? tip - HEX_SIZE * 0.4 : tip;

  const arrow = svgElement("g", { class: `plan-arrow ${type}${classes}` });
  // The legs of a longer move before the last one: from the token's edge,
  // through the centre of every hex it passes.
  const legs = [from, ...via];
  for (let i = 0; i + 1 < legs.length; i++) {
    const leg = sideLine(legs[i]!, legs[i + 1]!, ARROW_OFFSET);
    const s0 = leg.at(i === 0 ? HEX_SIZE * 0.5 : 0);
    const s1 = leg.at(leg.length);
    arrow.append(svgElement("line", { class: "shaft", x1: s0.x, y1: s0.y, x2: s1.x, y2: s1.y }));
  }
  // A heavy strike has a double shaft, like "⇒": between two neighbouring
  // tokens the shaft is short, and that still shows there.
  // A leap has a curve instead, below.
  const curved = type === "leap" || type === "teleport";
  for (const side of type === "heavyStrike" ? [HEX_SIZE * 0.13, -HEX_SIZE * 0.13] : curved ? [] : [0]) {
    const s0 = at(start, side);
    const s1 = at(shaftEnd, side);
    arrow.append(svgElement("line", { class: "shaft", x1: s0.x, y1: s0.y, x2: s1.x, y2: s1.y }));
  }

  if (curved) {
    // A curve instead of the straight shaft: the jump goes over things. A
    // teleport's is dotted: it doesn't pass the hexes in between at all.
    const s0 = at(start, 0);
    const s1 = at(shaftEnd, 0);
    const top = at((start + shaftEnd) / 2, -Math.min(length * 0.35, HEX_SIZE * 1.5));
    const shape = type === "teleport" ? "shaft curve dotted" : "shaft curve";
    arrow.append(svgElement("path", { class: shape, d: `M ${s0.x} ${s0.y} Q ${top.x} ${top.y} ${s1.x} ${s1.y}` }));
    // The head points along the end of the curve: from the control point to the tip.
    const head = HEX_SIZE * 0.28;
    const dx = s1.x - top.x;
    const dy = s1.y - top.y;
    const d = Math.hypot(dx, dy) || 1;
    const tipAt = { x: s1.x + (dx / d) * HEX_SIZE * 0.3, y: s1.y + (dy / d) * HEX_SIZE * 0.3 };
    const side = { x: (-dy / d) * head, y: (dx / d) * head };
    arrow.append(
      svgElement("polygon", {
        class: "head",
        points: points(tipAt, { x: s1.x + side.x, y: s1.y + side.y }, { x: s1.x - side.x, y: s1.y - side.y }),
      }),
    );
  } else if (type === "move") {
    const head = HEX_SIZE * 0.28;
    arrow.append(svgElement("polygon", { class: "head", points: points(at(tip, 0), at(shaftEnd, head), at(shaftEnd, -head)) }));
  } else if (type === "stun") {
    const tipAt = at(tip, 0);
    arrow.append(svgElement("circle", { class: "head ring", cx: tipAt.x, cy: tipAt.y, r: burst * 0.8 }));
  } else if (type === "heal") {
    // A plus at the tip: it heals (design.md, The healer).
    arrow.append(plusSign(at(tip, 0), burst));
  } else if (isAttack) {
    // A burst around the tip, bigger for a heavy strike.
    arrow.append(burstStar(at(tip, 0), burst, HEX_SIZE * (heavy ? 0.16 : 0.12)));
  } else {
    const bar = HEX_SIZE * 0.3;
    const p0 = at(tip, bar);
    const p1 = at(tip, -bar);
    arrow.append(svgElement("line", { class: "bar", x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y }));
  }

  if (type === "charge") {
    // A chevron on the centre of every hex of the run, pointing at the monster.
    const steps = distance(from, to);
    const size = HEX_SIZE * 0.2;
    for (let i = 1; i < steps; i++) {
      const along = (length * i) / steps;
      const ps = points(at(along - size, size * 1.3), at(along + size * 0.4, 0), at(along - size, -size * 1.3));
      arrow.append(svgElement("polyline", { class: "chevron", points: ps }));
    }
  }

  // Beside the shaft rather than on it: between two tokens next to each
  // other, the visible part of an arrow is short.
  if (number) arrow.append(...numberBadge(at((start + shaftEnd) / 2, HEX_SIZE * 0.42), number));
  if (classes.includes("cancelled")) {
    // A cross next to the tip, on the other side from the number. To the
    // left of an attack runs the line of an attack back, if there is one,
    // and the target's HP may be there: its cross goes to the right instead,
    // past the number.
    const cross = at(tip, HEX_SIZE * (isAttack ? 0.42 : -0.4));
    arrow.append(crossMark(cross.x, cross.y));
  }
  return arrow;
}

/**
 * A planned placement: a dashed ring on the start hex. The character isn't
 * on the map yet, so there is no token to start an arrow from; the label
 * says whose it is, with the action's number if the plan has several.
 */
function placementMarker(h: Hex, classes: string, text: string): SVGElement {
  const centre = hexCentre(h);
  const ring = svgElement("g", { class: `plan-marker place${classes}` });
  ring.style.transform = `translate(${centre.x}px, ${centre.y}px)`;
  // Top right inside the ring, so it stays clear of a token on the hex.
  const label = svgElement("text", { x: HEX_SIZE * 0.42, y: -HEX_SIZE * 0.42 });
  label.textContent = text;
  ring.append(svgElement("circle", { r: HEX_SIZE * 0.62 }), label);
  // Bottom right: a cross for a placement that won't go through.
  if (classes.includes("cancelled")) ring.append(crossMark(HEX_SIZE * 0.42, HEX_SIZE * 0.42));
  return ring;
}

/**
 * A planned action around the character's own hex:
 *
 * - a cleave (design.md, Cleave): a ring around the hex the character will
 *   stand on, the sweep that reaches every hex next to it, and a burst on
 *   the edge of every monster in `hits`, the hexes the preview says it hits.
 *   Like an attack it is red, whoever plans it.
 * - a taunt (design.md, Taunt): like a cleave, with an exclamation mark in
 *   a badge instead of a burst on every monster it reaches: "over here!".
 *   It does no damage.
 * - a recall (design.md, Recall): a double ring, in the character's colour,
 *   without hits.
 * - a focus (design.md, Focus): a ring in the character's colour with four
 *   ticks pointing in, like a sight.
 * - a heal on the healer itself (design.md, The healer): a green ring with
 *   a plus on it.
 * - a group heal (design.md, Group heal): a green double ring with a plus.
 *
 * `number` goes in a badge at the top right of the ring; one that won't go
 * through gets a dashed ring and a cross at the bottom right.
 */
function ringMarker(
  kind: "cleave" | "taunt" | "recall" | "focus" | "heal" | "groupHeal",
  at: Hex,
  hits: readonly Hex[],
  classes: string,
  number: string,
): SVGGElement {
  const centre = hexCentre(at);
  const marker = svgElement("g", { class: `plan-arrow ${kind}${classes}` });
  const radius = HEX_SIZE * 0.8;
  marker.append(svgElement("circle", { class: "shaft ring", cx: centre.x, cy: centre.y, r: radius }));
  if (kind === "recall" || kind === "groupHeal") {
    marker.append(svgElement("circle", { class: "shaft ring", cx: centre.x, cy: centre.y, r: radius * 0.8 }));
  }
  if (kind === "focus") {
    // Ticks at the top, bottom, left and right, clear of the badges at 45 degrees.
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      marker.append(
        svgElement("line", {
          class: "shaft",
          x1: centre.x + dx * radius,
          y1: centre.y + dy * radius,
          x2: centre.x + dx * radius * 0.75,
          y2: centre.y + dy * radius * 0.75,
        }),
      );
    }
  }
  // A heal on the healer itself: a plus on the ring, at its top (design.md, The healer).
  if (kind === "heal" || kind === "groupHeal") marker.append(plusSign({ x: centre.x, y: centre.y - radius }, HEX_SIZE * 0.22));
  for (const hit of hits) {
    const { length, at: along } = sideLine(at, hit, 0);
    const edge = along(length - TOKEN_RADIUS);
    if (kind === "taunt") marker.append(...numberBadge(edge, "!"));
    else marker.append(burstStar(edge, HEX_SIZE * 0.3, HEX_SIZE * 0.12));
  }
  // 45 degrees up and down to the right, on the ring.
  const corner = radius * Math.SQRT1_2;
  if (number) marker.append(...numberBadge({ x: centre.x + corner, y: centre.y - corner }, number));
  if (classes.includes("cancelled")) marker.append(crossMark(centre.x + corner, centre.y + corner));
  return marker;
}

/**
 * A planned spell on an area (design.md, Fireball): an arc from the hex the
 * caster will stand on to the target hex, every hex of the area shaded, and
 * a burst on the edge of every monster in `hits`, the hexes the preview says
 * it hits. `kind` is the spell, as a class for style.css. `number` goes in a
 * badge at the target hex; one that won't go through gets a dashed arc and
 * a cross. A volley (design.md, Volley) has arrows instead of fire: a
 * dashed arc like a shot's shaft, and a small arrowhead coming down on
 * every hex of the area instead of the burst on the target hex.
 */
function spellMarker(
  from: Hex,
  target: Hex,
  area: readonly Hex[],
  hits: readonly Hex[],
  kind: string,
  classes: string,
  number: string,
): SVGGElement {
  const marker = svgElement("g", { class: `plan-arrow spell ${kind}${classes}` });
  for (const h of area) marker.append(svgElement("polygon", { class: "area", points: hexCorners(h) }));
  const centre = hexCentre(target);
  // On its own hex there is no arc to draw: the area says it all.
  if (!hexEquals(from, target)) {
    const { length, at } = sideLine(from, target, 0);
    const s0 = at(TOKEN_RADIUS);
    const s1 = at(length);
    const top = at(length / 2, -Math.min(length * 0.35, HEX_SIZE * 1.5));
    marker.append(svgElement("path", { class: "shaft curve", d: `M ${s0.x} ${s0.y} Q ${top.x} ${top.y} ${s1.x} ${s1.y}` }));
  }
  if (kind === "volley") {
    for (const h of area) {
      const c = hexCentre(h);
      const size = HEX_SIZE * 0.18;
      marker.append(
        svgElement("polygon", {
          class: "head",
          points: points({ x: c.x, y: c.y + size }, { x: c.x + size, y: c.y - size }, { x: c.x - size, y: c.y - size }),
        }),
      );
    }
  } else {
    marker.append(burstStar(centre, HEX_SIZE * 0.42, HEX_SIZE * 0.16));
  }
  for (const hit of hits) {
    // A monster on the target hex has the burst (or a volley's arrowhead) already.
    if (hexEquals(hit, target)) continue;
    const { length, at: along } = sideLine(target, hit, 0);
    marker.append(burstStar(along(length - TOKEN_RADIUS), HEX_SIZE * 0.3, HEX_SIZE * 0.12));
  }
  const corner = HEX_SIZE * 0.6;
  if (number) marker.append(...numberBadge({ x: centre.x + corner, y: centre.y - corner }, number));
  if (classes.includes("cancelled")) marker.append(crossMark(centre.x + corner, centre.y + corner));
  return marker;
}

/**
 * A planned spell along a line of hexes (design.md, Frost wave): every hex it
 * covers shaded, as one band. `kind` is the spell, as a class for style.css.
 * `number` goes in a badge on the last hex; one that won't go through gets a
 * cross there. With `from`, a burst on the edge of every monster in `hits`
 * facing it: the hexes the preview says a piercing shot hits.
 */
function bandMarker(
  kind: string,
  hexes: readonly Hex[],
  classes: string,
  number: string,
  from?: Hex,
  hits: readonly Hex[] = [],
): SVGGElement {
  const marker = svgElement("g", { class: `plan-arrow band ${kind}${classes}` });
  for (const h of hexes) marker.append(svgElement("polygon", { class: "area", points: hexCorners(h) }));
  for (const hit of from ? hits : []) {
    const { length, at: along } = sideLine(from!, hit, 0);
    marker.append(burstStar(along(length - TOKEN_RADIUS), HEX_SIZE * 0.3, HEX_SIZE * 0.12));
  }
  const end = hexCentre(hexes.at(-1)!);
  const corner = HEX_SIZE * 0.6;
  if (number) marker.append(...numberBadge({ x: end.x + corner, y: end.y - corner }, number));
  if (classes.includes("cancelled")) marker.append(crossMark(end.x + corner, end.y + corner));
  return marker;
}

/**
 * A planned protect: a shield over the ally's hex (design.md, Protect), with
 * the action's number, like the ring of a cleave.
 */
function shieldMarker(at: Hex, classes: string, number: string): SVGGElement {
  const { x, y } = hexCentre(at);
  const marker = svgElement("g", { class: `plan-arrow protect${classes}` });
  const w = HEX_SIZE * 0.75;
  const top = y - HEX_SIZE * 0.85;
  const shield =
    `M ${x} ${top} L ${x + w} ${top + HEX_SIZE * 0.25} L ${x + w} ${y + HEX_SIZE * 0.1} ` +
    `Q ${x + w} ${y + HEX_SIZE * 0.6} ${x} ${y + HEX_SIZE * 0.9} ` +
    `Q ${x - w} ${y + HEX_SIZE * 0.6} ${x - w} ${y + HEX_SIZE * 0.1} L ${x - w} ${top + HEX_SIZE * 0.25} Z`;
  marker.append(svgElement("path", { class: "shaft ring", d: shield }));
  if (number) marker.append(...numberBadge({ x: x + w, y: top + HEX_SIZE * 0.1 }, number));
  if (classes.includes("cancelled")) marker.append(crossMark(x + w, y + HEX_SIZE * 0.5));
  return marker;
}

/**
 * A trap's small jagged mark on its hex (design.md, Trap): a ring of teeth,
 * like a jaw trap seen from above. `classes` for style.css.
 */
function trapMark(at: Hex, classes: string): SVGPolygonElement {
  const { x, y } = hexCentre(at);
  const teeth: { x: number; y: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI / 8) * i;
    const radius = HEX_SIZE * (i % 2 === 0 ? 0.62 : 0.42);
    teeth.push({ x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) });
  }
  return svgElement("polygon", { class: classes, points: points(...teeth) });
}

/**
 * A planned trap: its jagged mark on the hex, in the colour of its
 * character, with the action's number at the top right and a cross for one
 * that won't go through.
 */
function trapMarker(at: Hex, classes: string, number: string): SVGGElement {
  const { x, y } = hexCentre(at);
  const marker = svgElement("g", { class: `plan-arrow trap${classes}` });
  marker.append(trapMark(at, "shaft ring"));
  const corner = HEX_SIZE * 0.6;
  if (number) marker.append(...numberBadge({ x: x + corner, y: y - corner }, number));
  if (classes.includes("cancelled")) marker.append(crossMark(x + corner, y + corner));
  return marker;
}

/** A plus sign around `centre`, `size` from the centre to each end: the tip of a heal. */
function plusSign(centre: { x: number; y: number }, size: number): SVGPolygonElement {
  const w = size * 0.4;
  const { x, y } = centre;
  return svgElement("polygon", {
    class: "head plus",
    points: points(
      { x: x - w, y: y - size },
      { x: x + w, y: y - size },
      { x: x + w, y: y - w },
      { x: x + size, y: y - w },
      { x: x + size, y: y + w },
      { x: x + w, y: y + w },
      { x: x + w, y: y + size },
      { x: x - w, y: y + size },
      { x: x - w, y: y + w },
      { x: x - size, y: y + w },
      { x: x - size, y: y - w },
      { x: x - w, y: y - w },
    ),
  });
}

/** A burst: a star with 8 points around `centre`, as at the tip of an attack arrow. */
function burstStar(centre: { x: number; y: number }, outer: number, inner: number): SVGPolygonElement {
  const star: { x: number; y: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI / 8) * i;
    const radius = i % 2 === 0 ? outer : inner;
    star.push({ x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) });
  }
  return svgElement("polygon", { class: "head", points: points(...star) });
}

/** An action's number in a small rounded badge, centred on `middle`. */
function numberBadge(middle: { x: number; y: number }, number: string): SVGElement[] {
  const height = HEX_SIZE * 0.45;
  const width = Math.max(height, number.length * HEX_SIZE * 0.2 + HEX_SIZE * 0.2);
  const label = svgElement("text", { x: middle.x, y: middle.y });
  label.textContent = number;
  const badge = svgElement("rect", {
    class: "badge",
    x: middle.x - width / 2,
    y: middle.y - height / 2,
    width,
    height,
    rx: height / 2,
  });
  return [badge, label];
}

/**
 * The number of the plan's action at `index`, as the player counts them: a
 * placement costs no action, so it doesn't count (design.md, Planning; issue #404).
 */
function actionNumber(plan: readonly PlannedAction[], index: number): number {
  return actionsUsed(plan.slice(0, index)) + 1;
}

/** The numbers of the actions one arrow stands for: "2", "1,2", or "1–3" for three or more in a row. */
function numbersLabel(numbers: readonly number[]): string {
  const inARow = numbers.every((n, i) => i === 0 || n === numbers[i - 1]! + 1);
  return inARow && numbers.length > 2 ? `${numbers[0]}–${numbers.at(-1)}` : numbers.join(",");
}

/** The "×" that marks a planned action that won't go through. */
function crossMark(x: number, y: number): SVGTextElement {
  const cross = svgElement("text", { class: "cross", x, y });
  cross.textContent = "×";
  return cross;
}

/**
 * The samples in "How to play" (design.md, The first game): every
 * `<svg data-plan-sample="...">` under `root` gets the marker of that kind of
 * planned action, drawn by the same functions as on the map, so the samples
 * always look like the real thing. The value is an action type, "cancelled"
 * or "cancelledPlace" for an action that won't go through, or "selected"
 * for the halo of the character the player plans for. Plain tokens stand
 * where the character and its target would be, as on the map.
 */
export function drawPlanSamples(root: ParentNode): void {
  const here: Hex = { q: 0, r: 0 };
  // The neighbour up and to the right, and for a charge the hex two further
  // along a straight line to the right, so it has a chevron in between.
  const next: Hex = { q: 1, r: -1 };
  const far: Hex = { q: 2, r: -1 };
  const token = (h: Hex, classes: string): SVGGElement => {
    const centre = hexCentre(h);
    const g = svgElement("g", { class: `token ${classes}` });
    g.style.transform = `translate(${centre.x}px, ${centre.y}px)`;
    g.append(svgElement("circle", { class: "selection", r: HEX_SIZE * 0.68 }), svgElement("circle", { class: "body", r: TOKEN_RADIUS }));
    // Characters look like a rank 1 adventurer, the character everyone
    // starts with; monsters like the basic monster.
    g.append(classes.startsWith("character") ? characterArt("adventurer", 1) : monsterArt("basic"));
    return g;
  };
  const me = token(here, "character mine");
  for (const svg of root.querySelectorAll<SVGSVGElement>("svg[data-plan-sample]")) {
    const kind = svg.dataset.planSample;
    let shown: SVGElement[];
    let hexes = [here, next];
    if (kind === "selected") {
      hexes = [here];
      shown = [token(here, "character mine selected")];
    } else if (kind === "revive") {
      shown = [me.cloneNode(true) as SVGElement, placementMarker(next, " mine", "3")];
    } else if (kind === "place" || kind === "cancelledPlace") {
      hexes = [here];
      shown = [placementMarker(here, kind === "place" ? " mine" : " mine cancelled", "1")];
    } else if (kind === "cancelled") {
      shown = [planArrow(here, next, "move", " mine cancelled", "1"), me.cloneNode(true) as SVGElement];
    } else if (kind === "move" || kind === "openDoor") {
      shown = [planArrow(here, next, kind, " mine", "1"), me.cloneNode(true) as SVGElement];
    } else if (kind === "cleave" || kind === "taunt") {
      shown = [ringMarker(kind, here, [next], " mine", "1"), me.cloneNode(true) as SVGElement, token(next, "monster")];
    } else if (kind === "frostWave") {
      // Up and to the right, 3 hexes in a straight line from the character.
      const line: Hex[] = [next, { q: 2, r: -2 }, { q: 3, r: -3 }];
      hexes = [here, ...line];
      shown = [bandMarker(kind, line, " mine", "1"), me.cloneNode(true) as SVGElement, token(line[1]!, "monster frozen")];
    } else if (kind === "trap") {
      shown = [me.cloneNode(true) as SVGElement, trapMarker(next, " mine", "1")];
    } else if (kind === "setTrap") {
      hexes = [here];
      shown = [trapMark(here, "trap")];
    } else if (kind === "piercingShot") {
      // Up and to the right: 2 to 6 hexes away, the hex next to the ranger left out.
      const line: Hex[] = [2, 3, 4, 5, 6].map((i) => ({ q: i, r: -i }));
      hexes = [here, next, ...line];
      shown = [bandMarker(kind, line, " mine", "1", here, [line[1]!]), me.cloneNode(true) as SVGElement, token(line[1]!, "monster")];
    } else if (kind === "createWall") {
      const line: Hex[] = [next, { q: 2, r: -2 }, { q: 3, r: -3 }];
      hexes = [here, ...line];
      shown = [bandMarker(kind, line, " mine", "1"), me.cloneNode(true) as SVGElement];
    } else if (kind === "createdWall") {
      hexes = [here, next];
      const label = svgElement("text", { class: "created-wall-turns", ...hexCentre(next) });
      label.textContent = "3";
      const wall = svgElement("polygon", { class: "created-wall", points: hexCorners(next) });
      shown = [wall, label, me.cloneNode(true) as SVGElement];
    } else if (kind === "groupHeal") {
      hexes = [here];
      shown = [ringMarker("groupHeal", here, [], " mine", "1"), me.cloneNode(true) as SVGElement];
    } else if (kind === "recall" || kind === "focus") {
      hexes = [here];
      shown = [ringMarker(kind, here, [], " mine", "1"), me.cloneNode(true) as SVGElement];
    } else if (kind === "leap" || kind === "teleport") {
      const target = far;
      hexes = [here, target];
      shown = [planArrow(here, target, kind, " mine", "1"), me.cloneNode(true) as SVGElement];
    } else if (kind === "healingTouch") {
      shown = [me.cloneNode(true) as SVGElement, token(next, "character"), planArrow(here, next, "heal", " mine", "1")];
    } else if (kind === "healSelf") {
      hexes = [here];
      shown = [ringMarker("heal", here, [], " mine", "1"), me.cloneNode(true) as SVGElement];
    } else if (kind === "protect") {
      shown = [me.cloneNode(true) as SVGElement, token(next, "character"), shieldMarker(next, " mine", "1")];
    } else if (kind === "meteor") {
      const target: Hex = { q: 4, r: -2 };
      // The hex and the two rings around it.
      const area: Hex[] = [];
      for (let dq = -2; dq <= 2; dq++) {
        for (let dr = -2; dr <= 2; dr++) {
          const h = { q: target.q + dq, r: target.r + dr };
          if (distance(h, target) <= 2) area.push(h);
        }
      }
      hexes = [here, ...area];
      const monster: Hex = { q: 4, r: -1 };
      const marker = spellMarker(here, target, area, [monster], kind, " mine", "1");
      shown = [marker, me.cloneNode(true) as SVGElement, token(monster, "monster")];
    } else if (kind === "volley") {
      // Two hexes away: within a ranger's range.
      const target = far;
      const area = fireballArea(target);
      hexes = [here, ...area];
      const monster: Hex = area[2]!;
      shown = [spellMarker(here, target, area, [monster], kind, " mine", "1"), me.cloneNode(true) as SVGElement, token(monster, "monster")];
    } else if (kind === "fireball") {
      const target: Hex = { q: 3, r: -2 };
      const area = fireballArea(target);
      hexes = [here, ...area];
      const monster: Hex = area[4]!;
      shown = [spellMarker(here, target, area, [monster], kind, " mine", "1"), me.cloneNode(true) as SVGElement, token(monster, "monster")];
    } else if (kind === "pinningShot") {
      hexes = [here, far];
      shown = [planArrow(here, far, "pinningShot", " mine shot", "1"), me.cloneNode(true) as SVGElement, token(far, "monster frozen")];
    } else if (kind === "shot") {
      // Two hexes away: a ranger can't shoot a monster next to it.
      hexes = [here, far];
      shown = [planArrow(here, far, "attack", " mine shot", "1"), me.cloneNode(true) as SVGElement, token(far, "monster")];
    } else if (kind === "attack" || kind === "heavyStrike" || kind === "stun" || kind === "charge") {
      const target = kind === "charge" ? far : next;
      hexes = [here, target];
      shown = [planArrow(here, target, kind, " mine", "1"), me.cloneNode(true) as SVGElement, token(target, "monster")];
    } else {
      continue;
    }
    // A box around the hexes involved, with room for a token and its halo.
    // A sample of one hex gets more room, so it isn't drawn bigger than the others.
    const centres = hexes.map(hexCentre);
    const margin = HEX_SIZE * (hexes.length === 1 ? 1.1 : 0.75);
    const x = Math.min(...centres.map((c) => c.x)) - margin;
    const y = Math.min(...centres.map((c) => c.y)) - margin;
    const width = Math.max(...centres.map((c) => c.x)) + margin - x;
    const height = Math.max(...centres.map((c) => c.y)) + margin - y;
    svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    // The floor of the map under the sample, so it looks as on the map.
    svg.replaceChildren(svgElement("g", { class: "floor" }), ...shown);
    svg.firstElementChild!.append(...hexes.map(floorTile));
  }
}

/**
 * What the playback queue holds: events to show in one step, or that an
 * actor's part of the turn is done. A step is one event, or all the hits of
 * a cleave, which land at the same time.
 */
type PlaybackItem =
  /** Where a turn starts, so the playback can jump over the older turns (see Pace above). */
  | { kind: "turn" }
  /**
   * `owner`: whose part of the turn the events are. `action`: the character's
   * planned action they belong to, when the client could work that out.
   */
  | { kind: "events"; events: GameEvent[]; owner: Actor; action?: number; plan?: Plan }
  /** `used`: for a character, the plan the turn carried out, drawn until it is done (see Arrows above). */
  | { kind: "done"; actor: Actor; used?: UsedPlan }
  /** An upgrade bought during the game (see Upgrades above): shown once the turns before it are. */
  | { kind: "upgrade"; characterId: CharacterId; upgrade: UpgradeChoice };

/**
 * A plan a turn carried out, kept to draw it while the turn waits in the
 * playback (see Arrows above). `actions`: which events belong to which
 * action, when known. `steps`: how many playback steps the character has in
 * the turn, to tell when it starts acting when `actions` isn't known.
 */
interface UsedPlan {
  plan: Plan;
  actions: TurnActions | undefined;
  steps: number;
}

/**
 * A plan to draw on the map (see `drawnPlans`). `used`: the plan of a turn
 * still in the playback, not the latest. `firstAction`: the actions before it
 * have been shown, so they have no arrows any more. `start`: where the first
 * action drawn starts; `undefined` for where the token is now.
 */
interface DrawnPlan {
  plan: Plan;
  used: boolean;
  firstAction: number;
  start?: Hex | null;
}

/**
 * A resolved turn as playback items: its events, with a "done" after the
 * last event of the character and of each of its monsters, in the order they
 * act (see Playback above). Events without an actor of their own, such as a
 * death after an attack, belong to the actor before them. A monster that did
 * nothing is done right after the one before it. `state` is the state before
 * the turn, which says which monsters follow the character.
 */
function playbackItems(
  state: GameState,
  characterId: CharacterId,
  events: readonly GameEvent[],
  usedPlan: Plan | undefined,
  actions: TurnActions | undefined,
): PlaybackItem[] {
  const slot = state.track.find((s) => s.characterId === characterId);
  const actors: Actor[] = slot
    ? [{ kind: "character", id: characterId }, ...slot.monsterIds.map((id): Actor => ({ kind: "monster", id }))]
    : [];
  let owner: Actor = { kind: "character", id: characterId };
  const owners = events.map((event) => (owner = actorOf(event) ?? owner));

  // For each actor, the index of the event it is done after (-1: before all).
  // Never before the actor ahead of it, so the chips slide in turn order.
  let after = -1;
  const doneAfter = actors.map((actor) => {
    after = Math.max(after, owners.findLastIndex((o) => sameActor(o, actor)));
    return after;
  });

  const items: PlaybackItem[] = [{ kind: "turn" }];
  const character: Actor = { kind: "character", id: characterId };
  const pushDone = (index: number) =>
    actors.forEach((actor, i) => {
      if (doneAfter[i] !== index) return;
      if (actor.kind !== "character" || !usedPlan) return items.push({ kind: "done", actor });
      // How many steps of the character the turn has, for when the actions aren't known.
      const steps = items.filter((item) => item.kind === "events" && sameActor(item.owner, character)).length;
      items.push({ kind: "done", actor, used: { plan: usedPlan, actions, steps } });
    });
  pushDone(-1);
  events.forEach((event, index) => {
    const last = items.at(-1);
    const area = sameTimeOf(event);
    if (area && last?.kind === "events" && sameTimeOf(last.events[0]!) === area) last.events.push(event);
    else items.push({ kind: "events", events: [event], owner: owners[index]!, action: actions && actionOfEvent(actions, index), plan: usedPlan });
    pushDone(index);
  });
  return items;
}

/**
 * What a character's passive abilities and spells show on its chip: " (block
 * 2)" for the block charges left (design.md, Block), " (regen 3)" for the
 * turns regen still heals (design.md, Regen), " (renew 4)" for the turns a
 * renew on it still heals (design.md, Renew), " (ward 4)" for the shield
 * its ward has left (design.md, Ward). Empty without any. The charges left
 * of a caster's spells are on the details card only (design.md, Spells).
 */
function passivesText(character: CharacterState): string {
  if (character.hp === 0) return "";
  let text = "";
  if (character.abilities.includes("block")) text += ` (block ${character.blockCharges ?? 0})`;
  if ((character.regenTurns ?? 0) > 0) text += ` (regen ${character.regenTurns})`;
  if ((character.renewTurns ?? 0) > 0) text += ` (renew ${character.renewTurns})`;
  if (character.ward) text += ` (ward ${character.ward.shield})`;
  return text;
}

/**
 * The area ability an event is a hit of, such as a cleave or a fireball:
 * all hits of one land at the same time, so they are one playback step.
 */
function areaHitOf(event: GameEvent): AbilityId | undefined {
  return event.type === "attacked" && event.ability && AREA_ABILITIES.includes(event.ability) ? event.ability : undefined;
}

/**
 * The ability whose events land at the same time and are one playback step:
 * the hits of a cleave or a spell on an area, and the heals of a group heal
 * (design.md, Group heal).
 */
function sameTimeOf(event: GameEvent): AbilityId | undefined {
  if (event.type === "taunted") return "taunt";
  return areaHitOf(event) ?? (event.type === "healed" && event.ability === "groupHeal" ? "groupHeal" : undefined);
}

/** The key of a chip on the track: "c7" for character 7, "m3" for monster 3. */
function chipKey(actor: Actor): string {
  return `${actor.kind === "character" ? "c" : "m"}${actor.id}`;
}

function chipKeyOf(chip: HTMLElement): string {
  return chip.dataset.character !== undefined ? `c${chip.dataset.character}` : `m${chip.dataset.monster}`;
}

/** Where each chip on the track is on screen now, by chip (the "First" of FLIP). */
function chipPositions(track: HTMLElement): Map<Element, DOMRect> {
  return new Map([...track.children].map((chip) => [chip, chip.getBoundingClientRect()]));
}

/**
 * Slides every chip that moved from where it was (`before`) to where it is
 * now: the "Invert" and "Play" of FLIP. A chip that is still sliding is
 * measured where it is on screen, so a new slide carries on from there.
 */
function slideChips(track: HTMLElement, before: Map<Element, DOMRect>, duration: number): void {
  for (const chip of track.children) for (const animation of chip.getAnimations()) animation.cancel();
  for (const chip of track.children) {
    const from = before.get(chip);
    if (!from) continue; // A new chip: it just appears.
    const to = chip.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (dx === 0 && dy === 0) continue;
    chip.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
      duration,
      easing: "ease-in-out",
    });
  }
}

/** Who does something in an event, to highlight them while it is shown. */
function actorOf(event: GameEvent): Actor | undefined {
  switch (event.type) {
    case "placed":
    case "notPlaced":
    case "planCancelled":
    case "doorOpened":
    case "stunned":
    case "taunted":
    case "regenerated":
    case "protected":
    case "healed":
    case "revived":
    case "warded":
    case "renewStarted":
    case "renewHealed":
    case "chargesRecalled":
    case "cooldownsShortened":
    case "frozen":
    case "wallCreated":
    case "trapSet":
      return { kind: "character", id: event.characterId };
    case "trapTriggered":
      return { kind: "monster", id: event.monsterId };
    case "protectEnded":
    case "wardEnded":
    case "thawed":
    case "chargeUsed":
    case "wallCountedDown":
    case "wallRemoved":
      return undefined;
    case "turnSkipped":
      return { kind: "monster", id: event.monsterId };
    case "tauntEnded":
      return undefined;
    case "moved":
      return event.actor;
    case "attacked":
      // A trap goes off in the monster's turn: it belongs to the monster's move (design.md, Trap).
      return event.ability === "trap" ? undefined : event.attacker;
    case "died":
    case "monstersWoke":
    case "xpGained":
    case "cooldownStarted":
    case "cooldownsAdvanced":
    case "blockRefilled":
    case "regenStarted":
    case "gameEnded":
      return undefined;
  }
}

function sameActor(a: Actor | undefined, b: Actor | undefined): boolean {
  return a !== undefined && b !== undefined && a.kind === b.kind && a.id === b.id;
}
