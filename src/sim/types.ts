export const FIELD_WIDTH = 160 / 3;
export const HASH_FROM_SIDELINE = (70 + 9 / 12) / 3;
export const HASH_LENGTH = 2 / 3;
export const HASH_NEAR = HASH_FROM_SIDELINE;
export const HASH_FAR = FIELD_WIDTH - HASH_FROM_SIDELINE;
export const END_ZONE = 10;
export const OWN_GOAL = END_ZONE;
export const OPP_GOAL = END_ZONE + 100;
export const PLAYING_LENGTH = OPP_GOAL + END_ZONE;
export const OWN_25 = OWN_GOAL + 25;
export const GOAL_POST_HALF = (18 + 6 / 12) / 2 / 3;
export const CROSSBAR_HEIGHT = 10 / 3;

export type Team = "off" | "def";
export type Role = "qb" | "rb" | "fb" | "wr" | "te" | "ol" | "dl" | "lb" | "db";
export type Phase = "preSnap" | "live" | "inAir" | "dead";
export type PlayId = "dive" | "off-tackle" | "sweep" | "slant" | "out" | "curl" | "post" | "post-corner" | "fly" | "punt" | "field-goal";
export type RunSide = "left" | "right";
export type FormationId = "pro" | "twins-left" | "twins-right" | "shotgun";
export type CoverageCall = "press" | "normal" | "soft";
export type DefFront = "short" | "regular" | "nickel";
export type DefScheme = "man" | "cover-2" | "cover-3";
export type DefBlitz = "none" | "mlb" | "wlb" | "slb" | "ss" | "both-outside";
export type ControlSide = "off" | "def";
export type Possession = "user" | "cpu";
export type PlayKind = "run" | "pass" | "punt" | "field-goal";
export type KickStage = "none" | "snap" | "ready" | "flight" | "return" | "kickoff";
export type Setup = "spot" | "drive" | "kickoff";
export type Tone = "good" | "bad" | "neutral";

export type Job =
  | { kind: "hold" }
  | { kind: "dropback" }
  | { kind: "carry" }
  | { kind: "block"; target: string }
  | { kind: "rush" }
  | { kind: "man"; target: string }
  | { kind: "zone"; dx: number; dy: number }
  | { kind: "route"; points: { dx: number; dy: number }[] }
  | { kind: "release"; points: { dx: number; dy: number }[]; target: string }
  | { kind: "stem"; dx: number; dy: number }
  | { kind: "return" };

export type Player = {
  id: string;
  name: string;
  team: Team;
  role: Role;
  speed: number;
  accel: number;
  reaction: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alignX: number;
  alignY: number;
  job: Job;
  routeIndex: number;
  engaged: number;
  touching: boolean;
  speedScale: number;
  readX: number;
  readY: number;
  readVx: number;
  readVy: number;
};

export type Ball = {
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  t: number;
  flight: number;
  apex: number;
};

export type PlayResult = {
  kind: "run" | "pass" | "sack" | "incomplete" | "interception" | "field-goal" | "punt";
  yards: number;
  touchdown: boolean;
  safety: boolean;
  good?: boolean;
  passerId?: string;
  rusherId?: string;
  receiverId?: string;
  tacklerId?: string;
  interceptorId?: string;
  text: string;
};

export type StatLine = {
  rushAtt: number;
  rushYds: number;
  rushTd: number;
  passAtt: number;
  passComp: number;
  passYds: number;
  passTd: number;
  passInt: number;
  rec: number;
  recYds: number;
  recTd: number;
  tackles: number;
  sacks: number;
  ints: number;
  fgAtt: number;
  fgMade: number;
  puntAtt: number;
  puntYds: number;
};

export type PendingChain = {
  los: number;
  down: number;
  lineToGain: number;
  ballY: number;
  setup: Setup;
  possession: Possession;
};

export type Input = {
  mouseX: number;
  mouseY: number;
  mouseOnField: boolean;
  hasAim: boolean;
  throwQueued: boolean;
  snapQueued: boolean;
  plantQb: boolean;
};

export type Game = {
  players: Player[];
  ball: Ball;
  stats: Record<string, StatLine>;
  phase: Phase;
  playId: PlayId;
  playKind: PlayKind;
  runSide: RunSide;
  formationId: FormationId;
  controlSide: ControlSide;
  possession: Possession;
  controlId: string;
  /** Last defender the user picked on defense; restored on later defensive possessions. */
  savedDefenderId: string;
  defFront: DefFront;
  defScheme: DefScheme;
  defBlitz: DefBlitz;
  /** Seconds left in the defensive play-call window before Ready. */
  callClock: number;
  /** True once defense has locked the call; then autoSnapIn counts down. */
  defReady: boolean;
  aiLookAt: number;
  lastAiPlayId: PlayId | null;
  autoSnapIn: number;
  kickStage: KickStage;
  kickMeter: number;
  kickDir: number;
  kickYards: number;
  kickDistance: number;
  los: number;
  down: number;
  lineToGain: number;
  ballY: number;
  paintLos: number;
  paintGain: number;
  snapX: number;
  scoreUser: number;
  scoreCpu: number;
  carrierId: string | null;
  thrown: boolean;
  qbCrossedLos: boolean;
  caughtBy: string | null;
  playTime: number;
  throwTime: number;
  carryTime: number;
  contact: number;
  tacklerId: string | null;
  pressureScale: number;
  deadLeft: number;
  settled: boolean;
  pending: PendingChain | null;
  resultText: string;
  resultTone: Tone;
  coverage: CoverageCall;
  coverageLate: boolean;
};

export function emptyLine(): StatLine {
  return {
    rushAtt: 0,
    rushYds: 0,
    rushTd: 0,
    passAtt: 0,
    passComp: 0,
    passYds: 0,
    passTd: 0,
    passInt: 0,
    rec: 0,
    recYds: 0,
    recTd: 0,
    tackles: 0,
    sacks: 0,
    ints: 0,
    fgAtt: 0,
    fgMade: 0,
    puntAtt: 0,
    puntYds: 0,
  };
}

export function byId(game: Game, id: string | null | undefined): Player | undefined {
  if (!id) return undefined;
  return game.players.find((player) => player.id === id);
}
