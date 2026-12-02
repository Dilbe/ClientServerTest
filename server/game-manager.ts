// The game manager: the running games and their clocks (architecture.md,
// Server process and Turn timing). It sits between the pure rules layer
// (shared/rules) and the edges (websocket.ts): the rules decide what happens
// in a turn, the game manager decides *when* a turn happens and who hears
// about it.
//
// Every change to a game is saved in the event store (game-store.ts) before
// it is made in memory, and on startup `restore` rebuilds every game that was
// still going from its events. So a restart or a deploy doesn't end a game.
//
// A won or lost game stays here, its clock stopped, so players can still get
// its snapshot with the result. It is removed when its last player has gone
// back to the lobby (see Leaving a game).
//
// ## Time
//
// The game manager keeps one **server time**: the milliseconds the server
// has been running, summed over all its runs. It only moves forward when
// `advance` is called, and that is the only place where turns fire. The game
// manager never looks at a clock itself; turn-timer.ts calls `advance` once a
// second with the real time that has passed. Tests don't have to wait: they
// call `advance(10_000)` to skip 10 seconds.
//
// Each game keeps its own **game time**: the milliseconds since it started,
// which is the server time minus the server time at its start. Turn times
// are stored in game time.
//
// The server time is saved every few seconds (the heartbeat), on shutdown,
// and together with every start and turn. After a restart it goes on from
// the saved value, so the time the server was down simply never happened:
// every game continues with the same time left until the next turn
// (architecture.md, Downtime pauses the game clock). After a crash, the
// time since the last save is lost, at most CLOCK_SAVE_MS. Saving the clock
// with each turn makes sure that it never goes back to before a turn that
// was already resolved.
//
// ## Turn times
//
// Every character on the track has its own next turn time, in game time.
// Each game has its own cycle length C: the turn duration its host chose
// (shared/turn-durations.ts), saved with the game. With n characters,
// character i (0-based, in track order) first acts at C + i·C/n: one full
// cycle after the start, then spread evenly over the cycle. After each turn
// its time moves on by C. A dead character
// leaves the track, and with it its turn time, so its slot leaves a gap
// instead of making the others act more often (design.md, When a player dies).
// A healer's revive fills the gap again (design.md, Revive): the revived
// character's next turn is the first one in its old slot after the revive.
//
// All turn times lie on one **grid**: the turn of one character at one time
// (at the start: character 1 at C), and from there every C/n the next
// character in track order. After a turn, a character's next turn is the
// next time of its own slot on the grid (`nextOnGrid`). As long as C stays
// the same, that is simply its turn time plus C.
//
// ## Changing the turn duration
//
// The host can change the turn duration during the game (design.md, Turns;
// issue #372). The turns that are already due keep their times: nobody's
// countdown jumps. Only the turn each character gets *after* its next one
// comes at the new speed. To keep the turn order and the even spread, the
// game gets a new grid with the new C, counted from the last turn that is
// already due: that character keeps its time, and every other character's
// next turn after that is in its slot on the new grid. For example, with 2
// characters, A due at 300 s and B at 150 s, changing to 10 seconds: B
// acts at 150, A at 300, then B at 305, A at 310, B at 315, and so on.
// Without the new grid, B would act every 10 seconds from 150 on, 15 times
// before A's turn at 300.
//
// A paused game hasn't had a turn yet, so its turns are simply set out
// again as at the start, with the new C.
//
// Only the host can do this: the player who started the game. The game
// saves one of their characters (`hostCharacterId`), since the events only
// use character numbers. A game started before issue #372 has none, so
// nobody can change its turn duration.
//
// ## Paused games
//
// The automatic first game of a new account waits for its player to press
// Start (design.md, The first game; issue #190), so they can look at the map
// and read how the game works first. While a game is paused its game time
// stays at 0: no turn fires, and the countdowns show a full cycle. Starting
// it is one stored event, `gameUnpaused`, which moves the game's time 0 to
// the server time at that moment. Plans can already be set while it waits.
// The empty-game check (see below) still applies: a paused game that nobody
// has open for EMPTY_GAME_MS ends, like any other.
//
// ## Character numbers
//
// Inside a game, characters are known only by their number within that game:
// 1, 2, 3, ... (like the monsters). The rules, the events and every message
// use these numbers; database ids and account ids never leave the server
// (architecture.md, Characters). The game manager keeps the link from each
// number to its character record and account, for the server's own use.
//
// ## Rewards
//
// During the game, the XP each character gains is part of the game state
// (the rules' `xpGained` events); the character records aren't touched
// (architecture.md, Characters). The turn that ends the game is saved
// together with the rewards: the XP goes to the character records, won or
// lost, and on a win every player gets the dungeon's silver. Players who
// win the dungeon for the first time on the game's difficulty also get its
// one-time rewards; who they are is decided when the game starts and saved
// with it. Because that happens in one transaction with the turn, a crash
// can't lose the rewards or pay them twice: after a restart the game is
// rebuilt from its events, which never pays out again.
//
// ## Upgrades
//
// Players can spend upgrade points on their characters during a game
// (design.md, Upgrade points; issue #153), also on a dead character and after
// leaving the game. The upgrade counts at once: it is a stored event,
// `characterUpgraded`, that changes the game state like a turn does
// (`applyUpgrade` in shared/rules/upgrades.ts). The points it may use are
// those of the character's level now, this game's XP included, so the
// character record isn't touched until the game ends: then the upgrades go
// to it with the XP, in the same transaction. Writing them earlier would
// leave a record with more points spent than its stored XP has earned, which
// `loadCharacterData` would take for a balance change and reset.
//
// ## Plans
//
// Between turns, players plan what their characters do next (design.md,
// Planning). The game manager keeps the current plan of each character and
// hands them to the rules when a turn fires. It only checks *who* sets a
// plan, *how long* it is and its abilities: a player may plan only for their
// own characters, only while the character is still in the game, no more
// actions than the character's actions stat, and only abilities the
// character has and that are ready, with a charge's target in line (design.md,
// Heavy strike, Charge, Cleave and Stun). The first check uses the
// account of the connection's session, never anything the client says about
// itself. Whether each action can be carried out is the rules' job when the
// turn fires: by then the situation may have changed anyway.
//
// After a turn, the character that acted gets a follow-up plan when it
// attacked a monster that is still alive (the rules' `followUpPlan`). It is
// worked out when the turn resolves and stored with the turn, like the
// turn's events, so rebuilding a game never runs the rules.
//
// ## Empty games
//
// A game that has had none of its players connected for EMPTY_GAME_MS ends
// as lost (design.md, Empty games; issue #193): otherwise its monsters would
// go on killing characters that nobody plays, and those characters would be
// stuck "in a game" for as long as that takes. Whether anyone is connected
// is for websocket.ts to say (`hasPlayersConnected`); the game manager only
// keeps, per game, the server time when it last saw someone, and checks it
// in `advance`. That time is the server time, so downtime doesn't count, as
// for the turns. It is kept in memory only: after a restart every game gets
// the full EMPTY_GAME_MS again, which gives its players time to reconnect.
//
// Ending it is one stored event, `gameAbandoned`, saved together with the
// rewards of a loss: the XP and kills are kept, and the characters start to
// rest, exactly as when every character died.
//
// ## Leaving a game
//
// A player who goes back to the lobby leaves their characters in the game
// (design.md, Leaving a running game; issue #195). The game goes on, also
// when every player has left it: it ends when the monsters kill the
// remaining characters, or as an empty game after EMPTY_GAME_MS, and only
// then are the XP and kills stored. So a game is only closed once it is over
// and nobody is left in it: when the last player leaves a game that is over,
// or when a game ends that everyone has already left (`closeIfDone`).
// Closing a running game would throw away what its characters gained so
// far, and free them at once (issue #424).
//
// The one exception is a paused game (see Paused games): it hasn't had a
// turn yet, so nothing has been gained, and it is closed at once.

