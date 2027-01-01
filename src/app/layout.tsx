import type { Metadata } from "next";
import { Overpass, Overpass_Mono } from "next/font/google";
import { Header } from "@/components/ui/Header";
import "./globals.css";

const overpass = Overpass({ variable: "--font-overpass", subsets: ["latin"] });
const overpassMono = Overpass_Mono({ variable: "--font-overpass-mono", subsets: ["latin"] });

// Link previews need full addresses. Vercel sets its variable during the build; SITE_URL is for any other host.
const site = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  openGraph: { type: "website", siteName: "Git-Help" },
  twitter: { card: "summary_large_image" },
  title: { default: "Git-Help: learn git by watching it move", template: "%s | Git-Help" },
  description: "Practise git commands in a safe, simulated terminal and see what each one does on a live map of your repository.",
};

// Runs before the first paint so the page never flashes the wrong theme.
const themeScript = `try{document.documentElement.dataset.theme=localStorage.getItem("git-help-theme")||(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark")}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" className={`${overpass.variable} ${overpassMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col">
        {/* Kept out of <head>, where browser extensions add scripts that React would mistake for this one. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <a href="#main" className="btn btn-main absolute top-2 left-2 z-50 -translate-y-20 focus:translate-y-0">
          Skip to content
        </a>
        <Header />
        {children}
      </body>
    </html>
  );
}
