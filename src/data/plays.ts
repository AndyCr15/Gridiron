import type { DefBlitz, DefFront, DefScheme, FormationId, Job, PlayId, PlayKind, Role, RunSide, Team } from "../sim/types";
import { defenseJobsFor } from "./defense";

export type Slot = {
  id: string;
  name: string;
  team: Team;
  role: Role;
  x: number;
  y: number;
  speed: number;
  accel: number;
  reaction: number;
};

export type PlayDef = {
  id: PlayId;
  name: string;
  kind: PlayKind;
  blurb: string;
  jobs: Record<string, Job>;
};

export type Spot = { x: number; y: number };

const hold: Job = { kind: "hold" };

export const OFFENSE: Slot[] = [
  { id: "lt", name: "LT", team: "off", role: "ol", x: -1.1, y: -4, speed: 6.4, accel: 22, reaction: 0.3 },
  { id: "lg", name: "LG", team: "off", role: "ol", x: -1.1, y: -2, speed: 6.3, accel: 22, reaction: 0.3 },
  { id: "c", name: "C", team: "off", role: "ol", x: -1.1, y: 0, speed: 6.2, accel: 22, reaction: 0.3 },
  { id: "rg", name: "RG", team: "off", role: "ol", x: -1.1, y: 2, speed: 6.3, accel: 22, reaction: 0.3 },
  { id: "rt", name: "RT", team: "off", role: "ol", x: -1.1, y: 4, speed: 6.4, accel: 22, reaction: 0.3 },
  { id: "te", name: "TE", team: "off", role: "te", x: -1.1, y: 6.4, speed: 7.8, accel: 26, reaction: 0.2 },
  { id: "qb", name: "QB", team: "off", role: "qb", x: -2.3, y: 0, speed: 7.6, accel: 30, reaction: 0.2 },
  { id: "fb", name: "FB", team: "off", role: "fb", x: -4.8, y: 0, speed: 8.2, accel: 26, reaction: 0.2 },
  { id: "rb", name: "RB", team: "off", role: "rb", x: -7.6, y: 0, speed: 9.4, accel: 38, reaction: 0.16 },
  { id: "x", name: "X", team: "off", role: "wr", x: -1.1, y: -14, speed: 9.6, accel: 34, reaction: 0.14 },
  { id: "z", name: "Z", team: "off", role: "wr", x: -1.7, y: 15, speed: 9.5, accel: 34, reaction: 0.14 },
];

export const DEFENSE: Slot[] = [
  { id: "le", name: "LE", team: "def", role: "dl", x: 1.15, y: -4.6, speed: 7.6, accel: 28, reaction: 0.22 },
  { id: "dt1", name: "DT", team: "def", role: "dl", x: 1.15, y: -1.5, speed: 6.8, accel: 22, reaction: 0.26 },
  { id: "dt2", name: "NT", team: "def", role: "dl", x: 1.15, y: 1.5, speed: 6.8, accel: 22, reaction: 0.26 },
  { id: "re", name: "RE", team: "def", role: "dl", x: 1.15, y: 5.4, speed: 7.6, accel: 28, reaction: 0.22 },
  { id: "wlb", name: "WLB", team: "def", role: "lb", x: 4.4, y: -7, speed: 8.5, accel: 30, reaction: 0.34 },
  { id: "mlb", name: "MLB", team: "def", role: "lb", x: 4.6, y: 0.4, speed: 8.4, accel: 30, reaction: 0.32 },
  { id: "slb", name: "SLB", team: "def", role: "lb", x: 4.4, y: 7.2, speed: 8.5, accel: 30, reaction: 0.34 },
  { id: "lcb", name: "LCB", team: "def", role: "db", x: 3.6, y: -14, speed: 9.3, accel: 32, reaction: 0.2 },
  { id: "rcb", name: "RCB", team: "def", role: "db", x: 3.6, y: 15, speed: 9.3, accel: 32, reaction: 0.2 },
  { id: "ss", name: "SS", team: "def", role: "db", x: 7.5, y: 8, speed: 9.0, accel: 30, reaction: 0.24 },
  { id: "fs", name: "FS", team: "def", role: "db", x: 13, y: 0, speed: 9.2, accel: 30, reaction: 0.22 },
];

