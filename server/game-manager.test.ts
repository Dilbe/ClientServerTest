import { test } from "node:test";
import assert from "node:assert/strict";
import type { TurnMessage } from "../shared/protocol.ts";
import { DUNGEONS, FIRST_DUNGEON, FIRST_DUNGEON_MAP } from "../shared/rules/dungeon-map.ts";
import { fromOffset, neighbour, rectangle } from "../shared/rules/hex.ts";
import { abilitiesOf } from "../shared/rules/abilities.ts";

import type { Plan } from "../shared/rules/turn.ts";
import { dealMonsters, EMPTY_GAME_MS, GameManager, type GameCharacter } from "./game-manager.ts";
import { NO_STORE, type Rewards } from "./game-store.ts";
import { baseStats } from "../shared/rules/classes.ts";

const CYCLE = 10_000;
// Database ids, which must never show up in what players receive.
const ann = { recordId: 701, accountId: 501, stats: baseStats("adventurer"), displayName: "Ann", characterName: "Adventurer 1", class: "adventurer" as const, rank: 1, maxXpGain: 450, wonDungeonBefore: false, earlierKills: [] };
const ben = { recordId: 702, accountId: 502, stats: baseStats("adventurer"), displayName: "Ben", characterName: "Adventurer 1", class: "adventurer" as const, rank: 1, maxXpGain: 450, wonDungeonBefore: false, earlierKills: [] };

/** Their numbers in the game: in the order they are given, which is the track order. */
const ANN = 1;
const BEN = 2;

function setup(characters: GameCharacter[] = [ann, ben]) {
  const turns: TurnMessage[] = [];
  const games = new GameManager({ cycleMs: CYCLE, onTurn: (t) => turns.push(t) });
  games.start("g", characters);
  return { games, turns };
}

/** Advances in 1-second steps, like the real timer, and notes when each turn fired. */
function run(games: GameManager, turns: TurnMessage[], seconds: number, startAt = 0) {
  const fired: { second: number; characterId: number }[] = [];
  for (let s = startAt + 1; s <= startAt + seconds; s++) {
    const before = turns.length;
    games.advance(1000);
    for (const t of turns.slice(before)) fired.push({ second: s, characterId: t.characterId });
  }
  return fired;
}

test("the first turn fires after one full cycle", () => {
  const { games, turns } = setup();
  games.advance(CYCLE - 1);
  assert.equal(turns.length, 0);
  games.advance(1);
  assert.equal(turns.length, 1);
  const turn = turns[0]!;
  assert.equal(turn.characterId, ANN);
  assert.equal(turn.sequence, 1);
  // No plans yet: the character is placed on the first free start hex.
  assert.deepEqual(turn.events[0], { type: "placed", characterId: ANN, position: { q: 0, r: 0 } });
  assert.deepEqual(turn.nextTurns, [
    { characterId: BEN, inSeconds: 5 },
    { characterId: ANN, inSeconds: 10 },
  ]);
});

test("without a test cycle, each game uses the turn duration it was created with", () => {
  const games = new GameManager({ onTurn: () => {} });
  games.start("quick", [ann], FIRST_DUNGEON, "quick");
  games.start("crawl", [ben], FIRST_DUNGEON, "crawl");
  games.start("default", [{ ...ann, accountId: 503 }]);
  const firstTurnIn = (gameId: string) => games.snapshot(gameId, 0)!.nextTurns[0]!.inSeconds;
  assert.equal(firstTurnIn("quick"), 10);
  assert.equal(firstTurnIn("crawl"), 300);
  assert.equal(firstTurnIn("default"), 30);
  // After its turn, a character is due again one cycle of its own game later.
  games.advance(10_000);
  assert.equal(firstTurnIn("quick"), 10);
  assert.equal(firstTurnIn("crawl"), 290);
});

test("player turns are spread evenly over the cycle", () => {
  const { games, turns } = setup();
  assert.deepEqual(run(games, turns, 30), [
    { second: 10, characterId: ANN },
    { second: 15, characterId: BEN },
    { second: 20, characterId: ANN },
    { second: 25, characterId: BEN },
    { second: 30, characterId: ANN },
  ]);
  assert.deepEqual(
    turns.map((t) => t.sequence),
    [1, 2, 3, 4, 5],
  );
});

test("a late tick fires every turn that became due, in order", () => {
  const { games, turns } = setup();
  games.advance(25_000);
  assert.deepEqual(
    turns.map((t) => [t.sequence, t.characterId]),
    [
      [1, ANN],
      [2, BEN],
      [3, ANN],
      [4, BEN],
    ],
  );
});

test("each game keeps its own game time", () => {
  const turns: TurnMessage[] = [];
  const games = new GameManager({ cycleMs: CYCLE, onTurn: (t) => turns.push(t) });
  games.start("early", [ann]);
  games.advance(6000);
  games.start("late", [ben]);
  games.advance(4000);
  assert.deepEqual(
    turns.map((t) => t.gameId),
    ["early"],
  );
  games.advance(6000);
  assert.deepEqual(
    turns.map((t) => t.gameId),
    ["early", "late"],
  );
});

