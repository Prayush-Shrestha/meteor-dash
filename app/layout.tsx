import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import { Header } from "@/components/command";
import { ProfileProvider } from "@/components/profile";
import "./globals.css";
import "./motion.css";
import "./hero-orbit.css";

export const metadata: Metadata = {
  title: "Meteor Dash — Arcade Flight",
  description: "Pilot your rocket through three zones, dodge meteors, and chase your personal best.",
};
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#080d18" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><ProfileProvider><Header />{children}</ProfileProvider></body></html>;
}
