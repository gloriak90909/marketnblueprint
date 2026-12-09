import "./globals.css";
import type { Metadata } from "next";
import Nav from "@/components/Nav";

export const metadata: Metadata = { title: "MarketBlueprint AI", description: "Wake County recent home sales for homebuilders" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main className="wrap">{children}</main>
        <footer className="wrap small muted" style={{ paddingTop: 0 }}>
          Source: Wake County REALINFO export, Dec 7, 2026. Qualified single-property sales (flag A) of one-family, one-building parcels.
          Recorded sales only: no listings, inventory, demand or price forecasts.
        </footer>
      </body>
    </html>
  );
}
