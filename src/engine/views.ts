// What each screen is allowed to see. Views only read the room; they never change it.
// Privacy rules: no tokens anywhere. The projector never shows ghost words, silent words, ghost points
// or scores. A student's screen shows only their own score, and a ghost sees only their own ghost
// view (me.activity), never another player's ghost points or words. Otherwise ghost points appear
// only in the control view (the results carry a ranking without points).
// At the end, a player's own silent and ghost words appear only in their own me.summary; the
// awards and the wall (results.awards, results.words) use public words and never carry a count.
import type { LastWord, Phase, Player, PlayerId, Room } from "./room.ts";
import type { PromptType, SettingDecl, Settings } from "./types.ts";
import { MODES, settingsFor } from "./registry.ts";
import { groupsPlan, type GroupsChoice } from "./modes/groups-plan.ts";
import { maskTyping } from "./words.ts";
import type { Award, Place, PlayerSummary } from "./endgame.ts";
import { awardsOf, placesOf, summaryOf, wallWords } from "./endgame.ts";

export type ProjectorPlayer = {
  id: PlayerId;
  nickname: string;
  /** Emoji index 0 to 59. */
  avatar: number;
  lives: number;
  alive: boolean;
  connected: boolean;
  spectator: boolean;
  /** Present only when the mode reports who has answered (Everyone at once): a tick, never the word. */
  answered?: boolean;
  /** This player's latest shown word with the prompt it answered; never a silent or ghost word. */
  lastWord?: LastWord;
};

export type Results = {
  winners: PlayerId[];
  /** Players with ghost points, most first (ties in join order). The points themselves are never sent. */
  ghostRanking: { id: PlayerId; nickname: string; avatar: number }[];
  /** The longest real-turn word of the game; the first one wins a tie. */
  longestWord: { nickname: string; avatar: number; word: string } | null;
  /** The award cards, at most 4; never a count. */
  awards: Award[];
  /** The top three by knock-out order; ids and places only, never points. */
  places: Place[];
  /** The wall: words the class saw, each once, alphabetical. Never a silent or ghost word. */
  words: string[];
  /** Which step the results screen shows. */
  step: "awards" | "words";
};

/** The lobby's setup, for the corner controls on the projector. Settings only, no player data. */
export type LobbySetup = {
  mode: string;
  preset: string;
  band: string;
  startLives: number;
  timerStyle: string;
  fuseMin: number;
  fuseMax: number;
  turnTime: number;
  roundTime: number;
  /** The fewest players the chosen mode starts with (Groups 12, the others 2). */
  minPlayers: number;
  /** Groups only: the circles and the final's size for the players in the room now; null under 12 or in another mode. */
  groups: { circles: number; finalAt: number; lowered: boolean; wanted: number } | null;
};

/** One circle on the projector during Groups' circles. A closed circle has no turn, letters or fuse. */
export type TableView = {
  id: number;
  /** 1-based circle number. */
  group: number;
  mode: Record<string, unknown>;
  prompt: { text: string; type: PromptType } | null;
  startsInMs?: number;
  bombRemainingMs?: number;
};

export type ProjectorView = {
  code: string;
  phase: Phase;
  paused: boolean;
  locked: boolean;
  /** The colour theme chosen by the host; changeable at any time. */
  theme: string;
  players: ProjectorPlayer[];
  prompt: { text: string; type: PromptType } | null;
  /** The room deals "contains" alone (the Prompt types setting): the screens leave "CONTAINS" off the bomb (polish batch 1). */
  containsOnly: boolean;
  /** The mode's own view data, or null before the first game. */
  mode: Record<string, unknown> | null;
  /** Sudden death is on in this game. Never true while it only waits for Resume (the students see nothing yet). */
  suddenDeath: boolean;
  /** Milliseconds left on a visible bomb; frozen while paused. Absent for a hidden fuse. */
  bombRemainingMs?: number;
  /**
   * Milliseconds until the turn starts on its bell (the game start's or Sudden death's); frozen while
   * paused. Present only while a turn waits: then there are no letters, no fuse and no box yet.
   */
  startsInMs?: number;
  examples?: string[];
  /** The prompt the examples answer; present exactly when examples is. */
  examplesPrompt?: { text: string; type: string };
  typing?: string;
  results?: Results;
  /** Only in the lobby. */
  setup?: LobbySetup;
  /**
   * Groups' circles in order, only on the projector's views while the circles play (closed ones too).
   * Then prompt is null, mode is the overview, and there is no typing and no examples. Never on a laptop.
   */
  tables?: TableView[];
};

