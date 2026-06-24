"use client";
import React from "react";

const labelStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "0.35rem",
  fontSize: "0.875rem",
};

const labelTextStyle: React.CSSProperties = {
  color: "var(--muted)",
  fontWeight: 500,
  letterSpacing: "0.02em",
};

const inputBaseStyle: React.CSSProperties = {
  background: "var(--bg)",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: 5,
  color: "var(--text)",
  fontSize: "0.9375rem",
  padding: "0.5rem 0.625rem",
  width: "100%",
  outline: "none",
};

const hintStyle: React.CSSProperties = {
  color: "var(--muted)",
  fontSize: "0.8125rem",
};

interface BaseProps {
  label: string;
  hint?: string;
}

export interface TextFieldProps extends BaseProps {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
}

export function TextField({
  label,
  hint,
  id,
  value,
  onChange,
  placeholder,
  type = "text",
  required,
}: TextFieldProps) {
  const fieldId = id ?? label.toLowerCase().replace(/\s+/g, "-");
  return (
    <label htmlFor={fieldId} style={labelStyle}>
      <span style={labelTextStyle}>{label}</span>
      <input
        id={fieldId}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        style={inputBaseStyle}
      />
      {hint && <span style={hintStyle}>{hint}</span>}
    </label>
  );
}

export interface TextAreaProps extends BaseProps {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
}

export function TextArea({
  label,
  hint,
  id,
  value,
  onChange,
  placeholder,
  rows = 3,
  required,
}: TextAreaProps) {
  const fieldId = id ?? label.toLowerCase().replace(/\s+/g, "-");
  return (
    <label htmlFor={fieldId} style={labelStyle}>
      <span style={labelTextStyle}>{label}</span>
      <textarea
        id={fieldId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        required={required}
        style={{ ...inputBaseStyle, resize: "vertical" }}
      />
      {hint && <span style={hintStyle}>{hint}</span>}
    </label>
  );
}

export interface SelectFieldProps extends BaseProps {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  required?: boolean;
}

export function SelectField({
  label,
  hint,
  id,
  value,
  onChange,
  options,
  required,
}: SelectFieldProps) {
  const fieldId = id ?? label.toLowerCase().replace(/\s+/g, "-");
  return (
    <label htmlFor={fieldId} style={labelStyle}>
      <span style={labelTextStyle}>{label}</span>
      <select
        id={fieldId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        style={inputBaseStyle}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && <span style={hintStyle}>{hint}</span>}
    </label>
  );
}
