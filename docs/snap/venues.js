// Spiele, Teams und Wetter. Ohne DOM, auch für game/check-match.mjs.
import { expand } from "./engine.js";

export const TEAM = {
  NE: { city: "Foxborough", name: "Patriots", shirt: "#14284b", trim: "#c8102e", helm: "#c3cad1", num: "#fff", edge: "#c8102e", pants: "#c3cad1", mask: "#c8102e", chip: "#14284b", stripe: "#14284b" },
  KC: { city: "Kansas City", name: "Chiefs", shirt: "#f4f4f2", trim: "#e31837", helm: "#d5152f", num: "#c8102e", edge: "#ffd21f", pants: "#d5152f", mask: "#f2f2ee", chip: "#b3122a", stripe: "#f4f4f2" },
  LA: { city: "Los Angeles", name: "Rams", shirt: "#1b3f9c", trim: "#ffd21f", helm: "#1b3f9c", num: "#ffd21f", edge: "#0a1a4a", pants: "#ffd21f", mask: "#4169d8", chip: "#1b3f9c", end: "#1b3f9c", stripe: "#ffd21f" },
  BUF: { city: "Orchard Park", name: "Bills", shirt: "#0a3a9a", trim: "#d50a0a", helm: "#f2f3f5", num: "#fff", edge: "#d50a0a", pants: "#eef0f3", mask: "#f2f2f2", chip: "#0a3a9a", stripe: "#0a3a9a" },
  BAL: { city: "Baltimore", name: "Ravens", shirt: "#f4f4f2", trim: "#4a2a91", helm: "#25202f", num: "#4a2a91", edge: "#c9a227", pants: "#25202f", mask: "#7a55d0", chip: "#4a2a91", stripe: "#7a55d0" },
};
// Übrige Teams: Name, Stadt, Hauptfarbe, Zweitfarbe, Helm, Hose, Gitter, Helmstreifen
for (const [t, name, city, a, b, helm, pants, mask, stripe] of [
  ["ARI", "Cardinals", "Glendale", "#97233f", "#ffb612", "#f2f2ee", "#f2f2ee", "#8d939b", "#97233f"], ["ATL", "Falcons", "Atlanta", "#a71930", "#c9ced4", "#17191c", "#17191c", "#17191c", "#a71930"],
  ["CAR", "Panthers", "Charlotte", "#0b7fbf", "#17191c", "#b9c0c7", "#b9c0c7", "#17191c", "#0b7fbf"], ["CHI", "Bears", "Chicago", "#0f1f3d", "#d3480f", "#0f1f3d", "#f2f2ee", "#0f1f3d", "#d3480f"],
  ["CIN", "Bengals", "Cincinnati", "#17191c", "#fb4f14", "#fb4f14", "#f2f2ee", "#17191c", "#17191c"], ["CLE", "Browns", "Cleveland", "#3d2413", "#ff5a14", "#ff5a14", "#ff5a14", "#3d2413", "#f2f2ee"],
  ["DAL", "Cowboys", "Arlington", "#12264f", "#b7c0c8", "#b7c0c8", "#b7c0c8", "#8d939b", "#12264f"], ["DEN", "Broncos", "Denver", "#e04a10", "#12264f", "#12264f", "#f2f2ee", "#12264f", "#e04a10"],
  ["DET", "Lions", "Detroit", "#0076b6", "#b7c0c8", "#b7c0c8", "#b7c0c8", "#0076b6", "#0076b6"], ["GB", "Packers", "Green Bay", "#1f3d2c", "#ffb612", "#ffb612", "#ffb612", "#1f3d2c", "#1f3d2c"],
  ["HOU", "Texans", "Houston", "#0b2239", "#c0182c", "#0b2239", "#f2f2ee", "#0b2239", "#c0182c"], ["IND", "Colts", "Indianapolis", "#0f3a86", "#f2f2ee", "#f2f2ee", "#f2f2ee", "#8d939b", "#0f3a86"],
  ["JAX", "Jaguars", "Jacksonville", "#00677f", "#d7a22a", "#17191c", "#17191c", "#17191c", "#d7a22a"], ["LV", "Raiders", "Las Vegas", "#17191c", "#b7c0c8", "#b7c0c8", "#b7c0c8", "#b7c0c8", "#17191c"],
  ["LAC", "Chargers", "Los Angeles", "#0080c6", "#ffc20e", "#f2f2ee", "#ffc20e", "#ffc20e", "#0080c6"], ["MIA", "Dolphins", "Miami", "#008e97", "#fc4c02", "#f2f2ee", "#f2f2ee", "#008e97", "#fc4c02"],
  ["MIN", "Vikings", "Minneapolis", "#4f2683", "#ffc62f", "#4f2683", "#f2f2ee", "#4f2683", "#ffc62f"], ["NO", "Saints", "New Orleans", "#17191c", "#d3bc8d", "#d3bc8d", "#d3bc8d", "#17191c", "#17191c"],
  ["NYG", "Giants", "East Rutherford", "#0f2a7a", "#c0182c", "#0f2a7a", "#c9ced4", "#8d939b", "#c0182c"], ["NYJ", "Jets", "East Rutherford", "#125740", "#f2f2ee", "#f2f2ee", "#f2f2ee", "#125740", "#125740"],
  ["PHI", "Eagles", "Philadelphia", "#0b4a50", "#b7c0c8", "#0b4a50", "#f2f2ee", "#17191c", "#b7c0c8"], ["PIT", "Steelers", "Pittsburgh", "#17191c", "#ffb612", "#17191c", "#ffb612", "#17191c", "#ffb612"],
  ["SEA", "Seahawks", "Seattle", "#10233f", "#69be28", "#10233f", "#10233f", "#10233f", "#69be28"], ["SF", "49ers", "Santa Clara", "#aa0a0a", "#b3995d", "#b3995d", "#b3995d", "#8d939b", "#aa0a0a"],
  ["TB", "Buccaneers", "Tampa", "#c40a0a", "#3a332e", "#6d6a66", "#6d6a66", "#17191c", "#c40a0a"], ["TEN", "Titans", "Nashville", "#12264f", "#4b92db", "#12264f", "#4b92db", "#12264f", "#c0182c"],
  ["WAS", "Washington", "Landover", "#5a1414", "#ffb612", "#5a1414", "#ffb612", "#ffb612", "#ffb612"],
]) TEAM[t] = { city, name, shirt: a, trim: b, helm, num: "#fff", edge: b, pants, mask, chip: a, end: a, stripe };
// Trikots: ab Werk wie oben. Im Saisonmodus trägt der Gegner Weiß, wenn dein Team dunkel spielt, und umgekehrt.
const KIT = Object.fromEntries(Object.entries(TEAM).map(([t, { shirt, num, trim, edge }]) => [t, { shirt, num, trim, edge }])), white = "#f4f4f2";
export function dress(me, opp) {
  for (const t in KIT) Object.assign(TEAM[t], KIT[t]);
  if (!opp) return;
  const T = TEAM[opp], light = T.shirt === white, want = TEAM[me].shirt !== white;
  if (light !== want) Object.assign(T, want ? { shirt: white, num: T.chip, trim: T.chip, edge: KIT[opp].trim } : { shirt: T.chip, num: "#fff", trim: KIT[opp].edge });
}
// wx: Wetter am echten Spieltag. temp in °C.
export const GAMES = [
  { id: "2017_01_KC_NE", home: "NE", away: "KC", first: "NE", po: false, city: "Foxborough", title: "Chiefs @ Patriots", year: "2017", when: "Donnerstag, 7. September 2017", wx: "clear", temp: 17, crowd: ["#14284b", "#c8102e", "#d9dde2"], qb: { NE: "Tom Brady", KC: "Alex Smith" } },
  { id: "2018_11_KC_LA", home: "LA", away: "KC", first: "LA", po: false, city: "Los Angeles", title: "Chiefs @ Rams", year: "2018", when: "Montag, 19. November 2018", wx: "cloud", temp: 18, crowd: ["#1b3f9c", "#ffd21f", "#e9e3d0"], qb: { LA: "Jared Goff", KC: "Patrick Mahomes" } },
  { id: "2024_20_BAL_BUF", home: "BUF", away: "BAL", first: "BAL", po: true, city: "Orchard Park", title: "Ravens @ Bills", year: "Playoffs 2025", when: "Sonntag, 19. Januar 2025, Divisional Round", wx: "snow", temp: -7, crowd: ["#0a3a9a", "#d50a0a", "#eef0f3"], qb: { BUF: "Josh Allen", BAL: "Lamar Jackson" } },
];
export const WX = { clear: "Klar", cloud: "Bewölkt", rain: "Regen", snow: "Schnee", dome: "Halle" };
export const venue = id => GAMES.find(g => g.id === id) || GAMES[0];

// Modell für eine Partie: Playbook, Kader, Team-Tendenz und Wettereinfluss
export function bundle(M, snaps, data, wx) {
  const w = data.wx[wx];
  return { ...M, real: data.real, roster: data.roster, tilt: data.tilt, lib: data.plays ? expand(data.plays, snaps) : snaps, air: w?.comp || 0, fgAir: w?.fg || 0, slip: w ? .65 : 1 };
}