test("the snapshot holds the state, the names and the turn times", () => {
  const { games } = setup();
  games.advance(2500);
  const snapshot = games.snapshot("g", ann.accountId)!;
  assert.equal(snapshot.sequence, 0);
  assert.equal(snapshot.result, null);
  assert.deepEqual(snapshot.players, [
    { characterId: ANN, displayName: "Ann", characterName: "Adventurer 1", class: "adventurer", rank: 1 },
    { characterId: BEN, displayName: "Ben", characterName: "Adventurer 1", class: "adventurer", rank: 1 },
  ]);
  assert.deepEqual(snapshot.nextTurns, [
    { characterId: ANN, inSeconds: 7.5 },
    { characterId: BEN, inSeconds: 12.5 },
  ]);
  // Monster 0 follows Ann and monster 1 follows Ben: dealt in order.
  assert.deepEqual(snapshot.state.track, [
    { characterId: ANN, monsterIds: [0] },
    { characterId: BEN, monsterIds: [1] },
  ]);
  // Only the game's own numbers: no record or account ids, no names in the rules' state.
  assert.deepEqual(Object.keys(snapshot.state.characters[0]!).sort(), [
    "abilities",
    "abilityUpgrades",
    "cooldowns",
    "earlierKills",
    "hp",
    "id",
    "maxXpGain",
    "position",
    "stats",
    "xpGained",
  ]);
  const text = JSON.stringify(snapshot);
  for (const id of [ann.recordId, ann.accountId, ben.recordId, ben.accountId]) assert.ok(!text.includes(String(id)));
  assert.equal(games.snapshot("other", ann.accountId), undefined);
});

test("each player is told which characters are theirs", () => {
  const { games } = setup();
  assert.deepEqual(games.snapshot("g", ann.accountId)!.yourCharacters, [ANN]);
  assert.deepEqual(games.snapshot("g", ben.accountId)!.yourCharacters, [BEN]);
  assert.deepEqual(games.snapshot("g", 999)!.yourCharacters, []);
});

test("characters are numbered in the turn order they are given", () => {
  const turns: TurnMessage[] = [];
  const games = new GameManager({ cycleMs: CYCLE, onTurn: (t) => turns.push(t) });
  games.start("g", [ben, ann]);
  const snapshot = games.snapshot("g", ann.accountId)!;
  assert.deepEqual(
    snapshot.state.track.map((s) => s.characterId),
    [1, 2],
  );
  assert.deepEqual(snapshot.players, [
    { characterId: 1, displayName: "Ben", characterName: "Adventurer 1", class: "adventurer", rank: 1 },
    { characterId: 2, displayName: "Ann", characterName: "Adventurer 1", class: "adventurer", rank: 1 },
  ]);
  assert.deepEqual(snapshot.yourCharacters, [2]);
});

test("nobody acts more often after a death, and the clock stops when the game is over", () => {
  // Without plans the characters stand still and the monsters attack them,
  // so both characters eventually die and the game is lost.
  const { games, turns } = setup();
  const fired = run(games, turns, 600);
  assert.ok(turns.some((t) => t.events.some((e) => e.type === "died" && e.who.kind === "character")));
  assert.equal(games.snapshot("g", ann.accountId)!.result, "lost");

  for (const id of [ANN, BEN]) {
    const seconds = fired.filter((f) => f.characterId === id).map((f) => f.second);
    for (let i = 1; i < seconds.length; i++) assert.equal(seconds[i]! - seconds[i - 1]!, CYCLE / 1000);
  }

  const turnsAtEnd = turns.length;
  games.advance(CYCLE * 10);
  assert.equal(turns.length, turnsAtEnd);
  assert.deepEqual(games.snapshot("g", ann.accountId)!.nextTurns, []);
});

test("a plan is carried out when the character's turn fires, and is then used up", () => {
  const { games, turns } = setup();
  const start = FIRST_DUNGEON_MAP.startHexes[2]!;
  assert.equal(games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: start }]), undefined);
  assert.deepEqual(games.snapshot("g", ben.accountId)!.plans, [{ characterId: ANN, plan: [{ type: "place", hex: start }] }]);

  games.advance(CYCLE);
  assert.deepEqual(turns[0]!.events[0], { type: "placed", characterId: ANN, position: start });
  assert.deepEqual(games.snapshot("g", ann.accountId)!.plans, []);

  // Next turn: a move to the hex below.
  const below = neighbour(start, "down");
  games.setPlan("g", ann.accountId, ANN, [{ type: "move", to: below }]);
  games.advance(CYCLE);
  const annsSecondTurn = turns.filter((t) => t.characterId === ANN)[1]!;
  assert.deepEqual(annsSecondTurn.events[0], { type: "moved", actor: { kind: "character", id: ANN }, from: start, to: below });
});

