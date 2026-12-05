import { useLayoutEffect, useRef, type ReactNode } from "react";

export function WorkbenchDialog({
  label,
  className = "",
  dismissOnBackdrop = false,
  onDismiss,
  children,
}: {
  label: string;
  className?: string;
  dismissOnBackdrop?: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-dialog-focus]:not(:disabled)")?.focus();
    return () => {
      dialog.close();
      requestAnimationFrame(() => {
        if (
          previous instanceof HTMLElement &&
          previous.isConnected &&
          document.activeElement === document.body &&
          !document.querySelector("dialog:modal")
        ) previous.focus();
      });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onMouseDown={(event) => {
        if (!dismissOnBackdrop || event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
          onDismiss();
        }
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          "button, input, select, textarea, a[href], [tabindex]",
        )).filter((control) =>
          control.tabIndex >= 0 && !control.matches(":disabled") &&
          control.checkVisibility({ visibilityProperty: true }),
        );
        const first = controls[0];
        const last = controls.at(-1);
        const active = document.activeElement;
        if (event.shiftKey ? active === first : active === last) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
    >
      {children}
    </dialog>
  );
}
