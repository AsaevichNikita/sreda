/** Electron wraps rejected IPC errors; classify the original message. */
export function errorMessage(value: unknown): string {
  let message = value instanceof Error ? value.message : String(value);
  for (let index = 0; index < 4; index++) {
    const stripped = message
      .replace(/^Error invoking remote method '[^']+':\s*/, "")
      .replace(/^Error:\s*/, "");
    if (stripped === message) break;
    message = stripped;
  }
  return message;
}