const passPro: Record<string, Job> = {
  lt: { kind: "block", target: "le" },
  lg: { kind: "block", target: "dt1" },
  c: { kind: "block", target: "dt2" },
  rg: { kind: "block", target: "re" },
  rt: { kind: "block", target: "slb" },
  fb: { kind: "block", target: "mlb" },
  qb: { kind: "dropback" },
};

export const PLAYS: PlayDef[] = [
  {
    id: "dive",
    name: "Dive",
    kind: "run",
    blurb: "Handoff up the middle. Left or right shades the path.",
    jobs: {
      lt: { kind: "block", target: "le" },
      lg: { kind: "block", target: "dt1" },
      c: { kind: "block", target: "mlb" },
      rg: { kind: "block", target: "dt2" },
      rt: { kind: "block", target: "re" },
      te: { kind: "block", target: "slb" },
      qb: hold,
      fb: { kind: "release", points: [{ dx: 5.2, dy: 0.8 }], target: "mlb" },
      rb: { kind: "route", points: [{ dx: 6, dy: 1.2 }] },
      x: { kind: "release", points: [{ dx: 1.5, dy: 0.6 }], target: "lcb" },
      z: { kind: "release", points: [{ dx: 1.5, dy: -0.5 }], target: "rcb" },
    },
  },
  {
    id: "off-tackle",
    name: "Off tackle",
    kind: "run",
    blurb: "Handoff outside the tackle. Bounce outside or cut upfield.",
    jobs: {
      lt: { kind: "block", target: "le" },
      lg: { kind: "block", target: "dt1" },
      c: { kind: "block", target: "dt2" },
      rg: { kind: "block", target: "mlb" },
      rt: { kind: "block", target: "slb" },
      te: { kind: "block", target: "re" },
      qb: hold,
      fb: { kind: "release", points: [{ dx: 4.2, dy: 4.5 }], target: "slb" },
      rb: { kind: "route", points: [{ dx: 3.2, dy: 2.6 }, { dx: 8.5, dy: 3.6 }] },
      x: { kind: "release", points: [{ dx: 1.5, dy: 0.6 }], target: "lcb" },
      z: { kind: "release", points: [{ dx: 1.8, dy: -0.4 }], target: "rcb" },
    },
  },
  {
    id: "sweep",
    name: "Sweep",
    kind: "run",
    blurb: "The back arcs outside. Pick a side, then steer.",
    jobs: {
      lt: { kind: "block", target: "le" },
      lg: { kind: "block", target: "dt1" },
      c: { kind: "block", target: "dt2" },
      rg: { kind: "block", target: "re" },
      rt: { kind: "block", target: "slb" },
      te: { kind: "block", target: "re" },
      qb: hold,
      fb: { kind: "release", points: [{ dx: 2.2, dy: 6 }, { dx: 5, dy: 9 }], target: "slb" },
      rb: { kind: "route", points: [{ dx: 1.4, dy: 8 }, { dx: 6, dy: 13 }, { dx: 15, dy: 11 }] },
      x: { kind: "release", points: [{ dx: 1.4, dy: 0.5 }], target: "lcb" },
      z: { kind: "release", points: [{ dx: 2, dy: 1.2 }, { dx: 4, dy: 3 }], target: "rcb" },
    },
  },
  {
    id: "slant",
    name: "Slant",
    kind: "pass",
    blurb: "Drop the quarterback, then click a short window.",
    jobs: {
      ...passPro,
      te: { kind: "route", points: [{ dx: 3, dy: 0.4 }, { dx: 8, dy: 3.5 }] },
      rb: { kind: "route", points: [{ dx: 1.2, dy: -3 }, { dx: 5, dy: -7 }] },
      x: { kind: "route", points: [{ dx: 4, dy: 1.5 }, { dx: 10, dy: 8 }, { dx: 15, dy: 12 }] },
      z: { kind: "route", points: [{ dx: 14, dy: -1 }, { dx: 24, dy: -2 }] },
    },
  },
  {
    id: "out",
    name: "Out",
    kind: "pass",
    blurb: "Sideline cuts. Click the break.",
    jobs: {
      ...passPro,
      te: { kind: "route", points: [{ dx: 5, dy: -0.6 }, { dx: 8, dy: -2 }] },
      rb: { kind: "route", points: [{ dx: 1.5, dy: 4 }, { dx: 4, dy: 9 }] },
      x: { kind: "route", points: [{ dx: 8, dy: -0.4 }, { dx: 10, dy: -7 }] },
      z: { kind: "route", points: [{ dx: 7, dy: 0.5 }, { dx: 9, dy: 7 }] },
    },
  },
  {
    id: "curl",
    name: "Curl",
    kind: "pass",
    blurb: "Receivers stem and come back. Click the curl.",
    jobs: {
      ...passPro,
      te: { kind: "route", points: [{ dx: 8, dy: 1.2 }, { dx: 6, dy: 2.4 }] },
      rb: { kind: "route", points: [{ dx: 2, dy: -4 }, { dx: 3, dy: -8 }] },
      x: { kind: "route", points: [{ dx: 14, dy: 0.8 }, { dx: 11, dy: 2.2 }] },
      z: { kind: "route", points: [{ dx: 12, dy: -0.6 }, { dx: 9, dy: -2 }] },
    },
  },
  {
    id: "post",
    name: "Post",
    kind: "pass",
    blurb: "The X breaks across the middle. Click the post.",
    jobs: {
      ...passPro,
      te: { kind: "route", points: [{ dx: 4, dy: -3 }, { dx: 12, dy: -8 }] },
      rb: { kind: "route", points: [{ dx: 2, dy: 4 }, { dx: 5, dy: 7 }] },
      x: { kind: "route", points: [{ dx: 11, dy: 1 }, { dx: 24, dy: 10 }] },
      z: { kind: "route", points: [{ dx: 9, dy: -1 }, { dx: 18, dy: -7 }] },
    },
  },
  {
    id: "post-corner",
    name: "Post corner",
    kind: "pass",
    blurb: "The X stems inside, then breaks to the corner. Click the break.",
    jobs: {
      ...passPro,
      te: { kind: "route", points: [{ dx: 6, dy: -1 }, { dx: 12, dy: -5 }] },
      rb: { kind: "route", points: [{ dx: 2, dy: 3 }, { dx: 5, dy: 6 }] },
      x: { kind: "route", points: [{ dx: 8, dy: 1.4 }, { dx: 16, dy: 7 }, { dx: 25, dy: -3 }] },
      z: { kind: "route", points: [{ dx: 9, dy: -0.6 }, { dx: 18, dy: -6 }] },
    },
  },
  {
    id: "fly",
    name: "Fly",
    kind: "pass",
    blurb: "Clear out deep. Click downfield for the go route.",
    jobs: {
      ...passPro,
      te: { kind: "route", points: [{ dx: 8, dy: -0.6 }, { dx: 18, dy: -1.5 }] },
      rb: { kind: "route", points: [{ dx: 2, dy: 3.5 }, { dx: 6, dy: 7 }] },
      x: { kind: "route", points: [{ dx: 12, dy: 0.4 }, { dx: 26, dy: 1 }, { dx: 40, dy: 1.2 }] },
      z: { kind: "route", points: [{ dx: 7, dy: -2 }, { dx: 16, dy: -8 }] },
    },
  },
  {
    id: "punt",
    name: "Punt",
    kind: "punt",
    blurb: "Spread punt. After the snap, aim with the mouse and click when the bar is centered.",
    jobs: {
      lt: { kind: "block", target: "le" },
      lg: { kind: "block", target: "dt1" },
      c: { kind: "block", target: "dt2" },
      rg: { kind: "block", target: "re" },
      rt: { kind: "block", target: "mlb" },
      te: { kind: "block", target: "wlb" },
      fb: { kind: "block", target: "slb" },
      qb: { kind: "block", target: "mlb" },
      rb: hold,
      x: { kind: "route", points: [{ dx: 18, dy: 1 }, { dx: 34, dy: 2 }] },
      z: { kind: "route", points: [{ dx: 18, dy: -1 }, { dx: 34, dy: -2 }] },
    },
  },
  {
    id: "field-goal",
    name: "Field goal",
    kind: "field-goal",
    blurb: "Place kick. After the snap, aim between the posts and click when the bar is centered.",
    jobs: {
      lt: { kind: "block", target: "le" },
      lg: { kind: "block", target: "dt1" },
      c: { kind: "block", target: "dt2" },
      rg: { kind: "block", target: "re" },
      rt: { kind: "block", target: "wlb" },
      te: { kind: "block", target: "slb" },
      fb: { kind: "block", target: "mlb" },
      x: { kind: "block", target: "lcb" },
      z: { kind: "block", target: "rcb" },
      qb: hold,
      rb: hold,
    },
  },
];