test("a move is refused when no path of at most the character's movement leads to it", () => {
  const { games } = setup([{ ...ann, stats: { ...baseStats("adventurer"), actions: 2 } }, ben]);
  const start = FIRST_DUNGEON_MAP.startHexes[2]!;
  const below = neighbour(start, "down");
  const twoAway = neighbour(neighbour(start, "down-right"), "down-right");
  assert.equal(games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: start }, { type: "move", to: below }]), undefined);
  assert.equal(
    games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: start }, { type: "move", to: twoAway }]),
    "A move can't be planned: the hex isn't next to the character.",
  );
  // A healer moves 2 hexes (design.md, Moving more than 1 hex).
  const healer = setup([{ ...ann, class: "healer" as const, stats: { ...baseStats("healer"), actions: 2 } }, ben]);
  assert.equal(
    healer.games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: start }, { type: "move", to: twoAway }]),
    undefined,
  );
});

test("a ranger's shot is refused at a hex outside its range; the hex is never trusted (design.md, Ranged attacks for characters)", () => {
  const start = FIRST_DUNGEON_MAP.startHexes[2]!;
  const twoAway = neighbour(neighbour(start, "down-right"), "down-right");
  const tenAway = { q: start.q + 10, r: start.r };
  const ranger = setup([{ ...ann, class: "ranger" as const, stats: { ...baseStats("ranger"), actions: 2 } }, ben]);
  assert.equal(ranger.games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: start }, { type: "attack", target: twoAway }]), undefined);
  for (const target of [tenAway, neighbour(start, "down")]) {
    assert.equal(
      ranger.games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: start }, { type: "attack", target }]),
      "Attack can't be planned: the hex isn't 2 to 3 hexes away.",
    );
  }
  // An adventurer's attack isn't checked here: the rules cancel one that isn't next to it.
  const { games } = setup([{ ...ann, stats: { ...baseStats("adventurer"), actions: 2 } }, ben]);
  assert.equal(games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: start }, { type: "attack", target: tenAway }]), undefined);
});

test("a cleared plan isn't carried out", () => {
  const { games, turns } = setup();
  games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: FIRST_DUNGEON_MAP.startHexes[2]! }]);
  assert.equal(games.setPlan("g", ann.accountId, ANN, null), undefined);
  assert.deepEqual(games.snapshot("g", ann.accountId)!.plans, []);
  games.advance(CYCLE);
  // No plan: placed automatically on the first free start hex.
  assert.deepEqual(turns[0]!.events[0], { type: "placed", characterId: ANN, position: FIRST_DUNGEON_MAP.startHexes[0] });
});

test("a player can only plan for their own characters, while they are in the game", () => {
  const { games, turns } = setup();
  const plan: Plan = [{ type: "place", hex: FIRST_DUNGEON_MAP.startHexes[1]! }];
  assert.equal(games.setPlan("g", ben.accountId, ANN, plan), "That is not your character.");
  assert.equal(games.setPlan("g", ben.accountId, 99, plan), "That is not your character.");
  assert.equal(games.setPlan("other", ann.accountId, ANN, plan), "You are not in a running game.");
  assert.deepEqual(games.snapshot("g", ann.accountId)!.plans, []);

  // Without plans the characters stand still until the monsters kill them.
  // The first death leaves the other character, so the game goes on.
  const deadCharacter = () => {
    for (const e of turns.flatMap((t) => t.events)) if (e.type === "died" && e.who.kind === "character") return e.who.id;
    return undefined;
  };
  while (deadCharacter() === undefined) games.advance(1000);
  const dead = deadCharacter()!;
  const account = dead === ANN ? ann.accountId : ben.accountId;
  assert.equal(games.snapshot("g", account)!.result, null);
  assert.equal(games.setPlan("g", account, dead, plan), "That character is dead.");

  while (games.snapshot("g", ann.accountId)!.result === null) games.advance(1000);
  assert.equal(games.setPlan("g", ann.accountId, ANN, null), "The game is over.");
});

