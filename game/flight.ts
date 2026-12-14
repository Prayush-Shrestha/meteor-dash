import * as Phaser from "phaser";
import { initialFlight, missions, rating, type FlightInput, type FlightResult, type FlightView, type MissionId, type Mode, type Settings, type SkinId } from "./catalog";
import { clamp, HULL, lerp, pacing, SHIP_MARGIN, SHIP_SPEED, waveAt, WIDTH, zoneAt } from "./patterns";
import { makeTextures } from "./art";
import { FlightAudio } from "./audio";

const STEP = 1 / 120;
const ROW_START = -36;
const COMBO_LIMIT = 5;
const ROCK_RADIUS = 19;
const IGNITION_LENGTH = .48;
const ZONE_FADE_LENGTH = .9;
const LABEL_LENGTH = .75;

type FlightOptions = {
  mode: Mode; skin: SkinId; settings: Settings;
  onView: (view: FlightView) => void;
  onResult: (result: FlightResult) => void;
};
type ItemKind = "meteor" | "star" | "cargo" | "shield";
type Item = {
  kind: ItemKind; sprite: Phaser.GameObjects.Image; baseX: number; radius: number;
  spin: number; drift: number; phase: number; gone: boolean;
};
type Row = { y: number; items: Item[]; moving: boolean; cleared: boolean };
type Spark = { sprite: Phaser.GameObjects.Arc | Phaser.GameObjects.Rectangle; life: number; duration: number; dx: number; dy: number };
type Feedback = { text: Phaser.GameObjects.Text; life: number };

export function createFlight(parent: HTMLElement, options: FlightOptions) {
  const scene = new FlightScene(parent, options);
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent, scene,
    width: WIDTH, height: Math.round(parent.clientHeight * WIDTH / Math.max(1, parent.clientWidth)),
    scale: { mode: Phaser.Scale.NONE },
    backgroundColor: "#080f20",
    audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    render: { antialias: true, roundPixels: false },
    banner: false,
  });
  return {
    command: (input: FlightInput) => scene.command(input),
    hold: (direction: -1 | 1, active: boolean) => scene.hold(direction, active),
    destroy: () => { scene.dispose(); game.destroy(true); },
  };
}

class FlightScene extends Phaser.Scene {
  private view: FlightView;
  private readonly audio: FlightAudio;
  private readonly listeners = new AbortController();
  private readonly keys = new Set<string>();
  private readonly holds = new Set<number>();
  private readonly rockCircle = new Phaser.Geom.Circle();
  private readonly edge = new Phaser.Geom.Line();
  private readonly hull = new Phaser.Geom.Polygon(HULL.flat());
  private observer?: ResizeObserver;
  private ship!: Phaser.GameObjects.Image;
  private previousSky!: Phaser.GameObjects.Image;
  private sky!: Phaser.GameObjects.Image;
  private previousLandmark!: Phaser.GameObjects.Image;
  private landmark!: Phaser.GameObjects.Image;
  private dust: Phaser.GameObjects.TileSprite[] = [];
  private effects!: Phaser.GameObjects.Graphics;
  private rows: Row[] = [];
  private particles: Spark[] = [];
  private feedback: Feedback[] = [];
  private drag?: { id: number; clientX: number; target: number };
  private height = 480;
  private velocity = 0;
  private accumulator = 0;
  private distance = 0;
  private nextWave = 5;
  private nextShield = 8;
  private routeLane = 2;
  private index = 0;
  private timeSinceStar = 0;
  private shieldBreak = 0;
  private nextTrail = 0;
  private nextUpdate = 0;
  private crashTime = 0;
  private ignition = 0;
  private zoneFade = 0;
  private ready = false;

  constructor(private readonly parent: HTMLElement, private readonly options: FlightOptions) {
    super("flight");
    this.view = initialFlight(options.mode);
    this.audio = new FlightAudio(options.settings.sound);
  }