const PUNT_FORMATION: Record<string, Spot> = {
  lt: { x: -0.4, y: -2.4 },
  lg: { x: -0.4, y: -1.2 },
  c: { x: -0.4, y: 0 },
  rg: { x: -0.4, y: 1.2 },
  rt: { x: -0.4, y: 2.4 },
  te: { x: -0.7, y: -5.6 },
  fb: { x: -0.7, y: 5.6 },
  x: { x: -0.4, y: -22 },
  z: { x: -0.4, y: 22 },
  qb: { x: -5, y: 0.4 },
  rb: { x: -15, y: 0 },
  le: { x: 1, y: -2.2 },
  dt1: { x: 1, y: -0.7 },
  dt2: { x: 1, y: 0.8 },
  re: { x: 1, y: 2.3 },
  wlb: { x: 1.1, y: -6.2 },
  mlb: { x: 1.2, y: 0.2 },
  slb: { x: 1.1, y: 6.4 },
  lcb: { x: 1, y: -22 },
  rcb: { x: 1, y: 22 },
  ss: { x: 14, y: 7 },
  fs: { x: 40, y: 0 },
};

const FIELD_GOAL_FORMATION: Record<string, Spot> = {
  lt: { x: -0.5, y: -2.6 },
  lg: { x: -0.5, y: -1.3 },
  c: { x: -0.5, y: 0 },
  rg: { x: -0.5, y: 1.3 },
  rt: { x: -0.5, y: 2.6 },
  te: { x: -0.5, y: -4.3 },
  x: { x: -0.5, y: 4.3 },
  fb: { x: -1, y: -6.4 },
  z: { x: -1, y: 6.4 },
  qb: { x: -7.6, y: 0.15 },
  rb: { x: -10.2, y: -1.15 },
  le: { x: 1, y: -2.5 },
  dt1: { x: 1, y: -0.8 },
  dt2: { x: 1, y: 0.8 },
  re: { x: 1, y: 2.5 },
  wlb: { x: 1.05, y: -5.4 },
  slb: { x: 1.05, y: 5.4 },
  mlb: { x: 1.4, y: 0 },
  lcb: { x: 1.3, y: -8 },
  rcb: { x: 1.3, y: 8 },
  ss: { x: 10, y: -4 },
  fs: { x: 16, y: 3 },
};

