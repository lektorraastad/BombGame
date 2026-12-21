// What each screen is allowed to see. Views only read the room; they never change it.
// Privacy rules: no tokens anywhere. The projector never shows ghost words, silent words, ghost points
// or scores. A student's screen shows only their own score, and a ghost sees only their own ghost
// view (me.activity), never another player's ghost points or words. Otherwise ghost points appear
// only in the control view (the results carry a ranking without points).
// At the end, a player's own silent and ghost words appear only in their own me.summary; the
// awards and the wall (results.awards, results.words) use public words and never carry a count.
import type { LastWord, Phase, Player, PlayerId, Room } from "./room.ts";
import type { PromptType, SettingDecl, Settings } from "./types.ts";
import { settingsFor } from "./registry.ts";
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
  /** The Sudden death button: "ready" to press, "waiting" for Resume, or null when it isn't offered. */
  suddenDeathButton: "ready" | "waiting" | null;
};

/** A non-empty list of prompt types that holds only "contains". */
const containsOnly = (types: unknown) => Array.isArray(types) && types.length > 0 && types.every((t) => t === "contains");

const running = (room: Room) => room.phase === "playing" || room.phase === "paused";

export function projectorView(room: Room): ProjectorView {
  const mode = room.modeView();
  const answered = Array.isArray(mode?.answered) ? (mode.answered as PlayerId[]) : null;
  const prompt = room.phase === "lobby" ? null : room.prompt();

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

  if (running(room) && room.bombVisible()) view.bombRemainingMs = room.bombRemaining();
  const startsIn = room.startsInMs();
  if (startsIn !== null) view.startsInMs = startsIn;
  const examples = room.examplesOf();
  if (room.phase !== "lobby" && examples.examples.length > 0) {
    view.examples = examples.examples;
    if (examples.prompt) view.examplesPrompt = examples.prompt;
  }

  // Live typing: only the one player who is on (the mode's `current`), only while a game runs.
  if (room.settings.liveTyping === true && running(room) && typeof mode?.current === "string") {
    const text = room.typingOf(mode.current);
    if (text) view.typing = maskTyping(text, room.checker);
  }

  if (room.phase === "lobby") {
    const st = room.settings;
    // A setting the current mode doesn't declare reads as 0, never NaN.
    const num = (key: string) => (Number.isFinite(Number(st[key])) ? Number(st[key]) : 0);
    view.setup = {
      mode: String(st.mode), preset: String(st.preset), band: String(st.band), startLives: num("startLives"),
      timerStyle: String(st.timerStyle), fuseMin: num("fuseMin"), fuseMax: num("fuseMax"),
      turnTime: num("turnTime"), roundTime: num("roundTime"),
    };
  }

  if (room.phase === "results") view.results = results(room);
  return view;
}

export function playerView(room: Room, pid: PlayerId): PlayerView | null {
  const p = room.players().find((x) => x.id === pid);
  if (!p) return null;
  const letters = room.settings.bonusAlphabet === true ? (room.settings.bonusLetters as string[]) : [];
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
      room.phase === "playing" && room.startsInMs() === null && p.role === "player" && p.alive && !room.isOn(pid) && room.settings.silentAnswers === true,
  };
  if (p.role === "player" && p.alive && room.nextUp() === pid) me.next = true;
  if (room.phase !== "lobby" && p.role === "player" && !p.alive) {
    const activity = room.activityView(pid);
    // "Just watch" (noopActivity) has an empty view: no activity, so the laptop shows the out screen.
    if (activity && Object.keys(activity).length > 0) me.activity = activity;
  }
  if (room.phase === "results") {
    const summary = summaryOf(room, pid);
    if (summary) me.summary = summary;
  }
  return { ...projectorView(room), me };
}

/** The Sudden death button's state, for the host's screens only: "waiting" must never reach a student. */
function suddenDeathButton(room: Room): "ready" | "waiting" | null {
  if (room.suddenDeathAllowed()) return "ready";
  return running(room) && room.suddenDeath() === "waiting" ? "waiting" : null;
}

export type HostView = ProjectorView & { suddenDeathButton: "ready" | "waiting" | null };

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