import { DEFAULT_DIFFICULTY, type DifficultyId } from "../shared/rules/difficulties.ts";
import { FIRST_DUNGEON, type Dungeon, type DungeonId, type OneTimeReward, type WinReward } from "../shared/rules/dungeon-map.ts";
import type { CharacterId, GameState, MonsterId } from "../shared/rules/game-state.ts";
import { createTrack } from "../shared/rules/track.ts";
import type { Stats } from "../shared/rules/stats.ts";
import { planAbilityProblem, type AbilityId, type AbilityUpgradeCounts } from "../shared/rules/abilities.ts";
import { planMoveProblem } from "../shared/rules/movement.ts";
import { recallFindsMonsterAwake } from "../shared/rules/preview.ts";
import { planShotProblem } from "../shared/rules/shot.ts";
import { levelInGame } from "../shared/rules/advancement.ts";
import type { ClassId } from "../shared/rules/classes.ts";
import { actionsUsed, followUpPlan, gameResult, newGameState, resolveTurn, type Plan } from "../shared/rules/turn.ts";
import { applyEvents } from "../shared/rules/events.ts";
import { applyUpgrade, type BoughtUpgrade } from "../shared/rules/upgrades.ts";
import type { GameMessage, TurnMessage } from "../shared/protocol.ts";
import { cycleMsOf, DEFAULT_TURN_DURATION, turnDurationOfCycle, type TurnDurationId } from "../shared/turn-durations.ts";
import {
  NO_STORE,
  type GameStarted,
  type GameStore,
  type Rewards,
  type StoredEvent,
  type StoredGame,
} from "./game-store.ts";
import { logError } from "./log.ts";

/** How often the server time is saved, in server time (the heartbeat). */
export const CLOCK_SAVE_MS = 5000;

/** How long a running game may have none of its players connected before it ends (see Empty games). */
export const EMPTY_GAME_MS = 30 * 60 * 1000;

/** A player's character as it enters a game. */
export interface GameCharacter {
  /** The id of the character's database record. */
  recordId: number;
  accountId: number;
  displayName: string;
  /** The name the character goes by (see nameOfCharacter in shared/characters.ts). */
  characterName: string;
  /** Its class and rank, for the details card (design.md, The details card). */
  class: ClassId;
  rank: number;
  stats: Stats;
  /** The most XP it can gain in the game: what its max level needs, minus the XP it has. */
  maxXpGain: number;
  /** Its kills in this dungeon on this difficulty before the game, by monster place (see CharacterState). */
  earlierKills: readonly number[];
  /** Its abilities, from its class and rank (design.md, Abilities). Left out: none. */
  abilities?: readonly AbilityId[];
  /** How often it upgraded its abilities (design.md, Ability upgrades). Left out: never. */
  abilityUpgrades?: AbilityUpgradeCounts;
  /** Whether its player has won this dungeon on this difficulty before: then a win gives no one-time rewards. */
  wonDungeonBefore: boolean;
}