export type PlayerView = ProjectorView & {
  me: {
    id: PlayerId;
    nickname: string;
    avatar: number;
    lives: number;
    alive: boolean;
    score: number;
    isOn: boolean;
    bonusLeft: string[];
    /** Every bonus letter in the setting's order, used or not; [] when the bonus alphabet is off. */
    bonusLetters: string[];
    /** Every bonus letter is used: at full hearts the extra heart is saved until one is lost. */
    bonusSaved: boolean;
    /** Saved, and a heart has been lost since: the next accepted turn word pays it. */
    bonusPending: boolean;
    /** Alive, not on, the game is playing and silent answers are on: a typed word scores privately. */
    canAnswerSilently: boolean;
    /** Random with "You're next!" on: this student gets the bomb after the current one. Only ever in their own view. */
    next?: true;
    /** Groups: alive and their circle is closed, so they are through to the final. */
    through?: true;
    /** Groups: the number of the circle they watch, while they watch one. */
    watching?: number;
    /** The knockout activity's view for this player, while they are knocked out. */
    activity?: Record<string, unknown>;
    /** This player's own game, only in the results phase; the only place their silent and ghost words appear. */
    summary?: PlayerSummary;
  };
};

export type ControlPlayer = ProjectorPlayer & { score: number; ghostPoints: number; role: Player["role"] };

export type ControlView = Omit<ProjectorView, "players"> & {
  players: ControlPlayer[];
  settings: Settings;
  settingDecls: SettingDecl[];
  /** The wall's words for Copy words, only in the results phase (the same list as results.words). */
  words?: string[];
  /** The game bar's button: Sudden death ("ready", "waiting"), Groups' "Start the final now" ("final"), or null. */
  suddenDeathButton: SuddenDeathButton;
};

/** "ready" to press, "waiting" for Resume, "final" for Groups' "Start the final now", or null. */
export type SuddenDeathButton = "ready" | "waiting" | "final" | null;

/** A non-empty list of prompt types that holds only "contains". */
const containsOnly = (types: unknown) => Array.isArray(types) && types.length > 0 && types.every((t) => t === "contains");

const running = (room: Room) => room.phase === "playing" || room.phase === "paused";

/** Groups' circles (table ids, in order) while they play; null otherwise and in every other mode. */
export function circlesOf(room: Room): number[] | null {
  if (!running(room) || room.overview()?.phase !== "circles") return null;
  const circles = room.context().shared.circles;
  return Array.isArray(circles) ? (circles as number[]) : null;
}

/** A circle for the projector. A closed circle keeps its through student but has no turn, letters or fuse. */
function tableView(room: Room, id: number, i: number): TableView {
  const closed = room.tables().find((t) => t.id === id)?.closed ?? true;
  const mode = { ...(room.modeView(id) ?? {}) };
  const out: TableView = { id, group: i + 1, mode, prompt: null };
  if (closed) {
    delete mode.current;
    delete mode.bombEndsAt;
    return out;
  }
  const prompt = room.prompt(id);
  if (prompt) out.prompt = { text: prompt.text, type: prompt.type };
  const startsIn = room.startsInMs(id);
  if (startsIn !== null) out.startsInMs = startsIn;
  if (room.bombVisible(id)) out.bombRemainingMs = room.bombRemaining(id);
  return out;
}

