import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

export function Terminal({
  visible,
  dark,
  workspace,
  platform,
  onError,
}: {
  visible: boolean;
  dark: boolean;
  workspace: string;
  platform: string;
  onError: (error: unknown) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const terminal = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  function copySelection() {
    const text = terminal.current?.getSelection();
    if (text) void window.sreda.terminalCopy(text).catch(onError);
  }
  useEffect(() => {
    const term = new XTerm({
      fontFamily: "Cascadia Code, Consolas, monospace",
      fontSize: 13,
      cursorBlink: true,
      scrollback: 5000,
      allowProposedApi: false,
    });
    const addon = new FitAddon();
    fit.current = addon;
    terminal.current = term;
    term.loadAddon(addon);
    term.open(host.current!);
    const unsubscribe = window.sreda.onEvent((event) => {
      if (event.type === "terminal") term.write(event.data);
      if (event.type === "terminalExit")
        term.write(`\r\n[exit ${event.code}]\r\n`);
    });
    const input = term.onData(
      (data) => void window.sreda.terminalWrite(data).catch(onError),
    );
    const resize = term.onResize(
      ({ cols, rows }) =>
        void window.sreda.terminalResize(cols, rows).catch(onError),
    );
    const observer = new ResizeObserver(() => {
      if (host.current?.clientWidth && host.current.clientHeight) addon.fit();
    });
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      unsubscribe();
      input.dispose();
      resize.dispose();
      term.dispose();
    };
  }, [workspace]);
  useEffect(() => {
    if (terminal.current)
      terminal.current.options.theme = dark
        ? { background: "#1e1e1e", foreground: "#d4d4d4", cursor: "#82caff", selectionBackground: "#264f78" }
        : { background: "#ffffff", foreground: "#202124", cursor: "#005e9a", selectionBackground: "#add6ff" };
  }, [dark, workspace]);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      fit.current?.fit();
      terminal.current?.focus();
    });
    void window.sreda.terminalStart().then(() => {
      if (!active || !terminal.current) return;
      fit.current?.fit();
      return window.sreda.terminalResize(terminal.current.cols, terminal.current.rows);
    }).catch(onError);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [visible, workspace]);
  return (
    <div
      ref={host}
      className="terminal-host"
      onKeyDownCapture={(event) => {
        if (event.altKey || event.nativeEvent.isComposing) return;
        const ctrl = event.ctrlKey && !event.metaKey;
        const copyKey = event.code === "KeyC";
        const explicitCopy =
          (ctrl && event.shiftKey && copyKey) ||
          (ctrl && !event.shiftKey && event.code === "Insert") ||
          (platform === "darwin" && event.metaKey && !event.ctrlKey && !event.shiftKey && copyKey);
        const windowsCopy = platform === "win32" && ctrl && !event.shiftKey && copyKey && terminal.current?.hasSelection();
        if (!explicitCopy && !windowsCopy) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) copySelection();
      }}
      onContextMenuCapture={(event) => {
        if (!terminal.current?.hasSelection()) return;
        event.preventDefault();
        event.stopPropagation();
        copySelection();
      }}
      style={{ display: visible ? "block" : "none" }}
    />
  );
}