const PUNT_DEFENSE: Record<string, Job> = {
  le: { kind: "rush" },
  dt1: { kind: "rush" },
  dt2: { kind: "rush" },
  re: { kind: "rush" },
  wlb: { kind: "rush" },
  mlb: { kind: "rush" },
  slb: { kind: "rush" },
  lcb: { kind: "man", target: "x" },
  rcb: { kind: "man", target: "z" },
  ss: { kind: "zone", dx: 16, dy: 6 },
  fs: { kind: "return" },
};

const FIELD_GOAL_DEFENSE: Record<string, Job> = {
  le: { kind: "rush" },
  dt1: { kind: "rush" },
  dt2: { kind: "rush" },
  re: { kind: "rush" },
  wlb: { kind: "rush" },
  mlb: { kind: "rush" },
  slb: { kind: "rush" },
  lcb: { kind: "zone", dx: 8, dy: -8 },
  rcb: { kind: "zone", dx: 8, dy: 8 },
  ss: { kind: "zone", dx: 14, dy: -3 },
  fs: { kind: "return" },
};

const FIELD_LABELS: Partial<Record<PlayId, Record<string, string>>> = {
  punt: { c: "LS", rb: "P", qb: "PP", x: "G", z: "G", fs: "R", lcb: "J", rcb: "J" },
  "field-goal": { c: "LS", qb: "H", rb: "K" },
};