export function projectorView(room: Room): ProjectorView {
  const circles = circlesOf(room);
  if (!circles) return tableScreen(room);
  // Groups' circles: the top line (the overview) and one table per circle; no typing and no examples.
  const view = tableScreen(room, undefined, room.overview());
  view.prompt = null;
  delete view.bombRemainingMs;
  delete view.startsInMs;
  delete view.examples;
  delete view.examplesPrompt;
  delete view.typing;
  view.tables = circles.map((id, i) => tableView(room, id, i));
  return view;
}

/**
 * The shared screen, built from one table (the main table when t is left out): its letters, fuse,
 * mode view, examples and the live typing of its `current`. `overview` replaces the mode view and
 * leaves out the live typing (Groups' projector during the circles).
 */
function tableScreen(room: Room, t?: number, overview?: Record<string, unknown> | null): ProjectorView {
  const mode = overview === undefined ? room.modeView(t) : overview;
  const answered = Array.isArray(mode?.answered) ? (mode.answered as PlayerId[]) : null;
  const prompt = room.phase === "lobby" ? null : room.prompt(t);

  const view: ProjectorView = {
    code: room.code,
    phase: room.phase,
    paused: room.phase === "paused",
    locked: room.locked,
    theme: String(room.settings.theme),
    players: room.players().map((p) => {
      const out: ProjectorPlayer = { id: p.id, nickname: p.nickname, avatar: p.avatar, lives: p.lives, alive: p.alive, connected: p.connected, spectator: p.role === "spectator" };
      if (answered && running(room)) out.answered = answered.includes(p.id);
      const last = room.lastWordOf(p.id);
      if (last) out.lastWord = { word: last.word, prompt: { ...last.prompt } };
      return out;
    }),
    prompt: prompt ? { text: prompt.text, type: prompt.type } : null,
    containsOnly: containsOnly(room.settings.promptTypes),
    mode: room.phase === "lobby" ? null : mode,
    suddenDeath: room.phase !== "lobby" && room.suddenDeath() === "on",
  };

  if (running(room) && room.bombVisible(t)) view.bombRemainingMs = room.bombRemaining(t);
  const startsIn = room.startsInMs(t);
  if (startsIn !== null) view.startsInMs = startsIn;
  const examples = room.examplesOf(t);
  if (room.phase !== "lobby" && examples.examples.length > 0) {
    view.examples = examples.examples;
    if (examples.prompt) view.examplesPrompt = examples.prompt;
  }

  // Live typing: only the one player who is on at this table (the mode's `current`), only while a game runs.
  if (overview === undefined && room.settings.liveTyping === true && running(room) && typeof mode?.current === "string") {
    const text = room.typingOf(mode.current);
    if (text) view.typing = maskTyping(text, room.checker);
  }

  if (room.phase === "lobby") {
    const st = room.settings;
    // A setting the current mode doesn't declare reads as 0, never NaN.
    const num = (key: string) => (Number.isFinite(Number(st[key])) ? Number(st[key]) : 0);
    const plan = st.mode === "groups" ? groupsPlan(room.players().length, String(st.groups) as GroupsChoice) : null;
    view.setup = {
      mode: String(st.mode), preset: String(st.preset), band: String(st.band), startLives: num("startLives"),
      timerStyle: String(st.timerStyle), fuseMin: num("fuseMin"), fuseMax: num("fuseMax"),
      turnTime: num("turnTime"), roundTime: num("roundTime"),
      minPlayers: MODES.find((m) => m.id === st.mode)?.minPlayers ?? 2,
      groups: plan ? { circles: plan.circles, finalAt: plan.finalAt, lowered: plan.lowered, wanted: plan.wanted } : null,
    };
  }

  if (room.phase === "results") view.results = results(room);
  return view;
}

/** Groups' circles: whether this student is through (alive, their circle closed) and which circle they watch. */
function circleFlags(room: Room, pid: PlayerId, alive: boolean): { through?: true; watching?: number } {
  const circles = circlesOf(room);
  if (!circles) return {};
  const tables = room.tables();
  const out: { through?: true; watching?: number } = {};
  const own = tables.find((t) => circles.includes(t.id) && t.members.includes(pid));
  if (alive && own?.closed) out.through = true;
  const watched = tables.find((t) => t.watchers.includes(pid));
  if (watched && circles.includes(watched.id)) out.watching = circles.indexOf(watched.id) + 1;
  return out;
}

