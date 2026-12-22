// Spiele, Teams und Wetter. Ohne DOM, auch für game/check-match.mjs.
import { expand } from "./engine.js";

export const TEAM = {
  NE: { name: "Patriots", shirt: "#14284b", trim: "#c8102e", helm: "#c3cad1", num: "#fff", edge: "#c8102e", pants: "#c3cad1", mask: "#c8102e", chip: "#14284b" },
  KC: { name: "Chiefs", shirt: "#f4f4f2", trim: "#e31837", helm: "#d5152f", num: "#c8102e", edge: "#ffd21f", pants: "#d5152f", mask: "#f2f2ee", chip: "#b3122a" },
  LA: { name: "Rams", shirt: "#1b3f9c", trim: "#ffd21f", helm: "#1b3f9c", num: "#ffd21f", edge: "#0a1a4a", pants: "#ffd21f", mask: "#4169d8", chip: "#1b3f9c", stripe: "#ffd21f" },
  BUF: { name: "Bills", shirt: "#0a3a9a", trim: "#d50a0a", helm: "#f2f3f5", num: "#fff", edge: "#d50a0a", pants: "#eef0f3", mask: "#f2f2f2", chip: "#0a3a9a" },
  BAL: { name: "Ravens", shirt: "#f4f4f2", trim: "#4a2a91", helm: "#25202f", num: "#4a2a91", edge: "#c9a227", pants: "#25202f", mask: "#7a55d0", chip: "#4a2a91", stripe: "#7a55d0" },
};
// wx: Wetter am echten Spieltag. temp in °C.
export const GAMES = [
  { id: "2017_01_KC_NE", home: "NE", away: "KC", first: "NE", po: false, city: "Foxborough", title: "Chiefs @ Patriots", year: "2017", when: "Donnerstag, 7. September 2017", wx: "clear", temp: 17, crowd: ["#14284b", "#c8102e", "#d9dde2"], qb: { NE: "Tom Brady", KC: "Alex Smith" } },
  { id: "2018_11_KC_LA", home: "LA", away: "KC", first: "LA", po: false, city: "Los Angeles", title: "Chiefs @ Rams", year: "2018", when: "Montag, 19. November 2018", wx: "cloud", temp: 18, crowd: ["#1b3f9c", "#ffd21f", "#e9e3d0"], qb: { LA: "Jared Goff", KC: "Patrick Mahomes" } },
  { id: "2024_20_BAL_BUF", home: "BUF", away: "BAL", first: "BAL", po: true, city: "Orchard Park", title: "Ravens @ Bills", year: "Playoffs 2025", when: "Sonntag, 19. Januar 2025, Divisional Round", wx: "snow", temp: -7, crowd: ["#0a3a9a", "#d50a0a", "#eef0f3"], qb: { BUF: "Josh Allen", BAL: "Lamar Jackson" } },
];
export const WX = { clear: "Klar", cloud: "Bewölkt", rain: "Regen", snow: "Schnee" };
export const venue = id => GAMES.find(g => g.id === id) || GAMES[0];

// Modell für eine Partie: Playbook, Kader, Team-Tendenz und Wettereinfluss
export function bundle(M, snaps, data, wx) {
  const w = data.wx[wx];
  return { ...M, real: data.real, roster: data.roster, tilt: data.tilt, lib: data.plays ? expand(data.plays, snaps) : snaps, air: w?.comp || 0, fgAir: w?.fg || 0, slip: w ? .65 : 1 };
}
