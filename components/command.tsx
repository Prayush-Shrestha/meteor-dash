"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowDownUp, ArrowLeftRight, ArrowRight, ArrowUpRight, AudioLines, Check, CircleHelp, Crosshair, Earth, Gauge, Home, LockKeyhole, Orbit, Play, Rocket, Settings2, Shield, Sparkles, Star, Trophy, Warehouse } from "lucide-react";
import { missionIds, missions, skins, type MissionId, type Settings } from "@/game/catalog";
import { HeroOrbit } from "./hero-orbit";
import { earnedStars, unlocked, useProfile } from "./profile";

const navigation = [
  { href: "/", label: "Command", icon: Home },
  { href: "/missions/", label: "Missions", icon: Crosshair },
  { href: "/hangar/", label: "Hangar", icon: Warehouse },
  { href: "/settings/", label: "Settings", icon: Settings2 },
];
const zoneIcons = { earth: Earth, belt: Orbit, deep: Sparkles };

export function Header() {
  const path = usePathname();
  const { stars } = useProfile();
  if (path?.startsWith("/flight/")) return null;
  return (
    <header className="site-header">
      <div className="site-header-content site-width">
        <Link prefetch={false} className="brand" href="/" aria-label="Meteor Dash command">
          <span className="brand-symbol"><Rocket size={19} strokeWidth={2.35} /></span>
          <span>METEOR<span className="brand-accent">DASH</span></span>
        </Link>
        <nav className="nav-links" aria-label="Main navigation">
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link prefetch={false} key={href} href={href} aria-current={path === href || path + "/" === href ? "page" : undefined}>
              <Icon size={16} />{label}
            </Link>
          ))}
        </nav>
        <Link prefetch={false} className="star-bank" href="/hangar/" aria-label={stars + " stars available in hangar"}>
          <Star size={16} fill="currentColor" /> <strong>{stars}</strong><span>Stars</span>
        </Link>
      </div>
    </header>
  );
}

export function MedalRow({ count }: { count: number }) {
  return (
    <span className="medal-row" role="img" aria-label={count + " of 3 stars"}>
      {[1, 2, 3].map((medal) => <Star key={medal} size={15} className={medal <= count ? "earned" : ""} fill={medal <= count ? "currentColor" : "none"} />)}
    </span>
  );
}

function MissionsGrid({ detailed = false }: { detailed?: boolean }) {
  const { profile } = useProfile();
  return (
    <div className="missions-grid">
      {missionIds.map((id) => {
        const mission = missions[id], Icon = zoneIcons[id];
        const open = unlocked(profile.medals, id);
        const index = missionIds.indexOf(id);
        const body = <>
          <div className={"mission-image image-" + id}>
            <span className="mission-number eyebrow"><Icon size={14} /> SECTOR {mission.number}</span>
            <MedalRow count={profile.medals[id]} />
          </div>
          <div className="mission-body">
            <div className="mission-name"><h3>{mission.name}</h3>{open ? <ArrowUpRight size={19} /> : <LockKeyhole size={16} />}</div>
            <p className="mission-subtitle">{mission.title}</p>
            {detailed && <><p className="mission-description">{mission.description}</p><p className="mission-rating">{open ? mission.rating : "Complete " + missions[missionIds[index - 1]].name + " to unlock."}</p></>}
          </div>
        </>;
        return open
          ? <Link prefetch={false} key={id} href={"/flight/" + id + "/"} className={"mission-card zone-" + id}>{body}</Link>
          : <article key={id} className={"mission-card locked zone-" + id}>{body}</article>;
      })}
    </div>
  );
}

export function Command() {
  const { profile, ready } = useProfile();
  return (
    <main className="site-width command-page">
      <section className="hero">
        {ready && !profile.settings.reduced && <HeroOrbit />}
        <div className="hero-content">
          <p className="eyebrow hero-tag"><span /> ENDLESS ARCADE</p>
          <h1>Meteor<br /> <em>Dash</em></h1>
          <p className="hero-description">Dodge the debris. Chase the stars.<br className="desktop-break" /> See how far you can fly.</p>
          <div className="hero-actions">
            <Link prefetch={false} className="button primary" href="/flight/endless/"><Play size={16} fill="currentColor" /> Launch Endless <ArrowRight className="action-arrow" size={17} /></Link>
            <Link prefetch={false} className="button secondary" href="/missions/"><Crosshair size={17} /> Missions</Link>
          </div>
        </div>
        <div className="best-card"><span className="best-icon"><Trophy size={19} /></span><span><span className="eyebrow">PERSONAL BEST</span><strong>{profile.best.toLocaleString("en-US")}</strong></span></div>
      </section>
      <section className="command-missions" aria-labelledby="mission-heading">
        <div className="section-heading"><div><h2 id="mission-heading">Flight missions</h2><p>Earn stars and unlock new zones.</p></div><Link prefetch={false} className="text-link" href="/missions/">Mission briefings <ArrowRight size={16} /></Link></div>
        <MissionsGrid />
      </section>
      <footer className="command-footer"><span><ArrowLeftRight size={15} /> Drag or use arrow keys to steer</span><span><Shield size={15} /> Shields absorb one hit</span></footer>
    </main>
  );
}

