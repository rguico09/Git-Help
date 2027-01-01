"use client";
import { useEffect, useId, useRef } from "react";

export function Dialog({ title, onClose, narrow = false, children }: { title: string; onClose: () => void; narrow?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`${narrow ? "w-[min(26rem,calc(100vw-1.5rem))]" : "w-[min(44rem,calc(100vw-1.5rem))]"} rounded-lg border border-rule bg-paper p-0`}
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-rule py-2 pr-2 pl-5">
          <h2 id={id} className="min-w-0 pt-1 text-lg break-words">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-raised">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 overflow-auto p-5">{children}</div>
      </div>
    </dialog>
  );
}
