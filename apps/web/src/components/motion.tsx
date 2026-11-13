"use client";

import { animate, motion, MotionConfig, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Respect the visitor's reduced-motion setting everywhere below. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Children fade up one after another as the page arrives. */
export function Stagger({
  children,
  className,
  gap = 0.06,
}: {
  children: React.ReactNode;
  className?: string;
  gap?: number;
}) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}
    >
      {children}
    </motion.div>
  );
}

export function Item({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 14, filter: "blur(4px)" },
        show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.5, ease: EASE } },
      }}
    >
      {children}
    </motion.div>
  );
}

/** A card that lifts slightly under the pointer. */
export function Lift({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      whileHover={{ y: -3, transition: { duration: 0.2, ease: EASE } }}
      whileTap={{ scale: 0.99 }}
    >
      {children}
    </motion.div>
  );
}

type Format = "int" | "rupees" | "percent";

function render(value: number, format: Format): string {
  if (format === "percent") return `${Math.round(value)}%`;
  if (format === "rupees") {
    const whole = Math.round(value / 100);
    return `Rs ${new Intl.NumberFormat("en-PK").format(whole)}`;
  }
  return new Intl.NumberFormat("en-PK").format(Math.round(value));
}

/** Counts up to `value` when the page arrives. Paisa in, "Rs 1,250" out for rupees. */
export function CountUp({
  value,
  format = "int",
  className,
}: {
  value: number;
  format?: Format;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => render(v, format));

  useEffect(() => {
    const controls = animate(mv, value, { duration: 1.1, ease: EASE, delay: 0.15 });
    return () => controls.stop();
  }, [mv, value]);

  return (
    <motion.span ref={ref} className={className} aria-label={render(value, format)}>
      {text}
    </motion.span>
  );
}