/** Who a character number in a game stands for. Never sent to clients. */
interface Member {
  recordId: number;
  accountId: number;
  displayName: string;
  characterName: string;
  class: ClassId;
  rank: number;
  /** Gone back to the lobby. The character stays in the game. */
  left: boolean;
}

interface RunningGame {
  id: string;
  state: GameState;
  /** The server time when the game started: its game time 0. */
  startedAt: number;
  /** How long one turn cycle of this game lasts: every character acts once per cycle. */
  cycleMs: number;
  /** The turn duration that gives `cycleMs`; `null` for an old game with a cycle that is none of them. */
  turnDuration: TurnDurationId | null;
  /** The turn the current grid is counted from (see Turn times). */
  grid: TurnTime;
  /** The account that may change the turn duration; `undefined` when the game doesn't know it. */
  hostAccountId: number | undefined;
  /** The next turn of each character on the track, in game time. */
  turnTimes: Map<CharacterId, number>;
  /** The number of the last resolved turn: 0 before the first one. */
  sequence: number;
  members: Map<CharacterId, Member>;
  /** The current plan of each character that has one. */
  plans: Map<CharacterId, Plan>;
  /** The upgrades bought during the game (see Upgrades), per character that bought any. */
  upgrades: Map<CharacterId, BoughtUpgrade[]>;
  /** What every player gets when the game is won. */
  winReward: WinReward;
  /** `null` for a game started before one-time rewards existed (see game-store.ts). */
  dungeonId: DungeonId | null;
  oneTimeRewards: OneTimeReward[];
  /** The characters whose player wins the dungeon for the first time, if the game is won. */
  firstWinCharacters: Set<CharacterId>;
  /** The server time when one of its players was last seen connected (see Empty games). */
  lastConnectedAt: number;
  /** Waiting for its player to press Start (see Paused games). */
  paused: boolean;
}

/** A character's turn at a time, in game time. */
interface TurnTime {
  characterId: CharacterId;
  at: number;
}

export interface GameManagerOptions {
  /**
   * Only for tests: every new game gets this cycle length instead of its
   * chosen turn duration, so a test doesn't have to wait 10 seconds or more
   * for a turn. A turn duration changed during the game counts as chosen.
   */
  cycleMs?: number;
  /** Called after each resolved turn, to send it to the game's players. */
  onTurn: (message: TurnMessage) => void;
  /**
   * Whether any of the game's players is connected to it now (see Empty
   * games). Left out: always, so tests that are about something else never
   * see a game end on its own.
   */
  hasPlayersConnected?: (gameId: string) => boolean;
  /** Called after a game ended because nobody was connected. */
  onAbandoned?: (gameId: string) => void;
  /** Where games are saved. Without one, games live only in memory. */
  store?: GameStore;
}

/** Where a character record is in a game that hasn't ended, and what it got there so far (see Upgrades). */
export interface InGameProgress {
  gameId: string;
  characterId: CharacterId;
  /** The XP it gained in the game so far. */
  xpGained: number;
  /** Its level now, this game's XP included. */
  level: number;
  /** The upgrades it bought in the game so far. */
  upgrades: readonly BoughtUpgrade[];
}

/** A started game that `restore` brought back, for the lobby. */
export interface RestoredGame {
  gameId: string;
  /** The players who haven't gone back to the lobby yet. */
  players: { accountId: number; displayName: string }[];
}

export class GameManager {
  private readonly games = new Map<string, RunningGame>();
  private readonly cycleMs: number | undefined;
  private readonly onTurn: (message: TurnMessage) => void;
  private readonly hasPlayersConnected: (gameId: string) => boolean;
  private readonly onAbandoned: (gameId: string) => void;
  private readonly store: GameStore;
  /** See Time above. */
  private clock = 0;
  private clockSavedAt = 0;

  constructor(options: GameManagerOptions) {
    this.cycleMs = options.cycleMs;
    this.onTurn = options.onTurn;
    this.hasPlayersConnected = options.hasPlayersConnected ?? (() => true);
    this.onAbandoned = options.onAbandoned ?? (() => {});
    this.store = options.store ?? NO_STORE;
  }

  /**
   * Loads the saved server time and rebuilds every game that was still
   * going from its stored events. Called once on startup, before the turn
   * timer starts. Returns the games, so the lobby can put their players back.
   */
  restore(): RestoredGame[] {
    const { clock, games } = this.store.load();
    this.clock = clock;
    this.clockSavedAt = clock;
    const restored: RestoredGame[] = [];
    for (const stored of games) {
      try {
        const game = rebuild(stored, clock);
        const players = [...game.members.values()].filter((m) => !m.left);
        if (players.length === 0 && (gameResult(game.state) !== null || game.paused)) {
          // Everybody had gone back to the lobby, or their accounts have
          // been deleted since: nobody is left to watch it.
          this.store.append(game.id, { type: "gameClosed", reason: closeReason(game) });
          continue;
        }
        this.games.set(game.id, game);
        // A running game that everyone has left goes on without anyone in
        // the lobby, until it ends (see Leaving a game).
        if (players.length === 0) continue;
        // One entry per player, also when they brought several characters.
        const accounts = new Map(players.map((m) => [m.accountId, m.displayName]));
        restored.push({
          gameId: game.id,
          players: [...accounts].map(([accountId, displayName]) => ({ accountId, displayName })),
        });
      } catch (error) {
        // Events that pass their checks but don't fit together (a bug, or a
        // row changed by hand). As in game-store.ts: close it, don't crash.
        logError(`Game ${stored.id} could not be restored and was closed:`, error);
        this.store.append(stored.id, { type: "gameClosed", reason: "failed" });
      }
    }
    return restored;
  }

