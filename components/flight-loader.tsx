"use client";

import dynamic from "next/dynamic";
import type { Mode } from "@/game/catalog";

const BrowserFlight = dynamic(() => import("./flight").then((module) => module.Flight), {
  ssr: false,
  loading: () => <main className="flight-loading" role="status">Preparing flight…</main>,
});

export function FlightLoader({ mode }: { mode: Mode }) {
  return <BrowserFlight mode={mode} />;
}
