import type Phaser from "phaser";
import { missions, missionIds, skins } from "./catalog";
import { HULL, WIDTH } from "./patterns";

const TAU = Math.PI * 2;
type Point = readonly [number, number];

function outline(ctx: CanvasRenderingContext2D, points: readonly Point[]) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
}

function mist(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
  fill.addColorStop(0, color);
  fill.addColorStop(1, "transparent");
  ctx.fillStyle = fill;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function texture(scene: Phaser.Scene, key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return;
  const canvas = scene.textures.createCanvas(key, width, height);
  if (!canvas) throw new Error("Could not create " + key + " texture");
  draw(canvas.context);
  canvas.refresh();
}

export function makeTextures(scene: Phaser.Scene) {
  for (const skin of skins) {
    texture(scene, "ship-" + skin.id, 52, 64, (ctx) => {
      ctx.translate(26, 32);
      const metal = ctx.createLinearGradient(-20, -11, 20, 12);
      metal.addColorStop(0, skin.shade);
      metal.addColorStop(.45, "#f5fcff");
      metal.addColorStop(.68, skin.hull);
      metal.addColorStop(1, skin.shade);
      outline(ctx, HULL);
      ctx.fillStyle = metal;
      ctx.fill();
      ctx.strokeStyle = "#e1f1ff";
      ctx.lineWidth = .9;
      ctx.stroke();
      for (const side of [-1, 1]) {
        outline(ctx, [[side * 13, 5], [side * 19.5, 13], [side * 19.5, 20], [side * 10, 17]]);
        ctx.fillStyle = skin.shade;
        ctx.fill();
      }
      ctx.fillStyle = "#102951";
      ctx.beginPath();
      ctx.ellipse(0, -7, 7.2, 10, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = skin.accent;
      ctx.beginPath();
      ctx.ellipse(0, -8, 4.7, 7, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffffffbd";
      ctx.fillRect(-2, -12, 2, 4);
      ctx.fillStyle = skin.shade;
      ctx.fillRect(-6, 16, 12, 4);
    });
  }

  for (const [i, id] of missionIds.entries()) {
    texture(scene, "meteor-" + id, 64, 64, (ctx) => {
      ctx.translate(32, 32);
      const shapes: Point[][] = [
        [[-25,-12],[-14,-25],[7,-27],[21,-18],[28,0],[21,20],[3,26],[-16,24],[-27,11]],
        [[-27,-7],[-16,-22],[-2,-27],[8,-17],[23,-20],[27,0],[15,9],[14,24],[-9,26],[-24,15]],
        [[-24,-12],[-13,-15],[-4,-26],[15,-20],[26,-5],[19,8],[19,17],[2,26],[-12,20],[-26,8]],
      ];
      const shades = [["#e0ab91","#805466","#35263f"],["#e5a170","#824246","#3b2432"],["#b490d9","#635286","#2d234c"]][i];
      const rock = ctx.createLinearGradient(-20, -30, 19, 26);
      shades.forEach((color, j) => rock.addColorStop(j / 2, color));
      outline(ctx, shapes[i]);
      ctx.fillStyle = rock;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = shades[0];
      ctx.stroke();
      ctx.clip();
      for (const [x, y, size] of [[-9, -9, 7], [10, 8, 6], [11, -12, 3], [-14, 10, 4]]) {
        ctx.beginPath();
        ctx.ellipse(x, y, size, size * .67, -.4, 0, TAU);
        ctx.fillStyle = shades[2] + "98";
        ctx.fill();
        ctx.strokeStyle = "#ffd7b342";
        ctx.lineWidth = .7;
        ctx.stroke();
      }
    });

    texture(scene, "sky-" + id, WIDTH, 768, (ctx) => {
      const palette = [["#071121","#142b4a","#236395"],["#170f20","#382231","#a85332"],["#0a0b25","#221748","#6240ae"]][i];
      const gradient = ctx.createLinearGradient(0, 0, WIDTH, 768);
      gradient.addColorStop(0, palette[0]);
      gradient.addColorStop(1, palette[1]);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, WIDTH, 768);
      mist(ctx, 320, 390, 270, palette[2] + "95");
      mist(ctx, 60, 200, 160, palette[2] + "4a");
    });

    texture(scene, "landmark-" + id, WIDTH, 520, (ctx) => {
      const accent = missions[id].accent;
      const rand = seeded(273 + i * 84);
      if (id === "belt") {
        ctx.translate(180, 270);
        ctx.rotate(-.68);
        ctx.scale(1.6, .45);
        mist(ctx, 0, 0, 195, "#c3714159");
        for (let j = 0; j < 120; j++) {
          const x = rand() * 300 - 150, y = (rand() - .5) * 210, size = 1 + rand() ** 3 * 7;
          ctx.fillStyle = j % 3 ? "#d995705f" : "#672f43a0";
          outline(ctx, [[x - size, y], [x, y - size], [x + size, y], [x, y + size]]);
          ctx.fill();
        }
        return;
      }
      const [x, y, r] = id === "earth" ? [275, 388, 167] : [287, 247, 120];
      mist(ctx, x - 42, y - 47, r + 76, accent + "65");
      if (id === "deep") {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-.45);
        for (let j = 0; j < 4; j++) {
          ctx.strokeStyle = "#b7a4fd" + ["46", "68", "3a", "29"][j];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 0, 154 + j * 7, 30 + j * 3, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
      }
      const planet = ctx.createLinearGradient(x - r, y - r, x + 30, y + r);
      planet.addColorStop(0, accent);
      planet.addColorStop(.2, id === "earth" ? "#317eac" : "#6554a7");
      planet.addColorStop(.78, id === "earth" ? "#112745" : "#211e46");
      planet.addColorStop(1, "#0b102b");
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = planet;
      ctx.fill();
      ctx.strokeStyle = accent + "a0";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.clip();
      for (let j = 0; j < 15; j++) {
        const py = y - r + 21 + j * 22;
        const px = x - r + rand() * 75;
        ctx.beginPath();
        ctx.moveTo(px - 18, py + 12);
        ctx.bezierCurveTo(px + 44, py - 42, px + 118, py + 15, px + 174, py - 27);
        ctx.strokeStyle = id === "earth" ? "#9addff34" : "#b8b0ff28";
        ctx.lineWidth = 1 + rand() * 4.6;
        ctx.stroke();
      }
    });
  }

  for (const depth of [0, 1]) {
    texture(scene, "stardust-" + depth, WIDTH, 512, (ctx) => {
      const rand = seeded(72 + depth * 125);
      for (let j = 0; j < (depth ? 49 : 140); j++) {
        const x = rand() * WIDTH, y = rand() * 512, size = .65 + rand() * (depth ? 1.7 : .8);
        ctx.fillStyle = depth ? "#d5eaff85" : "#9dbbf545";
        ctx.fillRect(x, y, size, size);
        if (size > 2) {
          ctx.fillRect(x - 2, y + .65, size + 4, .55);
          ctx.fillRect(x + .65, y - 2, .55, size + 4);
        }
      }
    });
  }

  for (const kind of ["star", "shield", "cargo"]) {
    texture(scene, kind, 48, 48, (ctx) => {
      ctx.translate(24, 24);
      const accent = kind === "star" ? "#ffd36e" : kind === "shield" ? "#67f5df" : "#ffac6d";
      mist(ctx, 0, 0, 24, accent + "a0");
      if (kind === "star") {
        const points: Point[] = [];
        for (let i = 0; i < 10; i++) {
          const angle = i * Math.PI / 5 - Math.PI / 2;
          const length = i % 2 ? 5.6 : 13;
          points.push([Math.cos(angle) * length, Math.sin(angle) * length]);
        }
        outline(ctx, points);
      } else if (kind === "shield") {
        outline(ctx, [[0,-13],[12,-7],[9,7],[0,13],[-9,7],[-12,-7]]);
      } else {
        outline(ctx, [[-12,-7],[-7,-12],[10,-12],[13,-8],[13,8],[8,12],[-12,12]]);
      }
      ctx.fillStyle = kind === "star" ? accent : kind === "shield" ? "#167e83" : "#804d2d";
      ctx.strokeStyle = kind === "star" ? "#fff8ca" : accent;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      if (kind === "shield" || kind === "cargo") {
        ctx.fillStyle = accent;
        ctx.fillRect(-5, -1, 10, 2);
        ctx.fillRect(-1, -5, 2, 10);
      }
    });
  }
}

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
