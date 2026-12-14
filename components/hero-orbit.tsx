"use client";

import { useEffect, useRef } from "react";
import { createOrbitRenderer } from "./orbit-renderer";

const ART = {
  plate: "/art/hero-orbit-plate.webp",
  rocket: "/art/hero-rocket.webp",
  meteor: "/art/hero-meteor.webp",
  exhaust: "/art/hero-exhaust.webp",
};

function preload(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

export function HeroOrbit() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const canvas = canvasRef.current;
    if (!scene || !canvas) return;

    let renderer: ReturnType<typeof createOrbitRenderer> = null;
    let disposed = false;
    let visible = true;
    let frame: number | undefined;
    let previousTime = 0;
    let elapsed = 0;

    function render(now: number) {
      if (previousTime === 0 || now - previousTime >= 31) {
        if (previousTime) elapsed += (now - previousTime) / 1000;
        previousTime = now;
        renderer?.paint(elapsed);
      }
      frame = requestAnimationFrame(render);
    }

    function syncMotion() {
      const moving = visible && !document.hidden && scene?.dataset.ready === "true";
      if (scene) scene.dataset.moving = String(moving);
      if (moving && renderer) {
        if (frame === undefined) frame = requestAnimationFrame(render);
      } else if (frame !== undefined) {
        cancelAnimationFrame(frame);
        frame = undefined;
        previousTime = 0;
      }
    }

    function useCssEarth() {
      renderer?.destroy();
      renderer = null;
      if (scene) scene.dataset.renderer = "css";
      syncMotion();
    }

    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncMotion();
    });
    visibility.observe(scene);
    document.addEventListener("visibilitychange", syncMotion);
    canvas.addEventListener("webglcontextlost", useCssEarth);

    const sprites = [ART.rocket, ART.meteor, ART.exhaust];
    void Promise.all([preload(ART.plate), ...sprites.map(preload)]).then(([plate]) => {
      if (disposed) return;
      renderer = createOrbitRenderer(canvas, plate);
      renderer?.paint(0);
      scene.dataset.renderer = renderer ? "gl" : "css";
      scene.dataset.ready = "true";
      syncMotion();
    }).catch(() => {
      // Keep the existing cover art visible if a scene asset cannot load.
    });

    return () => {
      disposed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      visibility.disconnect();
      document.removeEventListener("visibilitychange", syncMotion);
      canvas.removeEventListener("webglcontextlost", useCssEarth);
      renderer?.destroy();
    };
  }, []);

  return (
    <div className="hero-orbit" ref={sceneRef} aria-hidden="true">
      <canvas className="orbit-globe" ref={canvasRef} />
      <div className="orbit-meteor orbit-meteor-far"><img src={ART.meteor} alt="" /></div>
      <div className="orbit-meteor orbit-meteor-mid"><img src={ART.meteor} alt="" /></div>
      <div className="orbit-rocket">
        <div className="orbit-rocket-flight">
          <img src={ART.rocket} alt="" />
          <span className="orbit-exhaust"><img src={ART.exhaust} alt="" /></span>
        </div>
      </div>
      <div className="orbit-meteor orbit-meteor-near"><img src={ART.meteor} alt="" /></div>
    </div>
  );
}