  /** Saves the server time now: on shutdown, so no time is lost. */
  saveClock(): void {
    this.store.saveClock(this.clock);
    this.clockSavedAt = this.clock;
  }

  /**
   * Starts a game in the given dungeon (the first one unless the host chose
   * another; tests mostly leave it out), with the turn duration and the
   * difficulty the host chose. The lobby has already checked that the host
   * can play them. The characters come in the turn order the host set in
   * the party, and the monsters are dealt over them in a fixed way
   * (design.md, Setting up the track): nothing about the start is random.
   * The characters are numbered 1, 2, 3, ... in that order. `hostAccountId`
   * is the player who may change the turn duration; left out, the player of
   * the first character.
   */
  start(
    gameId: string,
    characters: readonly GameCharacter[],
    dungeon: Dungeon = FIRST_DUNGEON,
    turnDuration: TurnDurationId = DEFAULT_TURN_DURATION,
    difficulty: DifficultyId = DEFAULT_DIFFICULTY,
    paused = false,
    hostAccountId?: number,
  ): void {
    if (this.games.has(gameId)) throw new Error(`Game ${gameId} is already running.`);
    if (characters.length === 0) throw new Error("A game needs at least one character.");
    // The lobby already refuses a party that is too big; this is the last line of defence.
    if (characters.length > dungeon.maxCharacters) {
      throw new Error(`${dungeon.name} allows at most ${dungeon.maxCharacters} characters.`);
    }

    const order = characters.map((_, i) => i + 1);
    const monsterIds = dungeon.map.monsters.map((_, id) => id);
    const track = createTrack(order, dealMonsters(monsterIds, order));
    const state = newGameState(
      dungeon.map,
      characters.map((c, i) => ({
        id: order[i]!,
        stats: c.stats,
        maxXpGain: c.maxXpGain,
        earlierKills: c.earlierKills,
        abilities: c.abilities ?? [],
        abilityUpgrades: c.abilityUpgrades ?? {},
        classId: c.class,
      })),
      track,
      difficulty,
    );

    const cycleMs = this.cycleMs ?? cycleMsOf(turnDuration);
    const host = hostAccountId ?? characters[0]!.accountId;
    const hostIndex = characters.findIndex((c) => c.accountId === host);
    if (hostIndex < 0) throw new Error("The host has no character in the game.");
    const started: GameStarted = {
      type: "gameStarted",
      state,
      turnTimes: firstTurnTimes(order.length, cycleMs),
      startedAt: this.clock,
      cycleMs,
      turnDuration,
      hostCharacterId: order[hostIndex]!,
      winReward: dungeon.winRewards[difficulty],
      dungeonId: dungeon.id,
      oneTimeRewards: dungeon.oneTimeRewards[difficulty],
      firstWinCharacters: order.filter((_, i) => !characters[i]!.wonDungeonBefore),
      ...(paused ? { paused: true as const } : {}),
    };
    const members = characters.map((c, i) => ({ characterId: order[i]!, accountId: c.accountId, recordId: c.recordId }));
    // Saved first: if that fails, the game doesn't start at all.
    this.store.saveStart(gameId, members, started, this.clock);
    this.games.set(
      gameId,
      startGame(
        gameId,
        started,
        this.clock,
        characters.map((c, i) => ({
          ...members[i]!,
          displayName: c.displayName,
          characterName: c.characterName,
          class: c.class,
          rank: c.rank,
          left: false,
        })),
      ),
    );
  }

  /**
   * Notes that a player has gone back to the lobby. Their characters stay in
   * the game; after a restart the player isn't put back in it.
   */
  leave(gameId: string, accountId: number): void {
    const game = this.games.get(gameId);
    if (!game) return;
    this.store.markLeft(gameId, accountId);
    for (const member of game.members.values()) if (member.accountId === accountId) member.left = true;
    this.closeIfDone(game);
  }

  /**
   * Removes a game that nobody is left in, but only once it is over (or
   * still paused): a running game goes on with the characters of players
   * who left (see Leaving a game).
   */
  private closeIfDone(game: RunningGame): void {
    const everyoneLeft = [...game.members.values()].every((m) => m.left);
    if (everyoneLeft && (gameResult(game.state) !== null || game.paused)) this.remove(game.id);
  }

  /**
   * Stops and forgets a game. It stays in the database, closed. Only for a
   * game that is over (see Leaving a game); `leave` calls it when the last
   * player has gone.
   */
  remove(gameId: string): void {
    const game = this.games.get(gameId);
    if (!game) return;
    this.store.append(gameId, { type: "gameClosed", reason: closeReason(game) });
    this.games.delete(gameId);
  }

  /**
   * The database records of the account's characters in games that haven't
   * ended yet, also when the player has gone back to the lobby: the game
   * goes on with their characters (design.md, Resting). For the character
   * filters (design.md, Character filters).
   */
  recordsInPlay(accountId: number): Set<number> {
    const records = new Set<number>();
    for (const game of this.games.values()) {
      if (gameResult(game.state) !== null) continue;
      for (const member of game.members.values()) if (member.accountId === accountId) records.add(member.recordId);
    }
    return records;
  }