export const DEFENSE_JOBS: Record<string, Job> = {
  le: { kind: "rush" },
  dt1: { kind: "rush" },
  dt2: { kind: "rush" },
  re: { kind: "rush" },
  wlb: { kind: "zone", dx: 5, dy: -6.5 },
  mlb: { kind: "zone", dx: 4.5, dy: 0.2 },
  slb: { kind: "zone", dx: 5, dy: 6.5 },
  lcb: { kind: "man", target: "x" },
  rcb: { kind: "man", target: "z" },
  ss: { kind: "man", target: "te" },
  fs: { kind: "zone", dx: 15, dy: 0 },
};

function assertJobs(): void {
  for (const play of PLAYS) {
    for (const slot of OFFENSE) {
      if (!play.jobs[slot.id]) throw new Error(`${play.id} is missing a job for ${slot.id}`);
    }
    for (const slot of DEFENSE) {
      if (!defenseJobs(play.id)[slot.id]) throw new Error(`${play.id} is missing a defense job for ${slot.id}`);
    }
  }
  for (const formation of [PUNT_FORMATION, FIELD_GOAL_FORMATION]) {
    for (const slot of [...OFFENSE, ...DEFENSE]) {
      if (!formation[slot.id]) throw new Error(`Special teams formation is missing ${slot.id}`);
    }
  }
}

export function defenseJobs(
  id: PlayId,
  formationId: FormationId = "pro",
  defFront: DefFront = "regular",
  defScheme: DefScheme = "man",
  defBlitz: DefBlitz = "none",
): Record<string, Job> {
  if (id === "punt") return PUNT_DEFENSE;
  if (id === "field-goal") return FIELD_GOAL_DEFENSE;
  return defenseJobsFor(id, formationId, defFront, defScheme, defBlitz);
}

export const FORMATIONS: { id: FormationId; name: string; spots: Record<string, Spot> }[] = [
  { id: "pro", name: "Pro", spots: {} },
  {
    id: "twins-left",
    name: "Twins left",
    spots: {
      z: { x: -1.4, y: -10.6 },
    },
  },
  {
    id: "twins-right",
    name: "Twins right",
    spots: {
      x: { x: -1.2, y: 10.6 },
      z: { x: -1.6, y: 14.2 },
      te: { x: -1.1, y: -6.4 },
    },
  },
  {
    id: "shotgun",
    name: "Shotgun",
    spots: {
      qb: { x: -5.4, y: 0 },
      rb: { x: -5.5, y: 2.6 },
      fb: { x: -1.3, y: -10.4 },
      wlb: { x: 4.2, y: -2.2 },
    },
  },
];

export function formationSpot(id: PlayId, formationId: FormationId, playerId: string): Spot | null {
  if (id === "punt") return PUNT_FORMATION[playerId] ?? null;
  if (id === "field-goal") return FIELD_GOAL_FORMATION[playerId] ?? null;
  return FORMATIONS.find((formation) => formation.id === formationId)?.spots[playerId] ?? null;
}

export function fieldLabel(id: PlayId, playerId: string, name: string, formationId?: FormationId): string {
  if (formationId === "shotgun" && playerId === "fb" && id !== "punt" && id !== "field-goal") return "S";
  return FIELD_LABELS[id]?.[playerId] ?? name;
}

assertJobs();

export const PLAYER_SPEED_SCALE = 0.64;
export const PASS_SPEED_RATIO = 2.5;

export function passYardsPerSecond(): number {
  const receivers = OFFENSE.filter((slot) => slot.role === "wr" || slot.role === "te" || slot.role === "rb");
  const fastest = Math.max(...receivers.map((slot) => slot.speed));
  return fastest * PLAYER_SPEED_SCALE * PASS_SPEED_RATIO;
}

export function playById(id: PlayId): PlayDef {
  const play = PLAYS.find((item) => item.id === id);
  if (!play) throw new Error(`Unknown play ${id}`);
  return play;
}

export function cloneJob(job: Job): Job {
  if (job.kind === "release") {
    return { kind: "release", target: job.target, points: job.points.map((pt) => ({ ...pt })) };
  }
  if (job.kind === "route") {
    return { kind: "route", points: job.points.map((pt) => ({ ...pt })) };
  }
  return { ...job };
}

