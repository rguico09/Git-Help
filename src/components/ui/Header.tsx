"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const links = [
  { href: "/learn/", label: "Levels" },
  { href: "/sandbox/", label: "Sandbox" },
  { href: "/reference/", label: "Commands" },
];

function toggleTheme() {
  const root = document.documentElement;
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem("git-help-theme", next);
  } catch {
    // Private windows can refuse storage. The theme still changes for this visit.
  }
}

export function Header() {
  const path = usePathname();
  // Counts up rather than toggling, so the icon always turns clockwise and never back.
  const [halfTurns, setHalfTurns] = useState(0);
  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-1 border-b border-rule bg-paper px-3 sm:gap-2 sm:px-5">
      <Link href="/" className="mr-auto flex items-center gap-2 text-lg font-extrabold tracking-tight">
        <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden="true">
          <path d="M2 6H28M8 6L16 17H28" fill="none" stroke="var(--line-0)" strokeWidth="4" />
          <circle cx="8" cy="6" r="4" fill="var(--signal)" stroke="var(--ink)" strokeWidth="2" />
        </svg>
        <span className="pt-1 max-sm:sr-only">Git-Help</span>
      </Link>
      <nav aria-label="Main" className="flex">
        {links.map(({ href, label }) => {
          const here = path.startsWith(href.slice(0, -1));
          return (
            <Link
              key={href}
              href={href}
              aria-current={here ? "page" : undefined}
              className={`border-b-4 px-2.5 pt-4 pb-2.5 font-semibold sm:px-3 ${here ? "border-signal" : "border-transparent text-quiet hover:text-ink"}`}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      <button
        type="button"
        onClick={() => {
          toggleTheme();
          setHalfTurns((n) => n + 1);
        }}
        className="grid size-10 place-items-center rounded-md hover:bg-raised"
        aria-label="Switch between light and dark"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="transition-transform duration-500 ease-in-out"
          style={{ transform: `rotate(${halfTurns * 180}deg)` }}
        >
          <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M10 2.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" />
        </svg>
      </button>
    </header>
  );
}