  /**
   * The game that hasn't ended which the character record is in, also when
   * its player has left it, with what the character got there so far; or
   * `undefined` (see Upgrades).
   */
  progressInGame(recordId: number): InGameProgress | undefined {
    for (const game of this.games.values()) {
      if (gameResult(game.state) !== null) continue;
      for (const [characterId, member] of game.members) {
        if (member.recordId !== recordId) continue;
        const character = game.state.characters.find((c) => c.id === characterId)!;
        return {
          gameId: game.id,
          characterId,
          xpGained: character.xpGained,
          level: levelInGame(member.class, member.rank, character.maxXpGain, character.xpGained),
          upgrades: game.upgrades.get(characterId) ?? [],
        };
      }
    }
    return undefined;
  }

  /**
   * Adds an upgrade bought during the game (see Upgrades). The caller has
   * checked it with the shared rules (`buyUpgrade`) against what
   * `progressInGame` says; this only checks that the game is still going.
   * Saved first, like a plan, and only then changed in memory. Returns why
   * it was refused, or `undefined` when it counts now.
   */
  upgrade(gameId: string, characterId: CharacterId, upgrade: BoughtUpgrade): string | undefined {
    const game = this.games.get(gameId);
    if (!game || !game.members.has(characterId)) return "That character is not in a running game.";
    if (gameResult(game.state) !== null) return "The game is over.";
    const event = { type: "characterUpgraded", characterId, upgrade } as const;
    this.store.append(gameId, event);
    applyStored(game, event);
    return undefined;
  }

  isRunning(gameId: string): boolean {
    return this.games.has(gameId);
  }

  /**
   * Moves the server time forward by `elapsedMs` and resolves every
   * turn that has become due, in the order they were due.
   *
   * This is synchronous on purpose: there is no `await` anywhere in here.
   * Node runs all JavaScript on one thread, and other work (an incoming
   * WebSocket message, the next timer tick) can only run when this function
   * has returned. So nothing can slip in between finding that a turn is due,
   * resolving it and storing the new state (architecture.md, Server process).
   */
  advance(elapsedMs: number): void {
    this.clock += elapsedMs;
    if (this.clock - this.clockSavedAt >= CLOCK_SAVE_MS) this.saveClock();
    for (const game of this.games.values()) {
      if (gameResult(game.state) !== null) continue; // Over: its clock stops.
      try {
        if (this.hasPlayersConnected(game.id)) game.lastConnectedAt = this.clock;
        else if (this.clock - game.lastConnectedAt >= EMPTY_GAME_MS) {
          this.abandon(game);
          continue;
        }
        // A loop, not a single check: after a long pause (a slow tick, a
        // debugger) several turns may be due at once. They fire in order.
        const gameTime = gameTimeOf(game, this.clock);
        for (let due = nextDue(game, gameTime); due !== undefined; due = nextDue(game, gameTime)) {
          this.resolve(game, due);
        }
      } catch (error) {
        // A bug in the rules shouldn't stop every other game: an exception
        // thrown from a timer callback ends the whole Node process, like an
        // unhandled exception on a .NET background thread. The broken game
        // is dropped; it would only fail again on the next tick.
        logError(`Game ${game.id} failed and was stopped:`, error);
        this.games.delete(game.id);
        try {
          this.store.append(game.id, { type: "gameClosed", reason: "failed" });
        } catch (storeError) {
          // The database itself may be what failed. The game then comes
          // back after a restart, which is the best we can do.
          logError(`Game ${game.id} could not be closed:`, storeError);
        }
      }
    }
  }

  /**
   * Starts the clock of a paused game (see Paused games). Returns why it was
   * refused, or `undefined` when the game now runs.
   */
  unpause(gameId: string, accountId: number): string | undefined {
    const game = this.games.get(gameId);
    if (!game) return "You are not in a running game.";
    if (![...game.members.values()].some((m) => m.accountId === accountId)) return "You are not in this game.";
    if (!game.paused) return "The game has already started.";
    const event = { type: "gameUnpaused", startedAt: this.clock } as const;
    this.store.append(gameId, event);
    applyStored(game, event);
    return undefined;
  }

  /**
   * The host changes the turn duration of a game that isn't over (see
   * Changing the turn duration). Saved first, like a plan, and only then
   * changed in memory. Returns why it was refused, or `undefined` when it
   * counts now; the new turn times are then in `nextTurnsOf`.
   */
  changeTurnDuration(gameId: string, accountId: number, turnDuration: TurnDurationId): string | undefined {
    const game = this.games.get(gameId);
    if (!game) return "You are not in a running game.";
    if (gameResult(game.state) !== null) return "The game is over.";
    if (game.hostAccountId !== accountId) return "Only the host can change the turn duration.";
    if (game.turnDuration === turnDuration) return undefined; // Nothing to change, nothing to store.
    const cycleMs = cycleMsOf(turnDuration);
    let event: StoredEvent;
    if (game.paused) {
      const turnTimes = firstTurnTimes(game.state.characters.length, cycleMs);
      event = { type: "turnDurationChanged", turnDuration, cycleMs, grid: turnTimes[0]!, turnTimes };
    } else {
      // The last turn that is already due: the new grid starts there.
      const due = upcoming(game);
      event = { type: "turnDurationChanged", turnDuration, cycleMs, grid: due[due.length - 1]! };
    }
    this.store.append(gameId, event);
    applyStored(game, event);
    return undefined;
  }