  create() {
    makeTextures(this);
    this.previousSky = this.add.image(0, 0, "sky-" + this.view.zone).setOrigin(0).setVisible(false);
    this.sky = this.add.image(0, 0, "sky-" + this.view.zone).setOrigin(0);
    this.previousLandmark = this.add.image(0, 0, "landmark-" + this.view.zone).setDepth(1).setVisible(false);
    this.landmark = this.add.image(0, 0, "landmark-" + this.view.zone).setDepth(1).setAlpha(.74);
    this.dust = [0, 1].map((depth) => this.add.tileSprite(0, 0, WIDTH, 1, "stardust-" + depth).setOrigin(0).setDepth(2 + depth));
    this.ship = this.add.image(WIDTH / 2, 0, "ship-" + this.options.skin).setDepth(8);
    this.effects = this.add.graphics().setDepth(9);
    this.resize();
    this.bindControls();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.parent);
    this.ready = true;
    this.paint();
    this.publish();
  }

  dispose() {
    this.ready = false;
    this.observer?.disconnect();
    this.listeners.abort();
    this.audio.close();
  }

  command(input: FlightInput) {
    if (!this.ready) return;
    if ((input === "start" && this.view.status === "ready") || input === "restart") {
      this.audio.unlock();
      this.reset();
      this.audio.play("launch");
    } else if (input === "pause" && this.view.status === "flying") {
      this.clearControls();
      this.view.status = "paused";
    } else if (input === "resume" && this.view.status === "paused") {
      this.audio.unlock();
      this.view.status = "flying";
    }
    this.publish();
  }

  hold(direction: -1 | 1, active: boolean) {
    if (active && this.view.status === "flying") this.holds.add(direction);
    else this.holds.delete(direction);
  }

  update(_time: number, delta: number) {
    if (!this.ready || (this.view.status !== "flying" && this.view.status !== "crashing")) return;
    this.accumulator += Math.min(delta / 1000, .075);
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      if (this.view.status === "flying") this.fly(STEP);
      if (this.view.status === "crashing") {
        this.crashTime -= STEP;
        if (this.crashTime <= 0) this.end(false);
      }
      this.stepEffects(STEP);
    }
    this.paint();
  }

  private reset() {
    this.clearControls();
    for (const row of this.rows) for (const item of row.items) if (!item.gone) item.sprite.destroy();
    for (const spark of this.particles) spark.sprite.destroy();
    for (const item of this.feedback) item.text.destroy();
    this.rows = [];
    this.particles = [];
    this.feedback = [];
    this.view = { ...initialFlight(this.options.mode), status: "flying" };
    this.velocity = this.accumulator = this.distance = this.index = 0;
    this.timeSinceStar = this.shieldBreak = this.nextTrail = this.nextUpdate = this.crashTime = 0;
    this.nextWave = 5;
    this.nextShield = 8;
    this.routeLane = 2;
    this.ignition = this.options.settings.reduced ? 0 : IGNITION_LENGTH;
    this.ship.setX(WIDTH / 2).setRotation(0).setVisible(true);
    this.setBackground();
    this.paint();
  }

  private resize() {
    if (!this.parent.clientWidth || !this.parent.clientHeight) return;
    const height = Math.max(1, Math.round(this.parent.clientHeight * WIDTH / this.parent.clientWidth));
    const y = height - clamp(height * .14, 42, 78);
    const shift = y - this.ship.y;
    this.height = height;
    this.scale.resize(WIDTH, height);
    this.ship.y = y;
    if (this.view.status !== "ready") {
      for (const row of this.rows) {
        row.y += shift;
        for (const item of row.items) if (!item.gone) item.sprite.y += shift;
      }
      for (const spark of this.particles) spark.sprite.y += shift;
      for (const item of this.feedback) item.text.y += shift;
      if (this.index > 0) this.nextWave -= shift;
    }
    this.sky.setDisplaySize(WIDTH, height);
    this.previousSky.setDisplaySize(WIDTH, height);
    for (const layer of this.dust) layer.setSize(WIDTH, height);
    this.paint();
  }

  private setBackground(previous?: MissionId) {
    this.zoneFade = previous && !this.options.settings.reduced ? ZONE_FADE_LENGTH : 0;
    if (previous && this.zoneFade > 0) {
      this.previousSky.setTexture("sky-" + previous).setDisplaySize(WIDTH, this.height);
      this.previousLandmark.setTexture("landmark-" + previous);
    }
    this.sky.setTexture("sky-" + this.view.zone).setDisplaySize(WIDTH, this.height);
    this.landmark.setTexture("landmark-" + this.view.zone);
  }

  private bindControls() {
    const canvas = this.game.canvas;
    const signal = this.listeners.signal;
    canvas.tabIndex = -1;
    canvas.setAttribute("aria-label", "Flight area. Drag to steer or use the left and right arrow keys.");
    canvas.addEventListener("pointerdown", (event) => {
      if (this.view.status !== "flying" || this.drag || event.button !== 0) return;
      event.preventDefault();
      this.drag = { id: event.pointerId, clientX: event.clientX, target: this.ship.x };
      canvas.setPointerCapture(event.pointerId);
    }, { signal });
    canvas.addEventListener("pointermove", (event) => {
      if (this.drag?.id !== event.pointerId) return;
      const scale = WIDTH / canvas.getBoundingClientRect().width;
      this.drag.target = clamp(this.drag.target + (event.clientX - this.drag.clientX) * scale, SHIP_MARGIN, WIDTH - SHIP_MARGIN);
      this.drag.clientX = event.clientX;
    }, { signal });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      canvas.addEventListener(type, (event) => {
        if (this.drag?.id === event.pointerId) this.drag = undefined;
      }, { signal });
    }
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !event.repeat) {
        if (this.view.status !== "flying" && this.view.status !== "paused") return;
        event.preventDefault();
        this.command(this.view.status === "paused" ? "resume" : "pause");
      }
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (this.view.status !== "flying" || !["ArrowLeft", "ArrowRight", "a", "d"].includes(key)) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      this.keys.add(key);
    }, { signal });
    window.addEventListener("keyup", (event) => this.keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key), { signal });
    window.addEventListener("blur", () => this.clearControls(), { signal });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.view.status === "flying") this.command("pause");
    }, { signal });
  }

  private clearControls() {
    this.keys.clear();
    this.holds.clear();
    const id = this.drag?.id;
    this.drag = undefined;
    if (id !== undefined && this.game.canvas.hasPointerCapture(id)) this.game.canvas.releasePointerCapture(id);
  }

  private fly(dt: number) {
    this.view.elapsed += dt;
    const zone = zoneAt(this.options.mode, this.view.elapsed);
    if (zone !== this.view.zone) {
      const previous = this.view.zone;
      this.view.zone = zone;
      this.setBackground(previous);
      this.label(WIDTH / 2, Math.max(82, this.height * .26), missions[zone].name, missions[zone].accent);
    }
    this.timeSinceStar -= dt;
    if (this.timeSinceStar <= 0) this.view.combo = 0;
    this.shieldBreak -= dt;
    if (this.view.shield === "broken" && this.shieldBreak <= 0) this.view.shield = "off";

    const { speed, spacing } = pacing(this.options.mode, this.view.elapsed, this.height);
    this.distance += speed * dt;
    this.steer(dt);
    if (this.distance >= this.nextWave) {
      this.spawnWave();
      this.nextWave = this.distance + spacing;
    }
    this.moveRows(speed * dt, dt);

    for (const row of this.rows) {
      for (const item of row.items) {
        if (item.kind !== "meteor" || item.gone || !this.collides(item)) continue;
        if (this.view.shield !== "active") {
          this.crash();
          return;
        }
        this.removeItem(item);
        this.view.shield = "broken";
        this.shieldBreak = 1.25;
        this.nextShield = Math.max(this.nextShield, this.view.elapsed + 7);
        this.burst(this.ship.x, this.ship.y, 0x82ffdf, 23);
        this.audio.play("break");
      }
    }
    for (const row of this.rows) {
      for (const item of row.items) {
        if (item.gone) continue;
        if (item.kind !== "meteor" && this.collides(item)) this.pickup(item);
        else if (row.y - item.radius > this.height) {
          if (item.kind === "meteor") this.view.score++;
          this.removeItem(item);
        }
      }
      if (!row.cleared && row.y > this.ship.y + 51) {
        row.cleared = true;
        if (row.moving) this.view.formations++;
      }
    }
    this.rows = this.rows.filter((row) => row.items.some((item) => !item.gone));
    this.updateMission();
    this.nextTrail -= dt;
    if (this.view.status === "flying" && this.nextTrail <= 0) this.exhaust();
    if (this.view.elapsed >= this.nextUpdate) {
      this.nextUpdate = this.view.elapsed + .09;
      this.publish();
    }
  }

  private steer(dt: number) {
    const right = this.keys.has("ArrowRight") || this.keys.has("d") || this.holds.has(1);
    const left = this.keys.has("ArrowLeft") || this.keys.has("a") || this.holds.has(-1);
    const target = this.drag
      ? clamp((this.drag.target - this.ship.x) * 25, -525, 525)
      : (Number(right) - Number(left)) * SHIP_SPEED;
    this.velocity = lerp(this.velocity, target, 1 - Math.exp(-(this.drag ? 38 : 28) * dt));
    const nextX = this.ship.x + this.velocity * dt;
    this.ship.x = clamp(nextX, SHIP_MARGIN, WIDTH - SHIP_MARGIN);
    if (this.ship.x !== nextX) this.velocity = 0;
    this.ship.rotation = lerp(this.ship.rotation, this.velocity / 2200, 1 - Math.exp(-18 * dt));
  }

  private spawnWave() {
    const pattern = waveAt(this.view.zone, this.index, this.routeLane, this.view.elapsed);
    this.routeLane = pattern.lane;
    const items = pattern.rocks.map((x) => this.makeItem("meteor", x, pattern.drifting));
    const x = this.index === 0 && this.view.zone === "earth" ? WIDTH / 2 : pattern.safeX;
    // Cargo and the shield have separate slots, so defensive pickups never cost a mission objective.
    const cargo = this.options.mode === "earth" && [0, 2, 4, 6, 8, 10, 12].includes(this.index);
    if (cargo) items.push(this.makeItem("cargo", x));
    else if (this.view.elapsed >= this.nextShield && this.view.shield !== "active") {
      items.push(this.makeItem("shield", x));
      this.nextShield = this.view.elapsed + Phaser.Math.Between(11, 16);
    } else if (this.index % 4 !== 3 || this.options.mode !== "endless") {
      items.push(this.makeItem("star", x));
    }
    this.rows.push({ y: ROW_START, items, moving: pattern.drifting, cleared: false });
    this.index++;
  }

  private makeItem(kind: ItemKind, x: number, moving = false): Item {
    const meteor = kind === "meteor";
    const radius = meteor ? ROCK_RADIUS * Phaser.Math.FloatBetween(.82, 1.04) : 11.5;
    const sprite = this.add.image(x, ROW_START, meteor ? "meteor-" + this.view.zone : kind).setDepth(meteor ? 4 : 5);
    if (meteor) sprite.setScale(radius / 26).setRotation(Phaser.Math.FloatBetween(0, Math.PI * 2));
    return { kind, sprite, baseX: x, radius, spin: Phaser.Math.FloatBetween(-.7, .7), drift: moving ? 13 : 0, phase: Math.random() * 6.28, gone: false };
  }

  private moveRows(distance: number, dt: number) {
    for (const row of this.rows) {
      row.y += distance;
      for (const item of row.items) {
        if (item.gone) continue;
        item.sprite.y = row.y;
        item.sprite.x = item.baseX + item.drift * Math.sin(row.y * .022 + item.phase);
        item.sprite.rotation += dt * item.spin;
      }
    }
  }

  private collides(item: Item) {
    const dx = item.sprite.x - this.ship.x;
    const dy = item.sprite.y - this.ship.y;
    if (Math.abs(dx) > 28 + item.radius || Math.abs(dy) > 29 + item.radius) return false;
    const cos = Math.cos(this.ship.rotation), sin = Math.sin(this.ship.rotation);
    const x = dx * cos + dy * sin, y = dy * cos - dx * sin;
    if (Phaser.Geom.Polygon.Contains(this.hull, x, y)) return true;
    this.rockCircle.setTo(x, y, item.radius);
    for (let i = 0; i < HULL.length; i++) {
      const [ax, ay] = HULL[i], [bx, by] = HULL[(i + 1) % HULL.length];
      this.edge.setTo(ax, ay, bx, by);
      if (Phaser.Geom.Intersects.LineToCircle(this.edge, this.rockCircle)) return true;
    }
    return false;
  }

  private removeItem(item: Item) {
    item.gone = true;
    item.sprite.destroy();
  }

  private pickup(item: Item) {
    const { x, y } = item.sprite;
    this.removeItem(item);
    if (item.kind === "shield") {
      this.view.shield = "active";
      this.burst(x, y, 0x74f8de, 16);
      this.label(x, y - 15, "SHIELD", "#aaffea");
      this.audio.play("shield");
    } else if (item.kind === "cargo") {
      this.view.cargo++;
      this.audio.play("star", .76);
      this.burst(x, y, 0xffaf68, 13);
      this.label(x, y - 15, "+1 CARGO", "#ffcb94");
    } else {
      this.view.stars++;
      this.view.combo = Math.min(this.view.combo + 1, COMBO_LIMIT);
      this.timeSinceStar = 4.1;
      const points = 10 * this.view.combo;
      this.view.score += points;
      this.burst(x, y, 0xffd977, 10 + this.view.combo * 3);
      this.label(x, y - 15, "+" + points, "#ffdd87");
      this.audio.play("star", 1 + (this.view.combo - 1) * .09);
    }
    this.publish();
  }

  private updateMission() {
    const mode = this.options.mode;
    if (mode === "endless" || this.view.elapsed < missions[mode].duration) return;
    const objective = mode === "earth" ? this.view.cargo : this.view.formations;
    this.end(objective >= missions[mode].goal);
  }

  private crash() {
    this.clearControls();
    this.view.status = "crashing";
    this.view.shield = "off";
    this.crashTime = this.options.settings.reduced ? .26 : .48;
    this.ship.setVisible(false);
    this.burst(this.ship.x, this.ship.y, 0xff9c65, 42);
    this.audio.play("crash");
    this.publish();
  }

  private end(success: boolean) {
    this.clearControls();
    const mode = this.options.mode;
    this.view.status = "finished";
    this.view.success = success;
    this.view.award = mode === "endless" ? 0 : rating(mode, success, this.view.cargo, this.view.stars);
    if (success) this.audio.play("success");
    this.options.onResult({ success, award: this.view.award, score: this.view.score });
    this.publish();
  }

  private publish() {
    this.options.onView({ ...this.view });
  }

  private exhaust() {
    const boost = 1 + this.ignition / IGNITION_LENGTH;
    const x = this.ship.x - Math.sin(this.ship.rotation) * 24;
    const y = this.ship.y + 25;
    this.nextTrail = this.options.settings.reduced ? .075 : .026 / boost;
    this.spark(x, y, 0xffc66b, -.13 * this.velocity, 76 * boost, .23, 2.6 * boost, boost > 1);
    if (boost > 1) this.spark(x, y, 0xa4deff, Math.sin(this.distance) * 22, 112, .17, 1.8, true);
  }

  private spark(x: number, y: number, color: number, dx: number, dy: number, life: number, radius: number, streak = false) {
    const sprite = streak
      ? this.add.rectangle(x, y, radius * 3.2, radius, color).setRotation(Math.atan2(dy, dx))
      : this.add.circle(x, y, radius, color);
    this.particles.push({ sprite: sprite.setDepth(7), life, duration: life, dx, dy });
  }

  private burst(x: number, y: number, color: number, count: number) {
    const total = this.options.settings.reduced ? Math.ceil(count / 4) : count;
    for (let i = 0; i < total; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Phaser.Math.Between(43, 150);
      this.spark(x, y, i % 5 ? color : 0xfff4db, Math.cos(angle) * speed, Math.sin(angle) * speed,
        Phaser.Math.FloatBetween(.2, .53), Phaser.Math.FloatBetween(1, 3), !this.options.settings.reduced && i % 3 !== 0);
    }
  }

  private label(x: number, y: number, label: string, color: string) {
    const text = this.add.text(clamp(x, 57, WIDTH - 57), y, label, {
      fontFamily: "system-ui, sans-serif", fontStyle: "bold", fontSize: "14px", color, stroke: "#091125", strokeThickness: 4,
    }).setOrigin(.5).setDepth(10);
    this.feedback.push({ text, life: LABEL_LENGTH });
  }

  private stepEffects(dt: number) {
    this.ignition = Math.max(0, this.ignition - dt);
    this.zoneFade = Math.max(0, this.zoneFade - dt);
    this.particles = this.particles.filter((spark) => {
      spark.life -= dt;
      if (spark.life <= 0) { spark.sprite.destroy(); return false; }
      spark.sprite.x += spark.dx * dt;
      spark.sprite.y += spark.dy * dt;
      spark.sprite.setAlpha(spark.life / spark.duration).setScale(.45 + .55 * spark.life / spark.duration);
      return true;
    });
    this.feedback = this.feedback.filter((item) => {
      item.life -= dt;
      if (item.life <= 0) { item.text.destroy(); return false; }
      if (!this.options.settings.reduced) {
        const pop = clamp((LABEL_LENGTH - item.life) / .26, 0, 1);
        item.text.y -= 27 * dt;
        item.text.setScale(1 + .19 * Math.sin(pop * Math.PI));
      }
      item.text.setAlpha(Math.min(1, item.life * 4));
      return true;
    });
  }

  private paint() {
    if (!this.effects) return;
    const reduced = this.options.settings.reduced;
    const parallax = reduced ? 0 : this.distance;
    this.dust[0].tilePositionY = -parallax * .1;
    this.dust[1].tilePositionY = -parallax * .26;
    this.dust[1].tilePositionX = reduced ? 0 : (this.ship.x - WIDTH / 2) * .047;
    this.landmark.setPosition(WIDTH / 2 + (reduced ? 0 : (WIDTH / 2 - this.ship.x) * .06),
      this.height * .46 + Math.sin(parallax * .0006) * 28);
    const oldOpacity = (this.zoneFade / ZONE_FADE_LENGTH) ** 2;
    this.previousSky.setVisible(oldOpacity > 0);
    this.previousLandmark.setVisible(oldOpacity > 0).setPosition(this.landmark.x, this.landmark.y).setAlpha(.74 * oldOpacity);
    this.sky.setAlpha(1 - oldOpacity);
    this.landmark.setAlpha(.74 * (1 - oldOpacity));
    const fx = this.effects.clear();
    if (this.ship.visible) {
      const length = reduced ? 12 : 13 + Math.sin(this.distance * .2) * 4 + this.ignition * 56;
      const x = this.ship.x - Math.sin(this.ship.rotation) * 20, y = this.ship.y + 20;
      if (this.ignition > 0) {
        const pulse = this.ignition / IGNITION_LENGTH;
        fx.lineStyle(1.5, 0xffcd88, pulse * .6).strokeEllipse(x, y + 11, 16 + (1 - pulse) * 49, 5 + (1 - pulse) * 12);
      }
      fx.fillStyle(0xff9b4e, .87).fillTriangle(x - 5, y, x + 5, y, x - Math.sin(this.ship.rotation) * length, y + length);
      fx.fillStyle(0xfff2be, 1).fillTriangle(x - 2, y, x + 2, y, x, y + length * .66);
    }
    if (this.view.shield === "active") {
      fx.fillStyle(0x65f5db, .14).fillEllipse(this.ship.x, this.ship.y, 53, 64);
      fx.lineStyle(2, 0x8fffee, .88).strokeEllipse(this.ship.x, this.ship.y, 53, 64);
    }
    if (!reduced && this.view.shield === "broken" && this.shieldBreak > .92) {
      const time = (1.25 - this.shieldBreak) / .33;
      fx.lineStyle(2, 0xafefef, .9 * (1 - time)).strokeCircle(this.ship.x, this.ship.y, 28 + 31 * time);
      fx.lineStyle(1, 0x70ffd9, .48 * (1 - time)).strokeCircle(this.ship.x, this.ship.y, 21 + 26 * time);
    }
    if (!reduced && this.view.status === "crashing" && this.crashTime > .19) {
      const time = (.48 - this.crashTime) / .29;
      fx.fillStyle(0xff813c, .2 * (1 - time)).fillCircle(this.ship.x, this.ship.y, 11 + 22 * time);
      fx.lineStyle(2, 0xffd397, .86 * (1 - time)).strokeCircle(this.ship.x, this.ship.y, 14 + 43 * time);
      fx.lineStyle(1, 0xff9869, .5 * (1 - time)).strokeCircle(this.ship.x, this.ship.y, 9 + 31 * time);
    }
  }
}
