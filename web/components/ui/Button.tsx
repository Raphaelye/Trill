import type { ComponentProps } from "react";
import s from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary";

/** Class names for a pill button, for links that should look like one. */
export function buttonClass(variant: ButtonVariant = "primary", extra?: string): string {
  return [s.button, s[variant], extra].filter(Boolean).join(" ");
}

export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}