  /** When the characters of a game act next, as in its snapshot; empty when it doesn't exist. */
  nextTurnsOf(gameId: string): GameMessage["nextTurns"] {
    const game = this.games.get(gameId);
    return game ? nextTurns(game, gameTimeOf(game, this.clock)) : [];
  }

  /**
   * Sets (or, with `null`, clears) the plan of a character. Returns why it
   * was refused, or `undefined` when it was accepted.
   */
  setPlan(gameId: string, accountId: number, characterId: CharacterId, plan: Plan | null): string | undefined {
    const game = this.games.get(gameId);
    if (!game) return "You are not in a running game.";
    if (gameResult(game.state) !== null) return "The game is over.";
    // The same answer whether the character is someone else's or doesn't
    // exist at all: there is nothing to learn by trying numbers.
    if (game.members.get(characterId)?.accountId !== accountId) return "That is not your character.";
    if (!game.state.track.some((s) => s.characterId === characterId)) return "That character is dead.";
    // A modified client could send more actions than the character has. The
    // rules would ignore the extra ones, but they would still be stored and
    // shown to everyone. A placement costs no action (issue #390), but there
    // is only ever one, as the first: otherwise a plan of a thousand
    // placements would pass.
    const character = game.state.characters.find((c) => c.id === characterId)!;
    const actions = character.stats.actions;
    if (plan !== null && actionsUsed(plan) > actions) return `That character has only ${actions} action(s) per turn.`;
    if (plan !== null && plan.some((a, i) => a.type === "place" && i > 0)) return "A placement can only be the first action.";
    // Abilities are checked here, not only when the turn fires: an entry the
    // action menu leaves out is no check, and a plan the character can't carry out
    // shouldn't be stored and shown to everyone (design.md, Heavy strike).
    // Cooldowns only change on the character's own turns, which use the
    // plan up, so a plan that passes now is still fine when the turn fires.
    const abilityProblem = plan === null ? undefined : planAbilityProblem(game.state, characterId, plan);
    if (abilityProblem !== undefined) return abilityProblem;
    // A recall needs a monster awake when it fires (design.md, Recall). The
    // plans of the others may wake one first, so this goes by the preview of
    // everyone's plans, in the server's own turn order: nothing in it comes
    // from the client but the plan itself. Unlike a cooldown, this can
    // change when another plan changes; the rules then cancel the recall.
    if (
      plan !== null &&
      plan.some((a) => a.type === "recall") &&
      !recallFindsMonsterAwake(game.state, upcoming(game).map((t) => t.characterId), game.plans, characterId, plan)
    ) {
      return "Recall can't be planned: no monsters awake.";
    }
    // So are moves: a path of at most the character's movement has to exist
    // over the map (design.md, Moving more than 1 hex).
    const moveProblem = plan === null ? undefined : planMoveProblem(game.state, characterId, plan);
    if (moveProblem !== undefined) return moveProblem;
    // And shots: the hex has to be within the character's range (design.md,
    // Ranged attacks for characters). It comes from the client, so it is
    // never trusted to be.
    const shotProblem = plan === null ? undefined : planShotProblem(game.state, characterId, plan);
    if (shotProblem !== undefined) return shotProblem;

    const event = { type: "planChanged", characterId, plan } as const;
    this.store.append(gameId, event);
    applyStored(game, event);
    return undefined;
  }

  /**
   * The whole game as it is now, as the given account sees it: the same for
   * everyone, except that each player is told which characters are theirs.
   */
  snapshot(gameId: string, accountId: number): GameMessage | undefined {
    const game = this.games.get(gameId);
    if (!game) return undefined;
    return {
      type: "game",
      gameId,
      sequence: game.sequence,
      state: game.state,
      players: [...game.members].map(([characterId, m]) => ({
        characterId,
        displayName: m.displayName,
        characterName: m.characterName,
        class: m.class,
        rank: m.rank,
      })),
      yourCharacters: [...game.members].filter(([, m]) => m.accountId === accountId).map(([id]) => id),
      nextTurns: nextTurns(game, gameTimeOf(game, this.clock)),
      plans: [...game.plans].map(([characterId, plan]) => ({ characterId, plan })),
      paused: game.paused,
      turnDuration: game.turnDuration,
      youAreHost: game.hostAccountId === accountId,
      result: gameResult(game.state),
      winReward: game.winReward,
      oneTimeRewards: isFirstWin(game, accountId) ? game.oneTimeRewards : [],
    };
  }

  /**
   * Ends a game that nobody was connected to for too long, as a loss (see
   * Empty games). Like a turn: saved first, with the rewards, and only then
   * changed in memory.
   */
  private abandon(game: RunningGame): void {
    const event = { type: "gameAbandoned" } as const;
    const newState = abandonedState(game.state);
    this.store.append(game.id, event, this.clock, rewards(game, newState, "lost"));
    applyStored(game, event);
    this.onAbandoned(game.id);
    this.closeIfDone(game);
  }