test("a plan with a heavy strike is refused without the ability, and with two of them", () => {
  const strike: Plan = [{ type: "heavyStrike", target: FIRST_DUNGEON_MAP.monsters[0]!.position }];
  // Rank 1: no abilities.
  const rank1 = setup();
  assert.match(rank1.games.setPlan("g", ann.accountId, ANN, strike)!, /^Heavy strike can't be planned/);
  assert.deepEqual(rank1.games.snapshot("g", ann.accountId)!.plans, []);

  // Rank 2 with 2 actions: one heavy strike is fine, two are not.
  const rank2 = setup([{ ...ann, abilities: ["heavyStrike"], stats: { ...baseStats("adventurer"), actions: 2 } }, ben]);
  assert.equal(rank2.games.setPlan("g", ann.accountId, ANN, strike), undefined);
  assert.equal(
    rank2.games.setPlan("g", ann.accountId, ANN, [...strike, ...strike]),
    "Heavy strike can't be planned: already planned.",
  );
  assert.deepEqual(rank2.games.snapshot("g", ann.accountId)!.plans, [{ characterId: ANN, plan: strike }]);
  assert.deepEqual(rank2.games.snapshot("g", ann.accountId)!.state.characters[0]!.abilities, ["heavyStrike"]);
});

test("a plan with a charge is refused below rank 3, and before the character is on the map", () => {
  const charge: Plan = [{ type: "charge", target: FIRST_DUNGEON_MAP.monsters[0]!.position }];
  const rank2 = setup([{ ...ann, abilities: ["heavyStrike"] }, ben]);
  assert.equal(rank2.games.setPlan("g", ann.accountId, ANN, charge), "Charge can't be planned: needs a higher rank.");

  const rank3 = setup([{ ...ann, abilities: ["heavyStrike", "charge"], stats: { ...baseStats("adventurer"), actions: 2 } }, ben]);
  assert.equal(
    rank3.games.setPlan("g", ann.accountId, ANN, charge),
    "Charge can't be planned: the character isn't on the map yet.",
  );
  // Entering on a start hex first: monster 0's hex is 5 hexes away, too far.
  assert.equal(
    rank3.games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: FIRST_DUNGEON_MAP.startHexes[1]! }, ...charge]),
    "Charge can't be planned: the hex isn't in a straight line 2 to 4 hexes away.",
  );
  assert.deepEqual(rank3.games.snapshot("g", ann.accountId)!.plans, []);
});

test("a plan with a cleave is refused below rank 4, before the character is on the map, and twice", () => {
  const cleave: Plan = [{ type: "cleave" }];
  const rank3 = setup([{ ...ann, abilities: ["heavyStrike", "charge"] }, ben]);
  assert.equal(rank3.games.setPlan("g", ann.accountId, ANN, cleave), "Cleave can't be planned: needs a higher rank.");

  const rank4 = setup([
    { ...ann, abilities: ["heavyStrike", "charge", "cleave"], stats: { ...baseStats("adventurer"), actions: 3 } },
    ben,
  ]);
  assert.equal(
    rank4.games.setPlan("g", ann.accountId, ANN, cleave),
    "Cleave can't be planned: the character isn't on the map yet.",
  );
  const enter: Plan = [{ type: "place", hex: FIRST_DUNGEON_MAP.startHexes[1]! }];
  assert.equal(
    rank4.games.setPlan("g", ann.accountId, ANN, [...enter, ...cleave, ...cleave]),
    "Cleave can't be planned: already planned.",
  );
  // No monster is next to the start hex yet, but one may be by the time the turn fires.
  assert.equal(rank4.games.setPlan("g", ann.accountId, ANN, [...enter, ...cleave]), undefined);
  assert.deepEqual(rank4.games.snapshot("g", ann.accountId)!.plans, [{ characterId: ANN, plan: [...enter, ...cleave] }]);
});

test("a plan with a stun is refused below rank 5, and twice", () => {
  const stun: Plan = [{ type: "stun", target: FIRST_DUNGEON_MAP.monsters[0]!.position }];
  const rank4 = setup([{ ...ann, abilities: ["heavyStrike", "charge", "cleave"] }, ben]);
  assert.equal(rank4.games.setPlan("g", ann.accountId, ANN, stun), "Stun can't be planned: needs a higher rank.");

  const rank5 = setup([
    { ...ann, abilities: ["heavyStrike", "charge", "cleave", "stun"], stats: { ...baseStats("adventurer"), actions: 2 } },
    ben,
  ]);
  assert.equal(rank5.games.setPlan("g", ann.accountId, ANN, [...stun, ...stun]), "Stun can't be planned: already planned.");
  // Like a heavy strike, whether the monster is next to the character is up to the rules when the turn fires.
  assert.equal(rank5.games.setPlan("g", ann.accountId, ANN, stun), undefined);
  assert.deepEqual(rank5.games.snapshot("g", ann.accountId)!.plans, [{ characterId: ANN, plan: stun }]);
});

test("a character is in play until its game ends, also after its player went back to the lobby", () => {
  const { games } = setup();
  assert.deepEqual(games.recordsInPlay(ann.accountId), new Set([ann.recordId]));
  assert.deepEqual(games.recordsInPlay(999), new Set());
  // The game goes on with Ann's character (design.md, Resting).
  games.leave("g", ann.accountId);
  assert.deepEqual(games.recordsInPlay(ann.accountId), new Set([ann.recordId]));
  // Without plans the monsters win; then nobody is in play any more.
  while (games.snapshot("g", ben.accountId)!.result === null) games.advance(1000);
  assert.deepEqual(games.recordsInPlay(ann.accountId), new Set());
  assert.deepEqual(games.recordsInPlay(ben.accountId), new Set());
});

