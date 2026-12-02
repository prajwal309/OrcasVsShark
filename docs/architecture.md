# Architecture — Local play and casual online rooms

## Decisions

`lib/presentation/board-themes.ts` maps the canonical engine sides and pieces to display labels. The Tigers & Goats theme uses original woodland SVG scenery and animal medallions, with matching accessible node labels, player names, rules, results and computer setup. The existing `orcas`/`sharks` state identifiers, notation, topology, saved games and online requests remain canonical and theme-independent. Theme selection is a per-device preference, so online opponents may use different themes. Changing a theme neither restarts a game nor cancels a computer search.

The Deep Ocean game table shows an underwater canyon off Cape Cod, with a nautical compass in the board caption. Its background image sits beneath the SVG board paths, ignores pointer events, and is hidden from assistive technology.

Next.js App Router, React, strict TypeScript, Tailwind CSS with custom-property design tokens, and an interactive SVG board. Vitest and React Testing Library verify the engine and board; Playwright verifies complete local games on desktop and mobile. System fonts avoid font downloads and third-party requests.

The root layout suppresses hydration warnings only on `body`, where browser extensions such as Grammarly inject attributes before React loads. Descendant hydration checks remain enabled. Regression tests exercise extension attributes during hydration and verify that play and refresh recovery still work.

`lib/game/graph.ts` declares 16 continuous straight lines: five rows, five columns, two full diagonals, and four shorter diagonals. Consecutive pairs expand to 56 undirected edges; consecutive triples in both directions expand to 80 capture paths. This is an explicit topology, not pixel-derived connectivity. A separate coordinate map serves rendering only. Tests compare every pair and every triple to an independent geometric oracle.

The pure engine modules own legal moves, application, victory detection, position keys, notation, and versioned serialization. Immutable application copies the board and history. The UI selects a legal move returned by the engine; it never calculates movement rules itself. Serialization uses an explicit Zod schema plus cross-field invariants. External moves are checked by the canonical legal-move list.

`components/game/game.tsx` owns local session history, selections, preferences, and application outcomes. Resignation and draw agreement are outside the board result and do not alter board history. Undo restores immutable snapshots. Persistence stores the move list, final versioned snapshot, and application outcome. Hydration replays every move from the initial state and compares the snapshot. Invalid saves reset safely and announce the recovery. Storage errors leave the game playable in memory. No cross-tab synchronization is promised; use one active tab per game.

The board exposes 25 labeled, focusable SVG buttons. Arrow navigation follows visual coordinates even when flipped. Enter/Space activates. Selection uses a dashed ring, destinations use dots, last moves use square highlights, and capture paths use dashed lines. Status changes use a live region. Native modal dialogs trap focus and restore it on close. User settings persist, while reduced-motion system preferences always take precedence.

Board motion is presentation-only CSS applied to artwork in a separate SVG layer behind stationary interactive nodes. The board observes consecutive committed plies with matching position history, then animates a placement, glide or capture leap with a decorative wake and ripple. A captured piece is a temporary, noninteractive illustration hidden from assistive technology; the authoritative board removes it immediately. The last ripple's animation event clears the transient effect, and stale callbacks cannot clear a newer move. Hydration, undo, skipped-ply reconnects, theme changes and board flips clear move effects rather than replaying them. All feedback is finite and respects both `.no-motion` and `prefers-reduced-motion`; reduced-motion decorations default to invisible and pieces render directly at their final positions.

Sound is an original short Web Audio tone generated only after a move when explicitly enabled. No sound file, autoplay, external artwork, tracking, account data, or secret is involved.

`victory-banner.tsx` presents wins, including resignation, and draws as a nonmodal result card over the board. It names the themed result, runs a finite CSS entrance and spark effect, and exposes analysis and the existing restart/rematch action. Board review collapses it into a persistent result strip, preserving keyboard access to replay. The winner is announced only once as a heading; the side panel retains the canonical result reason. Replay resets local play while keeping computer settings, and online replay uses the existing mutual rematch protocol. Reduced-motion settings disable decoration while keeping the result and actions visible.

