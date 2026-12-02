export const editorKeys = [
  {code:"F12",ctrl:true,command:"editor.action.quickOutline",shortcut:"Ctrl+F12",ru:"Структура файла",en:"File structure"},
  {code:"F7",alt:true,command:"editor.action.referenceSearch.trigger",shortcut:"Alt+F7",ru:"Найти использования",en:"Find usages"},
  {code:"KeyB",ctrl:true,alt:true,command:"editor.action.goToImplementation",shortcut:"Ctrl+Alt+B",ru:"Перейти к реализации",en:"Go to implementation"},
  {
    code: "KeyK",
    ctrl: true,
    command: "editor.action.deleteLines",
    shortcut: "Ctrl+K",
    ru: "Удалить строку",
    en: "Delete line",
  },
  {
    code: "KeyY",
    ctrl: true,
    command: "editor.action.deleteLines",
    shortcut: "Ctrl+Y",
    ru: "Удалить строку (JetBrains)",
    en: "Delete line (JetBrains)",
  },
  {
    code: "KeyD",
    ctrl: true,
    command: "editor.action.copyLinesDownAction",
    shortcut: "Ctrl+D",
    ru: "Дублировать строку / выделение",
    en: "Duplicate line / selection",
  },
  {
    code: "KeyW",
    ctrl: true,
    command: "editor.action.smartSelect.expand",
    shortcut: "Ctrl+W",
    ru: "Расширить выделение",
    en: "Extend selection",
  },
  {
    code: "KeyW",
    ctrl: true,
    shift: true,
    command: "editor.action.smartSelect.shrink",
    shortcut: "Ctrl+Shift+W",
    ru: "Сузить выделение",
    en: "Shrink selection",
  },
  {
    code: "Slash",
    ctrl: true,
    command: "editor.action.commentLine",
    shortcut: "Ctrl+/",
    ru: "Комментарий строки",
    en: "Line comment",
  },
  {
    code: "Slash",
    ctrl: true,
    shift: true,
    command: "editor.action.blockComment",
    shortcut: "Ctrl+Shift+/",
    ru: "Блочный комментарий",
    en: "Block comment",
  },
  {
    code: "KeyB",
    ctrl: true,
    command: "editor.action.revealDefinition",
    shortcut: "Ctrl+B",
    ru: "Перейти к определению",
    en: "Go to definition",
  },
  {
    code: "KeyZ",
    ctrl: true,
    command: "undo",
    shortcut: "Ctrl+Z",
    ru: "Отменить",
    en: "Undo",
  },
  {
    code: "KeyZ",
    ctrl: true,
    shift: true,
    command: "redo",
    shortcut: "Ctrl+Shift+Z",
    ru: "Повторить",
    en: "Redo",
  },
  {
    code: "KeyF",
    ctrl: true,
    command: "actions.find",
    shortcut: "Ctrl+F",
    ru: "Поиск в файле",
    en: "Find in file",
  },
  {
    code: "KeyR",
    ctrl: true,
    command: "editor.action.startFindReplaceAction",
    shortcut: "Ctrl+R",
    ru: "Замена в файле",
    en: "Replace in file",
  },
  {
    code: "Space",
    ctrl: true,
    command: "editor.action.triggerSuggest",
    shortcut: "Ctrl+Space",
    ru: "Подсказки кода",
    en: "Code completion",
  },
  {
    code: "F2",
    command: "editor.action.marker.next",
    shortcut: "F2",
    ru: "Следующая проблема",
    en: "Next problem",
  },
  {
    code: "F2",
    shift: true,
    command: "editor.action.marker.prev",
    shortcut: "Shift+F2",
    ru: "Предыдущая проблема",
    en: "Previous problem",
  },
] as const;
export const appKeys = [
  {id:"contextTest",code:"F10",ctrl:true,shift:true},
  {id:"goCounterpart",code:"KeyT",ctrl:true,shift:true},
  { id: "save", code: "KeyS", ctrl: true },
  { id: "open", code: "KeyO", ctrl: true },
  { id: "build", code: "F9", ctrl: true },
  { id: "run", code: "F10", shift: true },
  { id: "debug", code: "F9", shift: true },
  { id: "format", code: "KeyL", ctrl: true, alt: true },
  { id: "settings", code: "KeyS", ctrl: true, alt: true },
  { id: "git", code: "Digit9", alt: true },
  { id: "terminal", code: "F12", alt: true },
  { id: "shortcuts", code: "KeyH", ctrl: true, alt: true },
  { id: "commands", code: "KeyA", ctrl: true, shift: true },
  { id: "quickfix", code: "Enter", alt: true },
  { id: "continue", code: "F9" },
  { id: "stepOver", code: "F8" },
  { id: "stepInto", code: "F7" },
  { id: "stepOut", code: "F8", shift: true },
  { id: "stop", code: "F2", ctrl: true },
] as const;
export function matchesKey(
  event: {
    code: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  },
  binding: { code: string; ctrl?: boolean; alt?: boolean; shift?: boolean },
) {
  return (
    event.code === binding.code &&
    (event.ctrlKey || event.metaKey) === !!binding.ctrl &&
    event.altKey === !!binding.alt &&
    event.shiftKey === !!binding.shift
  );
}
