import React from "react";

interface CardProps {
  title?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

export function Card({ title, children, style }: CardProps) {
  return (
    <section
      style={{
        background: "var(--panel)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 8,
        padding: "1.25rem 1.5rem",
        ...style,
      }}
    >
      {title && (
        <h2
          style={{
            fontSize: "0.875rem",
            fontWeight: 600,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            color: "var(--muted)",
            marginBottom: "1rem",
          }}
        >
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}
