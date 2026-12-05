import { useEffect, useRef } from "react";
import { Terminal as XTerm, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

const darkPalette: ITheme = {
  background: "#19191d", foreground: "#ededf0", cursor: "#c7b1f2", selectionBackground: "#514367",
  black: "#838390", red: "#f27779", green: "#89b965", yellow: "#d7ad66",
  blue: "#85baf1", magenta: "#c9a1e4", cyan: "#74c7c7", white: "#dedce2",
  brightBlack: "#a4a2af", brightRed: "#ffa0a1", brightGreen: "#a9d681", brightYellow: "#efd38b",
  brightBlue: "#a9cdfb", brightMagenta: "#e1bbf4", brightCyan: "#99dfdf", brightWhite: "#ffffff",
};
const lightPalette: ITheme = {
  background: "#fbfafc", foreground: "#25232a", cursor: "#5d398e", selectionBackground: "#e4d7f2",
  black: "#25232a", red: "#a7212c", green: "#276529", yellow: "#755200",
  blue: "#17538c", magenta: "#733679", cyan: "#0c6667", white: "#56505b",
  brightBlack: "#544d5b", brightRed: "#be2936", brightGreen: "#327631", brightYellow: "#856000",
  brightBlue: "#245fa5", brightMagenta: "#89488e", brightCyan: "#137374", brightWhite: "#656069",
};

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
      fontFamily: "Consolas, Cascadia Mono, monospace",
      fontSize: 13,
      cursorBlink: true,
      scrollback: 5000,
      allowProposedApi: false,
      minimumContrastRatio: 4.5,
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
      terminal.current.options.theme = dark ? darkPalette : lightPalette;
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