const MIRROR_TARGET: Record<string, string> = {
  le: "re",
  re: "le",
  dt1: "dt2",
  dt2: "dt1",
  wlb: "slb",
  slb: "wlb",
  lcb: "rcb",
  rcb: "lcb",
};

function mirrorTarget(id: string): string {
  return MIRROR_TARGET[id] ?? id;
}

function mirrorJob(job: Job): Job {
  if (job.kind === "route") {
    return { kind: "route", points: job.points.map((pt) => ({ dx: pt.dx, dy: -pt.dy })) };
  }
  if (job.kind === "release") {
    return {
      kind: "release",
      target: mirrorTarget(job.target),
      points: job.points.map((pt) => ({ dx: pt.dx, dy: -pt.dy })),
    };
  }
  if (job.kind === "block") return { kind: "block", target: mirrorTarget(job.target) };
  return cloneJob(job);
}

function flipGeometry(job: Job): Job {
  if (job.kind === "route" || job.kind === "release") {
    return { ...job, points: job.points.map((pt) => ({ dx: pt.dx, dy: -pt.dy })) };
  }
  return job;
}

function receiverFlipped(formationId: FormationId, id: string): boolean {
  const spot = FORMATIONS.find((formation) => formation.id === formationId)?.spots[id];
  if (!spot) return false;
  if (id === "x") return spot.y > 0;
  if (id === "z") return spot.y < 0;
  if (id === "te") return spot.y < 0;
  return false;
}

const RUN_MIRROR = new Set(["rb", "fb"]);

function pairedReceivers(formationId: FormationId): { inside: string; outside: string; side: "left" | "right" } | null {
  if (formationId === "twins-left") return { inside: "z", outside: "x", side: "left" };
  if (formationId === "twins-right") return { inside: "x", outside: "z", side: "right" };
  if (formationId === "shotgun") return { inside: "fb", outside: "x", side: "left" };
  return null;
}

function complementRoute(outside: Job, side: "left" | "right"): Job {
  const sideline = side === "left" ? -1 : 1;
  const points = outside.kind === "route" ? outside.points : [];
  const last = points[points.length - 1] ?? { dx: 12, dy: 0 };
  const towardSideline = last.dy * sideline;
  const route =
    towardSideline > 2.5
      ? [{ dx: 4, dy: -sideline * 1.4 }, { dx: 11, dy: -sideline * 7 }]
      : towardSideline < -2.5
        ? [{ dx: 6, dy: sideline * 0.4 }, { dx: 14, dy: sideline * 5.5 }]
        : [{ dx: 7, dy: -sideline * 0.6 }, { dx: 16, dy: -sideline * 6 }];
  return { kind: "route", points: route.map((pt) => ({ ...pt })) };
}

export function jobsFor(play: PlayDef, side: RunSide, formationId: FormationId = "pro"): Record<string, Job> {
  const jobs: Record<string, Job> = {};
  for (const [id, job] of Object.entries(play.jobs)) {
    let next = play.kind === "run" && side === "left" && RUN_MIRROR.has(id) ? mirrorJob(job) : cloneJob(job);
    // Flipped TE (e.g. Twins right) also mirrors block/release targets to the left side.
    if (id === "te" && receiverFlipped(formationId, id)) next = mirrorJob(cloneJob(job));
    else if (receiverFlipped(formationId, id)) next = flipGeometry(next);
    jobs[id] = next;
  }
  const pair = pairedReceivers(formationId);
  if (pair && play.kind === "pass") {
    const outside = jobs[pair.outside];
    if (outside) jobs[pair.inside] = complementRoute(outside, pair.side);
  }
  if (formationId === "shotgun" && play.kind === "run") {
    jobs.fb = { kind: "release", points: [{ dx: 1.4, dy: 0.4 }], target: "ss" };
  }
  return jobs;
}

export const PLAY_KEY: Partial<Record<PlayId, string>> = {
  dive: "1",
  "off-tackle": "2",
  sweep: "3",
  slant: "4",
  out: "5",
  curl: "6",
  post: "7",
  fly: "8",
  punt: "9",
  "field-goal": "0",
};

export function playGroup(play: PlayDef): "run" | "pass" | "special" {
  if (play.kind === "run") return "run";
  if (play.kind === "pass") return "pass";
  return "special";
}
