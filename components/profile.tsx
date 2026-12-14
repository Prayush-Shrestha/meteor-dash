"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { missionIds, skins, type FlightResult, type MissionId, type Mode, type Settings, type SkinId } from "@/game/catalog";

const KEY = "meteorDashProfileV1";
const BEST = "meteorDashBest";
const MUTE = "meteorDashMuted";

type Profile = {
  best: number;
  medals: Record<MissionId, number>;
  owned: SkinId[];
  equipped: SkinId;
  settings: Settings;
};

const baseProfile: Profile = {
  best: 0, medals: { earth: 0, belt: 0, deep: 0 },
  owned: ["pathfinder"], equipped: "pathfinder",
  settings: { sound: true, reduced: false },
};

function read(key: string) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

function write(key: string, value: string) {
  try { localStorage.setItem(key, value); }
  catch { /* Keep the current session playable if storage is blocked. */ }
}

function number(value: unknown) {
  const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : 0;
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
}

function loadProfile(): Profile {
  const oldBest = number(read(BEST));
  const settings = { sound: read(MUTE) !== "1", reduced: matchMedia("(prefers-reduced-motion: reduce)").matches };
  let saved: Partial<Profile>;
  try { saved = JSON.parse(read(KEY) ?? "{}") ?? {}; }
  catch { saved = {}; }
  const owned: SkinId[] = ["pathfinder", ...skins.filter((skin) =>
    skin.cost > 0 && Array.isArray(saved.owned) && saved.owned.includes(skin.id)).map((skin) => skin.id)];
  return {
    best: Math.max(oldBest, number(saved.best)),
    medals: {
      earth: Math.min(3, number(saved.medals?.earth)),
      belt: Math.min(3, number(saved.medals?.belt)),
      deep: Math.min(3, number(saved.medals?.deep)),
    },
    owned,
    equipped: saved.equipped && owned.includes(saved.equipped) ? saved.equipped : "pathfinder",
    settings: {
      sound: typeof saved.settings?.sound === "boolean" ? saved.settings.sound : settings.sound,
      reduced: typeof saved.settings?.reduced === "boolean" ? saved.settings.reduced : settings.reduced,
    },
  };
}

export function unlocked(medals: Profile["medals"], id: MissionId) {
  const i = missionIds.indexOf(id);
  return i === 0 || medals[missionIds[i - 1]] > 0;
}

export function earnedStars(profile: Profile) {
  return Object.values(profile.medals).reduce((total, medals) => total + medals, 0);
}

function balance(profile: Profile) {
  const spent = skins.filter((skin) => profile.owned.includes(skin.id)).reduce((total, skin) => total + skin.cost, 0);
  return Math.max(0, earnedStars(profile) - spent);
}

type ProfileContext = {
  profile: Profile;
  ready: boolean;
  stars: number;
  useSkin: (id: SkinId) => void;
  setSetting: (key: keyof Settings, value: boolean) => void;
  record: (mode: Mode, result: FlightResult) => void;
};

const Context = createContext<ProfileContext | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState(baseProfile);
  const [ready, setReady] = useState(false);
  const current = useRef(baseProfile);

  useEffect(() => {
    function sync() {
      current.current = loadProfile();
      setProfile(current.current);
      setReady(true);
    }
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === KEY || event.key === BEST || event.key === MUTE) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (ready) document.documentElement.dataset.effects = profile.settings.reduced ? "reduced" : "full";
  }, [ready, profile.settings.reduced]);

  function commit(transform: (previous: Profile) => Profile) {
    if (!ready) return;
    const next = transform(current.current);
    if (next === current.current) return;
    current.current = next;
    write(KEY, JSON.stringify(next));
    setProfile(next);
  }

  const value: ProfileContext = {
    profile, ready, stars: balance(profile),
    useSkin(id) {
      commit((previous) => {
        if (previous.equipped === id) return previous;
        if (previous.owned.includes(id)) return { ...previous, equipped: id };
        const skin = skins.find((item) => item.id === id);
        if (!skin || balance(previous) < skin.cost) return previous;
        return { ...previous, equipped: id, owned: [...previous.owned, id] };
      });
    },
    setSetting(key, value) {
      commit((previous) => ({ ...previous, settings: { ...previous.settings, [key]: value } }));
      if (ready && key === "sound") write(MUTE, value ? "0" : "1");
    },
    record(mode, result) {
      commit((previous) => {
        if (mode === "endless" && result.score > previous.best) {
          write(BEST, String(result.score));
          return { ...previous, best: result.score };
        }
        if (mode !== "endless" && result.success && result.award > previous.medals[mode]) {
          return { ...previous, medals: { ...previous.medals, [mode]: result.award } };
        }
        return previous;
      });
    },
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useProfile() {
  const value = useContext(Context);
  if (!value) throw new Error("ProfileProvider is missing");
  return value;
}
