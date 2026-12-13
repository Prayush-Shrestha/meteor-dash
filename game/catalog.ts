export const missionIds = ["earth", "belt", "deep"] as const;
export type MissionId = (typeof missionIds)[number];
export type Mode = MissionId | "endless";

export const missions = {
  earth: {
    name: "Earth Orbit", title: "Cargo Run", number: "01", accent: "#57ddef",
    duration: 24, goal: 4, bonus: [5, 6],
    description: "Deliver four cargo crates through the orbital debris field.",
    rating: "Deliver 4, 5, or 6 cargo crates to earn up to three stars.",
  },
  belt: {
    name: "Asteroid Belt", title: "Meteor Storm", number: "02", accent: "#ffae70",
    duration: 26, goal: 0, bonus: [4, 7],
    description: "Survive 26 seconds as waves of meteors close in.",
    rating: "Survive to earn one star. Collect 4 or 7 flight stars to earn the next two.",
  },
  deep: {
    name: "Deep Space", title: "Drift Passage", number: "03", accent: "#b49bff",
    duration: 30, goal: 8, bonus: [5, 8],
    description: "Thread eight formations of drifting meteors and reach the exit.",
    rating: "Reach the exit to earn one star. Collect 5 or 8 flight stars to earn the next two.",
  },
} as const;

export const skins = [
  { id: "pathfinder", name: "Pathfinder", description: "Standard issue orbital courier.", cost: 0, hull: "#d5ecfa", shade: "#4e7aa5", accent: "#63dcff" },
  { id: "sunflare", name: "Sunflare", description: "Gold plating with ember trim.", cost: 2, hull: "#ffdf8b", shade: "#a34139", accent: "#ffae62" },
  { id: "nightshift", name: "Nightshift", description: "Violet plating and ion-blue trim.", cost: 4, hull: "#d9c8ff", shade: "#5e49ac", accent: "#68d8fa" },
] as const;

export type SkinId = (typeof skins)[number]["id"];
export type Settings = { sound: boolean; reduced: boolean };
export type FlightStatus = "ready" | "flying" | "paused" | "crashing" | "finished";
export type FlightView = {
  status: FlightStatus; zone: MissionId; elapsed: number; score: number;
  stars: number; cargo: number; formations: number; combo: number;
  shield: "off" | "active" | "broken";
  success: boolean; award: number;
};
export type FlightResult = Pick<FlightView, "success" | "award" | "score">;
export type FlightInput = "start" | "pause" | "resume" | "restart";

export function initialFlight(mode: Mode): FlightView {
  return {
    status: "ready", zone: mode === "endless" ? "earth" : mode, elapsed: 0, score: 0,
    stars: 0, cargo: 0, formations: 0, combo: 0, shield: "off", success: false, award: 0,
  };
}

export function rating(mission: MissionId, success: boolean, cargo: number, stars: number) {
  if (!success) return 0;
  const progress = mission === "earth" ? cargo : stars;
  return 1 + missions[mission].bonus.filter((target) => progress >= target).length;
}
