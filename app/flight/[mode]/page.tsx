import { notFound } from "next/navigation";
import { FlightLoader } from "@/components/flight-loader";
import { missionIds, type Mode } from "@/game/catalog";

const modes: readonly Mode[] = ["endless", ...missionIds];
export const dynamicParams = false;

export function generateStaticParams() {
  return modes.map((mode) => ({ mode }));
}

function isMode(value: string): value is Mode {
  return modes.some((mode) => mode === value);
}

export default async function FlightPage({ params }: { params: Promise<{ mode: string }> }) {
  const { mode } = await params;
  if (!isMode(mode)) notFound();
  return <FlightLoader key={mode} mode={mode} />;
}
