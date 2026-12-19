"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface SlideOverProps {
  isOpen: boolean;
  onClose: () => void;
  tag?: string;
  title: string;
  subtitle?: string;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  maxWidthClass?: string;
}

export default function SlideOver({
  isOpen,
  onClose,
  tag,
  title,
  subtitle,
  headerExtra,
  footer,
  children,
  maxWidthClass = "max-w-md",
}: SlideOverProps) {
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const prevFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    const focusTimer = setTimeout(() => {
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length > 0) {
        focusables[0].focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && panel) {
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      prevFocused?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-overlay backdrop-blur-[2px] transition-opacity"
        aria-hidden="true"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-50 flex h-full max-sm:h-dvh w-full ${maxWidthClass} max-sm:max-w-full max-sm:border-l-0 flex-col border-l border-line bg-surface shadow-floating`}
      >
        <div className="border-b border-line px-6 py-5 max-sm:sticky max-sm:top-0 max-sm:z-10 max-sm:bg-surface max-sm:pt-[calc(1.25rem+env(safe-area-inset-top))]">
          <div className="flex items-start justify-between gap-3">
            <div>
              {tag && (
                <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-strong">
                  {tag}
                </span>
              )}
              <h3 className="mt-0.5 text-base font-bold text-ink">{title}</h3>
              {subtitle && (
                <p className="mt-1 text-xs text-muted">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="rounded-xl p-2 max-lg:min-h-[44px] max-lg:min-w-[44px] max-lg:flex max-lg:items-center max-lg:justify-center text-muted transition-colors hover:bg-surface-2 hover:text-ink cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {headerExtra && <div className="mt-3">{headerExtra}</div>}
        </div>

        <div className="flex-1 overflow-y-auto p-6">{children}</div>

        {footer && (
          <div className="border-t border-line bg-surface-2 p-5 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </aside>
    </div>
  );
}
