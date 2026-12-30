"use client";

/** A draggable divider that also works with the arrow keys. */
export function Splitter({ label, direction, value, min, max, onChange, className = "" }: {
  label: string;
  /** "x" resizes a pane on the left; "y" resizes a pane below. */
  direction: "x" | "y";
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  className?: string;
}) {
  const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={direction === "x" ? "vertical" : "horizontal"}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -24, ArrowRight: 24, ArrowUp: 24, ArrowDown: -24 }[e.key];
        if (!step || (direction === "x") !== /Left|Right/.test(e.key)) return;
        e.preventDefault();
        onChange(clamp(value + step));
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        const target = e.currentTarget;
        target.setPointerCapture(e.pointerId);
        const from = direction === "x" ? e.clientX : e.clientY;
        const move = (ev: PointerEvent) => onChange(clamp(direction === "x" ? value + ev.clientX - from : value + from - ev.clientY));
        const stop = () => {
          target.removeEventListener("pointermove", move);
          target.removeEventListener("pointerup", stop);
          target.removeEventListener("pointercancel", stop);
        };
        target.addEventListener("pointermove", move);
        target.addEventListener("pointerup", stop);
        target.addEventListener("pointercancel", stop);
      }}
      className={`shrink-0 touch-none bg-rule transition-colors hover:bg-signal ${direction === "x" ? "w-1.5 cursor-col-resize" : "h-1.5 cursor-row-resize"} ${className}`}
    />
  );
}
