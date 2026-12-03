import type { BrowserWindow } from "electron";

// Keep UI geometry and infrastructure edges. Dynamic text, project pixels and system windows are outside the report.
const mask = `
*,*::before,*::after {color:transparent !important;-webkit-text-fill-color:transparent !important;text-shadow:none !important;caret-color:transparent !important;background-image:none !important;}
*::selection {color:transparent !important;-webkit-text-fill-color:transparent !important;background:transparent !important;}
img,canvas,video,iframe,webview,object,embed,svg text,svg image,svg foreignObject,input,textarea,select,
.assistant-chat,.monaco-editor,.monaco-diff-editor,.xterm,.terminal-host,.notification,.modal-overlay,.pod-log-dialog {visibility:hidden !important;}
svg.lucide,.workbench-modes button span,.devops-heading h1,.map-camera button {color:var(--text) !important;-webkit-text-fill-color:var(--text) !important;}
`;
export async function captureReportImage(window: BrowserWindow) {
  const page = window.webContents;
  const key = await page.insertCSS(mask, { cssOrigin: "user" });
  try {
    await page.executeJavaScript(
      "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
    );
    const image = await page.capturePage();
    if (image.isEmpty()) throw new Error("REPORT_SCREENSHOT");
    const scaled =
      image.getSize().width > 1200 ? image.resize({ width: 1200 }) : image;
    for (const quality of [72, 55, 40]) {
      const encoded = scaled.toJPEG(quality);
      if (encoded.length <= 44_000) return encoded;
    }
    return scaled
      .resize({ width: Math.min(640, scaled.getSize().width) })
      .toJPEG(40);
  } finally {
    if (!page.isDestroyed()) await page.removeInsertedCSS(key);
  }
}