test("a running game goes on when its last player leaves, and closes once it ends (issue #424)", () => {
  const { games, turns } = setup();
  games.leave("g", ann.accountId);
  games.leave("g", ben.accountId);
  // Nobody is left, but the game isn't over: it goes on with both characters.
  assert.equal(games.isRunning("g"), true);
  assert.deepEqual(games.recordsInPlay(ann.accountId), new Set([ann.recordId]));
  assert.deepEqual(games.recordsInPlay(ben.accountId), new Set([ben.recordId]));
  // Without plans the monsters win. The game that ended is closed at once:
  // nobody is there to look at the result.
  while (games.isRunning("g")) games.advance(1000);
  assert.ok(turns.at(-1)!.events.some((e) => e.type === "gameEnded"));
  assert.deepEqual(games.recordsInPlay(ann.accountId), new Set());
});

test("leaving a game that is over closes it when the last player has gone", () => {
  const { games } = setup();
  while (games.snapshot("g", ann.accountId)!.result === null) games.advance(1000);
  games.leave("g", ann.accountId);
  assert.equal(games.isRunning("g"), true); // Ben is still looking at the result.
  games.leave("g", ben.accountId);
  assert.equal(games.isRunning("g"), false);
});

test("a game that everyone has left ends as an empty game, and is closed (issue #424)", () => {
  const abandoned: string[] = [];
  // A cycle of 2 hours: no turn fires during the test. Players who left
  // aren't connected to the game (websocket.ts asks the lobby).
  const games = new GameManager({
    cycleMs: 2 * 60 * 60 * 1000,
    onTurn: () => {},
    hasPlayersConnected: () => false,
    onAbandoned: (gameId) => abandoned.push(gameId),
  });
  games.start("g", [ann]);
  games.leave("g", ann.accountId);
  games.advance(EMPTY_GAME_MS - 1000);
  assert.equal(games.isRunning("g"), true);
  games.advance(1000);
  assert.deepEqual(abandoned, ["g"]);
  assert.equal(games.isRunning("g"), false);
  assert.deepEqual(games.recordsInPlay(ann.accountId), new Set());
});

test("a paused game is closed at once when its last player leaves", () => {
  const games = new GameManager({ cycleMs: CYCLE, onTurn: () => {} });
  games.start("g", [ann], FIRST_DUNGEON, undefined, undefined, true);
  games.leave("g", ann.accountId);
  assert.equal(games.isRunning("g"), false);
});

test("a removed game stops", () => {
  const { games, turns } = setup();
  games.remove("g");
  games.advance(CYCLE * 2);
  assert.equal(turns.length, 0);
  assert.equal(games.isRunning("g"), false);
});

test("monsters are dealt in order over the characters, starting again after the last", () => {
  // 5 monsters over 3 characters: the first character gets monsters 0 and 3,
  // the second 1 and 4, the third only 2.
  assert.deepEqual(
    [...dealMonsters([0, 1, 2, 3, 4], [100, 101, 102])],
    [[0, 100], [1, 101], [2, 102], [3, 100], [4, 101]],
  );
  // Fewer monsters than characters: the last characters get none.
  assert.deepEqual([...dealMonsters([0], [100, 101, 102])], [[0, 100]]);
});

test("monsters are spread over the characters as evenly as possible", () => {
  for (const [monsters, characters] of [
    [2, 2],
    [3, 2],
    [1, 3],
    [4, 4],
    [5, 3],
  ] as const) {
    const monsterIds = Array.from({ length: monsters }, (_, id) => id);
    const characterIds = Array.from({ length: characters }, (_, id) => 100 + id);
    const assignment = dealMonsters(monsterIds, characterIds);
    assert.equal(assignment.size, monsters);
    const counts = characterIds.map((c) => [...assignment.values()].filter((v) => v === c).length);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `${monsters} over ${characters}: ${counts}`);
  }
});

test("the 8 rats of the Rat Warren are spread over the characters as evenly as possible", () => {
  const monsterIds = DUNGEONS.warren.map.monsters.map((_, id) => id);
  assert.equal(monsterIds.length, 8);
  const expected: Record<number, number[]> = { 1: [8], 2: [4, 4], 3: [3, 3, 2], 4: [2, 2, 2, 2] };
  for (const [characters, counts] of Object.entries(expected)) {
    const characterIds = Array.from({ length: Number(characters) }, (_, id) => 100 + id);
    const assignment = dealMonsters(monsterIds, characterIds);
    const perCharacter = characterIds.map((c) => [...assignment.values()].filter((v) => v === c).length);
    assert.deepEqual(perCharacter, counts);
  }

  // And in a real game: 2 characters get 4 rats each.
  const games = new GameManager({ cycleMs: CYCLE, onTurn: () => {} });
  games.start("g", [ann, ben], DUNGEONS.warren);
  const { state } = games.snapshot("g", ann.accountId)!;
  assert.deepEqual(state.track.map((s) => s.monsterIds.length), [4, 4]);
});

test("a game starts in the dungeon it is given, with that dungeon's map and silver", () => {
  const games = new GameManager({ cycleMs: CYCLE, onTurn: () => {} });
  games.start("g", [ann, ben], DUNGEONS.second);
  const snapshot = games.snapshot("g", ann.accountId)!;
  assert.deepEqual(snapshot.state.map, DUNGEONS.second.map);
  assert.equal(snapshot.state.monsters.length, 4);
  // 4 monsters over 2 characters: 2 each.
  assert.deepEqual(
    snapshot.state.track.map((s) => s.monsterIds.length),
    [2, 2],
  );
  assert.equal(snapshot.winReward.silver, 20);
});

