import { useEffect, useRef } from "react";
import { Copy, FilePlus, FolderPlus } from "lucide-react";
import type { Locale } from "../shared/types";
import { translate } from "./i18n";

export function ProjectContextMenu({
  x,
  y,
  locale,
  close,
  create,
  copy,
}: {
  x: number;
  y: number;
  locale: Locale;
  close: () => void;
  copy: () => void;
  create: (kind: "newFile" | "newDirectory") => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    t = translate(locale);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const blur = () => close();
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("blur", blur);
    window.addEventListener("resize", blur);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", blur);
    };
  }, []);
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t("projectActions")}
      className="project-context-menu"
      style={{
        left: Math.max(8, Math.min(x, window.innerWidth - 248)),
        top: Math.max(8, Math.min(y, window.innerHeight - 126)),
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        const items = [
          ...ref.current!.querySelectorAll<HTMLButtonElement>("button"),
        ];
        const index = items.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          items[
            (index + (event.key === "ArrowDown" ? 1 : items.length - 1)) %
              items.length
          ].focus();
        }
        if (event.key === "Escape" || event.key === "Tab") close();
      }}
    >
      <button role="menuitem" onClick={() => create("newFile")}>
        <FilePlus size={16} />
        {t("newFile")}
      </button>
      <button role="menuitem" onClick={() => create("newDirectory")}>
        <FolderPlus size={16} />
        {t("newDirectory")}
      </button>
      <button role="menuitem" onClick={copy}><Copy size={16}/>{locale==="ru"?"Копировать относительный путь":"Copy relative path"}</button>
    </div>
  );
}