export function playerView(room: Room, pid: PlayerId): PlayerView | null {
  const p = room.players().find((x) => x.id === pid);
  if (!p) return null;
  const letters = room.settings.bonusAlphabet === true ? (room.settings.bonusLetters as string[]) : [];
  // The table this laptop shows: their own circle, the one they watch, or the main table (a late joiner).
  const t = room.tableOf(pid) ?? room.mainTable();
  const me: PlayerView["me"] = {
    id: p.id,
    nickname: p.nickname,
    avatar: p.avatar,
    lives: p.lives,
    alive: p.alive,
    score: p.score,
    isOn: room.isOn(pid),
    bonusLeft: letters.filter((l) => !p.bonusUsed.has(l)),
    bonusLetters: [...letters],
    bonusSaved: letters.length > 0 && letters.every((l) => p.bonusUsed.has(l)),
    bonusPending: letters.length > 0 && letters.every((l) => p.bonusUsed.has(l)) && p.lives < Number(room.settings.maxLives),
    canAnswerSilently:
      room.phase === "playing" && room.startsInMs(t) === null && p.role === "player" && p.alive && !room.isOn(pid) && room.settings.silentAnswers === true,
  };
  if (p.role === "player" && p.alive && room.nextUp(t) === pid) me.next = true;
  Object.assign(me, circleFlags(room, pid, p.role === "player" && p.alive));
  if (room.phase !== "lobby" && p.role === "player" && !p.alive) {
    const activity = room.activityView(pid);
    // "Just watch" (noopActivity) has an empty view: no activity, so the laptop shows the out screen.
    if (activity && Object.keys(activity).length > 0) me.activity = activity;
  }
  if (room.phase === "results") {
    const summary = summaryOf(room, pid);
    if (summary) me.summary = summary;
  }
  return { ...tableScreen(room, t), me };
}

/** The Sudden death button's state, for the host's screens only: "waiting" must never reach a student. */
function suddenDeathButton(room: Room): SuddenDeathButton {
  if (room.finalOffered()) return "final";
  if (room.suddenDeathAllowed()) return "ready";
  return running(room) && room.suddenDeath() === "waiting" ? "waiting" : null;
}

export type HostView = ProjectorView & { suddenDeathButton: SuddenDeathButton };

/** The projector's own view: the shared projector view plus the game bar's Sudden death button. */
export function hostView(room: Room): HostView {
  return { ...projectorView(room), suddenDeathButton: suddenDeathButton(room) };
}

export function controlView(room: Room): ControlView {
  const base = projectorView(room);
  const byId = new Map(room.players().map((p) => [p.id, p]));
  const view: ControlView = {
    ...base,
    players: base.players.map((v) => {
      const p = byId.get(v.id)!;
      return { ...v, score: p.score, ghostPoints: p.ghostPoints, role: p.role };
    }),
    settings: { ...room.settings },
    settingDecls: settingsFor(String(room.settings.mode), String(room.settings.knockout)),
    suddenDeathButton: suddenDeathButton(room),
  };
  if (base.results) view.words = [...base.results.words];
  return view;
}

function results(room: Room): Results {
  const players = room.players();
  const byId = new Map(players.map((p) => [p.id, p]));
  const ghostRanking = players
    .filter((p) => p.ghostPoints > 0)
    .sort((a, b) => b.ghostPoints - a.ghostPoints) // stable: ties keep join order
    .map((p) => ({ id: p.id, nickname: p.nickname, avatar: p.avatar }));
  let longestWord: Results["longestWord"] = null;
  for (const { pid, word } of room.acceptedWords) {
    const p = byId.get(pid);
    if (!p) continue; // kicked since
    if (!longestWord || word.length > longestWord.word.length) longestWord = { nickname: p.nickname, avatar: p.avatar, word };
  }
  return { winners: [...room.winners], ghostRanking, longestWord, awards: awardsOf(room), places: placesOf(room), words: wallWords(room), step: room.resultsStep };
}
