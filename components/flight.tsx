"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, ArrowRight, Box, Clock3, Crosshair, Flag, LockKeyhole, Pause, Play, Rocket, RotateCcw, Shield, ShieldOff, Sparkles, Star, Trophy } from "lucide-react";
import { initialFlight, missionIds, missions, type FlightInput, type FlightView, type Mode } from "@/game/catalog";
import type { createFlight } from "@/game/flight";
import { MedalRow } from "./command";
import { unlocked, useProfile } from "./profile";

type Engine = ReturnType<typeof createFlight>;
const formatTime = (seconds: number) => {
  const value = Math.max(0, Math.ceil(seconds));
  return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
};

export function Flight({ mode }: { mode: Mode }) {
  const { ready, profile, record } = useProfile();
  const [view, setView] = useState(() => initialFlight(mode));
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [effectReward, setEffectReward] = useState(0);
  const [personalBest, setPersonalBest] = useState(false);
  const parent = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine>(null);
  const replay = useRef<HTMLButtonElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const profileRef = useRef(profile);
  const recordRef = useRef(record);
  const isEndless = mode === "endless";
  const mission = isEndless ? undefined : missions[mode];
  const canFly = ready && (isEndless || unlocked(profile.medals, mode));
  const { equipped, settings: { sound, reduced } } = profile;

  useEffect(() => { recordRef.current = record; profileRef.current = profile; }, [record, profile]);

  useEffect(() => {
    if (!canFly || !parent.current) return;
    const host = parent.current;
    let active = true;
    let instance: Engine | undefined;
    void import("@/game/flight").then(({ createFlight }) => {
      if (!active) return;
      instance = createFlight(host, {
        mode, skin: equipped, settings: { sound, reduced },
        onView(next) { setView(next); setLoaded(true); },
        onResult(result) {
          const previous = profileRef.current;
          setEffectReward(mode === "endless" ? 0 : Math.max(0, result.award - previous.medals[mode]));
          setPersonalBest(mode === "endless" && result.score > previous.best);
          recordRef.current(mode, result);
        },
      });
      engine.current = instance;
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      instance?.destroy();
      engine.current = null;
    };
  }, [mode, canFly, equipped, sound, reduced, attempt]);

  useEffect(() => {
    if (view.status === "finished") replay.current?.focus();
    if (view.status === "paused") resume.current?.focus();
    if (view.status === "flying") parent.current?.querySelector("canvas")?.focus({ preventScroll: true });
  }, [view.status]);

  function control(input: FlightInput) {
    engine.current?.command(input);
  }

  function directionButton(direction: -1 | 1) {
    const Icon = direction === -1 ? ArrowLeft : ArrowRight;
    return <button type="button" className="direction-button" aria-label={direction === -1 ? "Steer left" : "Steer right"} disabled={view.status !== "flying"}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        engine.current?.hold(direction, true);
      }}
      onPointerUp={() => engine.current?.hold(direction, false)}
      onPointerCancel={() => engine.current?.hold(direction, false)}
      onLostPointerCapture={() => engine.current?.hold(direction, false)}
      onBlur={() => engine.current?.hold(direction, false)}
      onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") engine.current?.hold(direction, true); }}
      onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") engine.current?.hold(direction, false); }}
    ><Icon size={18} /></button>;
  }

  const readyView = view.status === "ready";
  const paused = view.status === "paused";
  const finished = view.status === "finished";
  const nextId = !isEndless && view.success ? missionIds[missionIds.indexOf(mode) + 1] : undefined;
  const exit = isEndless ? "/" : "/missions/";
  const objective = mode === "earth" ? view.cargo + " / 4 cargo" : mode === "deep" ? view.formations + " / 8 formations" : mode === "belt" ? "Survive storm" : view.combo > 1 ? "×" + view.combo + " combo" : "Collect stars";

  return (
    <main className={"flight-page zone-" + view.zone}>
      <header className="flight-header">
        <Link prefetch={false} href={exit} className="icon-button" aria-label={isEndless ? "Back to command" : "Back to missions"}><ArrowLeft size={21} /></Link>
        <div className="flight-title" aria-live="polite"><span className="eyebrow">{isEndless ? "ENDLESS MODE" : mission?.title.toUpperCase()}</span><h1 key={view.zone}>{missions[view.zone].name}</h1></div>
        <button type="button" className="icon-button" aria-label={paused ? "Resume" : "Pause"} disabled={view.status !== "flying" && !paused} onClick={() => control(paused ? "resume" : "pause")}>{paused ? <Play size={20} /> : <Pause size={20} />}</button>
      </header>
      <div className="flight-layout">
        <aside className="flight-guide left-guide">
          <span className="guide-icon"><Crosshair size={22} /></span>
          <h2>{isEndless ? "Endless flight" : mission?.title}</h2>
          <p>{mission?.description ?? "Fly through all three zones and beat your personal best."}</p>
          {mission && <p className="guide-detail">{mission.rating}</p>}
        </aside>
        <div className="flight-column">
          <div className="flight-stats">
            <div><Trophy size={16} /><span><small>{isEndless ? "Score" : "Flight stars"}</small><strong>{isEndless ? view.score : view.stars}</strong></span></div>
            <div><Clock3 size={16} /><span><small>{mission ? "Time left" : "Flight time"}</small><strong>{formatTime(mission ? mission.duration - view.elapsed : Math.floor(view.elapsed))}</strong></span></div>
            <div><Flag size={16} /><span><small>{isEndless ? "Personal best" : "Objective"}</small><strong>{isEndless ? profile.best : objective}</strong></span></div>
          </div>
          <section className="flight-board" aria-label="Meteor Dash gameplay">
            <div ref={parent} className="phaser-host" />
            {!ready || (!loaded && !error && canFly) ? <div className="board-loading" role="status">Preparing flight…</div> : null}
            {view.shield !== "off" && <div className={"shield-flag " + view.shield} role="status">{view.shield === "active" ? <Shield size={15} /> : <ShieldOff size={15} />}{view.shield === "active" ? "Shield active" : "Shield broken"}</div>}
            {view.combo > 1 && view.status === "flying" && <div key={view.combo} className="combo-flag"><Sparkles size={14} /> ×{view.combo} combo</div>}
            {error && <div className="flight-overlay"><h2>Flight couldn’t load</h2><button className="button primary" type="button" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Try again</button></div>}
            {ready && !canFly && <div className="flight-overlay"><span className="overlay-icon"><LockKeyhole size={24} /></span><h2>Mission locked</h2><p>Complete the previous mission to open this route.</p><Link prefetch={false} className="button primary" href="/missions/">Mission selection <ArrowRight size={17} /></Link></div>}
            {loaded && readyView && canFly && !error && <div className="flight-overlay launch-overlay">
              <span className="overlay-icon"><Rocket size={24} /></span><h2>{isEndless ? "Ready, pilot?" : mission?.title}</h2>
              <p>{mission?.description ?? "Dodge meteors, collect stars, and chase a new record."}</p>
              <button type="button" className="button primary" onClick={() => control("start")}><Play size={17} fill="currentColor" /> Launch flight</button>
            </div>}
            {paused && <div className="flight-overlay">
              <span className="overlay-icon"><Pause size={24} /></span><h2>Flight paused</h2>
              <div className="overlay-actions">
                <button ref={resume} type="button" className="button primary" onClick={() => control("resume")}><Play size={16} fill="currentColor" /> Resume</button>
                <button type="button" className="button secondary" onClick={() => control("restart")}><RotateCcw size={16} /> Restart</button>
              </div>
            </div>}
            {finished && <div className="flight-overlay result-overlay">
              <span className="overlay-icon"><Trophy size={24} /></span>
              <h2>{isEndless ? personalBest ? "New personal best!" : "Flight complete" : view.success ? "Mission complete" : "Mission failed"}</h2>
              {isEndless ? <div className="flight-results"><span>Final score<strong>{view.score}</strong></span><span>Personal best<strong>{profile.best}</strong></span><span>Zone reached<strong>{missions[view.zone].name}</strong></span></div>
                : <><MedalRow count={view.award} /><p>{view.success ? effectReward > 0 ? "+" + effectReward + " star" + (effectReward === 1 ? "" : "s") + " for your hangar" : "Your best mission rating is already saved." : "Stay clear of meteors and complete the flight objective."}</p></>}
              <div className="overlay-actions">
                <button ref={replay} type="button" className="button primary" onClick={() => control("restart")}><RotateCcw size={17} /> Replay</button>
                {nextId ? <Link prefetch={false} className="button secondary" href={"/flight/" + nextId + "/"}>Next mission <ArrowRight size={16} /></Link>
                  : <Link prefetch={false} className="button secondary" href={exit}>{isEndless ? "Command" : "Missions"}</Link>}
              </div>
            </div>}
          </section>
          <div className="flight-controls" role="group" aria-label="Steering controls">
            {directionButton(-1)}
            <div className="flight-hint"><ArrowLeftRight size={15} /> Drag to steer <span>·</span> ← / → keys</div>
            {directionButton(1)}
          </div>
        </div>
        <aside className="flight-guide right-guide">
          <span className="guide-icon"><Rocket size={22} /></span><h2>Flight controls</h2>
          <p>Drag anywhere on the flight area or steer with ← and →.</p>
          <p><Star size={17} /> Chain star pickups to boost your score.</p>
          <p>{mode === "earth" ? <Box size={17} /> : <Shield size={17} />}{mode === "earth" ? "Orange crates count toward delivery." : "Collect a shield to absorb one hit."}</p>
        </aside>
      </div>
    </main>
  );
}