  /**
   * Resolves one turn, following architecture.md, Saving a turn: the rules
   * work out what happens, the events are saved, and only then is the state
   * in memory changed and are the players told. If saving throws, nothing
   * has changed: the turn didn't happen.
   */
  private resolve(game: RunningGame, characterId: CharacterId): void {
    // Only the events change the game: `applyStored` builds the new state
    // from them, exactly as `restore` does after a restart. One way of
    // changing the state means the game in memory and the game rebuilt from
    // the database can't drift apart. (resolveTurn's own new state is the
    // same, since it is built with the same `applyEvent`; it is only read
    // here to work out the rewards before saving.)
    const { newState, events } = resolveTurn(game.state, characterId, game.plans);
    const nextTurnAt = nextOnGrid(game, characterId, game.turnTimes.get(characterId)!);
    const nextPlan = followUpPlan(newState, characterId, events) ?? undefined;
    const event = { type: "turnResolved", characterId, events, nextTurnAt, nextPlan } as const;
    const ended = events.find((e) => e.type === "gameEnded");
    this.store.append(game.id, event, this.clock, ended && rewards(game, newState, ended.result));
    applyStored(game, event);
    this.onTurn({
      type: "turn",
      gameId: game.id,
      sequence: game.sequence,
      characterId,
      events,
      nextTurns: nextTurns(game, gameTimeOf(game, this.clock)),
      nextPlan,
    });
    if (ended) this.closeIfDone(game);
  }
}

/**
 * What a game that just ended pays out (design.md, Rewards). The XP each
 * character gained is kept, won or lost; it is already limited to what its
 * max level needs, and so are the upgrades it bought in the game (see
 * Upgrades). Every monster that died counts as a kill for every
 * character in the game, also one that gained nothing from it (design.md,
 * Diminishing returns). Silver, wood and stone only come with a win: once per player, however
 * many characters they brought, also for players who left the game early.
 * The one-time rewards work the same way, but only for the players who win
 * the dungeon for the first time on the game's difficulty.
 */
function rewards(game: RunningGame, state: GameState, result: "won" | "lost"): Rewards {
  // A character can be gone from the members: after a restart, a game only
  // knows the characters that still exist. Its player may have left the game
  // and used it up for a rank-up, or deleted their account. Its XP has
  // nowhere to go.
  const dungeonId = game.dungeonId;
  const killed = state.monsters.filter((m) => m.hp === 0).map((m) => m.id);
  const kills = dungeonId === null ? undefined : { dungeonId, difficulty: state.difficulty, monsters: killed };
  const characters = state.characters.flatMap((c) => {
    const member = game.members.get(c.id);
    if (!member) return [];
    const upgrades = game.upgrades.get(c.id);
    return [{ recordId: member.recordId, result: { xp: c.xpGained, kills, died: c.hp === 0, ...(upgrades ? { upgrades } : {}) } }];
  });
  if (result === "lost") return { characters, winnings: [], firstWins: [] };
  const accounts = [...new Set([...game.members.values()].map((m) => m.accountId))];
  const winnings = accounts.map((accountId) => ({ accountId, ...game.winReward }));
  const firstWins =
    dungeonId === null
      ? []
      : accounts
          .filter((accountId) => isFirstWin(game, accountId))
          .map((accountId) => ({ accountId, dungeonId, difficulty: state.difficulty, rewards: game.oneTimeRewards }));
  return { characters, winnings, firstWins };
}

/** Whether a win of this game is the account's first win of its dungeon on its difficulty. */
function isFirstWin(game: RunningGame, accountId: number): boolean {
  return [...game.firstWinCharacters].some((id) => game.members.get(id)?.accountId === accountId);
}

/** A game as it is right after its `gameStarted` event. */
function startGame(
  id: string,
  started: GameStarted,
  clock: number,
  members: readonly (Member & { characterId: CharacterId })[],
): RunningGame {
  const host = started.hostCharacterId === undefined ? undefined : members.find((m) => m.characterId === started.hostCharacterId);
  return {
    id,
    state: started.state,
    startedAt: started.startedAt,
    cycleMs: started.cycleMs,
    turnDuration: started.turnDuration ?? turnDurationOfCycle(started.cycleMs) ?? null,
    // Character 1 at its first turn, one cycle after the start (see Turn times).
    grid: { characterId: 1, at: started.cycleMs },
    hostAccountId: host?.accountId,
    turnTimes: new Map(started.turnTimes.map((t) => [t.characterId, t.at])),
    sequence: 0,
    members: new Map(members.map(({ characterId, ...member }) => [characterId, member])),
    plans: new Map(),
    upgrades: new Map(),
    winReward: started.winReward,
    dungeonId: started.dungeonId,
    oneTimeRewards: started.oneTimeRewards,
    firstWinCharacters: new Set(started.firstWinCharacters),
    lastConnectedAt: clock,
    paused: started.paused === true,
  };
}

/**
 * Rebuilds a stored game by applying its events in order, without running
 * any rules. `clock` is the server time now: nobody has been seen yet.
 */
function rebuild(stored: StoredGame, clock: number): RunningGame {
  const [first, ...rest] = stored.events;
  if (first?.type !== "gameStarted") throw new Error("The first event isn't gameStarted.");
  const game = startGame(stored.id, first, clock, stored.members);
  for (const event of rest) applyStored(game, event);
  return game;
}

/**
 * Changes a game in memory by one stored event. Used both while the game
 * runs (right after the event is saved) and when it is rebuilt on startup.
 */