test("a game with more characters than its dungeon allows doesn't start", () => {
  const games = new GameManager({ cycleMs: CYCLE, onTurn: () => {} });
  const tiny = { ...DUNGEONS.first, maxCharacters: 1 };
  assert.throws(() => games.start("g", [ann, ben], tiny), /at most 1 characters/);
  assert.equal(games.isRunning("g"), false);
});

test("a game that nobody is connected to for 30 minutes ends as lost (issue #193)", () => {
  let connected = true;
  const abandoned: string[] = [];
  // A cycle of 2 hours: no turn fires during the test.
  const games = new GameManager({
    cycleMs: 2 * 60 * 60 * 1000,
    onTurn: () => {},
    hasPlayersConnected: () => connected,
    onAbandoned: (gameId) => abandoned.push(gameId),
  });
  games.start("g", [ann, ben]);

  // While someone is connected, nothing happens, however long it takes.
  games.advance(EMPTY_GAME_MS * 2);
  // Everyone goes away; the time counts from the last tick that saw someone.
  connected = false;
  games.advance(EMPTY_GAME_MS - 1000);
  assert.equal(games.snapshot("g", ann.accountId)!.result, null);
  // Someone comes back just in time: the count starts again.
  connected = true;
  games.advance(1000);
  connected = false;
  games.advance(EMPTY_GAME_MS - 1000);
  assert.equal(games.snapshot("g", ann.accountId)!.result, null);
  assert.deepEqual(abandoned, []);

  games.advance(1000);
  const snapshot = games.snapshot("g", ann.accountId)!;
  assert.equal(snapshot.result, "lost");
  assert.equal(snapshot.state.abandoned, true);
  assert.deepEqual(snapshot.nextTurns, []);
  assert.deepEqual(abandoned, ["g"]);
  assert.equal(games.setPlan("g", ann.accountId, ANN, null), "The game is over.");
  // The characters are out of the game, as after any loss.
  assert.deepEqual(games.recordsInPlay(ann.accountId), new Set());
  // It ends only once.
  games.advance(EMPTY_GAME_MS);
  assert.deepEqual(abandoned, ["g"]);
});

test("a paused game waits for Start, then its first turn comes one full cycle later (issue #190)", () => {
  const turns: TurnMessage[] = [];
  const games = new GameManager({ cycleMs: CYCLE, onTurn: (t) => turns.push(t) });
  games.start("g", [ann], FIRST_DUNGEON, undefined, undefined, true);
  games.advance(5 * CYCLE);
  assert.equal(turns.length, 0);
  const waiting = games.snapshot("g", ann.accountId)!;
  assert.equal(waiting.paused, true);
  assert.deepEqual(waiting.nextTurns, [{ characterId: ANN, inSeconds: 10 }]);

  // Plans can be made while it waits.
  assert.equal(games.setPlan("g", ann.accountId, ANN, [{ type: "place", hex: { q: 0, r: 1 } }]), undefined);
  // Only a player in the game can start it.
  assert.match(games.unpause("g", ben.accountId)!, /not in this game/);
  assert.equal(games.unpause("g", ann.accountId), undefined);
  assert.match(games.unpause("g", ann.accountId)!, /already started/);
  assert.equal(games.snapshot("g", ann.accountId)!.paused, false);

  games.advance(CYCLE - 1);
  assert.equal(turns.length, 0);
  games.advance(1);
  assert.deepEqual(turns[0]!.events[0], { type: "placed", characterId: ANN, position: { q: 0, r: 1 } });
});

test("a game that isn't paused can't be unpaused", () => {
  const { games } = setup();
  assert.equal(games.snapshot("g", ann.accountId)!.paused, false);
  assert.match(games.unpause("g", ann.accountId)!, /already started/);
});