export function MissionSelect() {
  const { profile } = useProfile();
  return (
    <main className="site-width subpage">
      <div className="page-heading"><span className="eyebrow heading-kicker"><Crosshair size={16} /> MISSION CONTROL</span><h1>Flight missions</h1><p>Complete each operation to unlock the next zone. Earn stars for your hangar.</p></div>
      <div className="mission-progress"><Star size={19} fill="currentColor" /><strong>{earnedStars(profile)} / 9</strong> mission stars earned</div>
      <MissionsGrid detailed />
    </main>
  );
}

export function Hangar() {
  const { profile, ready, stars, useSkin } = useProfile();
  return (
    <main className="site-width subpage">
      <div className="page-heading"><span className="eyebrow heading-kicker"><Warehouse size={16} /> ROCKET HANGAR</span><h1>Choose your ride</h1><p>Spend mission stars on new paint jobs. Every rocket flies the same.</p></div>
      <div className="mission-progress"><Star size={19} fill="currentColor" /><strong>{stars}</strong> stars available</div>
      <div className="skin-grid">
        {skins.map((skin) => {
          const equipped = profile.equipped === skin.id, owned = profile.owned.includes(skin.id);
          return (
            <article className={"skin-card skin-" + skin.id} key={skin.id}>
              <div className="skin-display"><div className="skin-orbit" /><div className="skin-rocket" aria-hidden="true" style={{ backgroundColor: skin.hull }}><i style={{ backgroundColor: skin.accent }} /><b style={{ backgroundColor: skin.shade }} /></div></div>
              <div className="skin-body"><h2>{skin.name}</h2><p>{skin.description}</p>
                <button className={"button " + (equipped ? "secondary" : "primary")} type="button" disabled={!ready || equipped || (!owned && stars < skin.cost)} onClick={() => useSkin(skin.id)}>
                  {equipped ? <><Check size={17} /> Equipped</> : owned ? <><Rocket size={17} /> Equip</> : <><Star size={17} /> Unlock for {skin.cost} stars</>}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}

export function SettingsPanel() {
  const { profile, ready, setSetting } = useProfile();
  const items: { key: keyof Settings; name: string; description: string; icon: typeof AudioLines }[] = [
    { key: "sound", name: "Sound effects", description: "Play sounds for pickups, shields, and impacts.", icon: AudioLines },
    { key: "reduced", name: "Reduced effects", description: "Skip menu motion and parallax. Use fewer particles and a shorter crash effect.", icon: Sparkles },
  ];
  return (
    <main className="site-width subpage settings-page">
      <div className="page-heading"><span className="eyebrow heading-kicker"><Settings2 size={16} /> PREFERENCES</span><h1>Settings</h1><p>Adjust what you hear and see during flight.</p></div>
      <section className="settings-card" aria-label="Flight preferences">
        {items.map(({ key, name, description, icon: Icon }) =>
          <div key={key} className="setting-row">
            <span className="setting-icon"><Icon size={22} /></span>
            <div><h2 id={key + "-label"}>{name}</h2><p id={key + "-description"}>{description}</p></div>
            <button type="button" className="switch" role="switch" aria-checked={profile.settings[key]} aria-labelledby={key + "-label"} aria-describedby={key + "-description"} disabled={!ready} onClick={() => setSetting(key, !profile.settings[key])}><span /></button>
          </div>,
        )}
      </section>
      <section className="settings-card controls-card" aria-labelledby="controls-heading">
        <h2 id="controls-heading"><CircleHelp size={19} /> Flight controls</h2>
        <p><ArrowDownUp size={17} /> <span><strong>Touch</strong> Drag anywhere on the flight area to steer.</span></p>
        <p><ArrowLeftRight size={17} /> <span><strong>Keyboard</strong> Use ← / → or A / D to steer. Press Esc to pause or resume.</span></p>
        <p><Gauge size={17} /> <span><strong>Combos</strong> Collect stars close together to multiply their points.</span></p>
      </section>
    </main>
  );
}
