import { byId, emptyLine, type Game, type PlayResult, type StatLine } from "./types";

function add(total: StatLine, line: StatLine): void {
  total.rushAtt += line.rushAtt;
  total.rushYds += line.rushYds;
  total.rushTd += line.rushTd;
  total.passAtt += line.passAtt;
  total.passComp += line.passComp;
  total.passYds += line.passYds;
  total.passTd += line.passTd;
  total.passInt += line.passInt;
  total.rec += line.rec;
  total.recYds += line.recYds;
  total.recTd += line.recTd;
  total.tackles += line.tackles;
  total.sacks += line.sacks;
  total.ints += line.ints;
  total.fgAtt += line.fgAtt;
  total.fgMade += line.fgMade;
  total.puntAtt += line.puntAtt;
  total.puntYds += line.puntYds;
}

function lineFor(stats: Record<string, StatLine>, id?: string): StatLine | null {
  if (!id) return null;
  const line = stats[id] ?? emptyLine();
  stats[id] = line;
  return line;
}

export function credit(stats: Record<string, StatLine>, result: PlayResult): void {
  if (result.kind === "field-goal" || result.kind === "punt") {
    creditKick(stats, result);
    return;
  }
  if (result.kind === "sack") {
    const quarterback = lineFor(stats, result.rusherId);
    if (quarterback) quarterback.rushYds += result.yards;
    const tackler = lineFor(stats, result.tacklerId);
    if (tackler) {
      tackler.tackles += 1;
      tackler.sacks += 1;
    }
    return;
  }

  if (result.kind === "run") {
    const rusher = lineFor(stats, result.rusherId);
    if (rusher) {
      rusher.rushAtt += 1;
      rusher.rushYds += result.yards;
      if (result.touchdown) rusher.rushTd += 1;
    }
    if (result.tacklerId && !result.touchdown) {
      const tackler = lineFor(stats, result.tacklerId);
      if (tackler) tackler.tackles += 1;
    }
    return;
  }

  if (result.kind === "incomplete") {
    const passer = lineFor(stats, result.passerId);
    if (passer) passer.passAtt += 1;
    return;
  }

  if (result.kind === "interception") {
    const passer = lineFor(stats, result.passerId);
    if (passer) {
      passer.passAtt += 1;
      passer.passInt += 1;
    }
    const defender = lineFor(stats, result.interceptorId);
    if (defender) defender.ints += 1;
    return;
  }

  const passer = lineFor(stats, result.passerId);
  if (passer) {
    passer.passAtt += 1;
    passer.passComp += 1;
    passer.passYds += result.yards;
    if (result.touchdown) passer.passTd += 1;
  }
  const receiver = lineFor(stats, result.receiverId);
  if (receiver) {
    receiver.rec += 1;
    receiver.recYds += result.yards;
    if (result.touchdown) receiver.recTd += 1;
  }
  if (result.tacklerId && !result.touchdown) {
    const tackler = lineFor(stats, result.tacklerId);
    if (tackler) tackler.tackles += 1;
  }
}

function creditKick(stats: Record<string, StatLine>, result: PlayResult): void {
  const kicker = lineFor(stats, result.rusherId);
  if (kicker && result.kind === "field-goal") {
    kicker.fgAtt += 1;
    if (result.good) kicker.fgMade += 1;
  }
  if (kicker && result.kind === "punt") {
    kicker.puntAtt += 1;
    kicker.puntYds += result.yards;
  }
  if (result.tacklerId && !result.touchdown) {
    const tackler = lineFor(stats, result.tacklerId);
    if (tackler) tackler.tackles += 1;
  }
}

export type BoxView = {
  offense: string[];
  defense: string[];
  players: string[];
};

function rushLine(line: StatLine): string {
  return `Rush ${line.rushAtt} att, ${line.rushYds} yds, ${line.rushTd} TD`;
}

function passLine(line: StatLine): string {
  return `Pass ${line.passComp}/${line.passAtt}, ${line.passYds} yds, ${line.passTd} TD, ${line.passInt} INT`;
}

function recLine(line: StatLine): string {
  return `Rec ${line.rec} for ${line.recYds}, ${line.recTd} TD`;
}

function playerActive(line: StatLine): boolean {
  return (
    line.rushAtt !== 0 ||
    line.rushYds !== 0 ||
    line.rushTd !== 0 ||
    line.passAtt !== 0 ||
    line.rec !== 0 ||
    line.tackles !== 0 ||
    line.sacks !== 0 ||
    line.ints !== 0 ||
    line.fgAtt !== 0 ||
    line.puntAtt !== 0
  );
}

function playerText(name: string, line: StatLine): string {
  const parts: string[] = [];
  if (line.rushAtt || line.rushYds || line.rushTd) {
    parts.push(line.rushAtt ? `${line.rushAtt} att, ${line.rushYds} yds, ${line.rushTd} TD` : `${line.rushYds} rush yds`);
  }
  if (line.passAtt) {
    parts.push(`${line.passComp}/${line.passAtt}, ${line.passYds} yds, ${line.passTd} TD, ${line.passInt} INT`);
  }
  if (line.rec) parts.push(`${line.rec} rec, ${line.recYds} yds, ${line.recTd} TD`);
  if (line.tackles) parts.push(`${line.tackles} tkl`);
  if (line.sacks) parts.push(`${line.sacks} sack${line.sacks === 1 ? "" : "s"}`);
  if (line.ints) parts.push(`${line.ints} INT`);
  if (line.fgAtt) parts.push(`${line.fgMade}/${line.fgAtt} FG`);
  if (line.puntAtt) parts.push(`${line.puntAtt} punt${line.puntAtt === 1 ? "" : "s"}, ${line.puntYds} yds`);
  return `${name}  ${parts.join(" · ")}`;
}

export function boxView(game: Game): BoxView {
  const offense = emptyLine();
  const defense = emptyLine();
  const players: string[] = [];
  for (const player of game.players) {
    const line = game.stats[player.id] ?? emptyLine();
    if (player.team === "off") add(offense, line);
    else add(defense, line);
    if (playerActive(line)) players.push(playerText(player.name, line));
  }
  return {
    offense: [rushLine(offense), passLine(offense), recLine(offense), `FG ${offense.fgMade}/${offense.fgAtt}`, `Punt ${offense.puntAtt} for ${offense.puntYds}`],
    defense: [`Tackles ${defense.tackles}`, `Sacks ${defense.sacks}`, `INT ${defense.ints}`],
    players,
  };
}

export function playerName(game: Game, id: string | undefined): string {
  return byId(game, id)?.name ?? "—";
}
