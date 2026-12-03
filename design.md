# Game design

What the game does for the player. How it is built belongs in
`architecture.md`.

## Vision

A co-op dungeon crawler for a small group of friends, also playable solo.
It starts very small on purpose and grows step by step, so early choices
should leave room for growth (see [Built to grow](#built-to-grow)).

- Played in the browser, and it **must work well on a phone**.
- **Deterministic.** There is no randomness at all: even the initiative order
  is set by the host before the start (issue #159). The same situation always
  plays out the same way, which is what makes it possible to preview what
  will happen.
- Progress comes from **XP, not gear**. There is no gear for now.

## Turns: the initiative track

The game is a cross between real time and turn based.

- An **initiative track** at the top of the screen shows every character
  (players and monsters) in turn order.
- **Each chip shows the same token as the map** (issue #350): the disc in
  its colour, the picture and the letter badge (see
  [Monsters](#monsters) for the pictures and the letters). Colour, picture
  and letter together make every token unique, so the track shows **no names**; the
  name is still there for screen readers, and in the hover title. The
  token's states look as on the map: the acting one has a yellow outline,
  sleeping monsters and those on guard are greyed out, the selected own
  character has a halo, the one in the details card a dashed ring.
- A character's chip is a pill around its token and its short status: the
  plan count and the countdown below, and the notes in brackets of its
  abilities and effects. A monster's chip is just its token, with
  "(stunned)", "(frozen)" or "(taunted)" next to it when that applies.
- **The first chip is always the next player character to act**, with the
  time until its turn. After a player character's turn, its chip **moves to
  the end of the track**, together with the monsters linked to it (they act
  as one step). This only changes how the track is shown, not who acts after
  whom.
  - Example: the track is A, monster 1, B, monster 2, C. After A's turn it
    shows B, monster 2, C, A, monster 1.
- **The track moves together with the board** (see Showing what happens).
  While a character or monster acts on the board, its chip stays at the
  front; after its last move or attack, the chip slides to the end of the
  track (about half a second). The character goes first, then each of its
  monsters; a monster that does nothing slides right after the one before
  it. When the board is behind (more than one turn to show), the track is
  behind just as much. The countdowns don't wait: they always count down to
  the real next turns.
- Every player character's chip shows its **planned actions against its
  actions stat**, for example `0/1`, `1/2` or `2/2`, for everyone's
  characters: plans are visible to everyone anyway.
- The player's **own chips show at a glance which characters still need a
  plan**, with the count as well, so colour is never the only signal:
  - **Still needs an action** (fewer planned actions than its actions
    stat): strong blue with a **double border**.
  - **Fully planned**: pale, faded blue with a normal border.

  Other players' chips keep their own colours.
- A character that isn't on the map yet says so in its chip: **`(not
  entered)`**. Text instead of a border style, so it also works on a phone
  and leaves the border free for the plan status.
- Each player character gets one turn per **cycle**. Player turns are spread
  evenly over the cycle: with a 60-second cycle and 2 players, a player turn
  fires every 30 seconds.
- **The cycle length is the game's turn duration**, chosen by the host in the
  party (see Parties and the lobby):

  | Turn duration | Cycle |
  |---|---|
  | Quick | 10 seconds |
  | Normal (the first default) | 30 seconds |
  | Slow | 60 seconds |
  | Crawl | 5 minutes |

  Quick is also handy for testing, so it doesn't mean a lot of waiting.
- **The host can change the turn duration during the game** (issue #372),
  with the same list above the track. The other players see the turn
  duration there as text, and everyone gets a line in the log, such as "Ann
  changed the turns to Quick (10 seconds)".
  - **The turns that are already due keep their times**, so no countdown
    jumps. Only the turn each character gets **after** its next one comes at
    the new speed.
  - **The turn order and the even spread stay**: the new cycle is counted
    from the last turn that was already due, and every other character's
    turn after that gets its place in the new cycle. With 2 players, A due
    at 300 s and B at 150 s, changing to Quick: B acts at 150 s, A at 300 s,
    then B at 305 s, A at 310 s, B at 315 s, and so on. B never acts twice
    before A's turn. Changing from Quick to Crawl with A due at 10 s and B at
    15 s: A at 10 s, B at 15 s, then A at 165 s, B at 315 s, A at 465 s.
  - In a game that waits for Start (see The first game), the first turns
    are simply set out again with the new cycle: the first one comes one
    full new cycle after Start.
  - The host is the player who started the game. A game started before
    issue #372 doesn't know its host, so its turn duration can't be changed.
- **The first turn fires one full cycle after the game starts**, so everyone
  gets a full cycle to plan their first action.
- **Each monster is linked to a player and acts directly after that player**,
  0 seconds later. The server resolves the player's action and the monster
  actions after it together in one step.
- Example with a 60-second cycle, 2 players and 2 monsters:

  | Time | Acts |
  |---|---|
  | 30s | Player A, then directly Monster A |
  | 60s | Player B, then directly Monster B |
  | 90s | Player A, then directly Monster A |

### Setting up the track

Nothing here is random (issue #159); the track is set up once, at the start.

- The **players act in the turn order of the party**: every chosen character
  of every player, in one list, which is the party's list of places on the
  party screen (see [Parties and the lobby](#parties-and-the-lobby)).
  - A character that comes into the party, by joining or by adding it,
    goes **to the end** of the order. **A character swapped in takes the
    place of the one it replaces**, so a swap doesn't move the row.
    Characters a player keeps stay where they are; a character that is
    taken out, or whose player leaves, is taken out of the order.
  - **Only the host can change the order**: by dragging a character by its
    handle (mouse or finger), or with its up and down arrow buttons.
    Everyone sees the order, and every change, live.
- The **monsters are dealt over the players like cards, in the order they are
  defined** in the dungeon: the first monster follows the first player, the
  second monster the second player, and so on; after the last player it
  starts again at the first. So the monsters are spread as evenly as
  possible, and the players at the front get one more when they don't divide
  evenly. For example, with 2 players and 3 monsters, the first player is
  followed by monsters 1 and 3 and the second player by monster 2. With 3
  players and 1 monster, the monster follows the first player.

### When a player dies

- A dead player is **removed from the initiative track**.
- This **never makes anyone act more often**: every character still acts once
  per cycle. The remaining players keep their turn times, so the dead player's
  slot leaves a gap in the cycle.
- The monsters that followed the dead player **move to the player before them**
  on the track (wrapping around: if the first player dies, the last one). They
  go after the monsters that player already had. This keeps the order in which
  everyone acts exactly the same; the only change is that those monsters may
  act sooner in time once.
  - Example: the track is A, monster 1, B, monster 2, C. When B dies, it becomes
    A, monster 1, monster 2, C.
  - The monsters may then no longer be spread evenly; that's accepted.
- A dead character can come back through a healer's
  [revive](#revive-rank-10): it then gets its old slot on the track back.

### Actions

- An action is **place, move, attack or open a door** (see
  [Doors and sleeping rooms](#doors-and-sleeping-rooms)), or an
  [ability](#abilities) such as heavy strike.
- **Every character and monster has an actions stat**: the number of actions
  it does on its turn. It starts at **1** for everyone; higher values come
  later (for example from XP or from a monster type).
- **Place** is only possible, and only needed, for a character that isn't on
  the map yet (see [Entering the room](#entering-the-room)). **Placing costs
  no action** (issue #390): with 1 action, a character can enter the room
  and then move or attack in the same turn. It is always the first action
  of a plan; the server refuses a placement anywhere else.
- **A character's actions are carried out in the order they were planned.**
  An action that can't be carried out is cancelled, and **the next action is
  still tried** on its own.
- When a character can't enter the room because no start hex is free, it
  does nothing else that turn.
- When the game is won halfway through a turn, nobody acts any more.

### Entering the room

- The monsters are already on the map when the game starts. **The players'
  characters are not**: each character's first action is **placing it on a
  free start hex** (see [Dungeons](#dungeons)).
- If two players plan the same start hex, the one who acts first gets it; the
  other placement is cancelled, as with any destination that is taken.
- **A character that has no placement planned when its first turn fires is placed
  on the first free start hex** (from the top), instead of doing nothing.
  That costs no action either: the rest of its plan, if any, is still carried
  out from there. The same goes for a planned placement that is cancelled.
  This way every character enters the room, even when its player is offline,
  and a game can always end.
- **When no start hex is free**, the character stays off the map and tries
  again on its next turn (with its plan, or by automatic placement). With few
  start hexes, players have to think about the order in which they enter.
- **Monsters never step on start hexes**, so start hexes can only be blocked by
  characters. Monsters can still attack a character on a start hex from next
  to it.

### Showing what happens

- When a turn resolves, the client shows **each move and attack one by one,
  slowly enough to follow**.
- The initiative track follows the same playback: each chip slides to the
  end when its character or monster is done (see Turns: the initiative
  track).
- When a kill gives a character a level, a **level-up arrow** shows above
  that character for a moment (issue #154). Characters that aren't on the map
  (dead or not placed yet) gain XP too, but get no arrow; the result screen
  shows their levels.
- When nobody is watching (the game is in a background tab) or the client
  starts over from the server's state, it skips the playback: the board and
  the track jump to where they are now.
- **The playback never falls more than a turn behind.** With a short turn
  duration, a big party or characters and monsters with many actions, the
  next turn can fire before the last one has been shown. The playback then
  **speeds up**: it shows everything still waiting **within half the time
  until the next turn**, so the board stays in step with the countdown. The
  other half is a quiet moment: the board is up to date and every arrow is
  visible, so players can look and plan.
  - With enough time it runs at its normal pace; it only gets faster when it
    has to.
  - It never gets so fast that it can't be followed. When even the fastest
    pace isn't enough, the **older turns jump** to their end without
    animation, and only the newest turn is shown step by step.
  - The game itself doesn't change: turns fire on the same clock, whatever
    the screen shows. Only the showing adapts.
- **Arrows follow the playback per character and monster**, not per turn:
  - **A plan stays on the map until its actions are shown, one arrow at a
    time.** When a turn fires, the character's arrows stay. Each arrow
    disappears when the playback has shown its own action; the arrows of
    the actions after it stay where they are. An action that is still being
    shown keeps its arrow: during a move of 3 hexes, the token walks along
    the arrow, and the arrow goes after the third hex. An action that is
    cancelled loses its arrow when the playback shows the cancellation.
  - **The next arrows appear as soon as its turn has been shown**: the
    moment a character or monster has finished on the board (its chip
    slides to the end of the track), its new plan (a character) or what it
    will do (a monster's preview) is drawn from where it now stands. They
    don't wait until the playback of everyone else is done.
  - A character or monster that has nothing left to show in the playback
    has its arrows on the map all the time.
- The exact look and pace are decided by trying them out.

### Planning

- Between their turns, players **plan** what their character will do: **a
  list of actions, at most as many as its actions stat**, not counting a
  placement, which is free. The chip's count (such as `0/1`) leaves the
  placement out too, so a character whose plan only places it still needs
  an action. Each action is
  planned from where the actions before it leave the character. The plan is
  carried out when their turn fires.
- A plan is built by **tapping highlighted hexes**: each tap adds an action,
  and when the plan is full a tap replaces its last action. A tap plans the
  obvious action for what is on the hex now: a move to a free hex, an
  attack on a hex with a monster, opening a closed door, a placement on a
  free start hex.
- **Pressing and holding a hex opens the [action menu](#the-action-menu)**
  with every action that can be planned on it, also the ones a tap can't
  plan: a move onto a hex that is taken now, an attack on a hex where no
  monster stands yet, and the abilities.
- **Tapping never takes an action back; only the buttons do.** **Undo last
  action** takes the last action back, **Clear all actions** removes the
  whole plan. They sit right under the map, so they are easy to find, also on
  a phone (issue #91). They are the only planning buttons: the abilities
  are in the action menu, so the space under the map doesn't grow with the
  rank.
- **Every planned action is visible on the map**, for every player
  character (issue #91):
  - A move, an attack or opening a door is a **big, thick arrow** from where
    the character will stand to the target hex. The shape tells them apart,
    not only the colour: a move has a solid arrowhead, an attack is a red
    arrow with a burst at the tip, opening a door ends in a flat bar. An
    attack on a hex where no monster stands now is the same arrow to the
    middle of that hex.
  - With more than one planned action, the arrows are **numbered** (1, 2,
    ...). Several attacks on the same hex from the same hex share one
    arrow, with all their numbers. Only actions that cost one count: a
    placement is free, so it has no number and the first action after it
    is 1 (issue #404).
  - A placement is a dashed ring on the start hex, labelled with the
    character, since there is no token yet to start an arrow from.
  - The monster preview's arrows are thinner, so the players' own plans
    stand out.
  - **Attack lines keep to their right** (issue #112): every attack line,
    the players' attacks and heavy strikes as well as the monster preview's
    attacks (melee and ranged), runs parallel to the line between the two
    tokens, shifted to its own right as seen from the attacker, from token
    edge to token edge. Two attacks between the same two tokens, one each
    way, then pass each other side by side instead of one hiding the other,
    and a line from below passes beside the HP under a token instead of
    through it. Moves and door openings keep their arrows close to the line
    between the centres.
  - The monster preview's attack lines have a **small arrowhead** at the
    target, so it's clear which of two side-by-side lines is the monster's.
- With more than one own character, the player **chooses which one to plan
  for** by tapping its chip on the initiative track, or **its token on the
  map**. The selected character is marked on both. Only characters on the
  map can be tapped there, not their planned positions: a planned placement
  can sit on a start hex that another unplaced character could still take,
  so unplaced characters are chosen on the track. Tapping other players'
  characters doesn't select them; it only shows them in the details card
  (see [The details card](#the-details-card)).
- **An attack targets a hex, not a monster**: it hits whichever monster
  stands on that hex when the attack is carried out. When a monster steps
  out and another one steps in, the attack hits the new one. Characters
  never hit each other: an attack on a hex without a monster is cancelled.
- **A hex can be attacked more than once in a turn**: tapping a monster
  the plan already attacks adds another attack while the plan has room. When
  the plan is full, that tap changes nothing, apart from a short hint such as
  "Already attacking Rat D". (It used to take the attacks back, which players
  did by accident without noticing.)
- **An action that can no longer be carried out is cancelled**: for example
  when no monster stands on the attacked hex (any more), or the destination
  is taken. Playtesting will show whether this works well.
- **No plan means the character does nothing** on its turn (except for
  placement and a follow-up plan, see above and below). This is also what
  happens when a player is offline or disconnected. The game does not pause.
- Players can **see each other's plans**, updated live as they change them.

### The action menu

Comes with issue #150.

Not everything can be planned from the board as it is now: a monster may
only step next to the character later, and a hex may only become free when
someone else has moved. The action menu plans those explicitly, and holds
the abilities, so they need no buttons of their own.

- **Opening it**: on a touch screen, **press and hold a hex** (about half a
  second without moving); with a mouse, **right-click it**. It works on
  every hex, with or without a token, and plans for the selected character,
  seen from where its plan leaves it. A tap keeps planning the obvious
  action, so the common case still costs one tap.
- **It lists every action that fits the hex**, in this order:

  | Entry | Shown for |
  |---|---|
  | Place | A start hex, before the character is placed |
  | Move | A neighbour that isn't a wall or pillar, also when a character or monster stands on it now |
  | Attack | A neighbour that isn't a wall or pillar, also when no monster stands on it now |
  | Heavy strike, Stun | The same hexes as Attack |
  | Charge | A hex 2 hexes or more away, up to the character's longest charge, in a straight line |
  | Cleave | The hex the plan leaves the character on, and every hex next to it |
  | Open door | A closed door next to the character |

  Abilities only show for characters whose rank gives them, but those are
  **always listed** (issue #231): on a hex where an ability doesn't fit, it
  is greyed out with the reason, for example "Charge: not in a straight
  line 2 to 4 hexes away" or "Heavy strike: not next to the character".
  Move, Attack, Place and Open door are left out where they don't fit. Like
  a tap, an entry adds an action, or replaces the last one when the plan is
  full.
- **An entry that fits but can't be planned now is greyed out with the
  reason**, for example "Heavy strike: ready in 2 turns" or "Charge: already
  in the plan", so the player learns why instead of looking for a missing
  entry. The reasons come from the same shared check the server uses.
- **It opens on every hex of the map, also when nothing fits** (issue
  #231). Then its first line, greyed out, says why, for example "Nothing to
  plan here: not next to the character", or "Not on the map yet: choose a
  start hex first" before the character is placed. A menu that stayed
  closed looked broken: from a start hex, a monster is almost never in
  line for a charge, so right-clicking one did nothing at all.
- **Opening the menu plans nothing**: it closes without a change when the
  player taps outside it. It also shows the token on that hex in the details
  card, as the long press used to (see [The details card](#the-details-card)).
- **It opens next to the hex**, kept inside the map area, with entries at
  least 44 pixels high so they are easy to hit on a phone. While it is open,
  the hex is marked, so it's clear which hex the entries are about.
- **The preview tells the player whether a planned action will go
  through**: an attack on a hex where the preview expects no monster, or a
  move onto a hex it expects to stay taken, is marked as cancelled with the
  reason, as with any other plan. That's the feedback a tap gives through
  its highlights.
- **The server doesn't look at where tokens stand when a plan comes in**,
  only when each action is carried out. A move onto a taken hex was always a
  plan it accepted; only the client had no way to make one. Two things do
  change for the server: attacks and the attacking abilities name a hex
  instead of a monster, and a charge no longer needs a free path when it is
  planned (see [Charge](#charge)). The hex in a plan comes from the client,
  so the server treats it like any other input: when the action is carried
  out it checks that the hex is on the map, at the right distance and holds a
  living monster, and cancels the action otherwise.
- **The way to find it**: "How to play" explains it. (The planning text
  under the map used to say it too; that text went with issue #315.)

### Keeping a monster targeted

Comes with issue #72.

- When the **last action a character carried out** on its turn was an
  **attack on a monster that is still alive**, its next plan starts out
  **filled with attacks on that monster**: as many as it takes to kill the
  monster at the character's attack damage, but no more than its actions
  stat. A character with 1 action and the base damage simply attacks again.
  Since attacks target a hex, these are attacks on the hex the monster
  stands on when the turn is over.
- Cancelled actions don't count: a plan of "attack, then move" whose move
  is cancelled still ends with the attack. An attack that was itself
  cancelled doesn't count either.
- The follow-up plan is a **normal plan**: everyone sees it, it shows in the
  preview, and the player can change, undo or clear it before the turn
  fires. If the monster moves away or dies in the meantime, the attacks are
  cancelled like any other attack, unless another monster has stepped onto
  the hex by then.
- A character that died in the turn, or whose last action was a move or a
  placement, gets no follow-up plan: it does nothing next turn unless its
  player plans something.
- Players can **see what the monsters will do** given the current plans.
  Because the game is deterministic, this preview is exact; it shows new
  players what experienced players already know.
- The same preview shows **which planned actions won't go through**, for
  every character: for example because another character will have stepped
  onto the hex first, or a monster will have moved there. The action is
  marked on the map (a dashed arrow or ring with a cross).
- **There is no text under the map about the plans** (issue #315): no
  sentence about what the selected character will do, and no "What will
  happen" list of every monster's turn and every cancelled action. The
  arrows on the map show it all, and the text took up a lot of space.

### The details card

Comes with issue #126.

Every character's and monster's stats can be looked at during a game,
without a separate mode: **the map is for acting, the initiative track is
for looking**. A mode switch ("tap Attack, then tap the monster") was
rejected because it costs a tap for every action.

- A **details card** shows one character or monster at a time:
  - A **character**: its name (with the player's name for other players'
    characters), class, rank and level (which goes up during the game when
    the character gains a level), **HP as current/max**, actions,
    movement and attack damage, and its planned actions against its actions
    stat (`1/2`).
    - **Its abilities**, in one line, only those its rank gives: each ability
      with **✓ when it can be planned**, the **number of its own turns left
      to wait** while it is on cooldown (so **1** means "not on its next
      turn, but on the one after"; issue #364), or **"planned"** when the plan already
      holds it, for example `Abilities: Heavy strike ✓ · Charge 2 · Cleave
      planned`. This is the overview of what the character can do, now that
      the abilities are in the [action menu](#the-action-menu) instead of
      buttons. It works for other players' characters too, so a player can
      see whether a teammate's cleave is ready. A character without
      abilities has no line.
  - A **monster**: its name (with its letter, unless it is a named monster),
    **HP as current/max**, actions, movement, attack damage and range, and
    whether it is awake, asleep or on guard. The full rules of its type stay
    in the monster rules further down.
- **By default it shows the selected character**, so a player's own stats
  are always in view. Selecting an own character, on the track or the map,
  shows it again.
- **Tapping any chip on the initiative track** shows that character or
  monster in the card, and marks it on the map. For the player's own
  characters this also selects them, as before; for monsters and other
  players' characters it does nothing else. Everything on the map is also on
  the track, so this always works, on every device. While the card shows
  anything other than the selected character, a dashed ring marks its token,
  on the map and on the track.
- **On the map, every tap on a token also shows it in the card**, next to
  what the tap already does: a tap that plans an attack shows the target, so
  the player sees its HP; a tap that plans nothing (another player's
  character, a monster out of reach) only shows it, and still shows an
  archer's or guard's range as before.
- **Shortcuts**, never the only way:
  - **With a mouse**, hovering over a token shows it in the card while the
    pointer is over it; the card goes back when the pointer leaves.
  - **On a touch screen**, a **long press** on a token (holding it about half
    a second without moving) shows it in the card **without planning
    anything**, and opens the [action menu](#the-action-menu) for its hex.
    The phone's own long-press behaviour (text selection, a context menu)
    is turned off on the map.
  - **With a mouse**, a right-click opens the action menu as well; the
    browser's own context menu is turned off on the map.
- When the character or monster in the card dies, the card goes back to the
  selected character.
- The card sits **right above the Undo and Clear buttons**: under the map on a
  phone, under the initiative track in the right column on a wide screen.

## Characters

- An account has characters. **Every account starts with three**; more can be
  bought or won (see [Advancement](#advancement)).
- **Choosing characters**: **in the party, and only there** (see
  [Parties and the lobby](#parties-and-the-lobby)), each player chooses
  **1 to 3 characters** to bring into the game, in the party's list of
  places.
  Each chosen character gets its
  own turn on the initiative track, with its own linked monsters. A player
  can change the choice until the game starts. Everyone in the party sees
  every chosen character, by name, with its player's name, in the party's
  list of places.
  The game itself refers to characters, not accounts.
  The characters to choose from are listed in the same order as on the
  character page (see [The character page](#the-character-page)). On
  **creating or joining** a game, **every slot the player has is filled by
  default** (issue #416): first with the characters that aren't resting and
  are **below the max level of their rank**, in that order, because one at
  its max level gains no XP. When there aren't enough of those, characters
  at their max level fill the rest, in the same order. Joining fills only as
  many slots as the game still has room for. A resting character can't be
  chosen (see [Resting](#resting)).
- Every character has a **number within the account**: 1, 2, 3, ...
  **Numbers are never reused**: when characters are used up for a rank-up,
  the others keep their numbers and the new character gets the next one.
- **Every character has a name**, so a player can tell their builds apart
  at a glance. It isn't meant to make players attached to one character.
  - A new character is called **"<class> <number>"**, like "Adventurer 1".
  - The player can **rename** it on the character page, for example to
    "Runner" or "Tank 2". An empty name goes back to the default.
  - **Other players in the game see the name**, next to the player's display
    name: "Runner (Ann)". So names follow the same rules as display names:
    1 to 20 plain letters, digits, spaces, `_` or `-`.
  - Names **don't have to be unique**: telling them apart is up to the
    player.
- **There is no maximum number of characters per account.**
- Every character has a **class**, a **rank** and a **level**, and **stats**
  that can be upgraded (see [Advancement](#advancement)). From rank 2 it
  also has **abilities** (see [Abilities](#abilities)). Skills come later,
  roughly like the stats and skills in the Demo-game project.
- Base stats: every new character has **1 action** per turn, can **move 1
  hex**, **attacks for 1 damage** an adjacent enemy, and has **10 hit
  points**.
- There is **no permanent death**, and **characters can't be deleted**.

### The character page

Reworked in the menu redesign (see [The main menu](#the-main-menu)). It was
one screen with every character's full card, the upgrades and the shop on
it, which was too much at once. Now it is split like the village (issue
#295): a **list**, a **screen per character** and a **screen to get more
characters**, each with its own address so the back button works.

#### The character list

Opened with the **Characters** tab (`#/characters`).

- The characters are sorted by **rank, highest first**, and within a rank by
  **level, highest first**. Characters with the same rank and level keep the
  order in which they were made.
- **One short card per character**: its name, its **class, rank and level**
  ("(max)" at its max level), its **status** when it isn't available
  ("Resting · ready at 21:40", "Woodcutter · done at 21:40", "In a game"),
  and its **unspent upgrade points**, marked so they stand out
  ("4 points to spend"). Nothing else: the details are on the character's
  own screen.
- **Tapping a card opens the character's screen.**
- Above the cards are the [character filters](#character-filters), and a
  **"Get more characters"** button that opens the buying screen.
- The short cards replace the **collapsed cards** of issue #192: every card
  is short now, so the "Collapse", "Expand" and "Collapse all" buttons are
  gone.
- On a phone: one column, one card per character.

#### A character's screen

Opened from the list, or from a character's points to spend in the party (see
[Parties and the lobby](#parties-and-the-lobby)), at `#/characters/<number>`.

- **Everything about one character**: its name (with an edit button),
  class, rank, level, XP (towards the next level), stats with their upgrade
  buttons, and unspent upgrade points.
- A character at its **max level** shows "(max)" next to its level, for
  example "level 10 (max)", and a short hint below it: *"This character
  can't gain more XP. To rank it up, combine it with a rank N−1
  adventurer that is also at max level."* (issue #130; issue #406). It
  names the character that rank needs: "another rank 1 adventurer" for
  rank 1, "a rank 5 adventurer" for a rank 6 advanced class. A rank 5
  adventurer's hint says to combine it with a rank 4 adventurer into an
  [advanced class](#advanced-classes) instead. A rank 10 character (the
  highest rank of an advanced class) can't rank up, so it shows "(max)"
  without the hint.
- From rank 2 it also shows its **abilities** (see [Abilities](#abilities)),
  each with what it does and its stats: for heavy strike its **damage** (with
  the character's upgraded attack damage) and its **cooldown**, for charge
  also its **range**. A stat that can be upgraded has an upgrade button with
  its cost, like the character's stats, for example "−1 (10 points)" next to
  the cooldown; at its limit the button says "Max" (see
  [Ability upgrades](#ability-upgrades)). That a plan holds at most one use
  of each ability isn't shown: it is the same for every ability and can't be
  upgraded. A character without abilities shows no abilities section.
- Actions on the screen: **rename**, **upgrade a stat**, **upgrade an
  ability**, **reset upgrades**, **rank up** and **make an advanced class**
  (see [Advancement](#advancement)).
- **Ranking up** starts on the character that ranks up, the higher rank of
  the two: a **"Rank up"** button, only when another character can rank up
  with it, shows the characters that can (the extra character its rank
  needs, see [Class and rank](#class-and-rank), at max level, not working
  and not in a game). Picking one asks for confirmation, naming both.
- **Making an advanced class** (issue #241) works the same way: "Make
  advanced class" on a rank 5 adventurer at max level shows the rank 4
  adventurers at max level that fit and a dropdown with the class; then it
  asks for confirmation.
- **"Back"** goes to where the screen was opened from: the party, or the
  character list.
- An address with a number the player has no character for (for example
  one used up by a rank-up) shows the list instead. The address only picks
  what is shown: the server checks every action anyway, whatever the
  address says.

#### Getting more characters

Opened with "Get more characters" on the list (`#/characters/buy`).

- **Buying** has one button per rank, 1 to 5, each showing the current
  price of that rank (see [Getting more characters](#getting-more-characters)).
  A rank the player can't afford is greyed out; the server refuses a
  purchase without enough silver with a clear message.
- A short line on the other ways to get characters (winning dungeons, the
  recruiting office), with a link to the game guide.

#### During a game

Issue #153. The Characters tab works during a game too, as every tab does:

- A character **in a running game** (started and not ended, also one the
  player has left, and also a dead one) can only get **stat and ability
  upgrades**; see [Upgrades during a game](#upgrades-during-a-game). It
  can't be renamed, reset or ranked up until the game ends, and its screen
  says so.
- **Every other character** can be changed as usual, and the player can
  **buy** adventurers.
- In an **open party** (before the game starts) every action is possible,
  also on the chosen characters: the game reads them when it starts. The
  party shows a new name at once. A chosen character that a rank-up uses
  up **leaves its place in the party empty**; a player left with no
  characters must add one again before the game can start.

### Character filters

Built with issues #191, #214 and #222. With many characters, the player only sees
the ones that matter right now.

- The character list and the character picker in the party (see
  [Parties and the lobby](#parties-and-the-lobby)) have **two filter
  dropdowns** above the list, after "Show:". In each, the player selects
  one or more options with checkboxes:
  - **Level**: **Max level** and **Below max level**.
  - **Status**: **Available** (ready to go into a dungeon), **Working** (in
    the village, see [The village](#the-village); issue #295), **Resting or
    healing** (see [Resting](#resting)) and **In a game** (chosen in the
    player's open party, or in a game that hasn't ended yet). "In a game"
    includes a game the player has left: the game goes on with the
    character until it ends.
- A character is shown when **a selected option in each dropdown** fits it.
  A character in a game counts only as "in a game", also while it is ready.
- A closed dropdown **says what it has selected**, like "Level: Below max
  level" and "Status: Available, In a game", or "Status: none" when nothing
  is selected.
- Each option shows **how many characters it would show**, given what the
  other dropdown has selected, like "Available (3)". The counts follow the
  list as it changes, such as when a character finishes resting.
- An open dropdown closes on **Escape** and on a **click or tap outside
  it**. It works with the keyboard (Tab, Enter or Space, Escape) and on a
  phone.
- **By default** "Below max level" and "Available" are selected, and "Max
  level", "Working" and "Resting or healing" aren't. A setting remembered
  from before "Working" existed gets it unselected.
- **Each screen has its own setting**: selecting an option on one screen
  doesn't change the other. The two are used for different things, like
  seeing who is resting on the character list and picking available
  characters for a game.
- All options but "In a game" are **remembered per device** (in the
  browser), for each screen separately.
- **"In a game" isn't remembered.** Each time one of the screens opens, it
  is selected when one of the player's characters is in a game, and not
  selected otherwise. That includes a character in a game the player has
  left.
- The picker leaves out the characters the player **already brings**:
  taking one out is done from its own row in the party.
- When the filters hide characters, a line says so: "Showing 2 of 5
  characters.", or that none fit.

## Monsters

Monsters follow fixed rules, like the monsters in many board games, so
players can predict them.

- For each of its actions (its actions stat), a monster **attacks its target if
  it can, and otherwise moves 1 hex towards it**. It can attack a target
  within its **range**: next to it for most monsters (range 1), or further
  away and in line of sight for monsters with a ranged attack (see
  [Ranged attacks](#ranged-attacks)). It **chooses its target again for every
  action**, so with 2 actions it can step next to a player and then attack.
- Monsters only consider players whose character **is on the map**. While no
  character has been placed, monsters don't move.
- **Choosing a target** works through a list of rules, in order, until only one
  player is left:
  1. The closest player: the one the monster can reach in the **fewest turns**.
     Once maps have walls or blocked hexes (rocks and so on), this can mean a longer
     path around them. It stays the same for monsters with ranged attacks:
     they too count the turns to get next to a player. Ranged monsters first
     use their own targeting rules, though (see [Ranged attacks](#ranged-attacks)).
  2. The player with the fewest hit points.
  3. The first player after the monster on the initiative track.
- **Other characters and monsters block the way** just like walls: a monster
  can't walk through them, so a path counts as blocked when they stand in it.
- **Choosing a route**: when several moves get the monster equally close to its
  target, it checks the directions **clockwise, starting at straight up**, and
  takes the first of those moves it finds. Monsters move 1 hex per action
  and choose again every action, so only this first step matters.
- **When a monster can't reach any player** (every path is blocked), it picks
  the closest player **ignoring obstacles**, counted in hexes in a straight
  line, with the same tie-break rules. It then moves 1 hex closer to that
  player, choosing between equally good moves the same way as above. If no
  free hex brings it closer, it **doesn't move**.
- **Different monsters can have different rules** for targeting and movement.
  The rules are defined as data per monster type, and the game **shows the
  player each monster's rules**.
- **Every monster type has a short label**, like **R** for the rat, shown in
  the guide's monster rules. It tells apart types with the same name, like
  Tessa's and Lotte's Barbara. Every type has a different label: one letter
  where it can, two where the letter is already taken (see
  [Monster types](#monster-types)). The details card used to show the label
  in front of the monster's number ("Rat 3 (R3)"); since issue #374 it shows
  just the name ("Rat D"), as the type is already in it.
- **Telling tokens apart: letters**
  (issue #374). In a game, every character and monster has a letter, from
  one sequence for the whole game:
  - The **characters come first**, starting at **A**, in their order in the
    game.
  - The **first monster gets the letter after the last character**, in the
    order of the dungeon's monster list: with 3 characters, the monsters
    start at **D**.
  - After **Z** the sequence goes on with **a–z**, and after **z** with
    numbers from **1**.
  - The letter is in the token's badge, on the map and the initiative
    track, and in the names in the log, the preview and the details card:
    "A Runner (Ann)" for a character, "Rat D" for a monster. A named monster
    is called by its name alone ("Tessa"), but its token still has its
    letter.
  - Before issue #374, characters and monsters had separate numbers (1, 2,
    ... each), so "2" could be a character and a monster at the same time.
    One sequence makes every letter unique in a game. The letters are only
    for showing: the rules and the server still use numbers.
- **On the map, every token shows a picture** instead of a label (issues
  #344, #346 and #348, from #234): a white silhouette on the token's
  coloured disc, with its letter in a small badge at the top right.
  - **Monsters**, one picture per type: Monster a horned blob, Rat a rat,
    Guard a helmet, Archer an arrow, Brute a spiked club, Wolf a wolf's
    head, Sentry a spear, Crossbowman a crossbow, Ogre a tusked face,
    Barbara an axe, Mark a slingshot (Lotte's Barbara and Mark look the
    same as Tessa's), Tessa a crown, Lotte a bigger crown with gems.
  - **Characters**, one symbol per class: Adventurer a sword, Tank a
    shield, Healer a cross, Ranger a bow with an arrow, Caster a staff with
    an orb. The symbol gets a bit grander with each rank, the same way for
    every class, so a higher rank stands out at a glance: rank 1 the plain
    symbol, rank 2 a bigger, more detailed one, rank 3 adds a gem, rank 4
    puts it in a ring, rank 5 adds a star. The adventurer, the first one
    drawn, has its own steps: rank 1 a short plain sword, rank 2 a longer
    sword with a crossguard, rank 3 a gem on the pommel, rank 4 two crossed
    swords, rank 5 a star above them. The advanced classes go through the
    same five steps over their ranks 6 to 10: a rank 6 tank shows the plain
    shield.

### Monster types

All data, so a new type mostly means adding an entry.

| Type | Label | Hit points | Attack damage | Actions | Range | XP | Alert range | Targeting |
|---|---|---|---|---|---|---|---|---|
| Monster (the first type) | M | 3 | 1 | 1 | 1 | 10 | none | the rules above |
| **Rat** (issue #83) | R | 3 | 1 | **2** | 1 | 8 | none | the rules above |
| **Guard** (issue #84) | G | **15** | **2** | 1 | 1 | 16 | **3** | the rules above |
| **Archer** (issue #85) | A | **5** | 1 | 1 | **3** | 12 | none | **ranged** |
| **Brute** (issue #85) | B | **20** | **3** | 1 | 1 | 20 | none | the rules above |
| **Tessa** (the boss, issue #116) | T | **40** | **3** | **2** | 1 | **100** | none | the rules above |
| **Barbara** (minion, issue #116) | Ba | **20** | **2** | 1 | 1 | **48** | none | the rules above |
| **Mark** (minion, issue #116) | Ma | **8** | **2** | 1 | **3** | **48** | none | **ranged** |
| **Wolf** (built with issue #180) | W | **6** | **2** | **2** | 1 | 15 | none | the rules above |
| **Sentry** (built with issue #181) | S | **25** | **3** | 1 | 1 | 26 | **3** | the rules above |
| **Crossbowman** (built with issue #181) | C | **8** | **2** | 1 | **4** | 16 | none | **ranged** |
| **Ogre** (built with issue #181) | O | **30** | **4** | 1 | 1 | 30 | none | the rules above |
| **Lotte** (the second boss, built with issue #184) | L | **80** | **4** | **2** | 1 | **100** | none | the rules above |
| **Barbara** (Lotte's guard, built with issue #184) | Bb | **25** | **3** | 1 | 1 | **30** | none | the rules above |
| **Mark** (Lotte's guard, built with issue #184) | Mk | **10** | **3** | 1 | **3** | **30** | none | **ranged** |

- The **rat** is fast and weak: the first monster type with 2 actions, so it
  can step next to a character and attack it in the same turn.
- The **guard** is strong but patient: it waits at its post until a character
  comes close (see [Guards and alert range](#guards-and-alert-range)), so
  players can take guards on one at a time.
- The **archer** is weak, but shoots from up to 3 hexes away at whoever it
  can see (see [Ranged attacks](#ranged-attacks)).
- The **brute** is slow to kill and hits hard: it keeps the players away from
  the archers behind it.
- **Tessa** is the boss of [Tessa's Lair](#the-dungeons). Like a rat she can
  step next to a character and hit it in the same turn, but she hits as hard
  as a brute and has twice its hit points.
- **Barbara**, one of Tessa's minions, is a tough fighter who gets in the
  players' way. **Mark**, the other one, stays back and shoots, like a
  stronger archer.
- **The harder types** (issue #158) are stronger versions of the first ones,
  for the dungeons after Tessa's Lair. They use only rules that already
  exist, so each is just a new entry:
  - The **wolf** is a stronger rat: still 2 actions, but it hits for 2 and
    takes twice as long to kill.
  - The **sentry** is a stronger guard: it waits at its post in the same way,
    but hits harder and lasts longer.
  - The **crossbowman** is a stronger archer: it shoots from 4 hexes away
    instead of 3, so players need more care to stay out of its range.
  - The **ogre** is a stronger brute: the hardest-hitting regular monster.
- **Lotte** is the boss of [Lotte's Hall](#the-dungeons), the last dungeon.
  She plays like Tessa (2 actions, so she steps and hits in one turn), but
  hits harder and has twice Tessa's hit points, since up to 6 characters
  fight her.
- **Barbara and Mark guard Lotte too**, a little stronger than in Tessa's
  Lair. They are the same characters, so they keep their names, but they
  have different stats, so they are **separate monster types**: "Barbara"
  of Tessa's Lair and "Barbara" of Lotte's Hall. The two versions never
  appear in the same dungeon.
- Every monster takes up one hex, Tessa included.
- **Labels**: B and M were already taken by the brute and the first monster
  type, so Barbara and Mark have two-letter labels. The rule is "a short
  label, different for every type". Lotte's versions of Barbara and Mark
  are different types, so they get their own labels: **Bb** and **Mk**.
- **Named monsters**: Tessa, Lotte, Barbara and Mark are characters, not kinds of
  monster. The log, the preview and the monster info call them by their name
  alone ("Tessa"), without a letter. The map and the initiative track still
  show its letter in the token's badge, like any other monster, so they stay
  unique and short. Being named is a flag on
  the monster type.

### Ranged attacks

Built with issue #85.

- **Range** is a monster stat: how far away, in hexes in a straight line, the
  monster can attack. **Range 1 is next to it**, as for every monster before
  the archer. Beyond range 1 the target must also be in **line of sight**
  (see below). Characters have a range stat too: 1 for every class except
  the [ranger](#the-ranger), which only shoots (see
  [Ranged attacks for characters](#ranged-attacks-for-characters)).
- **Targeting rules are data per monster type.** Most monsters use the rules
  above. A monster with **ranged targeting** does this for each action:
  1. If one or more players are **within its range and in line of sight**, it
     **shoots** one of them, without moving. Of those players it chooses the
     one with the **fewest hit points**, then the **first after the monster on
     the initiative track**.
  2. Otherwise, it **moves 1 hex** as the normal rules say: towards the target
     the normal rules choose, even if that player is out of its sight.
- So an archer that can see anyone shoots, even a player right next to it,
  and it shoots the weakest player it can see rather than the closest.
- **The preview shows ranged attacks** like other attacks, with a dashed
  line across the hexes in between, and says the monster "shoots".
- **Tapping a monster with a ranged attack highlights the hexes it can hit
  right now**: within its range and in line of sight from where it stands.
  Tapping it again, or anywhere that doesn't plan anything, hides them.

#### Line of sight

- A target is **in line of sight** when the straight line from the centre of
  the monster's hex to the centre of the target's hex passes **no wall, no
  pillar, no closed door and no character** (a living one). **Monsters don't
  block it**, so archers can shoot past the brutes that protect them. The
  hexes at both ends don't count: the shooter and the target stand there.
  Neighbours always see each other.
- **Pillars and other characters give cover**: stand behind one, seen from
  the archer, and it can't shoot you.
- **The edge case**: sometimes the line runs **exactly along the border
  between two hexes**. It is then **blocked only if both of those hexes
  block it**. A line that just grazes a pillar or the wall at the edge of a
  room still gets through. The rule is fixed, so the result is always the
  same, and it works both ways: if a monster can see a character, the
  character's hex can see the monster's too.
- How it is worked out: the line is walked in as many equal steps as the two
  hexes are apart, and each point is rounded to the hex it lies in. A point
  exactly on a border is rounded both ways, which gives the two hexes of the
  edge case.

### Guards and alert range

Built with issue #84. How a monster wakes up is a rule per monster type, next
to the door rule of [Doors and sleeping rooms](#doors-and-sleeping-rooms).

- A monster type can have an **alert range** of *N* hexes. A monster of such
  a type starts **on guard**: it is on the initiative track, but skips its
  turns until it is alerted.
- It is alerted when **a character is within *N* hexes** in a straight line
  (walls, pillars and closed doors don't matter), checked **at the start of
  the monster's turn**, or **when it is attacked**, right after the attack.
  An alerted monster that follows the character whose turn it is acts in that
  same turn.
- Once alerted, it **stays awake for the rest of the game**, even if every
  character walks away.
- **Doors don't wake a monster on guard**: in a room behind a door that is
  opened, it keeps waiting for a character to come close.
- Monsters without an alert range are awake from the start, unless they are
  in a room behind a closed door.
- A monster on guard is **greyed out**, like a sleeping monster, on the map
  and on the initiative track; the details card says "On guard". **Tapping it shows its alert
  range**: the hexes within range are highlighted; tapping it again, or
  anywhere that doesn't plan anything, hides them.

## Dungeons

- The map is a grid of **hexagons** with a flat side at the top. (The
  monster rules work with either orientation.)
- **The map looks like a dungeon** (issue #355): a floor of stone tiles,
  each a slightly different shade, some with a crack, surrounded by dark
  stone walls. Every hex next to the map that isn't part of it is drawn
  as a wall, so the shape of the rooms (and pillars inside them) shows at
  a glance. A closed door is a wooden door of planks with iron bands; an
  open door leaves only its wooden frame. The shades and cracks follow
  from each hex's position, so a dungeon always looks the same.
  - **The map is always dark**, also when the rest of the page is light:
    one look is easier to get right than two. The lobby's previews and the
    samples in "How to play" use the same dark look.
  - Start hexes are tinted blue. The highlights (hexes to tap, attack
    targets, alert and hit range) and the plans lie on top of the floor.
- **Only one character can stand on a hex.**
- **A dungeon is one connected map** of any shape: walls are simply hexes that
  aren't part of the map. **Rooms are named areas** of that map, joined by
  open passages or by doors. **The first version has a single room.**
- Each dungeon is defined as data, with these **dungeon stats**:
  - its name and its map;
  - its **start hexes**, where players may place their characters;
  - its **monsters with their positions**: the same dungeon always starts with
    the same monsters in the same places;
  - its **max characters**;
  - its **win rewards** (silver, wood and stone) per difficulty and its
    **one-time rewards** (see [Rewards](#rewards)).
- **Winning:** all monsters in the dungeon are dead, including monsters that
  never woke up. **Losing:** all players are dead. Losing means no silver, wood
  or stone; the XP from kills is kept.
- **Between dungeons** nothing carries over: every dungeon starts with all
  characters at full HP. But a character first has to rest (see
  [Resting](#resting)).

### The end of a game

- **The game ends the moment it is won or lost**: nobody acts any more, and
  plans can no longer be set.
- **Every player sees a win or loss screen** once the playback reaches the
  end, with a button **back to "Find a game"**. A player who was offline when it
  ended sees the result when they come back.
- **Going back to "Find a game" frees the account** at once, to create or join a
  new game, even while others are still looking at the result. **The game is
  removed** when the last player has gone back.
- **The result screen shows the rewards**: the XP each character gained,
  with the levels it gained if any (for example "+12 XP, +1 level"; issue
  #154), and the silver, wood and stone every player earned (see
  [Rewards](#rewards)).

### Leaving a running game

Issue #286.

- **"Leave the game" first shows a leave screen**, like the result screen:
  the XP each character has gained so far, with the levels it gained if
  any. It follows the game while it is open, since the game goes on.
- It says that **the characters stay in the game until it ends** and can
  still gain XP or die (see [Parties and the lobby](#parties-and-the-lobby)).
  This also holds for the last player to leave, in a solo game too: the game
  goes on until the monsters kill the remaining characters, or until it ends
  as an [empty game](#empty-games) after 30 minutes, whichever comes first.
  The XP gained is kept either way (issue #424). The one exception is a
  first game that is still waiting for Start: nothing has happened in it,
  so it simply ends.
  Silver and one-time rewards only come at the end, so they aren't shown.
- **"Back to Find a game"** leaves the game; **"Stay"** closes the screen
  and the player plays on. When the game ends while it is open, the result
  screen takes its place.

### The first game

Comes with issue #190. A new player shouldn't have to find their way
through the lobby before they have seen what the game is.

- **The first screen a new account sees is the map of the first dungeon.**
  Right after signing up, the game starts by itself: solo, the first
  dungeon on Normal, with the player's first character and the Normal turn
  duration. It happens **once per account**: a player who leaves it, wins
  or loses goes on to "Find a game" as usual, and accounts from before this
  rule never get it.
- **It waits for the player.** Until they press **Start**, under the map,
  the clock stands still: the countdown shows a full cycle and nobody acts.
  The player can look around, tap the monsters and plan their first move
  meanwhile. After Start, the first turn comes one full cycle later, as in
  every game. Other games start at once, as before.
- **"How to play"** opens by itself the first time a player sees a game
  (the first game, or for older accounts their next one), as a one-time
  hint (see [Rewards](#rewards)): the goal, how turns and planning work, and
  what each colour on the map means, with a sample of each. A **"How to
  play"** button next to "Fit" above the map opens it again at any time.
  It has **two pages**, so it isn't one long scroll on a phone: the first
  with the goal, turns, planning and the colours on the map, the second
  from "Your plans on the map" on. Under the page are a "←" and a "→" arrow
  with the page number between them ("1 / 2") and OK, always in view: only
  the page scrolls when it doesn't fit the screen. It opens on the first
  page, and OK closes it from either page.
  The second page has (issue #211):
  - **"Your plans on the map"**: the numbered arrows for a move, an attack, a
    heavy strike, a charge, a cleave, a stun and opening a door, the dashed
    ring where a character enters, and a dashed arrow or ring with a cross
    for an action that won't go through. Each has a sample, drawn by the
    same code as the map, so it always looks like the real thing.
  - With more than one character: tap one on the map or on the track to
    plan for it; the blue halo marks it (with a sample).
  - How to see a character's or monster's stats in the details card: tap,
    hover over or hold it (see [The details card](#the-details-card)).
- **There is no help text under the map.** It repeated most of "How to
  play" and took up a lot of space, so it went with issue #211; what only it
  said is in "How to play" now.

### Empty games

Comes with issue #193.

- **A game that has none of its players connected for 30 minutes ends as
  lost.** Otherwise the monsters would go on killing characters that nobody
  plays, and those characters would stay "in a game" for as long as that
  takes.
- **Connected means a player with the game open**: on any screen of the
  game, also in a background tab. A player who went back to "Find a game"
  isn't connected to it any more, even while online.
- **The 30 minutes start again** whenever a player connects, also for a
  moment. Time while the server is down doesn't count, and after a restart
  every game gets the full 30 minutes again, so the players have time to
  reconnect.
- **It is a normal loss**: the XP from kills is kept, the kills count, there
  is no silver, and the characters rest (see [Resting](#resting)). A player
  who comes back sees the loss screen, which says that the dungeon ended
  because nobody was connected.

### Resting

Comes with issue #161. Players get more out of having several characters,
and a strong character can't be played over and over without a break.

- **After a dungeon, every character that was in it rests** before it can
  go into another one, won or lost. It can't be chosen in the lobby until
  then.
- How long depends on its **rank**:

  | Rank | 1 | 2 | 3 | 4 | 5 |
  |---|---|---|---|---|---|
  | Rest | 10 minutes | 1 hour | 2 hours | 3 hours | 4 hours |

  The advanced classes' ranks 6 to 10 rest an hour longer for every rank
  above 5 (issue #414):

  | Rank | 6 | 7 | 8 | 9 | 10 |
  |---|---|---|---|---|---|
  | Rest | 5 hours | 6 hours | 7 hours | 8 hours | 9 hours |

  These are balance numbers, kept in `shared/rules/rest.ts`.
- **A character that was dead when the game ended rests twice as long.** The
  first half it is **healing**, the second half **resting**.
- The village's **medical bay** speeds up healing and its **tavern**
  resting, while a character is slotted there (see
  [The medical bay and the tavern](#the-medical-bay-and-the-tavern)).
- The rest starts **when the game ends**, not when the player goes back to
  the lobby. Leaving a game before it ends doesn't make a character rest:
  the game goes on with it, and it rests when the game ends.
- The time goes on while the player is offline and while the server is down:
  it is real time.
- **Where it shows**: in the character picker and on the character list
  and screen, a resting character shows **"Healing"** or **"Resting"** and **when
  it is ready again**, in the player's own time and time format, for example
  "Resting · ready at 21:40". In the picker it is greyed
  out. Both screens update by themselves when a rest ends.
- **A healing character also shows when its healing ends**, before the
  ready time: "Healing until 15:40 · ready at 21:40". With only the ready
  time, "Healing · ready at 21:40" reads as if the healing ends then, while
  the resting still comes after it. Once the healing is done it shows
  "Resting · ready at 21:40" as before. Like the ready time, the end of the
  healing takes the medical bay's speed-up into account and shows the day
  when it isn't today.
- When all of a player's characters are resting, the lobby says so, and
  creating or joining a game waits until one is ready.
- Resting doesn't stop anything else: a resting character can be renamed,
  upgraded, reset and ranked up. A character made by a rank-up starts
  without a rest.

### Doors and sleeping rooms

Built with issue #30.

- A **closed door** is a hex that blocks movement, for characters and
  monsters alike. An **open door** is a normal hex. A door never closes again.
- **Opening a door is an action** of a character next to it: **tapping a
  closed door** next to the character plans it. Monsters never open doors.
  Opening a door that is already open (for example by another character
  earlier in the cycle) is cancelled, like any action that can't be carried
  out.
- **Wide doors** (issue #368): door hexes that are next to each other form
  **one door**. Opening any hex of it opens **all of its hexes** at once, and
  wakes the rooms behind all of them. This follows from where the doors are,
  so a map needs no extra data for it.
- A **room** is everything that can be reached without passing a closed door.
  Monsters in a room behind a closed door (not in the room of the start
  hexes) are **asleep**: they are on the initiative track from the start, but
  skip their turns until a door into their room is opened. Then they **all
  wake up at once**; a woken monster that follows the character who opened
  the door acts in that same turn.
- Sleeping monsters are **visible**, and **greyed out** on the map and on the
  initiative track, so it's clear they won't act yet.
- **Winning needs all monsters dead**, including ones that never woke.

### The dungeons

All hex sizes are width by height. With flat-topped hexes, a rectangle has
straight left and right edges; every other column is shifted half a hex down,
so the top and bottom zigzag a little.

- **The first dungeon** (first version): one room of **6 by 4**.
  - The **start hexes** are the 4 hexes of the left column.
  - **2 monsters** stand in the right column, on its two middle hexes.
  - At most 4 characters; 10 silver.
- **The second dungeon**: one room of **6 by 8**.
  - The **start hexes** are the middle 4 hexes of the left column.
  - **4 monsters** are spread over the right column: on its top and bottom
    hexes, and two hexes in from each end.
  - At most 4 characters; 20 silver.
- **The hallway** (issues #29 and #30): a hallway of **2 by 3** below the
  middle of a room of **4 by 6**, opening onto it without a door, so its 2
  monsters are visible and act from the first turn. They stand on the two
  middle hexes of the room's top row. Only the **2 far (bottom) hexes of the
  hallway** are start hexes. A door in the middle of the room's far (top) wall
  leads to a second **4 by 6** room with 2 more monsters on the two middle
  hexes of its top row, asleep until the door opens (issue #30). With an even
  number of columns there is no single middle hex: the door sits in the
  second column, which is shifted half a hex down, so it touches 3 hexes of
  the first room and 1 of the second. At most 4 characters; 30 silver.
- **The Rat Warren** (issue #83): three rooms of **4 by 4** in a row, joined
  by open passages **one hex wide** (no doors), so every rat is awake from
  the start. Each passage touches the middle two hexes of the rooms' sides.
  - The **start hexes** are **3 hexes in the top left corner** of the first
    room. The corner hex itself only touches the other two start hexes, so a
    character there can't be attacked, but can't attack anyone either.
  - **8 rats**: 2 in the far corner of the first room and 3 in each of the
    other rooms.
  - At most 4 characters; 25 silver.
- **The Triple Doors** (issue #368): like the Gauntlet, **four rooms of 6 by
  6** in a row, but each joined to the next by a **wide door of 3 hexes** in
  the middle of the shared wall: opening any of its hexes opens all three
  (see [Doors and sleeping rooms](#doors-and-sleeping-rooms)). 4 rooms.
  - The **start hexes** are the middle 4 hexes of the first room's left
    column.
  - **Room 1**, awake: **1 rat** and **1 monster**, near the far wall.
  - **Room 2** and **room 3**, asleep: **2 rats** and **2 monsters** each.
  - **Room 4**, asleep: **1 rat**, **1 monster**, **1 brute** in front and
    **1 archer** at the back.
  - A door 3 hexes wide lets the woken monsters through more at a time
    than a door of one hex, so the party can't hold them off one by one.
  - At most 4 characters; 30 silver.
- **The Guard Post** (issue #84): one room of **10 by 6** with **pillars**:
  4 hexes inside the room that aren't part of the map, so they block the way
  like any wall. Monsters walk around them along the shortest way.
  - The **start hexes** are the middle 4 hexes of the left edge.
  - **3 guards** spread over the room, each with **1 or 2 rats** next to it:
    a guard with 1 rat near the start hexes at the top, a guard with 2 rats at
    the bottom in the middle, and a guard with 2 rats at the far end at the
    top. The rats are awake from the start.
  - Every guard is at least 4 hexes from every start hex, so entering the
    room doesn't alert one, and at least 5 hexes from the other guards, so a
    character next to one guard is out of the others' alert range.
  - At most 4 characters; 35 silver.
- **The Archers' Gallery** (issue #85): a **hallway of 2 by 3** leading up
  into the middle of a wide room of **10 by 6**, with a door to a small side
  room of **3 by 3** on the right.
  - The **start hexes** are the bottom 4 hexes of the hallway.
  - **4 archers** stand along the back (top) wall, and **2 brutes** in front
    of them, in the middle. Every start hex is out of the archers' range, so
    entering is safe; after that they come closer to shoot.
  - **4 pillars**, two pairs a little in front of the archers, left and right
    of the way up from the hallway, give cover.
  - The **door** is in the room's right wall, a little above the middle.
    Behind it, **3 rats** sleep in the side room until the door opens.
  - At most 4 characters; 50 silver.
- **Tessa's Lair** (issue #116), the first boss dungeon and the last of the
  4-character dungeons: a **hallway of 2 by 3** leading
  up into the middle of a room of **8 by 8**.
  - The **start hexes** are the bottom 4 hexes of the hallway.
  - **Tessa** stands in the middle of the room's far (top) wall, **Barbara**
    in front of her on the left, and **Mark** on the right, behind a
    **pillar** that hides him from the way up, so he has to come out of cover
    to shoot. Every start hex is out of Mark's range.
  - No doors and no guards: everything is awake from the start.
  - At most 4 characters; 75 silver.
  - The name, the map and all numbers of Tessa's Lair and its monsters are
    a first version, to balance by playtesting.

#### The 6-character dungeons

Designed in issue #158; each one is built with its own issue. They come
after Tessa's Lair in the list, so a player only reaches them after beating
Tessa on that difficulty. Compared with the dungeons before them:

- **Up to 6 characters**, and **6 start hexes** each, so every character
  can enter in the first turn.
- **Harder monsters**: the wolf, sentry, crossbowman and ogre (see
  [Monster types](#monster-types)), with more of them per dungeon.
- **More rooms**, mostly behind doors, so the party can choose when to
  wake the next group. This counts the places the players have to fight
  through; a hallway that opens onto a room without a door counts as part
  of it.
- Each one **brings in one new idea**, so a player can learn it before the
  next dungeon mixes it with the rest.
- Where the text says a start hex is out of range or out of alert range,
  that is a requirement for its build issue: the exact hexes are chosen
  then, and a test checks it.
- The names, maps and numbers are a first version, to balance by
  playtesting.

- **The Kennels** (built with issue #180): the wolves. A **hallway of 2 by
  3** leading up into the middle of a room of **8 by 6**, with a door in
  each side wall to a **4 by 4** kennel. 3 rooms.
  - The **start hexes** are all 6 hexes of the hallway. Monsters never step
    on start hexes, so they can only reach the top 2: like the corner of
    the Rat Warren, a character further back can't be attacked, but can't
    attack anyone either.
  - **4 wolves** stand along the far (top) wall of the big room, awake
    from the start: with 2 actions each, they are on the party within a
    turn or two.
  - **3 wolves** sleep in each kennel until its door opens. Opening one
    door at a time keeps the fights small.
  - At most 6 characters; 90 silver.
- **The Barracks** (built with issue #181): sentries with crossbowmen. One
  long hall of **12 by 6** with **6 pillars**, and a door in its top wall to
  an **armoury of 4 by 4** and one in its bottom wall to a **dormitory of
  6 by 4**. 3 rooms.
  - The **start hexes** are all 6 hexes of the hall's left column.
  - **3 sentries** spread over the hall, like the guards of the Guard Post,
    each with **1 crossbowman** behind it. The crossbowmen are awake, so
    players have to use the pillars as cover while they take the sentries
    on one at a time. Every start hex is out of every crossbowman's range
    and every sentry's alert range. The sentries are far enough apart that
    a character next to one is out of the others' alert range.
  - The **armoury**: **1 ogre** and **2 crossbowmen**, asleep. This is where
    the ogre first appears; the Crypt is the dungeon built around it.
  - The **dormitory**: **4 wolves**, asleep.
  - At most 6 characters; 105 silver.
- **The Crypt** (built with issue #182): the ogres. A small **entrance of
  3 by 3**, a door to a **crypt of 8 by 6**, and from the crypt a door in
  each side wall to a **tomb of 4 by 6**. 4 rooms.
  - The **start hexes** are the 6 hexes of the entrance away from the door.
    The entrance has no monsters, so the party enters in peace and decides
    when to open the door.
  - The **crypt**: **2 ogres** in front, **3 crossbowmen** behind them, and
    **4 pillars** (the tombs). Everything wakes at once when the door opens,
    so the party opens it when it is ready, everyone placed and lined up
    behind the door.
  - Each **tomb**: **1 sentry** and **2 wolves**, asleep. The sentry stays on
    guard even when the door opens (see
    [Guards and alert range](#guards-and-alert-range)).
  - At most 6 characters; 120 silver.
- **The Gauntlet** (built with issue #183): everything mixed, room after
  room. **Four rooms of 6 by 6** in a row, each joined to the next by a
  door in the middle of the shared wall. 4 rooms.
  - The **start hexes** are the 6 hexes of the first room's left column.
  - **Room 1**, awake: **3 wolves** and **2 crossbowmen**. Every start hex
    is out of the crossbowmen's range.
  - **Room 2**, asleep: **2 ogres** and **2 crossbowmen**.
  - **Room 3**, asleep: **2 sentries** and **4 wolves**.
  - **Room 4**, asleep: **2 ogres**, **1 sentry** and **2 crossbowmen**,
    with **2 pillars**.
  - Nothing new wakes until the party opens the next door, so it can take
    a breath between rooms, but there is no healing yet: the hit points lost
    in room 1 still count in room 4.
  - At most 6 characters; 140 silver.
- **Lotte's Hall** (built with issue #184): the second boss dungeon, and
  the last in the list, so the last to clear on every difficulty. A
  **hallway of 2 by 3** leading up into an **antechamber of 8 by 6**, with
  a door in each side wall to a **side room of 4 by 4**, and a door in the
  middle of the far (top) wall to a **gate room of 6 by 4**. A door in the
  gate room's far wall leads to the **throne room of 10 by 8**. 5 rooms.
  - The **start hexes** are all 6 hexes of the hallway.
  - The **antechamber**, awake: **2 ogres**, **2 crossbowmen** and
    **2 wolves**. Every start hex is out of the crossbowmen's range.
  - Each **side room**: **1 sentry** and **2 crossbowmen**, asleep. The
    party can clear them first or leave them for last: winning needs every
    monster dead either way.
  - The **gate room**: **2 sentries**, on guard on either side of the
    throne room door, so the party has to fight them before it can open it.
  - The **throne room**: **Lotte** in the middle of the far wall,
    **Barbara** in front of her on the left, and **Mark** on the right
    behind a **pillar**, like in Tessa's Lair, with **2 more pillars** in
    the room as cover. They are asleep until the door opens; then Lotte
    needs a few turns to reach it, so the party has a moment to get ready.
  - At most 6 characters; 175 silver.

### Difficulties

Built with issue #96.

Every dungeon can be played on several **difficulties**. A harder difficulty
uses the same map, start hexes and monsters, but makes the monsters stronger
and worth more XP. Difficulties are data: a name and multipliers each.

| Difficulty | Monster actions | Monster attack damage | Monster hit points | Monster XP |
|---|---|---|---|---|
| Normal | × 1 | × 1 | × 1 | × 1 |
| Hard | × 2 | × 2 | × 3 | × 3 |
| Heroic | × 3 | × 3 | × 5 | × 5 |

- Everything else stays the same on every difficulty: range, alert range,
  targeting rules and max characters. The win rewards (silver, wood and
  stone) are set per difficulty (see [Rewards](#rewards)).
- The names and numbers are a first version, to balance by playtesting.

### Unlocking dungeons

Built with issue #96.

The dungeons are cleared **one by one, in a fixed order**, the same for every
player: the order of the list in [The dungeons](#the-dungeons). Progress is
**per player** (on the account), not per character.

- A dungeon is **cleared** on a difficulty when the player has won it on
  that difficulty.
- **On a difficulty, a player can play** every dungeon they have cleared on
  it, plus **the first dungeon in the list they haven't cleared** on it yet.
  Replaying cleared dungeons is allowed; it just gives less XP (see
  [Diminishing returns](#diminishing-returns)).
- **A difficulty is unlocked** when the player has cleared **every dungeon**
  on the difficulty before it, **or has already cleared any dungeon on it**.
  Normal is always unlocked.
- Nothing about unlocks is stored apart from the wins: the game works it out
  from which dungeons the player has won on which difficulty. So **a new
  dungeon added to the end of the list** simply becomes the next one to clear
  on every difficulty, and the second rule keeps a difficulty that was
  already reached from locking again. **A dungeon inserted in the middle
  of the list** (like the Triple Doors, issue #368) works the same way: it
  becomes the next one to clear for every player who hasn't won it yet, so
  the uncleared dungeons after it wait until it is cleared, while cleared
  ones can still be replayed.
- Wins from before difficulties existed count as **cleared on Normal**.
- **In a party, everyone must be able to play the dungeon** (issue #156):
  the host can only choose a dungeon and difficulty that every player in
  the party can play, and a player can only join a game whose dungeon and
  difficulty they can play themselves (see
  [Parties and the lobby](#parties-and-the-lobby)).

## Rewards

Built with issue #27. What XP and silver are used for is
described in [Advancement](#advancement).

- **XP for kills**: each monster type has an XP value, multiplied by the
  difficulty's XP multiplier (see [Difficulties](#difficulties)). When a
  monster dies, **every character in the game** gains that XP: alive or
  dead, placed or not. Killing the same monster again gives less (see
  [Diminishing returns](#diminishing-returns)).
- **A character at its max level gains no more XP** (see
  [Levels](#levels)): XP beyond what the max level needs is lost.
- **XP is kept whether the dungeon is won or lost.**
- **Win rewards** (issue #323): each dungeon gives **every player** silver,
  wood and stone on **every win**, once per player, on their account (not
  per character). The amounts are set **per difficulty**, one block of
  silver, wood and stone per difficulty, as data, so each value can be
  changed on its own. Players get wood and stone also before they have the
  village (see [Resources](#resources)). Each dungeon and difficulty can be
  balanced on its own, so nothing enforces a rule between the amounts; the
  first version started from this one:
  - **Normal**: the dungeon's silver (10 for the first dungeon, up to 175
    for Lotte's Hall). The dungeons take turns giving wood and stone,
    starting at 5 and going up by 1 every two dungeons: 5 wood for the
    first dungeon, 5 stone for the second, 6 wood for the hallway, 6 stone
    for the Rat Warren, and so on up to 10 stone for Lotte's Hall. The
    Triple Doors, added later between the Rat Warren and the Guard Post,
    doesn't follow it: 30 silver, 3 wood and 3 stone on Normal, 6 wood and
    6 stone on Hard, 12 wood and 12 stone on Heroic.
  - **Hard**: **double** the Normal silver; double the Normal wood or stone,
    plus the same amount of the other resource as on Normal. The first
    dungeon gives 20 silver, 10 wood and 5 stone.
  - **Heroic**: **triple** the Normal silver, and double Hard's wood and
    stone: 30 silver, 20 wood and 10 stone for the first dungeon.
- **Shown to the player**: the XP gained when a monster dies (in the
  playback), each character's XP gained and the silver, wood and stone earned on the result
  screen, the XP gained so far on the leave screen (see
  [Leaving a running game](#leaving-a-running-game)), and the player's silver total next to their display name.
- **One-time rewards** (issue #31): each dungeon has a list of rewards that a
  player only gets on their **very first win** of that dungeon **on each
  difficulty** (per player, not per character). The list is a dungeon stat,
  **one list per difficulty**, and can hold several rewards of different
  types. It is data: changing a reward needs no code.
  - **A new character** says exactly which one: its **class, rank and
    level**. It starts with the XP that level needs and no upgrades.
  - For now every dungeon gives **a new level 1 adventurer**: **rank 1 on
    Normal, rank 2 on Hard and rank 3 on Heroic** (issue #155; before that,
    every difficulty gave rank 1).
  - **Wins from before issue #155** were corrected once, when that version
    went live, by upgrading characters the players already had:
    - Heroic wins first: per Heroic win, the character with the lowest
      rank, then the lowest level, below rank 3, became a level 1, rank 3
      character.
    - Then per Hard win, the rank 1 character with the lowest level became a
      level 1, rank 2 character.
    - Of equally low characters the newest was picked, and no character was
      upgraded twice. An upgraded character kept its name and kill counts,
      but lost its XP and upgrades.
    - When no character fitted, the player got a new level 1 character of
      that rank instead.
  - In a party, each player gets them on their own first win: a player who
    won the dungeon before only gets the silver.
  - Losing doesn't count as a win.
  - The party shows, for the chosen dungeon and difficulty, what a win
    gives the player: "Reward: 10 silver, 5 wood", or "Reward: 10 silver,
    5 wood / level 1 rank 1 Adventurer" while its one-time rewards are still open (issue
    #315). The
    host's dungeon map marks the dungeons they have cleared. The result
    screen lists the one-time rewards the player received.
- **One-time hints** (issue #130): popups on the result screen that explain
  levelling up and ranking up to new players. They show after a win or a
  loss, since XP is kept either way, and each shows **only once per
  player**, closed with an "OK" button.
  - **First level-up**: the first time any of the player's characters gains
    a level: *"Your character levelled up! Each level gives upgrade points,
    which you can spend on stats on the character page."*
  - **First max level**: the first time any of the player's characters
    reaches its max level: *"Your character reached its max level and can't
    gain more XP. To keep progressing, rank it up on the character page by
    combining it with a character of the same class one rank lower (a rank
    1 with another rank 1) that is also at max level."* Rank 5 doesn't
    count: it can't rank up.
  - When both happen in the same dungeon, both show, level-up first.
  - **How to play** (issue #190): opens by itself in the first game a
    player sees; see [The first game](#the-first-game).
  - Which hints a player has seen is stored on their account, so it holds on
    every device. Accounts from before the hints start with none seen.
- Starting values, all data: 10 XP per monster of the first type, 4 XP per
  rat, 16 XP per guard, 12 XP per archer, 20 XP per brute, 50 XP for Tessa
  and 24 XP each for Barbara and Mark, doubled by issue #123. The harder
  types of issue #158 follow the same scale: 10 XP per wolf, 26 per sentry,
  16 per crossbowman, 30 per ogre, 100 for Lotte and 30 each for her Barbara
  and Mark. Issue #370 raised some of them: 8 XP per rat (doubled), 15 per
  wolf (50% more), and 100 for Tessa and 48 each for her Barbara and Mark
  (doubled) (see [Monster types](#monster-types)). The silver
  reward is a dungeon stat (see [The dungeons](#the-dungeons)).

### Diminishing returns

Doing the same dungeon over and over gives less and less XP, until it gives
nothing. This pushes players to take their stronger characters to harder
dungeons and difficulties.

- It is **per character**, and counted **per monster**: each monster in a
  dungeon's list, on each difficulty, is a separate monster. The third rat
  of the Rat Warren on Normal and the same rat on Hard are counted apart.
- **Every kill of a monster lowers its XP by 10% of its full XP** for each
  character that was in the game, for the next time:

  | Kills before | 0 | 1 | 2 | ... | 9 | 10 or more |
  |---|---|---|---|---|---|---|
  | XP of the full XP | 100% | 90% | 80% | ... | 10% | 0% |

  The full XP is the monster type's XP times the difficulty's multiplier.
  The result is **rounded up** to a whole XP, so a monster gives at least
  1 XP until its 10th kill. 4 XP, for example, gives 4, 4, 4, 3, 3,
  2, 2, 2, 1, 1 and then nothing (after 3 kills, 70% of 4 is 2.8, rounded
  up to 3).
- A kill counts for every character in the game, just like the XP it gives,
  also when the character gains nothing from it (at its max level, or
  after 10 kills).
- **XP is still given per kill**, during the game: leaving before the last
  monster dies doesn't help to avoid the penalty, and doesn't lose the XP
  already gained.
- A new character starts with no kills, so it gets full XP everywhere.
- **The party screen shows, for each chosen character, the XP it would get**
  from clearing the chosen dungeon on the chosen difficulty, as a
  **percentage of the full XP** of that dungeon: the XP of every monster in
  it at that character's kill counts, against the XP they would all give
  without any kills, rounded down (but never to 0% while some XP is left).
  It is shown next to the character's name, in the party's list of places:
  for example, "Runner 70% XP". A character at its max level shows
  "max level" instead.
- Kills are counted by a monster's place in the dungeon's list. If a
  dungeon's monsters are changed later, the counts of that dungeon may no
  longer match the new monsters; that is accepted.

## Advancement

Characters grow by gaining levels, which give upgrade points to spend on
stats. This is a first version to playtest with adventurers only: if it
isn't fun or is too grindy, the whole system may change.

### Levels

- Every character starts at **level 1**.
- **Each class has its own XP curve** (issue #426): the XP to go from level
  *L* to *L* + 1, which may also depend on the character's rank. It is a
  balance setting of the class, so a class can be changed on its own.
- **Adventurers**: the **last 10 levels of the rank's max level** cost the
  full **5 × *L* XP**; every level below them costs **half**, 2.5 × *L*,
  rounded to a whole number with **banker's rounding** (a half goes to the
  even neighbour: 2.5 becomes 2, 7.5 becomes 8, 12.5 becomes 12), so it
  rounds up as often as down.
  - Rank 1 (max level 10) pays the full XP for all its levels: 5 XP from
    level 1 to 2, 10 more from 2 to 3, 15 more from 3 to 4.
  - Rank 2 pays half up to level 10 (2, 5, 8, 10, 12, ... XP per level)
    and the full XP for levels 11 to 20 (50, 55, ... 95). Rank 5 pays half
    up to level 40 and the full XP for levels 41 to 50.
- **Advanced classes** pay twice an adventurer's full XP: **10 × *L* XP**,
  whatever the rank (see [Advanced classes](#advanced-classes)).
- **The character keeps its total XP; the level follows from it.** XP left
  over after a level counts towards the next one. The total XP, by the
  levels where the half-price stretch ends and by the max level:

  | Curve | Level 10 | Level 20 | Level 30 | Level 40 | Max level |
  |---|---|---|---|---|---|
  | Adventurer rank 1 | 225 | – | – | – | 225 (10) |
  | Adventurer rank 2 | **112** | 837 | – | – | 837 (20) |
  | Adventurer rank 3 | 112 | **475** | 1,700 | – | 1,700 (30) |
  | Adventurer rank 4 | 112 | 475 | **1,087** | 2,812 | 2,812 (40) |
  | Adventurer rank 5 | 112 | 475 | 1,087 | **1,950** | 4,175 (50) |
  | Advanced class | 450 | 1,900 | 4,350 | 7,800 | 1,900 (20) to 17,700 (60) |

  In bold: the last level at half price. The game guide has the full table.

- **Max level = rank × 10.** A character at its max level gains no more XP.
- **A change to the XP curve applies to existing characters at once**: they
  keep their total XP and their level follows from it. When the XP per level
  was halved (issue #93), characters went up in level and got the upgrade
  points of their new level. A character that ends up with more XP than its
  max level needs keeps that XP, but stays at its max level and gains no
  more.
- **Issue #426** made the curve per class: adventurers of rank 2 and higher
  went up in level, and advanced classes went down. One that had spent more
  upgrade points than its new level earns got all its upgrades reset for
  free (see architecture.md, Characters). In a game running at the time,
  the level shown was off until the game ended, since the game keeps the XP
  a character can still gain from the old curve; the XP stored at the end
  was right.

### Upgrade points

- **Reaching level *L* gives *L* upgrade points**: 2 at level 2, 3 at level 3,
  and so on. A level 10 character has earned 2 + 3 + ... + 10 = 54 points.
- Upgrade points are spent on **stat upgrades**: each upgrade adds **1** to
  one stat, unless the character's class says otherwise (a
  [tank](#the-tank) gets 2 hit points per hit points upgrade). From rank 2 they can also be spent on
  [ability upgrades](#ability-upgrades). Skills come later.
- **Movement can't be upgraded yet.** Characters always move 1 hex per
  move action, so a movement upgrade would do nothing. The character page
  doesn't offer it and the server refuses it. Movement stays a stat (base 1,
  monsters have it too), so it can become upgradable again once it is used.
  Characters that upgraded movement before got those upgrades removed and
  the points back; their other upgrades stayed. The [healer](#the-healer)
  is the first class with a movement of 2 (see
  [Moving more than 1 hex](#moving-more-than-1-hex)); it can't be upgraded
  either.
- **Each class has its own cost formula per stat** (issue #237): a formula
  that gives the cost of the *n*-th upgrade of that stat, rounded up. The
  formulas sit in the class's data next to its base stats, so any formula
  fits and a class can make a stat cheap or dear. The adventurer's formulas
  all have the form *first upgrade cost* × *n*<sup>*cost exponent*</sup>:
  with an exponent of 0 every upgrade costs the same; with 1 the cost rises
  in equal steps; with 2 it rises faster and faster. A cost is always a
  whole number of at least 1.
- **Upgrades are permanent.** The only way back is resetting all upgrades
  (below).
- **A change to the upgrade costs only affects later upgrades**: upgrades
  already bought keep what was paid for them. If a balance change ever
  leaves a character with more points spent than it has earned, its upgrades
  are reset for free, without losing a level.
- Points are spent on the character page, also during a game (below).

### Upgrades during a game

Comes with issue #153.

- A character in a running game can get **stat and ability upgrades** on
  the character page, with the same costs and limits as outside a game.
- **They count at once** in the game: the plans, the preview, the details
  card and the next turn use the new value. A **hit points** upgrade raises
  the max hit points and, for a living character, its current hit points by
  the same amount; a dead character stays dead.
- **The points include this game's XP**: a character that gained a level in
  the game can spend that level's points right away. The page shows the
  character as the game sees it: its level, XP, upgrades and points with
  this game's included.
- **Dead characters** can be upgraded too: it doesn't help in this game, but
  it does in the next one. So can the characters of a player who has left a
  game that is still going.
- **Everyone in the game sees it**: the other players' details card shows
  the new stats as well.
- Renaming, resetting and ranking up such a character wait until the game
  ends.
- Starting values for the **adventurer**, all data (next to the base
  stats), so they're easy to change for balance. The tank's are in
  [The tank](#the-tank), the caster's in [The caster](#the-caster), the
  healer's in [The healer](#the-healer), the ranger's in
  [The ranger](#the-ranger).

  | Stat | First upgrade cost | Cost exponent | Costs of the first upgrades |
  |---|---|---|---|
  | Hit points | 1 | 1 | 1, 2, 3, 4, ... |
  | Attack damage | 5 | 1.5 | 5, 15, 26, 40, ... |
  | Actions | 20 | 2 | 20, 80, 180, ... |

### Resetting upgrades

- A character of level 2 or higher can **reset all its upgrades**. It then:
  - **loses one level**: its XP goes back to the total needed for the level
    below, so XP towards the next level is lost too;
  - **loses all its upgrades**;
  - has the upgrade points of its new level to spend again.
- Example: a level 5 character with 60 XP resets. It is now level 4 with
  30 XP, no upgrades, and 2 + 3 + 4 = 9 upgrade points.

### Class and rank

- Every character has a **class**: **adventurer**, or one of the
  [advanced classes](#advanced-classes).
- Every character has a **rank**. An adventurer has **rank 1 to 5**, an
  [advanced class](#advanced-classes) **rank 6 to 10**: it is made from a
  rank 5 adventurer, so its ranks carry on from it (issue #389). A
  rank means the same in every class, for example in the
  [village](#the-village). For an adventurer the rank sets the max level
  (rank × 10), so its highest max level is 50.
- **Ranking up** (issue #406): a character at its max level ranks up by
  using up **one extra character of the same class, one rank lower, also
  at its max level**. Both are used up to make **one character of the next
  rank**. For example a level 30 rank 3 adventurer and a level 20 rank 2
  adventurer make a rank 4 adventurer.
  - **Rank 1** has no rank below it: two rank 1 adventurers at their max
    level make a rank 2.
  - The new character starts at **level 1 with 0 XP and no upgrades**, and
    gets the next character number.
  - Before issue #406, ranking up took two characters of the same rank. An adventurer of any rank can also be **bought
  with silver** (see [Getting more characters](#getting-more-characters)).
### Advanced classes

Planned in issue #233. Each class gets its own design and issue; this part
holds what they share.

- There are four **advanced classes**: **tank**, **healer**, **ranger** and
  **caster**.
- **Making one**: **a rank 5 and a rank 4 adventurer, both at their max
  level**, are used up to make **one rank 6 character of an advanced
  class** (issue #406; before that, two rank 5 adventurers). The player
  **picks which class**. Like a rank-up, it starts at **level 1 with 0 XP
  and no upgrades** and gets the next character number.
- **Ranks**: each advanced class has **ranks 6 to 10**, and ranks up the
  same way as adventurers: with **one of the same class one rank lower,
  both at their max level** (issue #406). **Rank 6** has no rank of its
  class below it: it ranks up with a **rank 5 adventurer** at its max
  level, the rank it was made from. Before issue #389 these were
  ranks 1 to 5; stored characters had 5 added to their rank, and nothing
  else changed.
- **Max level = (rank − 5) × 10 + 10**: 20 at rank 6, up to 60 at rank 10,
  10 levels more than an adventurer five ranks lower. The XP per level is
  **10 × *L***, twice an adventurer's full XP (issue #426; see
  [Levels](#levels)).
- **They can't be bought** for silver, and **dungeons don't give them** as
  rewards for now. A reward names a class (see [Rewards](#rewards)), so
  giving one later is a data change, not a code change.
- **What makes them different** is mostly their **abilities**: each class
  has its own, not the adventurer's. They can also differ in **base stats**
  and **upgrade costs**, and some bring a new mechanic:
  - **Tank**: more hit points to start with, more hit points per hit points
    upgrade, and hit points upgrades whose cost rises more slowly. It
    protects the others (see [The tank](#the-tank)).
  - **Healer**: fast and fragile. It moves 2 hexes per move action and
    heals the characters next to it, using its own **healing power** stat;
    at rank 10 it can bring a dead character back (see
    [The healer](#the-healer)).
  - **Ranger**: attacks from a distance, 2 or 3 hexes away, but can't hit
    a monster next to it. It has no ability at rank 6: its ranged attack is
    what makes it different (see [The ranger](#the-ranger)).
  - **Caster**: casts **spells**: abilities with a cooldown, charges, or
    both. Its melee attack is weak, but its spells reach (see
    [The caster](#the-caster)).

  The details are decided per class.

### Abilities

A higher rank also gives something new: an **ability**, an action a lower
rank can't do. Abilities are data per class: which rank gets them, what they
do and their cooldown, so a later ability (for example at rank 3) mostly
means adding an entry.

#### Heavy strike

Comes with issue #108.

Adventurers of **rank 2 and higher** have **heavy strike**.

- A heavy strike is **an attack on an adjacent hex for double the
  character's attack damage** (2 at the base attack damage of 1). Like any
  attack it hits the monster standing on the hex when it is carried out. It
  follows attack damage upgrades.
- It is **one action**, like a normal attack, and **a plan holds at most one
  heavy strike**, whatever the character's actions stat.
- **Cooldown**: after a heavy strike, the character **can't use it on its
  next 4 turns**. Used on turn 1, it can't be used on turns 2 to 5, and is
  ready again on turn 6.
  - Only the **character's own turns** count, also turns in which it is dead
    or not on the map.
  - Every game starts with heavy strike ready.
  - **A cancelled heavy strike doesn't start the cooldown**, for example
    when the monster moved away or died first: it wasn't carried out.
- **Planning**: the **"Heavy strike" entry** in the
  [action menu](#the-action-menu) of a hex next to the character, only for
  characters that have it. Normal tapping stays exactly as it was, so a
  normal attack costs no extra tap.
  - While it is on cooldown, or the plan already holds one, the entry is
    greyed out and says why, for example **"Ready in 2 turns"**: the
    turns left to wait, the same number as on the details card. Used on
    turn 1, it says "Ready in 4 turns" when planning turn 2 and "Ready in
    1 turn" when planning turn 5.
  - (It used to be a button under the map that armed the next tap. With
    every ability a button of its own, there was no room left on a phone.)
- **On the map** a planned heavy strike has its own arrow shape, not only
  its own colour, for example a red arrow with a double shaft and a bigger
  burst. The preview and the log show it like any other attack.
- **Follow-up plans** (see [Keeping a monster targeted](#keeping-a-monster-targeted))
  only use normal attacks, also when the last action was a heavy strike.
- **The server checks** that the character has heavy strike and that it is
  ready, and refuses the plan otherwise. A client can send any plan it
  likes, so the menu leaving it out is not a check.
- **Upgrading it**: its damage grows through attack damage upgrades, and
  its cooldown can be shortened (see [Ability upgrades](#ability-upgrades)).

#### Charge

Comes with issue #138.

Adventurers of **rank 3 and higher** have **charge**: a run in a straight
line that ends in an attack.

- A charge targets a **hex 2 to 4 hexes away in a straight line**, along
  one of the 6 hex directions. The character **runs along that line to the
  hex before it**, then attacks the monster on it for its **normal attack
  damage**. A 1-hex charge would just be a normal attack, so it isn't one.
- Straight lines along the hex directions are deliberately simpler than
  [line of sight](#line-of-sight): the player can see at a glance which
  monsters are in line.
- It is **one action** for both the run and the attack, and **a plan holds
  at most one charge**. A plan can hold a charge and a heavy strike
  together.
- Every hex of the run, including the one the character stops on, must be
  **free**: no wall, pillar, closed door, character or monster.
- **All or nothing**: if no living monster stands on the target hex, or
  the path is blocked when the turn fires, the whole charge is cancelled: no
  move and no attack. That is easier to predict than a charge that runs
  partway.
- **Cooldown**: the character **can't charge on its next 4 turns**, with the
  same rules as heavy strike: only its own turns count (also while dead or
  off the map), every game starts with charge ready, and **a cancelled
  charge doesn't start the cooldown**.
- A guard that is charged is alerted, as with any attack.
- **Follow-up plans**: a charge counts as an attack, so if the monster
  survives, the next plan starts out with normal attacks on it (see
  [Keeping a monster targeted](#keeping-a-monster-targeted)).
- **Planning**: the **"Charge" entry** in the
  [action menu](#the-action-menu), on every hex in a straight line 2 to 4
  hexes from where the plan places the character, also when the path is
  blocked or no monster stands there yet: either may change before the turn
  fires, and the preview shows whether it will go through. While a charge
  can't be planned the entry is greyed out with the reason, for example
  "Ready in 2 turns".
- **On the map** a charge has its own arrow shape: a long arrow along the
  run that ends in an attack burst. The preview, playback and log show the
  run and then the attack, named as a charge.
- **The server checks** the rank, the cooldown, at most one per plan, and
  that the target hex is in a straight line 2 to 4 hexes away. Like a
  heavy strike, whether the path is free and a monster stands there is
  checked when the turn fires.

#### Cleave

Comes with issue #139.

Adventurers of **rank 4 and higher** have **cleave**: one swing that hits
every adjacent monster.

- A cleave attacks **every monster next to the character** at the moment it
  is carried out, each for the character's **normal attack damage**. The
  hits land at the same time; each kill gives XP as usual, and every monster
  hit is alerted.
- It is **one action**, and **a plan holds at most one cleave**.
- **If no monster is adjacent** when it is carried out, it is cancelled.
- **Cooldown**: 4 of the character's own turns, with the same rules as heavy
  strike. A cancelled cleave doesn't start it. Like every ability, its
  cooldown can be shortened (see [Ability upgrades](#ability-upgrades)).
- **Follow-up plans**: none after a cleave, since there is no single monster
  to keep targeting.
- **Planning**: the **"Cleave" entry** in the
  [action menu](#the-action-menu) of the hex the plan leaves the character
  on, and of **every hex next to it**. It needs no target, so whichever of
  those hexes the player opens the menu on, the cleave is the same. The
  hexes next to the character were added because players looked for it on
  the monster they meant to hit, not on their own hex. Greyed out with the
  reason while it can't be planned.
- **On the map** a planned cleave is a ring or sweep around the hex the
  character will stand on, with its action number. The preview shows which
  monsters it will hit; the log names it as a cleave.
- **The server checks** the rank, the cooldown, at most one per plan, and
  that the plan has the character on the map by then. It doesn't need a
  monster next to the character yet: one may come close before the turn
  fires.
- **Watch in playtesting**: next to several monsters a cleave can do a lot
  of damage at once, so its cooldown may need to be longer.

#### Stun

Comes with issue #144.

Adventurers of **rank 5** have **stun**: a blow that makes a monster lose
its next turn.

- A stun targets **a hex next to the character** (melee range only), and
  hits the monster standing on it when it is carried out. It
  does **no damage**; the monster **skips its next turn**: when that turn
  comes, it doesn't move or attack. After that it acts as usual.
- Its **next turn** is the next time it would act. A monster that follows
  the stunning character on the track acts right after it, so it loses the
  rest of that same turn.
- Being stunned **wakes a monster up**, as an attack does, so a guard or a
  sleeping monster loses a turn it would have acted in, not one it would
  have slept through anyway.
- **Stuns don't stack**: a monster stunned twice before its turn still
  skips only one turn.
- It is **one action**, and **a plan holds at most one stun**.
- **If no living monster stands on the hex** when the stun is carried out,
  it is cancelled.
- **Cooldown**: 4 of the character's own turns, with the same rules as
  heavy strike. A cancelled stun doesn't start it. Like every ability, its
  cooldown can be shortened (see [Ability upgrades](#ability-upgrades)).
- **Follow-up plans**: none after a stun: it isn't an attack.
- **Planning**: the **"Stun" entry** in the
  [action menu](#the-action-menu) of a hex next to the character, like
  heavy strike.
- **On the map** a planned stun is a red arrow to the hex with a hollow
  ring at the tip instead of a burst: it does no damage. A stunned monster
  has a dashed outline on the map and says "(stunned)" on the track and in
  the details card. The preview says that it skips its turn; the log says
  who stunned it, and that it skipped its turn.
- **The server checks** the rank, the cooldown and at most one per plan.
  Like a heavy strike, whether a monster stands on the hex is checked when
  the turn fires.
- **Watch in playtesting**: a stun on the boss takes away both of its
  actions, so it may be strong against Tessa.

#### Ability upgrades

Comes with issue #141.

Upgrade points can also make an ability better. The upgrades are data per
ability, next to the ability itself, so a later ability mostly means adding
its entries.

- **Cooldown, for every ability**: each upgrade takes **1 turn** off the
  cooldown, **down to 1 turn**: 4 → 3 → 2 → 1, so at most 3 upgrades. The
  floor of 1 is a **balance choice**, so the strong abilities can't be used
  every turn. It isn't about the normal action: a cooldown of 0 still means
  at most once per plan, and a character with enough upgrades to get there
  almost always has more than 1 action anyway (issue #453). The exceptions,
  which go down to 0, are the caster's [focus](#focus-rank-6) (issue #436)
  and the healer's [healing touch](#healing-touch-rank-6) (issue #453).
- **Range, for charge only**: each upgrade adds **1** to the longest charge,
  **up to 6 hexes**: 4 → 5 → 6, so at most 2 upgrades. The shortest charge
  stays 2 hexes.
- Heavy strike gets no upgrade of its own besides the cooldown: its damage
  already grows with attack damage. Cleave (issue #139) and stun (issue
  #144) get only the cooldown upgrade too.
- **How many uses a plan holds can't be upgraded**: it stays at most one of
  each ability.
- **Costs** work like stat upgrades: each upgrade has its own **cost
  formula** for the *n*-th upgrade, rounded up. Each ability counts its own
  upgrades: shortening heavy strike's cooldown doesn't make charge's dearer.
  Starting values for the adventurer, all data (the tank's abilities have
  their own, see [The tank](#the-tank)):

  | Upgrade | First upgrade cost | Cost exponent | Costs | Limit |
  |---|---|---|---|---|
  | Cooldown (any ability) | 10 | 2 | 10, 40, 90 | 3 upgrades (cooldown 1) |
  | Charge range | 5 | 1.5 | 5, 15 | 2 upgrades (6 hexes) |

  The caster's cooldowns are the exception: they cost 10, 30, 60 (see
  [The caster](#the-caster)).

- Like stat upgrades, they are **permanent**, keep what was paid for them,
  and go with the others when a character
  [resets its upgrades](#resetting-upgrades). A ranked-up or bought
  character starts without any.
- **A change to a limit** only matters from then on: if a limit is ever
  lowered, upgrades beyond it stay bought but do nothing.
- **The server checks** that the character's rank gives it the ability, that
  the ability has that upgrade, that the limit isn't reached and that there
  are enough points. The request names the ability and the upgrade, never
  the cost.
- **In a game**, the shorter cooldown and the longer range are what the
  rules, the plan check, the map highlights and the planning text use.

### The tank

Designed in issue #237. The tank keeps the monsters busy and takes the hits
for the others. It follows the shared rules of
[Advanced classes](#advanced-classes).

#### Stats and upgrade costs

- **Base stats**: **20 hit points** (an adventurer has 10). Everything else
  is the same as an adventurer's: 1 action, 1 hex of movement, 1 attack
  damage.
- **A hit points upgrade adds 2 hit points**, not 1.
- **Hit points are cheap, attack damage is dear.** Its cost formulas (see
  [Upgrade points](#upgrade-points)); since issue #414 actions cost the
  same as an adventurer's, and attack damage exactly twice as much:

  | Stat | Cost of the *n*-th upgrade | Costs of the first upgrades | Adventurer, for comparison |
  |---|---|---|---|
  | Hit points (+2) | 0.5 × *n* | 1, 1, 2, 2, 3, 3, 4, 4, ... | 1, 2, 3, 4, ... (+1) |
  | Attack damage | 2 × the adventurer's cost | 10, 30, 52, 80, ... | 5, 15, 26, 40, ... |
  | Actions | 20 × *n*<sup>2</sup>, as an adventurer | 20, 80, 180, ... | 20, 80, 180, ... |

  So with the 54 points of level 10, an adventurer can buy +9 hit points,
  a tank +26 (13 upgrades).

#### New mechanics

The tank brings a few mechanics the game doesn't have yet. The other
advanced classes can reuse them.

- **Cost formulas per class** (see [Upgrade points](#upgrade-points)) and an
  amount per upgrade per class (the +2 hit points).
- **Passive abilities**: block and regen work by themselves. They take no
  action, have no entry in the action menu and no cooldown.
- **Charges**: block can be used a few times per turn, then has to wait for
  the next turn.
- **Healing**: regen gives hit points back, never above the max.
- **A forced target**: a taunted monster ignores its usual targeting rules.
- **Redirected attacks**: protect makes an attack on an ally hit the tank.

#### Abilities

| Rank | Ability | Kind |
|---|---|---|
| 6 | Block | passive, charges |
| 7 | Taunt | 1 action, every turn |
| 8 | Regen | passive |
| 9 | Leap | 1 action, cooldown 4 |
| 10 | Protect | 1 action, cooldown 4 |

Like an adventurer's, a tank's abilities come with its rank and stay at
higher ranks. Taunt has no cooldown: it can be used once per plan, every
turn. The other abilities with a cooldown follow the rules of
[heavy strike](#heavy-strike): only the tank's own turns count, every game
starts with them ready, a cancelled one doesn't start the cooldown, a plan
holds at most one of each, and the cooldown can be shortened down to 1
(see [Ability upgrades](#ability-upgrades)). The server checks the rank,
the cooldown and at most one per plan, as for every ability.

##### Block (rank 6)

- The tank has **2 block charges**. At the **start of each of its own
  turns** they are back to full; unused charges don't carry over.
- **Every attack on the tank uses one charge** and does **1 damage less**,
  never less than 0. Attacks use the charges in the order they happen, so it
  is always clear which attacks are blocked. An attack that would do no
  damage anyway doesn't use a charge.
- It counts for every attack on the tank: melee, ranged, and the attacks
  that [protect](#protect-rank-10) redirects to it.
- **Showing it**: the details card and the tank's chip on the initiative
  track show the charges left. The preview and the log show the blocked
  damage, for example "Brute 2 hits Tank 4 for 3, 1 blocked".
- **Upgrades**:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | +1 charge | 10 × *n*<sup>1.25</sup> | 10, 24, 40, 57, 75, 94, 114, 135, 156, 178 | 10 upgrades (12 charges) |
  | +1 damage blocked per charge | 20 + 10 × *n*<sup>3</sup> | 30, 100 | 2 upgrades (3 damage) |

- **Watch in playtesting**: blocking 3 damage per hit makes the tank immune
  to most regular monsters, so the limit on damage blocked is kept low.
  Later monsters attack 3 to 6 times per turn each, so the charge upgrades
  are cheap and go up to 12 charges; with all of them and 3 damage blocked
  per charge the tank may take almost no damage. These are trial values.

##### Taunt (rank 7)

Reworked in issue #414: it used to target one monster next to the tank,
with a cooldown of 4.

- A taunt reaches **every living monster within its range** that the tank
  **can see**: up to **1 hex away** without upgrades, so only the monsters
  next to it. Only walls, pillars, closed doors and created walls block
  the view, as for a [meteor](#meteor-rank-10): it is a shout, so monsters and
  characters in between don't. On each such monster's **next turn**,
  **all its actions target the tank**, instead of the target its rules
  would choose: it attacks the tank if it can, and otherwise moves towards
  it with the usual movement rules. A ranged monster shoots the tank if the
  tank is in its range and line of sight, and otherwise moves towards it.
  After that turn it acts as usual again.
- Which monsters it reaches is decided **when it is carried out**, from
  where the tank stands then.
- **No cooldown**: it can be used **every turn**, at most once per plan.
- Its **next turn** is counted as for [stun](#stun): a monster that follows
  the tank on the track acts right after it, in that same turn.
- If the tank is **dead or off the map** by then, the monster uses its
  normal rules.
- A taunt **wakes up the monsters it reaches**, as an attack does. It does
  no damage.
- **Taunts don't stack**: a monster taunted twice before its turn targets
  the tank of the latest taunt. A stunned monster that is also taunted just
  skips its turn.
- **If no living monster is in reach** when it is carried out, it is
  cancelled.
- **Follow-up plans**: none, it isn't an attack.
- **Planning**: the **"Taunt" entry** in the [action menu](#the-action-menu)
  of the character's own hex and of every hex next to it, like cleave: it
  needs no target.
- **On the map** a planned taunt is a ring around the tank, like a cleave's,
  with an exclamation mark on every monster the preview says it reaches. A
  taunted monster says "(taunted)" on the track and in the details card.
  The preview shows its attacks and moves going to the tank; the log says
  whom the tank taunted, in one line.
- **Upgrades**: **+1 range**, 4 times, up to **5 hexes**:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | +1 range | 10 × *n*<sup>2</sup> | 10, 40, 90, 160 | 4 upgrades (range 5) |

  Cooldown upgrades bought before issue #414 stay bought but do nothing
  (see [Ability upgrades](#ability-upgrades)): only a
  [reset](#resetting-upgrades), which costs a level, gets those points
  back.

##### Regen (rank 8)

- When the tank is **attacked**, whether it took damage or blocked all of
  it, regen starts: at the **start of each of its next 5 own turns** the
  tank heals **1 hit point**, never above its max hit points.
- **Being attacked again while regen is running doesn't stack**: it doesn't
  heal more per turn, but the count **goes back to the full 5 turns**.
- A **dead** tank doesn't heal, and dying ends regen.
- **Showing it**: the details card and the tank's chip show "regen" with
  the turns left. The log shows each heal, for example "Tank 4 regenerates 1
  hit point".
- **Upgrades**:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | +1 hit point per turn | 50 × *n*<sup>3</sup> | 50, 400 | 2 upgrades (3 per turn) |
  | +1 turn | 10 × *n*<sup>1.5</sup> | 10, 29, 52, 80, 112 | 5 upgrades (10 turns) |

##### Leap (rank 9)

- Leap targets a **free hex up to 4 hexes away**, counted in a straight
  line, and **in line of sight** from where the plan places the tank (see
  [Line of sight](#line-of-sight)). The tank jumps there over whatever is
  in between, as long as the line of sight is clear. So it can jump past
  monsters, but not over a wall or through a closed door.
- **Free** means no wall, pillar, closed door, character or monster on it.
- It is **one action** and does no damage.
- **All or nothing**: if the hex is taken or the line of sight is blocked
  when it is carried out, it is cancelled and the tank stays where it is.
- **Planning**: the **"Leap" entry** in the action menu of every hex up to
  the range away, also when it is taken or out of sight right now: that may
  change before the turn fires, and the preview shows whether it will go
  through.
- **On the map** a planned leap is a curved arrow to the hex. The preview,
  playback and log show it as a jump.
- **The server checks** the distance when the plan comes in; the free hex
  and the line of sight are checked when the turn fires, as for charge.
- **Upgrades**: the cooldown, and **+1 range** up to **6 hexes**, priced
  like charge range (5 × *n*<sup>1.5</sup>: 5, 15).

##### Protect (rank 10)

- Protect targets **an ally on a hex next to the tank**: a living character
  on the map, not the tank itself. Until the **start of the tank's next
  turn**, **every attack on that ally hits the tank instead**, as long as
  the tank is **still next to the ally** when the attack is carried out.
- The monsters still choose their target with their usual rules: they aim
  at the ally, and the hit lands on the tank. Block and regen work on those
  hits as on any other.
- A tank protects **one ally at a time**. If two tanks protect the same
  ally, the latest protect counts.
- **If no living ally stands on the hex** when it is carried out, it is
  cancelled.
- **Planning**: the **"Protect" entry** in the action menu of a hex next to
  the character.
- **On the map** a planned protect is a shield shape on the ally's hex. A
  protected ally shows "(protected)" on the track and in the details card.
  The preview shows the attacks going to the tank; the log says that the
  tank took the hit, for example "Brute D hits Runner (Ann), Tank 4 takes
  it".
- **Upgrades**: only the cooldown.

##### Still to settle in playtesting

- **Proposed by Claude, not yet confirmed**: the limits of the block and
  regen upgrades, and leap's range upgrade.
- How often protect is worth its action, whether a taunt every turn with
  a range of up to 5 makes the tank too strong, and whether regen
  heals too much in a long fight.

#### Building it

Builds on the shared groundwork of issue #241.

1. **Tank class data** (issue #243): per-class cost formulas, the +2 hit points per
   upgrade, the tank's base stats and costs.
2. **Block** (issue #244): passive abilities and charges.
3. **Taunt** (issue #245): the forced target.
4. **Regen** (issue #246): healing.
5. **Protect** (issue #247): redirected attacks.
6. **Leap** (issue #248).

### The caster

Designed in issue #240. The caster is fragile and weak in melee, but casts
strong spells that it can only use a few times. It follows the shared rules
of [Advanced classes](#advanced-classes).

#### Stats and upgrade costs

- **Base stats**: **6 hit points** (an adventurer has 10) and **2 attack
  damage** (an adventurer has 1). Actions and movement are the same as an
  adventurer's: 1 action, 1 hex of movement.
- **Its melee attacks do half its attack damage, rounded down**: 1 at the
  base attack damage of 2, 2 at 4. Its **spells use the full attack
  damage**. The details card shows both, for example "Attack damage 2
  (melee 1)", and the preview and the log show the damage actually done.
- **Attack damage upgrades are a bit cheaper** than an adventurer's. Its
  cost formulas (see [Upgrade points](#upgrade-points)):

  | Stat | Cost of the *n*-th upgrade | Costs of the first upgrades | Adventurer, for comparison |
  |---|---|---|---|
  | Hit points | 1 × *n* | 1, 2, 3, 4, ... | the same |
  | Attack damage | 4 × *n*<sup>1.4</sup> | 4, 11, 19, 28, ... | 5, 15, 26, 40, ... |
  | Actions | 20 × *n*<sup>2</sup> | 20, 80, 180, ... | the same |

  With rounding down, every second attack damage upgrade adds 1 to the
  melee damage; every upgrade adds 1 to the spells.
- **Its cooldown upgrades are cheaper** than every other class's (issue
  #445): a triangular scale, 10 × *n*(*n* + 1) / 2, so **10, 30, 60** for
  the 3 upgrades each spell with a cooldown has, instead of 10, 40, 90.
  Each upgrade costs one step of 10 more than the one before. This is for
  every caster spell with a cooldown: recall, focus, frost wave, teleport
  and create wall.

#### New mechanics

The caster brings a few mechanics the game doesn't have yet. The other
advanced classes can reuse them.

- **Charges per game**: fireball, frost wave and meteor can only be cast a
  few times per game. Unlike the tank's [block](#block-rank-6) charges they
  don't come back each turn: every game starts with all charges, and only
  [recall](#recall-rank-6) gives them back.
- **Area damage on a hex at a distance**: fireball and meteor hit a target
  hex and the hexes around it. **Spells never hurt characters**: there is
  no friendly fire, also not for the caster itself.
- **A frozen monster**: a monster that can't move on its next turn, but can
  still attack.
- **Teleporting**: moving to a hex without walking there.
- **Temporary walls**: hexes that block movement and line of sight for a
  few turns, then go away.

#### Spells

| Rank | Spell | Kind |
|---|---|---|
| 6 | Fireball | 1 action, 3 charges, range 4 (6 with upgrades) |
| 6 | Recall | 1 action, cooldown 4 |
| 6 | Focus | 1 action, cooldown 3 |
| 7 | Frost wave | 1 action, cooldown 4, 2 charges |
| 8 | Teleport | 1 action, cooldown 4, range 5 |
| 9 | Create wall | 1 action, cooldown 5 |
| 10 | Meteor | 1 action, 1 charge, range 6 |

The caster's abilities are called **spells**; they are abilities like any
other. A rank 6 caster has three. Like an adventurer's, they come with the rank
and stay at higher ranks, and **a plan holds at most one of each**.

- **Spells with a cooldown** follow the rules of [heavy strike](#heavy-strike):
  only the caster's own turns count, every game starts with them ready, a
  cancelled one doesn't start the cooldown, and the cooldown can be
  shortened (see [Ability upgrades](#ability-upgrades)).
- **Spells with charges** need a charge left when they are planned and when
  they are carried out. Casting one uses a charge; **a cancelled one doesn't**.
  With no charges left, the menu entry is greyed out with "No charges left".
  The details card shows the charges left of each spell; the caster's chip
  on the initiative track doesn't, to keep it short.
- **A spell with both** needs a charge and must be off cooldown.
- **A charge upgrade during a game** (see
  [Upgrades during a game](#upgrades-during-a-game)) also adds a charge to
  use right away, as a hit points upgrade adds hit points. (Proposed by
  Claude.)
- **The server checks** the rank, the cooldown, the charges, at most one per
  plan and the range when the plan comes in, as for every ability.

##### Fireball (rank 6)

- A fireball targets **any hex up to 4 hexes away**, counted in a straight
  line, from where the plan places the caster. The caster's own hex counts
  too. Range upgrades make it reach further, up to 6 hexes (issue #432).
- **It needs the looser line of sight of a [meteor](#meteor-rank-10)**:
  only walls, pillars, closed doors and created walls block it,
  **characters don't** (issue #430). So it can be thrown past the tank in
  front of the caster, for example through a narrow passage. Monsters don't
  block it either, as in [Line of sight](#line-of-sight).
- It hits **every monster on the target hex and the 6 hexes around it**, for
  the caster's full attack damage. The hits land at the same time; each kill
  gives XP as usual, and every monster hit is alerted.
- **No friendly fire**: characters in the area, the caster included, take
  no damage.
- **The target hex doesn't need a monster on it**: aiming between monsters
  is the point. It is **cancelled** if **no monster is in the area**, or the
  line of sight is blocked, when it is carried out.
- **1 action, 3 charges per game**, no cooldown.
- **Follow-up plans**: none, there is no single monster to keep targeting.
- **Planning**: the **"Fireball" entry** in the
  [action menu](#the-action-menu) of every hex in range, also when it is out
  of sight or has no monster in the area right now: that may change before
  the turn fires, and the preview shows whether it will go through.
- **On the map** a planned fireball is an arc to the target hex with a
  burst over the whole area. The preview shows which monsters it will hit;
  the log names it as a fireball.
- **The server checks** the distance when the plan comes in; the line of
  sight is checked when it is carried out, as for leap.
- **Upgrades**:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | +1 charge | 10 × *n*<sup>1.5</sup> | 10, 29, 52 | 3 upgrades (6 charges) |
  | +1 hex of range | 10 × (2*n* − 1) | 10, 30 | 2 upgrades (range 6) |

  A range upgrade bought during a game counts at once, as every upgrade
  does.
- **Watch in playtesting**: a fireball can hit 7 hexes for full damage, so
  the number of charges may need to go down. With the range upgrades it
  can do that from up to 6 hexes away, which makes it stronger still.

##### Recall (rank 6)

- Recall gives back **1 used charge of each spell with charges**: fireball,
  and from the ranks that have them, frost wave and meteor. A spell with all
  its charges gets nothing.
- It is **1 action** with a **cooldown of 4**.
- **Only while a monster is awake**: a monster that isn't asleep behind a
  closed door (see [Doors and sleeping rooms](#doors-and-sleeping-rooms))
  and isn't on guard (see [Guards and alert range](#guards-and-alert-range)).
  So it can't be used to fill up the charges in a cleared room before
  opening the next door.
  - **Planning**: what counts is whether a monster will be awake **when
    the recall fires**, going by everyone's current plans (the same
    preview that shows what will happen). So a recall can be planned when
    another character opens a door to a sleeping room before the caster's
    turn, or when the caster opens one earlier in the same plan. When the
    plans say no monster will be awake by then, the entry is greyed out
    with "No monsters awake", and the server refuses such a plan.
  - **When it is carried out**: if no monster is awake by then, for example
    because a fireball earlier in the plan killed the last one, or another
    player changed the plan that would have opened the door, it is
    cancelled, and its cooldown doesn't start.
- It is also **cancelled when no charge has been used** when it is carried
  out. The planner can't always know: a fireball earlier in the same plan
  may use one.
- **Planning**: the **"Recall" entry** in the action menu of the hex the
  plan leaves the caster on. It needs no target.
- **On the map** a planned recall is a ring on the caster's hex. The log
  says which charges came back.
- **Upgrades**: only the cooldown, **down to 1** like every other ability,
  priced as the caster's other cooldowns:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | Cooldown | 10 × *n*(*n* + 1) / 2 | 10, 30, 60 | 3 upgrades (cooldown 1) |

##### Focus (rank 6)

Added in issue #436, so every caster rank has it.

- Focus takes **1 turn off the remaining cooldown of each of the caster's
  other spells** that are on cooldown: recall, and from the ranks that have
  them, frost wave, teleport and create wall. A spell that is ready isn't
  affected: a cooldown doesn't go below 0. Spells without a cooldown
  (fireball, meteor) and charges aren't affected.
- It doesn't shorten its own cooldown.
- It shortens the cooldowns **running when it is carried out**, also one
  started earlier in the same plan, for example a teleport followed by a
  focus, with an action upgrade.
- **A spell it readies can be used in the same turn** (issue #447). A
  spell that shows "Ready in 1 turn" would wait one more turn; a focus
  takes that turn off, so the spell can be used **later in the same plan**,
  for example a focus followed by a teleport, with an action upgrade. A
  spell that shows "Ready in 2 turns" or more still waits in this turn,
  with 1 turn less to wait after it.
- **A spell can be used twice in one plan if its cooldown is low enough.**
  Normally a spell is used at most once per plan. But if the caster uses a
  spell and a focus later in the plan takes the cooldown that use started
  back to 0, the spell can be used once more after the focus. Example:
  teleport with its cooldown upgraded to 1, then focus, then teleport again,
  with 3 actions. With a cooldown of 2 or more it can't: the focus only
  takes it to 1. Spells without a cooldown (fireball, meteor) stay at once
  per plan.
  - A spell with charges still needs a charge left for each use.
  - Only actions **after** the focus benefit. A **cancelled focus** readies
    nothing, so the spell after it is cancelled as not ready.
  - The action menu takes a focus earlier in the plan into account, and the
    server accepts such a plan. Whether the focus really goes through shows
    in the preview.
- **1 action, cooldown 3**, no charges, no target.
- **Cancelled** if no other spell is on cooldown when it is carried out. A
  cancelled focus doesn't start its cooldown. It can be planned anyway: a
  spell earlier in the plan may start a cooldown, and the preview shows
  whether it will go through.
- **Planning**: the **"Focus" entry** in the action menu of the hex the plan
  leaves the caster on, like recall.
- **On the map** a planned focus is a ring on the caster's hex with four
  ticks pointing in, like a sight. The log says which cooldowns were
  shortened.
- **Upgrades**: only the cooldown, and **down to 0**, an exception to the
  floor of 1 (see [Ability upgrades](#ability-upgrades)). At cooldown 0
  it can be used **every turn**, still at most once per plan.

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | Cooldown | 10 × *n*(*n* + 1) / 2 | 10, 30, 60 | 3 upgrades (cooldown 0) |

- **Watch in playtesting**: focus together with recall could let a caster
  cycle its strong spells quickly. A fully upgraded caster that focuses
  every turn halves the waiting time of its other spells, at the cost of its
  whole action. With 2 or more actions it can use a spell it readies in the
  same turn, and with 3 actions and a cooldown upgraded to 1 it can use a
  spell twice per turn: a double teleport or a double recall (issue #447).

##### Frost wave (rank 7)

- The caster picks **one of the 6 hex directions**. The wave covers **3
  hexes in a straight line**, starting at the hex next to the caster, like
  the run of a [charge](#charge).
- **A wall, pillar, closed door or [created wall](#create-wall-rank-9)
  stops it**: the hexes from there on aren't hit. Characters and monsters
  don't stop it.
- **Every monster in it** takes the caster's full attack damage and is
  **frozen**: on its **next turn** it **can't move**, but it still attacks
  if a target is in its range. Its next turn is counted as for
  [stun](#stun). Every monster hit is alerted.
- **Freezes don't stack**: a monster frozen twice before its turn is still
  frozen for one turn. A stunned monster that is also frozen just skips its
  turn.
- **No friendly fire**, as for every spell.
- **Cancelled** if no monster is in the wave when it is carried out.
- **1 action, cooldown 4, 2 charges per game.**
- **Planning**: the **"Frost wave" entry** in the action menu of each of
  the 6 hexes next to the caster; the hex picks the direction.
- **On the map** a planned frost wave is a pale blue band along the hexes
  it covers, cut short where a wall stops it. A frozen monster says
  "(frozen)" on the track and in the details card. The preview shows it
  attacking but not moving; the log says who froze it.
- **Upgrades**:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | Cooldown | 10 × *n*(*n* + 1) / 2 | 10, 30, 60 | 3 upgrades (cooldown 1) |
  | +1 charge | 10 × *n*<sup>1.5</sup> | 10, 29 | 2 upgrades (4 charges) |
  | +1 length | 5 × *n*<sup>1.5</sup> | 5, 15 | 2 upgrades (5 hexes) |

##### Teleport (rank 8)

- Teleport targets a **free hex up to 5 hexes away**, counted in a straight
  line, from where the plan places the caster. **No line of sight is
  needed**: the caster can teleport past walls and monsters.
- **Free** means no wall, pillar, closed door, created wall, character or
  monster on it.
- **Not into a closed room**: the hex must be in a room the caster's room
  is open to, not behind a closed door. Otherwise the caster could skip
  the doors and stand among sleeping monsters. (Proposed by Claude.)
- It is **one action** and does no damage.
- **All or nothing**: if the hex is taken when it is carried out, it is
  cancelled and the caster stays where it is.
- **Planning**: the **"Teleport" entry** in the action menu of every hex in
  range, also when it is taken right now.
- **On the map** a planned teleport is a dotted arc to the hex. The preview,
  playback and log show the caster vanishing and appearing.
- **The server checks** the distance and the room when the plan comes in;
  the free hex is checked when it is carried out.
- **Upgrades**: only the cooldown, priced as the caster's other cooldowns
  (10, 30, 60).

##### Create wall (rank 9)

- The caster picks **one of the 6 hex directions**. A wall goes up on the
  **3 hexes in a straight line**, starting at the hex next to the caster,
  like frost wave.
- **A created wall blocks movement and line of sight**, for characters and
  monsters alike, just like a real wall. Monsters walk around it with the
  usual rules; a monster that can't reach anyone uses the rule for that
  (see [Monsters](#monsters)).
- **Only on free hexes**: a hex with a character or monster on it gets no
  wall, so the wall has a gap there. A real wall, pillar or closed door
  ends it, as for frost wave.
- It **lasts 3 of the caster's own turns**: it goes at the start of the
  caster's third turn after it was created. Those turns count also while
  the caster is off the map. A dead caster leaves the track and has no
  turns left to count, so **its wall goes when it dies** (issue #255).
- **Cancelled** if none of the 3 hexes is free when it is carried out.
- It is **one action** with a **cooldown of 5**.
- **Planning**: the **"Create wall" entry** in the action menu of each of
  the 6 hexes next to the caster; the hex picks the direction.
- **On the map** a created wall looks like a wall with a frosty or glowing
  edge and the turns left on it. The log says when it goes up and when it
  goes away.
- **Upgrades**: the cooldown, **down to 2**: 5 → 4 → 3 → 2, so at most 3
  upgrades, priced as the caster's other cooldowns (10, 30, 60). A wall is
  gone at the start of the turn the next one can be cast, so two of one
  caster's walls never stand at the same time. (Proposed by Claude.)
- **Watch in playtesting**: walling in an archer, or closing a corridor,
  may be very strong.

##### Meteor (rank 10)

- A meteor targets **any hex up to 6 hexes away**, counted in a straight
  line, from where the plan places the caster.
- **It needs a looser line of sight**: only walls, pillars, closed doors and
  created walls block it, **characters don't**, as for a fireball. So it can
  be cast over the heads of allies.
- It hits three rings, each monster once, at the same time:

  | Where | Damage |
  |---|---|
  | The target hex | **2 ×** attack damage |
  | The 6 hexes around it | attack damage |
  | The 12 hexes around those | **half** attack damage, rounded down |

  Line of sight only counts for the target hex, not for the hexes around
  it. Each kill gives XP as usual, and every monster hit is alerted.
- **No friendly fire**, as for every spell.
- **Cancelled** if no monster is in the area, or the line of sight is
  blocked, when it is carried out.
- **1 action, 1 charge per game**, no cooldown.
- **Planning, map and checks** as for fireball, with a bigger burst.
- **Upgrades**:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | +1 charge | 50 × *n*<sup>2</sup> | 50 | 1 upgrade (2 charges) |

##### Still to settle in playtesting

- **Proposed by Claude, not yet confirmed**: the upgrade prices and limits
  of fireball, frost wave and meteor, create wall's cooldown limit,
  teleport not reaching into closed rooms, and charge upgrades counting at
  once during a game.
- Whether fireball's 3 charges are too many, and whether recall makes them
  last too long.
- Whether 6 hit points is too fragile, now that monsters hit for 2 to 4 in
  the later dungeons.

#### Building it

Builds on the shared groundwork of issue #241, and on the per-class cost
formulas of the tank's class data (issue #243).

1. **Caster class data** (issue #250): base stats, cost formulas, half
   melee damage.
2. **Fireball** (issue #251): charges per game and area damage.
3. **Recall** (issue #252).
4. **Frost wave** (issue #253): the frozen monster.
5. **Teleport** (issue #254).
6. **Create wall** (issue #255): temporary walls.
7. **Meteor** (issue #256): the looser line of sight.

### The healer

Designed in issue #238. The healer is fast and fragile: it runs to whoever
needs it and heals them. All its abilities work on characters **next to
it**, or on itself; only group heal reaches further. It follows the shared
rules of [Advanced classes](#advanced-classes).

#### Stats and upgrade costs

- **Base stats**: **8 hit points** (an adventurer has 10), **2 hexes of
  movement** (see [Moving more than 1 hex](#moving-more-than-1-hex)) and
  **3 healing power**. Actions and attack damage are the same as an
  adventurer's: 1 action, 1 attack damage.
- **Healing power** is a stat only the healer has. Every heal uses it, as
  the caster's spells use attack damage: healing touch and group heal heal
  that much, renew lasts healing power + 3 turns, and ward's shield is
  healing power × 2. The details card and the character page show it.
- **Movement can't be upgraded**, as for every class.
- Its cost formulas (see [Upgrade points](#upgrade-points)). Healing power
  improves four abilities at once, so it isn't cheap; attack damage is as
  dear as the tank's:

  | Stat | Cost of the *n*-th upgrade | Costs of the first upgrades | Adventurer, for comparison |
  |---|---|---|---|
  | Hit points | 1 × *n* | 1, 2, 3, 4, ... | the same |
  | Attack damage | 8 × *n*<sup>1.6</sup> | 8, 25, 47, 74, ... | 5, 15, 26, 40, ... |
  | Actions | 20 × *n*<sup>2</sup> | 20, 80, 180, ... | the same |
  | Healing power | 5 × *n*<sup>1.6</sup> | 5, 16, 29, 46, ... | — |

#### New mechanics

The healer brings a few mechanics the game doesn't have yet. The other
advanced classes can reuse them.

- **Moving more than 1 hex** per move action, so the movement stat counts
  for the first time.
- **A stat of one class**: healing power.
- **Abilities that target a character**, not a hex.
- **Healing others**: the tank's [regen](#regen-rank-8) only heals the tank
  itself.
- **A shield**: ward takes damage before the hit points do.
- **Bringing back a dead character**, onto the map and the initiative
  track.

#### Moving more than 1 hex

- **A move action goes up to the character's movement in hexes**, along a
  free path: for the healer 1 or 2 hexes. Characters with a movement of 1
  move exactly as before.
- Like every move, the path can't go through walls, pillars, closed doors,
  created walls, characters or monsters.
- **When it is carried out**, the character takes the **shortest free path**
  at that moment, choosing between equally short ones as monsters do
  (clockwise, starting at straight up). If no free path is short enough, the
  move is **cancelled** and the character stays where it is: all or
  nothing, like a [charge](#charge). (Proposed by Claude.)
- **Planning**: the highlighted hexes are every hex the character can reach
  within its movement from where the plan places it. Tapping one plans one
  move action. The arrow follows the path.
- **The server checks** that a path of at most the movement exists when the
  plan comes in, ignoring characters and monsters, which may move; whether
  it is free is checked when it is carried out.

#### Abilities

| Rank | Ability | Kind |
|---|---|---|
| 6 | Healing touch | 1 action, cooldown 2 |
| 7 | Renew | 1 action, cooldown 4 |
| 8 | Ward | 1 action, cooldown 4 |
| 9 | Group heal | 1 action, cooldown 6 |
| 10 | Revive | 1 action, 1 charge per game |

Like an adventurer's, a healer's abilities come with its rank and stay at
higher ranks. The abilities with a cooldown follow the rules of
[heavy strike](#heavy-strike): only the healer's own turns count, every game
starts with them ready, a cancelled one doesn't start the cooldown, a plan
holds at most one of each, and the cooldown can be shortened (see
[Ability upgrades](#ability-upgrades)). Revive's charge works like the
caster's [charges per game](#spells). The server checks the rank, the
cooldown, the charges and at most one per plan, as for every ability.

**Rules for all its heals:**

- **A heal never goes above max hit points.** The preview and the log show
  the hit points actually healed, for example "Healer 2 heals Runner (Ann)
  for 3".
- **Healing touch, renew and ward target a character, not a hex.** Attacks
  target a hex because monsters move; a heal follows the ally it was meant
  for, also when that ally moved during its own turn. The target is a living
  player character of any player, or the healer itself.
- **The target must be next to the healer when it is carried out**, or be
  the healer itself. Otherwise it is cancelled, for example when the ally
  moved away or died first.
- **Planning**: the entries are in the [action menu](#the-action-menu) of
  the ally's hex, and of the hex the plan leaves the healer on for itself.
  The menu offers them on every hex next to the healer's planned position
  that a living character stands on now, **or that a living character's
  own plan leaves it on** (issue #451). Both plan the same heal on that
  character, so it can be planned like every other ability, on where the
  ally will be. When one hex fits more than one character (one stands
  there now, another's plan ends there), the menu has an entry for each,
  with the character's name.
- **On the map** a planned heal is a green arrow, with a plus at the tip,
  to **where the ally stands when the heal is carried out**, as the preview
  of everyone's plans says: after the ally's own moves when its turn comes
  first, else where it stands now. A heal on itself is a green ring on its
  own hex. The arrow shows the heal as cancelled only when it really fails
  then, for example when the ally's turn comes after the healer's and it
  isn't next to the healer yet. The preview shows the hit points after the
  heal.
- Healing gives no XP: kills already give XP to everyone.
- **Monsters notice**: they pick the character with the fewest hit points
  as a tie-break (see [Monsters](#monsters)), so a heal can change who they
  attack. The preview shows it, as for every other change.
- **No follow-up plans** after a heal.

##### Healing touch (rank 6)

- Heals **a character next to the healer, or the healer itself**, for its
  **healing power** (3 at base).
- **Cancelled if the target is at its max hit points** when it is carried
  out, so a heal planned just in case costs nothing. (Proposed by Claude.)
- **1 action, cooldown 2.**
- **Upgrades**: only the cooldown, and **down to 0** (issue #453), an
  exception to the floor of 1 (see [Ability upgrades](#ability-upgrades)):
  two upgrades, priced as other cooldowns (10, 40). At cooldown 0 the
  healer can use it **every turn**, still at most once per plan.

##### Renew (rank 7)

- Targets a character next to the healer, or the healer itself. At the
  **start of each of that character's next own turns**, it heals **1 hit
  point**, never above its max.
- It lasts **healing power + 3 turns**: 6 at base. The healing power when it
  is cast counts; a later upgrade doesn't change a renew that is running.
- **Renewing again doesn't stack**: it doesn't heal more per turn, but the
  count goes back to the full number of turns. It works next to a tank's
  regen: both heal.
- **Not cancelled at full hit points**: it can be cast before the fight.
  (Proposed by Claude.)
- A **dead** character doesn't heal, and dying ends renew.
- **1 action, cooldown 4.**
- **Showing it**: the details card and the character's chip show "renew"
  with the turns left. The log shows each heal, for example "Runner (Ann)
  renews 1 hit point".
- **Upgrades**: only the cooldown.

##### Ward (rank 8)

- Targets a character next to the healer, or the healer itself, and gives
  it a **shield of healing power × 2** (6 at base) until the **start of the
  healer's next turn**.
- **Every attack on the warded character hits the shield first**; damage
  the shield can't take goes to the hit points. When the shield is used up,
  the ward ends.
- With a tank's [block](#block-rank-6), block takes off its damage first and
  the shield takes the rest. An attack that [protect](#protect-rank-10)
  redirects to the tank uses the tank's shield, not the ally's.
- **Wards don't stack**: a new ward replaces the old one, with a full shield.
- **Not cancelled at full hit points**: a shield is useful on anyone.
  It is cancelled only if the target isn't next to the healer (or dead) when
  it is carried out.
- **1 action, cooldown 4.**
- **Showing it**: the details card and the chip show the shield left, for
  example "(ward 4)". The preview and the log show the absorbed damage, for
  example "Brute D hits Runner (Ann) for 1, 2 absorbed".
- **Upgrades**: only the cooldown.

##### Group heal (rank 9)

- Heals **every living player character on the map**, the healer included,
  for its **healing power**. No range and no line of sight are needed.
- **Cancelled if nobody is hurt** when it is carried out.
- **1 action, cooldown 6.**
- **Planning**: the **"Group heal" entry** in the action menu of the hex the
  plan leaves the healer on. It needs no target.
- **On the map** a planned group heal is a green ring on the healer's hex;
  the preview shows each character's hit points after it, and the log lists
  who was healed for how much.
- **Upgrades**: only the cooldown, but dear, because it can heal the whole
  party at once:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | Cooldown | 25 × *n*<sup>2</sup> | 25, 100, 225 | 3 upgrades (cooldown 3) |

- **Watch in playtesting**: with 6 characters it heals up to 18 hit points
  with one action.

##### Revive (rank 10)

- Brings back **a dead character** of any player, onto a **free hex next to
  the healer**, with **half its max hit points**, rounded up.
- **On the track** it gets its **old slot** back: its turn time in the cycle
  is still free, since a dead character leaves a gap (see
  [When a player dies](#when-a-player-dies)). It acts again from its next
  turn in that slot. **The monsters that moved to another player when it
  died stay there**: moving them back would be hard to follow.
- Its **cooldowns and charges** are as they were when it died: a dead
  character has no turns, so its cooldowns don't count down while it is dead.
  (Changed while building it, issue #264: the turns of a dead character
  aren't known to the rules.) What a dead character lost stays lost: renew,
  ward, protect and the like.
- A revived character that is alive at the end of the game rests the normal
  time, not the double time of a dead one (see [Resting](#resting)).
- **1 action, 1 charge per game.** It doesn't need a cooldown.
- **Cancelled** if the hex is taken, or the character isn't dead any more,
  when it is carried out.
- **Planning**: a **"Revive <name>" entry** in the action menu of every hex
  next to the healer's planned position, one for each dead character. The
  hex is where the character comes back. Greyed out with "No charges left"
  once it has been used, and left out while nobody is dead.
- **On the map** a planned revive is a dashed ring on the hex, labelled with
  the character, like a placement. The log says who was revived.
- **The server checks** the rank, the charge, that the hex is next to where
  the plan places the healer, and that the character is dead; whether the
  hex is free and the character still dead is checked when it is carried
  out.
- **Upgrades**:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | +1 charge | 50 × *n*<sup>2</sup> | 50 | 1 upgrade (2 charges) |

##### Still to settle in playtesting

- **Proposed by Claude, not yet confirmed**: the all-or-nothing rule for
  moves of 2 hexes, healing touch being cancelled at full hit points while
  renew and ward are not, the cost formulas, group heal's cooldown upgrades,
  and revive's half hit points and charge upgrade.
- Whether 8 hit points is too fragile, and whether moving 2 hexes makes it
  easy to run away from everything.
- Whether a healer makes the harder dungeons too easy, above all with group
  heal in a full party.

#### Building it

Builds on the shared groundwork of issue #241, on the per-class cost
formulas of the tank's class data (issue #243), and on the healing of regen
(issue #246).

1. **Healer class data** (issue #258): base stats, cost formulas, the
   healing power stat.
2. **Moving more than 1 hex** (issue #259): the movement stat counts.
3. **Healing touch** (issue #260): healing others, and abilities that
   target a character.
4. **Renew** (issue #261).
5. **Ward** (issue #262): the shield.
6. **Group heal** (issue #263).
7. **Revive** (issue #264): bringing a dead character back onto the map and
   the track.

### The ranger

Designed in issue #239. The ranger shoots from a distance: it hits monsters
2 or 3 hexes away, but **can't hit a monster next to it**. It stays behind
the others and has to keep its distance. It follows the shared rules of
[Advanced classes](#advanced-classes).

#### Stats and upgrade costs

- **Base stats**: **8 hit points** (an adventurer has 10) and a **range of
  2 to 3**. Actions, movement and attack damage are the same as an
  adventurer's: 1 action, 1 hex of movement, 1 attack damage.
- **Range** is a stat every character has (see
  [Ranged attacks for characters](#ranged-attacks-for-characters)). Only the
  ranger's can be upgraded: each upgrade adds 1 to its **longest** shot.
  Its shortest shot stays 2.
- Its cost formulas (see [Upgrade points](#upgrade-points)). Attack damage
  is a bit dearer than an adventurer's, since the ranger hits from safety:

  | Stat | Cost of the *n*-th upgrade | Costs of the first upgrades | Adventurer, for comparison |
  |---|---|---|---|
  | Hit points | 1 × *n* | 1, 2, 3, 4, ... | the same |
  | Attack damage | 6 × *n*<sup>1.5</sup> | 6, 17, 32, 48, ... | 5, 15, 26, 40, ... |
  | Actions | 20 × *n*<sup>2</sup> | 20, 80, 180, ... | the same |
  | Range | 15 × *n*<sup>2</sup> | 15, 60 (limit 2: range 2 to 5) | — |

#### New mechanics

The ranger brings a few mechanics the game doesn't have yet. Later classes
and monsters can reuse them.

- **Ranged attacks for characters**: the range stat, with a shortest and a
  longest distance, and line of sight from a character's side.
- **A trap**: something on a hex that goes off when a monster steps on it.

Its other abilities reuse what the caster brings: the **frozen** monster of
[frost wave](#frost-wave-rank-7), a **line** like frost wave's, and an
**area** like [fireball](#fireball-rank-6)'s.

#### Ranged attacks for characters

- **Every character has a range**: the shortest and the longest distance,
  in hexes in a straight line, at which its attacks hit. For every class
  but the ranger it is **1 to 1**: next to it, as before. The ranger's is
  **2 to 3**. The details card shows it for characters whose range isn't
  1, for example "Range 2–3".
- **A ranger's attack**, a **shot**, hits the monster on a hex **2 to 3
  hexes away** that is **in line of sight**, for its attack damage. It
  can't attack a hex next to it.
- **Line of sight** follows the rule of [Line of sight](#line-of-sight) with
  the sides swapped: a character's shot is blocked by **walls, pillars,
  closed doors, created walls and living monsters**; **characters don't
  block it**. So a ranger can shoot past the tank in front of it, as an
  archer shoots past the brutes in front of it, but a monster gives the
  ones behind it cover. The edge case along a border works the same way.
  (Proposed by Claude.)
- **An attack still targets a hex**, as every attack does: it hits the
  monster that stands there when the shot is carried out. It is
  **cancelled** if no living monster stands there, the hex is out of line
  of sight, or it is no longer 2 to 3 hexes from the ranger, for example
  because a monster stepped next to it.
- **Planning**:
  - **Tapping** a monster that the ranger can shoot from where the plan
    places it plans a shot. While the ranger is selected, those monsters
    are highlighted, as the hexes a ranged monster can hit are. A tap on a
    free neighbour still plans a move, so the common case is still one tap.
  - **Tapping a monster next to the ranger** plans nothing, apart from a
    short hint: "Too close to shoot".
  - The [action menu](#the-action-menu)'s **"Attack" entry** is on every
    hex 2 to 3 hexes away, also when it is out of sight or empty right now:
    that may change before the turn fires, and the preview shows whether
    the shot will go through. On a hex next to the ranger it is greyed out
    with "Too close: a ranger can't hit a monster next to it".
- **On the map** a planned shot is the attack arrow with a dashed shaft,
  like the archers' attacks in the monster preview. The preview and the
  log say the ranger "shoots".
- **Follow-up plans** (see
  [Keeping a monster targeted](#keeping-a-monster-targeted)) work as for
  any attack: shots at the hex the monster stands on. Like any shot, they
  are cancelled if it comes too close or goes out of sight.
- **The server checks** that the hex is within the range from where the
  plan places the ranger when the plan comes in. Line of sight and the
  monster are checked when it is carried out, as for fireball.
- **Security**: the target hex comes from the client, so the server never
  trusts it to be in range: a shot at a hex 10 hexes away is refused, even
  though the client's own menu would never offer it.

#### Abilities

| Rank | Ability | Kind |
|---|---|---|
| 6 | none: the ranged attack is enough | |
| 7 | Pinning shot | 1 action, cooldown 4 |
| 8 | Piercing shot | 1 action, cooldown 4 |
| 9 | Trap | 1 action, cooldown 5 |
| 10 | Volley | 1 action, cooldown 6 |

Like an adventurer's, a ranger's abilities come with its rank and stay at
higher ranks. They follow the rules of [heavy strike](#heavy-strike): only
the ranger's own turns count, every game starts with them ready, a cancelled
one doesn't start the cooldown, a plan holds at most one of each, and the
cooldown can be shortened (see [Ability upgrades](#ability-upgrades)). The
server checks the rank, the cooldown and at most one per plan, as for every
ability. **No ability hurts characters**: there is no friendly fire.

##### Pinning shot (rank 7)

- A shot, with the same range and line of sight as a normal one, for the
  ranger's attack damage. The monster is also **frozen**: on its next turn
  it can't move, but it still attacks a target in its range (see
  [frost wave](#frost-wave-rank-7), whose freezing rules it shares).
- **Cancelled** like a normal shot.
- **Follow-up plans**: it counts as an attack, so if the monster survives,
  the next plan starts out with shots at it.
- **Planning**: the **"Pinning shot" entry** in the action menu of the same
  hexes as Attack, greyed out with the reason on hexes next to the ranger.
- **On the map** a planned pinning shot is the shot arrow with a pale blue
  tip. The log says who pinned the monster; the monster says "(frozen)" as
  for frost wave.
- **Upgrades**: only the cooldown.

##### Piercing shot (rank 8)

- The ranger picks **one of the 6 hex directions**. The shot covers the
  hexes **2 to 6 hexes away** in that straight line. The hex next to the
  ranger isn't hit, as with any shot.
- **Every monster on those hexes** takes the ranger's attack damage. The
  hits land at the same time; each kill gives XP as usual, and every
  monster hit is alerted.
- **Monsters don't stop it**: that is the point. **A wall, pillar, closed
  door or created wall stops it**, as for frost wave.
- **Cancelled** if no monster is on those hexes when it is carried out.
- **Follow-up plans**: none, there is no single monster to keep targeting.
- **Planning**: the **"Piercing shot" entry** in the action menu of every
  hex 2 to 6 hexes away in a straight line; the hex picks the direction.
- **On the map** a planned piercing shot is a long red band along the hexes
  it covers, cut short where a wall stops it. The preview shows which
  monsters it will hit.
- **Upgrades**: the cooldown, and **+1 length** up to **8 hexes away**,
  priced like frost wave's length (5 × *n*<sup>1.5</sup>: 5, 15).
  (Proposed by Claude.)

##### Trap (rank 9)

- The ranger sets a trap on a **free hex next to it**. **Free** means no
  wall, pillar, closed door, created wall, character or monster on it.
- **The first monster that steps on it** sets it off: it takes **2 × the
  ranger's attack damage** and **loses the rest of its actions that turn**.
  It is alerted. The trap is then gone.
- **Monsters don't know about traps**: they walk with their usual rules and
  never step around one. That keeps them predictable, and the preview shows
  which monster will set it off.
- **Characters don't set it off** and can walk over it. A trap blocks
  nothing: not movement, not line of sight.
- It lasts **until it goes off or the game ends**. A ranger has **one trap
  at a time**: a new one replaces the old one.
- **Cancelled** if the hex is taken when it is carried out. A hex with
  another ranger's trap on it counts as taken: one trap per hex. (Added
  while building it, issue #270.)
- **Planning**: the **"Trap" entry** in the action menu of every hex next to
  the ranger's planned position, also when it is taken right now.
- **On the map** a trap is a small jagged mark on its hex, visible to
  everyone. The log says who set it and which monster set it off.
- **Upgrades**: only the cooldown.
- (Proposed by Claude: the damage, losing the rest of the turn, one trap at
  a time, and monsters not avoiding traps.)

##### Volley (rank 10)

- A volley targets **any hex 2 to 3 hexes away** (the ranger's range),
  **in line of sight**, as for a normal shot.
- It hits **every monster on the target hex and the 6 hexes around it**,
  for the ranger's attack damage, like a [fireball](#fireball-rank-6). The
  hexes around it may include monsters next to the ranger: the arrows come
  down from above. The hits land at the same time; each kill gives XP as
  usual, and every monster hit is alerted.
- **The target hex doesn't need a monster on it.** It is **cancelled** if no
  monster is in the area, or the target hex is out of range or line of
  sight, when it is carried out.
- **1 action, cooldown 6**, no charges.
- **Follow-up plans**: none.
- **Planning, map and checks** as for fireball, with arrows instead of fire.
- **Upgrades**: only the cooldown, but dear, like
  [group heal](#group-heal-rank-9)'s:

  | Upgrade | Cost of the *n*-th upgrade | Costs | Limit |
  |---|---|---|---|
  | Cooldown | 25 × *n*<sup>2</sup> | 25, 100, 225 | 3 upgrades (cooldown 3) |

##### Still to settle in playtesting

- **Proposed by Claude, not yet confirmed**: the cost formulas and the range
  upgrade, monsters blocking a character's line of sight, piercing shot's
  length, the trap's rules, and volley's cooldown and its upgrades.
- **Keeping its distance**: a monster moves 1 hex as the ranger does, so a
  ranger with 1 action can't step away and shoot in the same turn. Alone
  against a melee monster, it steps back, the monster follows, and it never
  shoots. It depends on the others to keep monsters off it (the tank's
  taunt, a frozen or pinned monster, its own trap). Whether that is fun or
  just frustrating is the first thing to find out.
- Whether 8 hit points is too fragile.

#### Building it

Builds on the shared groundwork of issue #241, on the per-class cost
formulas of the tank's class data (issue #243), and on the caster's frozen
monster (issue #253) and fireball area (issue #251).

1. **Ranger class data** (issue #266): base stats, cost formulas, the range
   stat and its upgrade.
2. **Ranged attacks for characters** (issue #267): shots, the swapped line
   of sight, and planning them.
3. **Pinning shot** (issue #268).
4. **Piercing shot** (issue #269).
5. **Trap** (issue #270): traps on the map.
6. **Volley** (issue #271).

### Getting more characters

- Every account starts with **three level 1, rank 1 adventurers** (issue
  #161; it was one before). Accounts made before got the two more.
- **Buying**: the player can buy an adventurer of **any rank, 1 to 5**.
  - **Each rank counts only its own purchases.** The first one of a rank
    costs its **base price**. Each purchase makes the next one of that rank
    cost **what was paid + the base price**.
  - **The price drops 10% a day** (issue #202): for each full 24 hours since
    the last purchase of that rank, the price is multiplied by 0.9, rounded
    to whole silver. It **never drops below the base price**. The drop is
    always worked out from the price right after the last purchase, so the
    rounding doesn't add up over the days.

    | Rank | 1 | 2 | 3 | 4 | 5 |
    |---|---|---|---|---|---|
    | Base price = 1st purchase | 10 | 90 | 450 | 1000 | 2,500 |
    | 2nd purchase, bought right away | 20 | 180 | 900 | 2,000 | 5,000 |
    | 2nd purchase, 1 day later | 18 | 162 | 810 | 1,800 | 4,500 |
    | 2nd purchase, 2 days later | 16 | 146 | 729 | 1,620 | 4,050 |

    Example, rank 2: buy one for 90, the next costs 180. Wait two days and
    buy it for 146; the next one then costs 146 + 90 = 236, and drops from
    there. Waiting pays off, but buying a lot in a short time gets
    expensive, as before.
  - **Only purchases count.** The starting character, reward characters and
    rank-ups never change a price, and buying one rank never changes the
    price of another, so the order of buying doesn't matter. Something
    meant to be good, like a reward, should never also make something
    more expensive.
  - The base prices are balance numbers, kept with the others in
    `shared/rules/advancement.ts`.
  - **A hero that finishes its job in the trading post lowers these
    prices**, and the lowered price stays until the next purchase of that
    rank (see [The trading post](#the-trading-post)). It can even go below
    the base price. The next purchase of that rank then costs what was
    actually paid + the base price, as always.
  - A bought adventurer starts at **level 1 with 0 XP and no upgrades**,
    like a ranked-up one, and gets the next character number. From rank 2
    it has the abilities of its rank (heavy strike, and from rank 3
    charge, from rank 4 cleave, at rank 5 stun).
  - Purchases weren't counted before this rule (issue #113), so for
    accounts from before it every count started at 0.
  - Before the daily drop (issue #202) the price was base price ×
    (purchases of that rank + 1). Accounts from before it kept that price,
    and it started dropping on the day of the update, since when the
    purchases were made wasn't stored.
- **Winning** a dungeon for the first time gives one (see
  [Rewards](#rewards)).
- **Recruiting**: a hero in the village's recruiting office recruits new
  adventurers of half its rank (see
  [The recruiting office](#the-recruiting-office)). Like rewards, recruits
  never change a price.

## The village

Planned in issue #235. Each building gets its own issue; this part holds
what they share. Built in this order: the basics with the woodcutter and
the quarry (#295), upgrading (#296), building new buildings with the
training house (#297), the medical bay and tavern (#298), the pub (#299)
and class bonuses (#300). Characters that aren't in a dungeon can work in the
village's **buildings**, which give the player resources or make other
characters better. Higher rank and level characters do better there.

### Getting the village

- The player gets the village by **winning Tessa's Lair** (the first boss
  dungeon) for the first time. It is a one-time reward of Tessa's Lair on
  **Normal** (see [Rewards](#rewards)), per player: Hard only unlocks once
  every dungeon is cleared on Normal, so the first win of Tessa's Lair is
  always on Normal.
- **Players who had won Tessa's Lair before the village existed** got it
  when it went live (issue #295).
- It starts with two buildings, the **woodcutter** and the **quarry**, both
  at **level 1**. The other buildings have to be **built** first.

### Resources

- The village brings two new resources: **wood** (from the woodcutter) and
  **stone** (from the quarry). Like silver, they are stored **on the
  account**, not per character, and shown next to the silver total.
- They also come with every dungeon win (see [Rewards](#rewards)).
- They are used to **build** and **upgrade** buildings.

### Working in a building

- A building has **slots**: each slot holds one character. A higher
  building level can open more slots.
- **Only an available character can be slotted**: not one that is resting,
  healing, or in a party or game.
- **A working character is busy**: it can't go into a dungeon, just like a
  resting one. In the character picker and on the character list and screen it
  shows **where it works and when it is done**, for example
  "Woodcutter · done at 21:40". The character filters get a **Working**
  status (see [Character filters](#character-filters)). It can still be
  renamed, upgraded and reset, like a resting character, but it **can't be
  used up** for a rank-up or an advanced class until it is out of the
  building: its job would be lost.
- **A job has a fixed length**, decided per building. It ends by itself.
- **The player can take a character out early.** Each building decides
  whether that gives a **partial reward**, and how much. The only exception
  is the pub (see [The pub](#the-pub)). The market gives nothing for an
  early exit, but gives back what it was selling (see
  [The market](#the-market)).
- **When a character leaves a building**, at the end of its job or taken
  out early, it **rests** for its normal rest time (see
  [Resting](#resting)), just like after a dungeon.
- Like resting, it is **real time**: it goes on while the player is offline
  and while the server is down.
- **The server decides everything**: it stores when a job started, and works
  out the reward from that. The client never reports that a job is done.

### The village page

Built with issue #295. Split into an overview and a screen per building to
put less text on one screen, like the lobby's choosing screens (issue #160).

- With the village, the bar at the top shows the player's **wood and
  stone** next to their silver, and the **Village tab** appears (see
  [The main menu](#the-main-menu)).
- **Two kinds of screens**, each with its own address so the browser's or
  phone's back button works:
  - **The village overview**: the wood and stone, and a small **tile per
    building**, to see at a glance what is going on.
  - **A building screen** per building: who works there, putting
    characters to work, taking them out and upgrading.
- **Short wording everywhere**: numbers and short forms instead of full
  sentences, such as "Lv 3/5", "6 wood/h", "done 21:40".
- Both follow by themselves when a job is done or has finished another
  hour.

#### The overview

- **A tile per built building**: its name, its level out of its max level
  ("Lv 3/5"; none for a building that can't be upgraded), its **slots as
  dots** (● in use, ○ free) and **one status line**:
  - what it gives now, such as "+18 wood/h", "Healing ×4", "prices −4% at
    21:40", or when the next job is done;
  - "idle" when nobody is in it.
- A tile with a **free slot** is marked ("1 slot free"), so the buildings
  that need the player stand out.
- Tapping a tile opens the building screen.
- **Buildings not built yet** are in a section **"Build new buildings"**
  at the bottom, **folded shut** by default. Each has its one short line on
  what it is for, and a **Build** button with its cost, greyed out when the
  player can't afford it (issue #297).

#### A building screen

- At the top: the name, the level ("Lv 3/5") and the slots as dots, and a
  **link to the building's part of the game guide**. The one short line on
  what it is for is only on unbuilt buildings: the details, such as what a
  job earns per rank and what the levels cost, are in the game guide
  (issue #315).
- **One compact row per character at work**, such as
  "Bram · 6 wood/h · 12 so far · done 21:40", with a **Take out** button.
  Taking it out asks first, and says what it keeps and how long it will
  rest. The buildings below say what their row shows.
- With a free slot, a **dropdown of the characters that can work now**
  (best first), each with how long the job would take and what it would
  earn, in short forms too, and a **Start working** button.
- An **Upgrade** button with the next level and its cost, such as
  "Upgrade to Lv 4: 300 stone, 100 wood, 75 silver" (issue #296), greyed
  out when the player can't afford it. At the max level there is **no
  Upgrade button**.

### Building and upgrading

- **Upgrading a building** costs resources, and can also cost **silver**.
  The cost is decided **per building and per level**.
- **What an upgrade gives** is also decided per building. Most buildings
  only get **more slots**.
- **Building** a new one costs resources and/or silver, decided per
  building.
- Costs, slots and job lengths are balance numbers, kept as data like the
  other rules in `shared/rules/`.

### The buildings

- **Woodcutter**: a job lasts **1 hour per level of the character**, and
  gives **1 wood per rank** of the character **for every full hour** it
  works. A rank 2, level 10 character works 10 hours for 20 wood, so a
  higher level means a longer job, never less wood per hour. An advanced
  class has rank 6 to 10 (issue #328, #389): a rank 6, level 10 tank works
  10 hours for 10 × 6 = 60 wood.
  A job that was already running keeps the rate it started with. Taken out
  early, it keeps the wood of the full hours it worked. Each building level
  opens one more slot, up to **level 5**. Upgrading costs mostly stone,
  the quarry's resource, so the two buildings need each other.
- **Quarry**: the same as the woodcutter, but for **stone**, and upgrading
  it costs mostly wood.

  The upgrade costs of the woodcutter and the quarry (issue #296):

  | Upgrade to | Woodcutter | Quarry |
  |---|---|---|
  | Level 2 | 25 stone | 25 wood |
  | Level 3 | 100 stone, 40 wood, 25 silver | 100 wood, 40 stone, 25 silver |
  | Level 4 | 300 stone, 100 wood, 75 silver | 300 wood, 100 stone, 75 silver |
  | Level 5 | 1000 stone, 500 wood, 150 silver | 1000 wood, 500 stone, 150 silver |
- **Training house**: slotted characters **gain XP** over time. One
  **trainer** slot holds a character that makes training go faster for
  lower-ranked characters. See [The training house](#the-training-house).
- **Medical bay**: while a character is slotted, **healing** (see
  [Resting](#resting)) goes faster for all the player's characters. One
  slot, **can't be upgraded**. See
  [The medical bay and the tavern](#the-medical-bay-and-the-tavern).
- **Tavern**: the same for **resting**.
- **Pub**: cuts the rest of one character **at once**, by putting another
  character, **of any rank**, in the pub for as long as the rest it cut. See [The pub](#the-pub).
- **Market**: a character **sells wood or stone for silver**. The silver
  only comes if it stays the full time. See [The market](#the-market).
- **Trading post**: a character that finishes its job **lowers the price
  of buying an adventurer**, and the lowered price stays. Each level one
  more slot. See [The trading post](#the-trading-post).
- **Recruiting office**: a hero that finishes its job **recruits one or
  two new adventurers of half its rank**. Each level one more slot. See
  [The recruiting office](#the-recruiting-office).

The details and numbers of each building are decided in its own issue.

### The training house

Issue #297. The first building that has to be built.

- **Training slots**: a slotted character gains **10 XP for every full
  hour** it trains, at every building level. Like any XP, it stops at the
  character's max level (see [Levels](#levels)). A character already at
  its max level can't start training: it would gain nothing.
- **A trainee's job lasts 24 hours**, whatever the character's rank or
  level: 240 XP before the trainer's bonus. Taken out early, the character
  keeps the XP of the full hours it trained. Either way it then **rests**
  as usual.
- **A trainee leaves as soon as it reaches its max level** (issue #321),
  instead of staying the full 24 hours for nothing, and starts its rest
  then. The moment is worked out as at the end of a job (10 XP for each
  full hour, the trainer's bonus exactly, rounded up), and again whenever
  a trainer comes or goes.
- **The trainer slot** holds one character that gains **no XP** itself. It
  makes training faster for every slotted character it can train, by
  **+100% per rank of difference**: a rank 4 trainer gives a rank 3 ×2
  (20 XP an hour) and a rank 2 ×3 (30 XP an hour). Characters of the same
  or a higher rank train at the normal speed.
- **The trainer stays 1 hour per level** of its own: a level 12 trainer
  stays 12 hours. It rests afterwards or when taken out early, like any
  worker. So a higher level trains for longer, a higher rank trains faster.
- **The trainer's bonus counts per stretch** of time that a trainer and a
  trainee are there together. When a trainer comes or goes, the server
  first credits every trainee with the bonus of the stretch so far; from
  then on it counts at the new speed. So a trainer slotted for the last
  minute only speeds up that minute, not the whole job.
  - A stretch that **ends by time**, because the trainer's or the
    trainee's job ran out, counts **as exactly as possible, rounded up**:
    20 minutes at a bonus of 20 XP an hour gives 7 XP.
  - A stretch that ends because **the player took the trainer or the
    trainee out** counts only its **full hours**, like any job taken out
    early.
- **On its building screen** it has the trainer slot, then the training
  slots. Each trainee shows its XP an hour, with the trainer's speed-up
  (for example "30 XP/h (×3)"), and the XP it would keep if taken
  out now.
- **An advanced class has rank 6 to 10**, higher than every adventurer.
  So:
  - an advanced class trainer speeds up **adventurers of every rank**, and
    **its own class** of a lower rank. A rank 8 tank trains adventurers and
    rank 6 or 7 tanks, but not a caster.
  - an **advanced class trainee** is only sped up by a higher rank of its
    own class. An adventurer never speeds it up.

  | Trainer → trainee | Speed |
  |---|---|
  | Adventurer rank 2 → adventurer rank 1 | ×2 |
  | Adventurer rank 4 → adventurer rank 2 | ×3 |
  | Tank rank 6 → adventurer rank 5 | ×2 |
  | Tank rank 10 → adventurer rank 1 | ×10 |
  | Tank rank 10 → tank rank 6 | ×5 |
  | Caster rank 10 → tank rank 6 | ×1 |

- **Building and upgrading**: building it gives **level 1**; it goes up to
  **level 4**. Each level opens **one more training slot** (1 to 4); there
  is always one trainer slot. The costs are about those of the woodcutter's
  levels 2 to 5, split between wood and stone:

  | Level | Cost |
  |---|---|
  | 1 (build) | 15 wood, 15 stone |
  | 2 | 70 wood, 70 stone, 25 silver |
  | 3 | 200 wood, 200 stone, 75 silver |
  | 4 | 750 wood, 750 stone, 150 silver |

- **How long it takes**, from 0 XP to the max level, at 10 XP an hour
  (with the best trainer staying all the time):

  | Character | XP to max | No trainer | Best trainer |
  |---|---|---|---|
  | Adventurer rank 1 | 225 | 23 hours | 3 hours (×10) |
  | Adventurer rank 3 | 1,700 | 170 hours | 22 hours (×8) |
  | Adventurer rank 5 | 4,175 | 418 hours | 70 hours (×6) |
  | Advanced class rank 6 | 1,900 | 190 hours | 38 hours (×5) |
  | Advanced class rank 10 | 17,700 | 1,770 hours | 1,770 hours (none) |

### The medical bay and the tavern

Issue #298.

- **One slot each**, and they **can't be upgraded**. With nobody in it, the
  building does nothing.
- **The hero** in the medical bay makes **healing** go faster for all the
  player's characters, the one in the tavern **resting**: **+100% per
  rank** of the hero, so a rank 1 hero gives ×2 (half the time) and a rank
  3 hero ×4. An advanced class has rank 6 to 10: a rank 6 tank gives ×7,
  a rank 10 tank ×11.
- **The hero stays 1 hour per level**, like the trainer. It earns nothing,
  so taken out early it keeps nothing. Either way it then **rests** as
  usual.
- **Rests that are running already are sped up too**, and so are rests that
  will start after a village job. The speed-up counts per stretch, like the
  trainer's bonus: when a hero comes or is taken out, what is left of every
  healing and resting goes on at the new speed. A hero slotted for the last
  minute only speeds up that minute.
- **The "ready at" times** on the character page and in the character
  picker take the speed-up into account, also the moment the hero's
  job ends: after that, at the normal speed. Taking the hero out early
  moves them again.
- **On its building screen** it shows the speed-up now (for example
  "Healing ×4 now"), the hero with when it is done, and with a free slot
  the dropdown, where each character says the speed-up it would give.
- **Building costs**:

  | Building | Cost |
  |---|---|
  | Medical bay | 500 wood, 1000 stone, 250 silver |
  | Tavern | 1000 wood, 500 stone, 250 silver |

### The pub

Issue #299.

- **A character in the pub cuts the rest of another character at once**,
  by **its own level × rank minutes**: a rank 3, level 15 character cuts
  45 minutes. A rank 6, level 10 tank cuts 10 × 6 = 60 minutes.
- **Only resting is cut, never healing.** A character that is still
  healing can't have its rest cut; it can once it is resting.
- **Any rank can cut any rest** (issue #362): a rank 3 character can cut
  the rest of a rank 5 one. A lower rank just cuts less, since the cut is
  its own level × rank.
- **It stays in the pub as long as the rest it cut**: the time of the cut,
  or, when the rest had less time left, only that time. A rank 3, level 15
  character that cuts a rest with 20 minutes left takes all of it, and
  stays 20 minutes. It shows as **Working**, like in the other buildings,
  and **rests normally** when it leaves.
- **It can't be taken out early**: the cut has been given already, so the
  pub has no **Take out** button.
- **On its building screen** it shows who is in the pub and when they
  are done. A free slot has two dropdowns: first **whose rest to cut**
  (only characters that are resting, not healing), then **who goes to the
  pub** (every character that is free), each
  saying how much it would cut. Starting asks first, and says how much rest
  is cut and how long the character stays.
- **Building and upgrading**: building it gives **level 1**; it goes up to
  **level 4**. Each level opens **one more slot** (1 to 4), so more rests
  can be cut at the same time.

  | Level | Cost |
  |---|---|
  | 1 (build) | 100 wood, 100 stone, 50 silver |
  | 2 | 300 wood, 300 stone, 100 silver |
  | 3 | 750 wood, 750 stone, 150 silver |
  | 4 | 1500 wood, 1500 stone, 250 silver |

### The market

Issue #324.

- **A character in the market sells wood or stone for silver.** The player
  chooses which one. It sells **as much as its level**: a level 10
  character sells 10 wood.
- **The resource is taken at once**, when the character goes in. The player
  must have enough of it.
- **It gives 1 silver per resource per rank** of the character: a rank 3,
  level 10 character sells 10 wood for 30 silver. A rank 6, level 10 tank
  sells 10 wood for 10 × 6 = 60 silver.
- **It stays 15 minutes × rank × level**: the rank 3, level 10 character
  stays 7.5 hours, the rank 6, level 10 tank 15 hours. It shows as **Working**, like in the other buildings,
  and **rests normally** when it leaves.
- **The silver only comes when it stays the full time.** It **can be
  taken out early**, but then it gives **no silver**, and the wood or stone
  it was selling **is given back**.
- **On its building screen** it shows who is selling what, for how much
  silver, and when they are done. A free slot has two dropdowns: first
  **what to sell** (wood or stone, with how much the player has), then
  **who goes to the market** (only free characters, and only those that
  would sell no more than the player has), each saying how much it sells,
  for how much silver and how long it takes. Starting asks first.
- **Building and upgrading**: the same as the pub. Building it gives
  **level 1**; it goes up to **level 4**. Each level opens **one more
  slot** (1 to 4).

  | Level | Cost |
  |---|---|
  | 1 (build) | 100 wood, 100 stone, 50 silver |
  | 2 | 300 wood, 300 stone, 100 silver |
  | 3 | 750 wood, 750 stone, 150 silver |
  | 4 | 1500 wood, 1500 stone, 250 silver |

### The trading post

Issue #325 built the first version: one slot, and the prices were lowered
only while a hero was slotted. Issue #339 changed it: the building got
**levels with more slots**, and the discount comes **when a hero finishes
its job**, and stays.

- **Building and upgrading**: the same as the pub and the market. Building
  it gives **level 1**; it goes up to **level 4**. Each level opens **one
  more slot** (1 to 4). With nobody in it, the building does nothing.

  | Level | Cost |
  |---|---|
  | 1 (build) | 150 wood, 150 stone, 50 silver |
  | 2 | 300 wood, 300 stone, 100 silver |
  | 3 | 750 wood, 750 stone, 150 silver |
  | 4 | 1500 wood, 1500 stone, 250 silver |

- **The hero stays 30 minutes per level**, half as long as in the medical
  bay (issue #353; it was 1 hour). Either way it then **rests** as usual.
- **When a hero finishes its full job, it lowers the prices** of **buying
  an adventurer** on the character page, of every rank, by **0.2% per
  level** of the hero (issue #353; it was 0.1%): a level 20 hero takes 4%
  off. It is taken off the
  price as it is at that moment, after the daily drop (see
  [Getting more characters](#getting-more-characters)). **Taken out
  early, it lowers nothing**: like the market's silver, it only comes if
  the hero stays the full time. The discount is the one of the level it
  went in with: losing a level to a reset while it is there changes
  nothing.
- **The lowered price stays**, like the daily drop: the 10% a day goes on
  from the lowered price. It lasts until the next purchase of that rank.
- **A price can go below the base price**, down to the floor below. A
  price the trading post took below the base price **stays there**: the
  daily drop never pushes a price back up to the base price. A rank that
  has never been bought gets lowered too.
- **A floor for each hero**: a hero never takes a price more than **5% per
  rank of that hero below the base price** of that rank: a rank 2
  adventurer can take a price down to 90% of the base price, a rank 6 tank
  down to 70%. A price already at or below a hero's floor is left
  as it is by that hero.
- **Each finished job lowers the prices again**, from where they are then.
  Two heroes give two discounts one after the other, each limited by its
  own floor. So with the building in use, the prices keep going down, a
  little each time, until they reach the floor of the heroes used.
- **The end result is rounded up** to whole silver: 90 silver − 4% = 86.4,
  so 87.
- **A purchase works as always**: the price paid is the lowered one, and
  the **next purchase of that rank costs what was paid + the base price**.
  So the discount also makes the next purchases of that rank a little
  cheaper, but the rest of it is used up.
- **When several things happen close together**, they count in the order
  they happened: a hero that finished before a purchase lowered the price
  of that purchase, even if the game only works out the end of its job
  later.
- **On its building screen** it shows the heroes in it with when each
  is done and how much it will lower the prices, and with a free slot the
  dropdown, where each character says how much it would lower the prices.
  On the buying screen (see [The character page](#the-character-page)) the
  prices are the lowered ones, with a line
  saying which heroes are working in the trading post and will lower them
  when they are done.
- **Still to settle in playtesting**: with today's max levels a single
  hero takes at most 2% (a rank 1 adventurer, max level 10) to 12% (a rank
  5 advanced class) off. Since the discounts add up over time, the floor
  does matter: it is what stops the prices going down for good. Issue #353
  doubled the discount and halved the job but kept the floor, so the
  prices now reach it sooner.

### The recruiting office

Issues #358, #397 and #427. Rank-ups and advanced classes use up a lot of
characters, and buying them and dungeon rewards don't give enough: the
recruiting office is another way to get new ones.

- **Any hero of rank 2 or higher can work here** (issue #427). A rank 1
  can't: half of its rank, rounded down, is 0, so it would recruit no one.
  The server refuses it, and the dropdown doesn't list it. (Before issue
  #397 only rank 3 or higher could; from #397 to #427 every rank could.)
- **When the hero finishes its full job**, the player gets new **level 1
  adventurers of half the hero's rank, rounded down** (issue #427). **Two**
  when the half had to be rounded down (an odd rank), **one** when it
  didn't (an even rank). So a higher rank never recruits less than a lower
  rank that gives recruits of the same rank:

  | Hero | Recruits |
  |---|---|
  | Adventurer rank 1 | can't work here |
  | Adventurer rank 2 | 1 × rank 1 |
  | Adventurer rank 3 | 2 × rank 1 |
  | Adventurer rank 4 | 1 × rank 2 |
  | Adventurer rank 5 | 2 × rank 2 |
  | Tank rank 6 | 1 × rank 3 |
  | Tank rank 7 | 2 × rank 3 |
  | Tank rank 10 | 1 × rank 5 |

  Half of rank 10 is rank 5, so the recruits are always adventurers. They
  are like any other new character of their rank: level 1, 0 XP, no
  upgrades, the next character numbers and a default name, and no rest.
- **Jobs that were running when a rule changed keep their numbers.** One
  started under issue #397 (half the rank rounded up: one when rounded, two
  when not, also for a rank 1) recruits what it would have then. Before
  issue #397 the hero recruited one rank 1 adventurer for each rank above
  rank 2; such a job keeps its old number and recruits rank 1.
- **The hero stays 7 days ÷ its level**: level 1 stays 7 days, level 10
  16.8 hours, level 28 6 hours. It shows as **Working**, and **rests
  normally** when it leaves.
- **Taken out early, it recruits no one**, like the trading post.
- **The number and rank of the recruits are the ones it went in with**, as
  for every job.
- **On its building screen** it shows each hero with how many
  adventurers of which rank it will recruit and when it is done. With a
  free slot, the dropdown lists every free character, each saying how many
  of which rank and how long it takes.
- **Building and upgrading**: building it gives **level 1**; it goes up to
  **level 4**. Each level opens **one more slot** (1 to 4).

  | Level | Cost |
  |---|---|
  | 1 (build) | 125 wood, 75 stone, 50 silver |
  | 2 | 400 wood, 200 stone, 100 silver |
  | 3 | 1000 wood, 500 stone, 150 silver |
  | 4 | 2000 wood, 1000 stone, 250 silver |

### Class bonuses

Issue #300. Some advanced classes get a **bonus in one building**:

| Class | Building | Bonus |
|---|---|---|
| Tank | Quarry | +50% stone an hour |
| Ranger | Woodcutter | +50% wood an hour |
| Healer | Medical bay | +50% speed-up of healing |
| Caster | Training house, **as trainer only** | +50% speed-up of training |
| Adventurer | none | |

- **One kind of bonus**: it makes **what the hero gives** in that building
  50% bigger. It never
  changes how long a job lasts.
  - In the **woodcutter** and the **quarry**: the wood or stone an hour. A
    rank 6 tank earns 9 stone an hour instead of 6.
  - In the **medical bay** and as **trainer**: only the **speed-up**, not
    the normal speed. A rank 6 healer gives +600% × 1.5 = +900%, so ×10
    instead of ×7. A rank 6 caster training a rank 1 adventurer (5 ranks of
    difference) gives +750%, rounded up to +800%, so ×9 instead of ×6.
  - The trainer rules don't change: a caster still only trains adventurers
    and lower-ranked casters. A **trainee** never gets a bonus.
- So the medical bay needs **no extra slot or a different kind of bonus**:
  the healer simply gives a bigger speed-up.
- **Rounded up**, in the player's favour, so the numbers stay whole: a rank
  7 tank earns 10.5, so **11 stone an hour**.
- **Only in its own building**: a healer in the tavern or a tank in the
  woodcutter works as any other character of its rank.
- **A job that is already running keeps the rate it started with**, as for
  every job.
- **On the building screen** the hero's row and its entry in the dropdown
  say so, for example "(+50%, tank bonus)", and the numbers shown include
  the bonus. The game guide has a table of the bonuses.
- The bonuses are **data per class and building** in `shared/rules/`, so
  balancing them needs no code change.

## The main menu

Added after playtesters found the menus around the game hard to follow,
while the game itself was fine. The cause: the character is what a player
cares about most outside a dungeon, but what they could do with one was
spread over three places that didn't point to each other (choosing in the
lobby, upgrading on the character page, working in the village), and the
main areas of the game were small text links.

- **Four tabs at the top of every screen** after logging in, so the player
  always sees what the game has and where they are:
  - **Play**: "Find a game", the party, or the running game (see
    [Parties and the lobby](#parties-and-the-lobby));
  - **Characters**: the character list (see
    [The character page](#the-character-page));
  - **Village**: only once the player has the village (see
    [The village](#the-village));
  - **Guide**: the game guide (see [The game guide](#the-game-guide)).
- **The current tab is marked**, also on the screens under it (a
  character's screen is under Characters, a building screen under Village).
- **Play always goes back to where the player is**: "Find a game" when
  they aren't in a game, otherwise their party or their running game.
- Next to the tabs: the player's display name, silver (and wood and stone
  with the village), and "Log out".
- On a phone the tabs fit in one row, with short labels.
- **Rule for later screens**: where a character shows up with something to
  do on it (upgrade points to spend, for example), it links to that
  character's screen, and "Back" returns to where the player came from.

## Parties and the lobby

- Players form a party before the game starts. The lobby has two main
  screens, under the **Play** tab, named so players can tell at a glance
  where they are (the code still calls them all the lobby):
  - **"Find a game"**: a simple list of the open games, with the "Create a
    game" button. **No character choice here**: a short line says that
    characters are chosen in the party, and that the best one to bring is
    put in by default (see [Characters](#characters)).
  - **"Party"**: the player's own game before the start, made to look like
    a room getting ready for a game: the chosen dungeon and difficulty
    large at the top, with a **"Change dungeon"** button under it (only
    for the host), the **players line**, the **list of places** (below),
    and a large **"Start the game"** button for the host, with a smaller
    "Leave" under it.
- **The players line**: one short line above the list of places with every
  player's name, a "Host" tag for the host and "Offline" for a player who
  is offline, and for the host a **"Remove"** button next to every other
  player's name (see [Private games](#private-games)). It lists people,
  not characters: the characters are all in the list of places.
- **The list of places** (issue #387 put slots on the player's own card;
  this merges them with the turn order, which listed the same characters
  a second time). Its heading says how many places are filled, like
  "Party · 3 of 4 places". It has **one row per place in the dungeon** (4,
  or 6 for the 6-character dungeons), so it shows at a glance how big the
  party can get:
  - **Filled rows first, in the turn order** (see
    [Setting up the track](#setting-up-the-track)), numbered 1, 2, 3, ...
    Each shows the character's name, class, rank and level, its
    **player's name**, and its XP percentage (see
    [Diminishing returns](#diminishing-returns)). The player's own rows are
    lightly marked, so they stand out from the others'.
  - **For the host**, every filled row has the drag handle and the up and
    down buttons to change the order, as before.
  - **The player's own filled rows** can be tapped to open the character
    picker for that character (to swap it or take it out), and show its
    **unspent upgrade points** when it has any ("4 points to spend"), as a
    link to the character's screen, whose "Back" returns to the party.
  - Then **"+ Add a character"** rows: as many as the player can still
    add, which is up to their 3 as long as the dungeon has places left.
    Each opens the character picker to add one.
  - Then **"Room for another player"** rows, greyed out: the places left
    that only another player can fill, because the player already brings
    3 or the dungeon's places run out first. Every empty place is one of
    these two kinds, so there is no "no room" row: a place is a
    character, a place the player can fill, or a place for someone else.
  - **One hint under the list**, only when it has a "Room for another
    player" row: *"Other players can join this game from Find a game."*
    (with the password, for a private game). Once, not on every row, so
    the rows stay short. It makes clear that the game is meant, and
    better, for playing together.
  - Other players see the same list: the filled rows of everyone, and the
    empty places as "Room for another player" from their own point of
    view (their own "+ Add a character" rows, if they can still add).
- **Choosing happens on separate screens** (issue #160), so the main screens
  stay short and show only what is chosen:
  - **"Choose a dungeon"** (only the host, from the party): the difficulty
    buttons and the dungeon map (see below). Choosing a difficulty stays on
    the screen; choosing a dungeon goes back to the party.
  - **The character picker** (from an own row or a "+ Add a character" row
    in the list of places): the characters that can go there, with the
    [character filters](#character-filters) and each one's upgrade points.
    **Tapping one puts it in the party** and goes back to it; from a filled
    row it **swaps** the two, in the same place in the turn order, so
    switching works also when the party is full (as issue #331 did for a
    party with room for 1). From a filled row the picker also has a
    **"Take out"** button, except for the player's last character: a
    player always brings at least 1.
    Resting and working characters and characters still in a game the
    player left (issue #195) are shown greyed out with the reason ("still
    in a game"). In a party every change counts right away, as before.
    "Back" goes back to the party without a change.
- Each has its own address, so **the browser's or phone's back button**
    closes it. A choice screen that no longer fits, for example because
    the game started or the player is no longer the host, shows the main
    screen instead.
- **"Find a game" lists the open games** (not started yet) with their players,
  and updates live. Any logged-in player can **create** a game, or **join** or
  **leave** an open one.
- **The player who created the game starts it**, also when playing solo. If
  they leave before the start, the next player who joined takes over; the
  last player to leave removes the game.
- **The host chooses the turn duration in the party** (issue #372), from a
  list under the dungeon. A new game starts with **the turn duration the
  host's last game started with, remembered per device** (in the browser;
  issue #399), or Normal when there is none (see Turns). Only the start
  counts: changing the turn duration during a game doesn't change the next
  game's. The other players see it in the dungeon's details, and the open games list
  shows it too, so players know what they join. The host can also change it
  during the game (see Turns).
- **The host chooses the dungeon and the difficulty**; everyone sees the
  choice live. **Everyone's progress counts** (issue #156): the host can
  only choose a dungeon and difficulty **every player in the party** can
  play (see [Unlocking dungeons](#unlocking-dungeons)), and a player can
  only **join** a game whose dungeon and difficulty they can play
  themselves. On "Find a game", the "Join" button of a game the player
  can't play is disabled and says so.
- The choice is made on a **dungeon map** on "Choose a dungeon": the
  dungeons in their fixed order, each marked as cleared, next to clear, or
  locked, for the host on the chosen difficulty. A dungeon the host could
  play but someone else in the party can't is locked too, and **says for
  whom** ("Locked for Ben"); so is a difficulty that isn't unlocked for
  everyone. For this, the players in a party can see each other's
  progress. The exact look is decided by trying it out.
- **Each dungeon shows a picture of its map** (issue #341): on the
  "Party" screen, for everyone, under the chosen dungeon and difficulty,
  and as a small thumbnail in each dungeon's button on "Choose a dungeon".
  It shows the map as it is at the start of a game: the hexes, the start
  hexes and the closed doors in the same colours as in the game, and the
  monsters where they stand, greyed out when they start asleep or on guard.
  It is only a picture: it can't be tapped, zoomed or moved. It gives
  nothing away: every player sees the same map as soon as the game starts.
- **Choosing a difficulty** keeps the dungeon if everyone can play it
  there; otherwise it goes to the last dungeon on it that everyone can play
  (for a host on their own, that is their next dungeon to clear).
- **Each dungeon on the map shows its full XP** on the chosen difficulty
  (issue #122): the XP a character gets from killing every monster in it
  with no earlier kills (see [Diminishing returns](#diminishing-returns)),
  for example "Up to 120 XP".
- A new game starts with **the host's next dungeon to clear**, on the
  hardest difficulty they have unlocked (or the last dungeon on it, if they
  have cleared them all).
- **When the host leaves** and another player takes over, the choice stays:
  everyone in the party could play it, so the new host can too.
- **A game has at most as many characters as the dungeon allows** (4 up to
  Tessa's Lair, 6 after it), for example two players with 2 characters each.
  A player can't join or change their choice if that would go over it, and
  the host can't choose a dungeon the party is already too big for. So a
  party of 5 or 6 characters can only choose the 6-character dungeons, and
  only once everyone in it has beaten Tessa's Lair on that difficulty.
- **Nobody can join after the game has started**; for a different group,
  create a new game. A started game disappears from the list.
- **An account can be in only one game at a time**, open or running, so each
  character is also in at most one. **A character stays in its game until
  that game ends**, also when its player leaves it (issue #195): until then
  it can't be chosen for another game. (The intent is one dungeon per player;
  the account is how the game tells players apart.)
- **Disconnecting doesn't leave the game.** The others see the player as
  offline until they're back.

### Private games

Issue #157.

- **The creator can give a game a password** when creating it, in an
  optional field next to "Create a game". Without one, anyone can join, as
  before. The password can't be changed afterwards.
- **A private game is still listed** under the open games, marked
  **"Private"**, so friends can find it. Joining it asks for the password;
  only the right one lets the player in. The party shows that the game is
  private, but nobody is ever shown the password itself: the creator passes
  it on to their friends themselves.
- **Spaces at the start or end of a password don't count**, since they are
  easy to type by accident on a phone. Upper and lower case do count.
- **Too many wrong passwords**: after 5 wrong ones within a minute, a player
  has to wait before trying again, on any game.
- **The host can remove any other player** from the party, with a "Remove"
  button next to that player's name in the players line, until the game
  starts. The removed player is
  back on "Find a game", with a message saying who removed them. **Nothing
  else happens to them**: they can even join again (with the password, for a
  private game).

## Accounts

- Players **create an account with an account name, a password and a display
  name**. No email address: this keeps the personal data stored to a minimum.
- **The account name is only for logging in**; other players never see it.
- **Other players only see the display name** (and, in a game, the names of
  the player's characters). Display names are unique, so nobody can pose as
  another player.
- **A player can change their display name once.**
- No self-service password reset: the game is meant for people the owner
  knows, and the owner can reset an account by hand. Revisit if the game is
  ever shared publicly.
- **A "what we store" page** lists the personal data the game stores, why, for
  how long, and how to contact the owner (a dedicated email address). It is
  linked from the login and sign-up pages.
- **A player can mark their account for deletion** (confirmed with their
  password). It isn't deleted at once: until it is, they can change their
  mind and cancel. The owner deletes marked accounts by hand for now, within a
  month (the GDPR deadline); this may be automated later.
- **A copy of their data** can be requested by email.

## The game guide

Comes with issue #226.

A read-only reference of the game's numbers, a bit like a wiki that nobody
can edit: stats, classes and ranks, abilities, levels and XP, every monster
type, the difficulties, the dungeons and the village.

- **Everything is shown**, with no spoiler hiding: also the bosses and the
  dungeons a player hasn't reached yet.
- **Anyone with the link can open it** (`#/guide`), logged in or not.
  Logged in, it is the **Guide tab** (see [The main menu](#the-main-menu)).
  Not logged in, a "Back" link goes to the login screen.
- **It always matches the game**: it is made from the same rule data the
  game uses, so a balance change shows up in the guide by itself.
- **What it shows:**
  - **Stats**: what each does, the start value and the first upgrade costs.
  - **Classes and ranks**: per rank the max level, the XP that needs, the
    ability it unlocks, the price of an adventurer and the rest after a
    dungeon.
  - **Buying characters** (issue #366): who can be bought, the base price
    per rank, how a purchase raises the next price and how it drops 10% a
    day, a table of the 2nd purchase right away, 1 day and 2 days later,
    and a pointer to the trading post.
  - **Abilities**: what each does, which rank unlocks it, its damage or
    range for a new character, cooldown, uses per plan, and what its
    upgrades cost.
  - **Levels and XP**: per level the total XP and the upgrade points earned.
  - **Monsters**: one card per type with its stats on Normal, range, XP,
    alert range, its targeting rules as a numbered list, and the dungeons
    it is in.
  - **Difficulties**: what each multiplies.
  - **Dungeons**: in the order they are cleared, with the most characters,
    start hexes, doors, monsters, silver, the XP of all monsters on each
    difficulty and the one-time rewards. No map.
  - **Village** (issue #315): how to get it, what each building does with
    its numbers (what a job earns per rank, how long it lasts, the speed-ups
    per rank), and per
    building and level the cost and the slots.
- On a phone, wide tables scroll sideways in their own box, and the monster,
  ability and dungeon cards stack. A contents list at the top jumps to each
  part.
- Later, if ever: links from the details card or the action menu to an
  entry in the guide, and drawing the dungeon maps.

## Mobile

- Everything must be playable by **tapping**, without a keyboard: tap a hex to
  plan a placement, a move or an attack, and press and hold it for the
  [action menu](#the-action-menu) with the abilities and the actions a tap
  can't plan.
- **The map is the focus.** On a phone, when a game comes on screen (a new
  game, a reload, coming back to it), the page scrolls so the map is in the
  middle of the screen: the track is just above it and the planning buttons
  just below, and the rest of the text further down is there to scroll to.
  (Issue #190.)
- **The map stays still.** On a phone the track is above the map, and its
  chips take as many lines as they need. During a game the track never gets
  lower, so the map doesn't move up and down when the order rotates or
  monsters die; the chips sit at the bottom of the track, just above the map,
  and a line no longer needed leaves empty space above them. Resizing the
  window lets the track find its height again. (Issue #229.)
- **The map area has the same size for every dungeon**: on a phone, the full
  width, as tall as it is wide, but never taller than 70% of the screen
  height. The dungeon is zoomed and moved inside it, so a wide, low dungeon
  doesn't become a thin strip. Zoomed in, the dungeon fills the whole area;
  only along a side where all of it is in view is there empty space around
  it. Rotating the phone or resizing the window resizes the area and keeps
  the zoom and position as well as possible.
- **On a wide screen the map gets most of it.** From about 1024 pixels wide
  (a computer, a tablet held sideways), the game screen fills the window
  exactly: the map takes everything to the left of a column about 350 pixels
  wide on the right, from under the header down to the bottom of the window.
  The right column holds the rest of the game screen in the same order as on
  a phone: the result and the initiative track at the top, then the details
  card, the planning buttons, the log, the monster rules, the
  players and "Leave the game". When the column is longer than the window,
  only the part under the track scrolls, so the map and the track stay in
  view. The lobby and the other screens keep the narrow column of a phone,
  which is easier to read. Narrower windows, including every phone, keep the
  layout above.
- **The map zooms on its own.** Pinching on the map zooms only the map, around
  the point between the fingers, and dragging with one finger moves it; the
  rest of the page stays where it is. On a computer, the mouse wheel over the
  map zooms and dragging moves it.
  - A tap still plans, but a drag or a pinch never does: a touch that moves
    more than a few pixels is a drag.
  - Zooming out stops at the whole dungeon, zooming in at about five hexes
    across. The map can't be dragged out of view.
  - A **"Fit"** button above the map shows the whole dungeon again.
  - A new game starts with the whole dungeon in view if its hexes are then at
    least about 60 pixels across (the minimum tap size is 44). Otherwise it
    starts zoomed in to that size, with the start hexes in view, and the
    player drags to see the rest.
  - Pinching outside the map still zooms the page as usual: page zoom stays on,
    for players who need everything bigger.
  - Zoom and position live only in the player's own browser.
- Connections on a phone drop often (screen lock, switching apps). Reconnecting
  must be a normal part of playing, not an error.

## Built to grow

These choices cost little now and much later, so the first version already
follows them:

- **One account, many characters**: the stored data is "an account has
  characters", even though the UI allows only one.
- **One dungeon, many rooms**: a dungeon is one map, and rooms are areas of
  it, even with one room.
- **Dungeons are data**: map, start hexes, monsters and dungeon stats, so a new
  dungeon mostly means adding data.
- **Stats and skills are defined as data**: each one is a config entry (base
  value, effect, upgrade cost), so adding one mostly means adding data.
  Actions, movement, attack damage and hit points are stats from the start.
- **The turn durations are data**: a name and a cycle length each, so adding
  one mostly means adding data.
- **The difficulties are data**: a name and multipliers each, and the
  dungeon order is one list, so adding a dungeon or a difficulty mostly
  means adding data.

## First version scope

- Accounts with account name, password and display name, one character per
  account.
- The "what we store" page and marking an account for deletion.
- A lobby to form a party of up to 4 characters and start a game.
- One dungeon with one 6 by 4 room on a hex grid, with 2 monsters in fixed
  places and 4 start hexes.
- The initiative track with 60-second cycles (10 seconds in development) and
  monsters acting directly after their linked player.
- Planning with cancelled-if-invalid actions; doing nothing when no plan;
  automatic placement when there is no placement plan.
- One action per turn (the actions stat is 1): place, move 1 or attack 1
  (adjacent). 10 HP.
- One monster type, using the targeting and movement rules above.
- Win when all monsters are dead, lose when all players are dead. No rewards
  yet.
- Playable on a phone.

## Later ideas (parking lot)

Not planned yet; written down so they aren't lost.

- **End-turn button**: turns end when the player presses a button instead of
  on a timer. Could be one of the turn settings.
- Handling disconnects or players who leave in a better way than "does
  nothing".
- What silver is used for; unlocks as rewards.
- XP spending, stats, skills and unlocks (along the lines of Demo-game).
- Buffs with durations.
- Gear: not planned, the game is XP based. Possibly reconsidered later.
- Password reset by email, if the game is ever shared publicly.
- Other classes (healer, tank, ...) made from two rank 5 adventurers, after
  advancement has been playtested.

## Open questions

- Is advancement fun, or too grindy? Playtest with adventurers before adding
  classes; the numbers are all data and easy to change.