function applyStored(game: RunningGame, event: StoredEvent): void {
  switch (event.type) {
    case "gameStarted":
      throw new Error("A game can only start once.");
    case "gameUnpaused":
      game.startedAt = event.startedAt;
      game.paused = false;
      return;
    case "turnDurationChanged":
      game.turnDuration = event.turnDuration;
      game.cycleMs = event.cycleMs;
      game.grid = event.grid;
      for (const t of event.turnTimes ?? []) game.turnTimes.set(t.characterId, t.at);
      return;
    case "planChanged":
      if (event.plan === null) game.plans.delete(event.characterId);
      else game.plans.set(event.characterId, event.plan);
      return;
    case "characterUpgraded":
      game.state = applyUpgrade(game.state, event.characterId, game.members.get(event.characterId)!.class, event.upgrade);
      game.upgrades.set(event.characterId, [...(game.upgrades.get(event.characterId) ?? []), event.upgrade]);
      return;
    case "turnResolved": {
      const state = applyEvents(game.state, event.events);
      game.state = state;
      // The plan of the character that acted is used up, whether it was
      // carried out or cancelled, and replaced by its follow-up plan, if any
      // (design.md, Keeping a monster targeted). Characters that died lose
      // theirs. The client does the same when the turn arrives
      // (client/game.ts), so no separate "plan" messages are needed.
      if (event.nextPlan) game.plans.set(event.characterId, event.nextPlan);
      else game.plans.delete(event.characterId);
      for (const id of game.plans.keys()) {
        if (!state.track.some((s) => s.characterId === id)) game.plans.delete(id);
      }
      game.sequence++;
      // A revived character gets its old slot back (design.md, Revive): its
      // next turn is the first turn of that slot after this one. Its turn
      // time was kept when it died: a time still to come stays, like every
      // turn that is already due.
      const now = game.turnTimes.get(event.characterId)!;
      for (const e of event.events) {
        if (e.type !== "revived") continue;
        const at = game.turnTimes.get(e.targetId)!;
        if (at <= now) game.turnTimes.set(e.targetId, nextOnGrid(game, e.targetId, now));
      }
      game.turnTimes.set(event.characterId, event.nextTurnAt);
      return;
    }
    case "gameAbandoned":
      game.state = abandonedState(game.state);
      game.plans.clear();
      return;
    case "gameClosed":
      // `load` never returns closed games, so this can't come up.
      throw new Error("The game is closed.");
  }
}

/** The state of a game that ended because nobody was connected (see Empty games). */
function abandonedState(state: GameState): GameState {
  return { ...state, abandoned: true };
}

function closeReason(game: RunningGame): "finished" | "abandoned" {
  return gameResult(game.state) !== null ? "finished" : "abandoned";
}

/** The game's own time now: the milliseconds since it started, 0 while it is paused (see Paused games). */
function gameTimeOf(game: RunningGame, clock: number): number {
  return game.paused ? 0 : clock - game.startedAt;
}

/** When each of n characters first acts: one cycle after the start, then spread evenly (see Turn times). */
function firstTurnTimes(n: number, cycleMs: number): TurnTime[] {
  return Array.from({ length: n }, (_, i) => ({ characterId: i + 1, at: cycleMs + (i * cycleMs) / n }));
}

/**
 * Turn times can be fractions of a millisecond (a 10-second cycle over 3
 * characters), and adding those up is never exact in floating point, just
 * as with `double` in .NET. Two times this close are the same time.
 */
const SAME_TIME_MS = 0.001;

/**
 * The first time of the character's slot on the game's grid that is later
 * than `after`, and later than the turn the grid is counted from (see Turn
 * times and Changing the turn duration). Character numbers are the slots:
 * 1, 2, 3, ... in track order.
 */
function nextOnGrid(game: RunningGame, characterId: CharacterId, after: number): number {
  const n = game.state.characters.length;
  const cycle = game.cycleMs;
  const slotsAfterGrid = (((characterId - game.grid.characterId) % n) + n) % n;
  const from = Math.max(after, game.grid.at);
  let at = game.grid.at + (slotsAfterGrid * cycle) / n;
  // Jump close, then step: dividing can be off by one cycle either way.
  if (at < from) at += Math.floor((from - at) / cycle) * cycle;
  while (at <= from + SAME_TIME_MS) at += cycle;
  return at;
}

/** The character whose turn is due now (the earliest if several are), if any. */
function nextDue(game: RunningGame, gameTime: number): CharacterId | undefined {
  if (gameResult(game.state) !== null) return undefined;
  const first = upcoming(game)[0];
  return first !== undefined && first.at <= gameTime ? first.characterId : undefined;
}

/** The characters still on the track with their next turn time, soonest first. */
function upcoming(game: RunningGame): { characterId: CharacterId; at: number }[] {
  return game.state.track
    .map((slot) => ({ characterId: slot.characterId, at: game.turnTimes.get(slot.characterId)! }))
    .sort((a, b) => a.at - b.at);
}

function nextTurns(game: RunningGame, gameTime: number): GameMessage["nextTurns"] {
  if (gameResult(game.state) !== null) return [];
  return upcoming(game).map(({ characterId, at }) => ({
    characterId,
    inSeconds: Math.max(0, at - gameTime) / 1000,
  }));
}

/**
 * Spreads the monsters over the characters as evenly as possible, always in
 * the same way: dealt like cards in the order they are defined, the first
 * monster to the first character, the second to the second, and so on,
 * starting at the first character again after the last. When they don't
 * divide evenly, the characters at the front get one more.
 */
export function dealMonsters(
  monsterIds: readonly MonsterId[],
  characterIds: readonly CharacterId[],
): Map<MonsterId, CharacterId> {
  return new Map(monsterIds.map((monsterId, i) => [monsterId, characterIds[i % characterIds.length]!]));
}