test("a revived character gets its old slot back, and one alive at the end rests the normal time (design.md, Revive)", () => {
  // Ben (1 hit point) enters next to a monster and dies on his first turn;
  // Ann, a rank 10 healer, enters on that hex and revives him next to her.
  const centre = { q: 2, r: 1 };
  const map = {
    hexes: rectangle(5, 5),
    startHexes: [centre, fromOffset(4, 4)],
    doors: [],
    monsters: [{ type: "basic" as const, position: neighbour(centre, "up") }],
  };
  const dungeon = { ...FIRST_DUNGEON, map };
  const benFirst = { ...ben, stats: { ...baseStats("adventurer"), hitPoints: 1 } };
  const healer = (attackDamage: number, actions: number) => ({
    ...ann,
    class: "healer" as const,
    rank: 10,
    stats: { ...baseStats("healer"), hitPoints: 50, attackDamage, actions },
    abilities: abilitiesOf("healer", 10),
  });
  const below = neighbour(centre, "down");

  // Ben is character 1, Ann character 2: Ben acts at 10 s, Ann at 15 s.
  const turns: TurnMessage[] = [];
  const games = new GameManager({ cycleMs: CYCLE, onTurn: (t) => turns.push(t) });
  games.start("g", [benFirst, healer(1, 2)], dungeon);
  games.advance(CYCLE);
  assert.ok(turns[0]!.events.some((e) => e.type === "died" && e.who.kind === "character" && e.who.id === 1));
  assert.equal(
    games.setPlan("g", ann.accountId, 2, [{ type: "place", hex: centre }, { type: "revive", target: 1, hex: below }]),
    undefined,
  );
  games.advance(CYCLE / 2);
  assert.ok(turns[1]!.events.some((e) => e.type === "revived"));
  // Ben's slot comes first again, at 20 s: 5 s after Ann's turn. The monster stays with Ann.
  assert.deepEqual(turns[1]!.nextTurns, [
    { characterId: 1, inSeconds: 5 },
    { characterId: 2, inSeconds: 10 },
  ]);
  assert.deepEqual(games.snapshot("g", ann.accountId)!.state.track, [
    { characterId: 1, monsterIds: [] },
    { characterId: 2, monsterIds: [0] },
  ]);

  // Revived and alive when the game is won: Ben rests the normal time.
  const ended: Rewards[] = [];
  const store = { ...NO_STORE, append: (_: string, __: unknown, ___?: number, rewards?: Rewards) => void (rewards && ended.push(rewards)) };
  const won = new GameManager({ cycleMs: CYCLE, onTurn: () => {}, store });
  won.start("g", [benFirst, healer(50, 3)], dungeon);
  won.advance(CYCLE);
  won.setPlan("g", ann.accountId, 2, [
    { type: "place", hex: centre },
    { type: "revive", target: 1, hex: below },
    { type: "attack", target: neighbour(centre, "up") },
  ]);
  won.advance(CYCLE / 2);
  assert.equal(won.snapshot("g", ann.accountId)!.result, "won");
  assert.equal(ended[0]!.characters.find((c) => c.recordId === ben.recordId)!.result.died, false);
});

// ---- Changing the turn duration during the game (issue #372) ----

/** Characters that can't die and can't kill: the game goes on, and the track stays the same. */
const toughAnn = { ...ann, stats: { ...ann.stats, hitPoints: 100_000, attackDamage: 0 } };
const toughBen = { ...ben, stats: { ...ben.stats, hitPoints: 100_000, attackDamage: 0 } };

/** A game with real turn durations: no test cycle. Ann is the host. */
function setupWithDuration(turnDuration: "quick" | "crawl", paused = false) {
  const turns: TurnMessage[] = [];
  const games = new GameManager({ onTurn: (t) => turns.push(t) });
  games.start("g", [toughAnn, toughBen], FIRST_DUNGEON, turnDuration, undefined, paused, ann.accountId);
  return { games, turns };
}

test("speeding up: the turns already due keep their times, then the order and the even spread hold (issue #372)", () => {
  const { games, turns } = setupWithDuration("crawl");
  // Crawl, 2 characters: Ann at 300 s, Ben at 450 s, Ann at 600 s, ...
  assert.deepEqual(run(games, turns, 301), [{ second: 300, characterId: ANN }]);
  // Now Ann is due at 600 s and Ben at 450 s.
  assert.equal(games.changeTurnDuration("g", ann.accountId, "quick"), undefined);
  assert.deepEqual(games.nextTurnsOf("g"), [
    { characterId: BEN, inSeconds: 149 },
    { characterId: ANN, inSeconds: 299 },
  ]);
  // Ben doesn't act every 10 seconds from 450 on, before Ann's turn: the
  // new 10-second cycle counts from Ann's turn at 600, the last one due.
  assert.deepEqual(run(games, turns, 330, 301), [
    { second: 450, characterId: BEN },
    { second: 600, characterId: ANN },
    { second: 605, characterId: BEN },
    { second: 610, characterId: ANN },
    { second: 615, characterId: BEN },
    { second: 620, characterId: ANN },
    { second: 625, characterId: BEN },
    { second: 630, characterId: ANN },
  ]);
  assert.equal(games.snapshot("g", ben.accountId)!.turnDuration, "quick");
});

test("slowing down: the turns already due keep their times, then the order and the even spread hold (issue #372)", () => {
  const { games, turns } = setupWithDuration("quick");
  // Quick: Ann at 10 s, Ben at 15 s, Ann at 20 s, ...
  assert.deepEqual(run(games, turns, 11), [{ second: 10, characterId: ANN }]);
  // Ben is due at 15 s and Ann at 20 s; the new cycle counts from Ann's turn.
  assert.equal(games.changeTurnDuration("g", ann.accountId, "crawl"), undefined);
  assert.deepEqual(run(games, turns, 760, 11), [
    { second: 15, characterId: BEN },
    { second: 20, characterId: ANN },
    { second: 170, characterId: BEN },
    { second: 320, characterId: ANN },
    { second: 470, characterId: BEN },
    { second: 620, characterId: ANN },
    { second: 770, characterId: BEN },
  ]);
});