## Online rooms and security boundary

The home lobby offers casual matchmaking, private invite rooms, and computer setup. `components/game/game.tsx` accepts an optional online controller and reuses the local SVG table and controls. Online state comes from the server; local saves and undo remain local-only. `components/game/online-room.tsx` owns connection recovery and requests, while `components/lobby/online-lobby.tsx` creates and joins rooms. A serializable PostgreSQL transaction serializes queue updates, expires inactive searches, and seats both players in the existing room protocol.

`lib/multiplayer/transition.ts` checks application actions and calls the same pure engine. `store.ts` persists actions in serializable PostgreSQL transactions using revision and ply checks and idempotency receipts. The Next room routes verify PostgreSQL-backed sessions and check room membership before serving game data. Only server code accesses the database through Prisma. Moves are append-only, and completed rounds are archived before rematches. See [the online protocol, setup and test boundaries](multiplayer.md).

The browser polls the room API every two seconds to fetch committed state and update presence. No WebSocket server or in-process room map is deployed with Next/Vercel. `proxy.ts` supplies per-request script nonces and a restrictive CSP. Pages render dynamically to use those nonces. Styles still allow inline properties for board/progress rendering.

## Computer opponent

Phase 2 computer play uses the existing local session and canonical engine. `lib/ai/search.ts` provides iterative-deepening minimax, alpha-beta pruning, a bounded transposition table and per-difficulty time budgets. `evaluate.ts` scores captures, threatened Sharks, Orca mobility, trapped Orcas, Shark connectivity, junction control and placement tempo. `computer.worker.ts` validates requests and searches outside the main thread; the UI validates the returned move through the canonical engine again before applying it.

`use-computer.ts` creates a worker per computer turn and terminates it on completion, undo, restart, resignation, mode changes or unmount. It ignores stale and duplicate responses. Failure and watchdog expiry leave the human seat unchanged and provide an explicit retry. The CSP permits workers only from the app's own origin. Computer settings are stored together with the local replay; old two-player saves still load. Online sessions never start a computer worker. See [computer behavior and limitations](computer.md).

## BagchalZero review

Completed local and online games can be reviewed in a separate, browser-only
interface. The review replays the recorded moves using the canonical engine;
alternative lines never update the live game or its save. A dedicated worker
performs bounded iterative-deepening search and streams each completed depth.
The selected position is prioritized, and canceling terminates the worker;
resuming keeps completed results in the review. The default target is 20 plies,
subject to per-position time and node budgets. Its bounded position cache lasts
for the worker's lifetime.
The evaluation weights, classification thresholds, and mode budgets live in
`lib/bagchal-zero/config.ts`. Scores favor Orcas/Tigers; accuracy is a heuristic
based on evaluated move loss, not a statistical measure of playing strength.
Moves from searches shallower than two plies are provisional. A budget-limited
search can classify a move after at least three completed plies when the best
move and the played move's classification agree across the last two completed
iterations; otherwise it remains provisional. This is a stability heuristic,
not a proof of playing strength. Accuracy is withheld until every move for a
side is reliable. The engine reports elapsed time, nodes, throughput, table
hits and completed-iteration scores and lines. Display scores
use the placement-phase weight of one captured defender as a heuristic unit;
the bar and graph use a bounded nonlinear scale, not chess centipawns.
Forced-win scores mean a win proved within the searched tree, not a tablebase
result. Repeated positions are not automatically draws, matching the rules;
resignations, timeouts, and agreed draws remain application outcomes.

## Ranked online play

Matchmaking uses separate queues for casual play and each ranked time control.
Ranked opponents need mutually compatible Elo ranges. The server creates the
room and starts its clock in the same PostgreSQL transaction. Ranked clock records
store a remaining balance for each side and a deadline for the active turn.
A legal move updates the balances and deadline in the room transaction.
Room requests and the scheduled clock endpoint settle overdue games. The room
result, ranked history, and both Elo updates commit together.

Public profiles and leaderboards show username, rating, and ranked results by
mode. See [multiplayer setup](multiplayer.md) for the clock and reconnect rules.
