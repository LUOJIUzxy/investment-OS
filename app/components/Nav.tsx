"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/discuss", label: "Discuss" },
  { href: "/decision-check", label: "Decision Check" },
  { href: "/actions", label: "Actions" },
  { href: "/journal", label: "Journal" },
  { href: "/insights", label: "Insights" },
  { href: "/principles", label: "Principles" },
  { href: "/skills", label: "Skills" },
  { href: "/patterns", label: "Patterns" },
  { href: "/search", label: "Search" },
  { href: "/export", label: "Export" },
  { href: "/settings", label: "Settings" },
];

export function Nav() {
  const pathname = usePathname();

  return (
    <nav
      style={{
        background: "var(--panel)",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        padding: "0 1.5rem",
        display: "flex",
        alignItems: "center",
        gap: "0.25rem",
        height: 52,
      }}
    >
      <span
        style={{
          fontWeight: 700,
          fontSize: "0.9375rem",
          letterSpacing: "0.03em",
          color: "var(--accent)",
          marginRight: "1.5rem",
          flexShrink: 0,
        }}
      >
        Investment OS
      </span>
      {links.map(({ href, label }) => {
        const isActive =
          href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            style={{
              color: isActive ? "var(--text)" : "var(--muted)",
              textDecoration: "none",
              fontSize: "0.875rem",
              fontWeight: isActive ? 600 : 400,
              padding: "0.375rem 0.75rem",
              borderRadius: 5,
              background: isActive ? "rgba(255,255,255,0.06)" : "transparent",
              transition: "color 0.15s, background 0.15s",
            }}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
