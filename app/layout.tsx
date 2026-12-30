import type { Metadata, Viewport } from "next";
import { SignOutSlot } from "@/components/SignOutSlot";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "CoopAI",
  description: "Projects, places, and the questions on them.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <input id="nav-toggle" className="nav-toggle" type="checkbox" />
        <label className="scrim" htmlFor="nav-toggle" aria-label="Close menu" />
        {children}
        <SignOutSlot />
      </body>
    </html>
  );
}