test("several changes before the turns already due have fired: only the last one counts (issue #372)", () => {
  const { games, turns } = setupWithDuration("quick");
  games.advance(1000);
  // Ann is due at 10 s and Ben at 15 s, whatever is chosen in between.
  assert.equal(games.changeTurnDuration("g", ann.accountId, "crawl"), undefined);
  assert.equal(games.changeTurnDuration("g", ann.accountId, "slow"), undefined);
  assert.deepEqual(run(games, turns, 140, 1), [
    { second: 10, characterId: ANN },
    { second: 15, characterId: BEN },
    { second: 45, characterId: ANN },
    { second: 75, characterId: BEN },
    { second: 105, characterId: ANN },
    { second: 135, characterId: BEN },
  ]);
});

test("in a paused game, a new turn duration sets out the first turns again (issue #372)", () => {
  const { games, turns } = setupWithDuration("quick", true);
  assert.equal(games.changeTurnDuration("g", ann.accountId, "slow"), undefined);
  assert.deepEqual(games.snapshot("g", ann.accountId)!.nextTurns, [
    { characterId: ANN, inSeconds: 60 },
    { characterId: BEN, inSeconds: 90 },
  ]);
  games.unpause("g", ben.accountId);
  assert.deepEqual(run(games, turns, 150), [
    { second: 60, characterId: ANN },
    { second: 90, characterId: BEN },
    { second: 120, characterId: ANN },
    { second: 150, characterId: BEN },
  ]);
});

test("only the host can change the turn duration, and only while the game is going (issue #372)", () => {
  const { games } = setupWithDuration("quick");
  assert.equal(games.snapshot("g", ann.accountId)!.youAreHost, true);
  assert.equal(games.snapshot("g", ben.accountId)!.youAreHost, false);
  assert.equal(games.snapshot("g", ben.accountId)!.turnDuration, "quick");
  assert.match(games.changeTurnDuration("g", ben.accountId, "crawl")!, /Only the host/);
  assert.match(games.changeTurnDuration("other", ann.accountId, "crawl")!, /not in a running game/);
  assert.equal(games.snapshot("g", ann.accountId)!.turnDuration, "quick");
  // The same turn duration again: nothing changes.
  assert.equal(games.changeTurnDuration("g", ann.accountId, "quick"), undefined);
});

test("the host is the player given at the start, also without the first character (issue #372)", () => {
  const games = new GameManager({ onTurn: () => {} });
  games.start("g", [ann, ben], FIRST_DUNGEON, "quick", undefined, false, ben.accountId);
  assert.equal(games.snapshot("g", ben.accountId)!.youAreHost, true);
  assert.match(games.changeTurnDuration("g", ann.accountId, "slow")!, /Only the host/);
  assert.equal(games.changeTurnDuration("g", ben.accountId, "slow"), undefined);
});

test("a game that is over can't change its turn duration (issue #372)", () => {
  // Nobody connected for long enough: the game ends as lost.
  const games = new GameManager({ cycleMs: CYCLE, onTurn: () => {}, hasPlayersConnected: () => false });
  games.start("g", [ann]);
  games.advance(EMPTY_GAME_MS);
  assert.notEqual(games.snapshot("g", ann.accountId)!.result, null);
  assert.match(games.changeTurnDuration("g", ann.accountId, "slow")!, /over/);
});

test("a recall is refused unless the plans have a monster awake when it fires (design.md, Recall)", () => {
  // Two rooms, a door between them in column 5; the brute sleeps in the right-hand one.
  const door = fromOffset(5, 4);
  const map = {
    hexes: rectangle(9, 9).filter((h) => h.q !== door.q || h.r === door.r),
    startHexes: [fromOffset(4, 4), fromOffset(2, 4)],
    doors: [door],
    monsters: [{ type: "brute" as const, position: fromOffset(7, 4) }],
  };
  const caster = { ...ann, class: "caster" as const, rank: 6, stats: baseStats("caster"), abilities: abilitiesOf("caster", 6) };
  // Ben is character 1 and acts first, at 10 s; Ann, the caster, is character 2, at 15 s.
  const games = new GameManager({ cycleMs: CYCLE, onTurn: () => {} });
  games.start("g", [ben, caster], { ...FIRST_DUNGEON, map });
  const recall: Plan = [{ type: "place", hex: fromOffset(2, 4) }, { type: "recall" }];
  assert.equal(games.setPlan("g", ann.accountId, 2, recall), "Recall can't be planned: no monsters awake.");
  // Ben's plan opens the door before Ann's turn: now the recall can be planned.
  assert.equal(games.setPlan("g", ben.accountId, 1, [{ type: "place", hex: fromOffset(4, 4) }, { type: "openDoor", door }]), undefined);
  assert.equal(games.setPlan("g", ann.accountId, 2, recall), undefined);
});
