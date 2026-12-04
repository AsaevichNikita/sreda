import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { defineThemes, registerLanguages } from "./monaco";
import { registerInfrastructureCompletion } from "./infrastructure-completion";
import { registerEditorCompletions } from "./editor-completions";
import "./styles.css";

defineThemes();
registerLanguages(window.sreda);
registerInfrastructureCompletion();
registerEditorCompletions();
createRoot(document.getElementById("root")!).render(<App />);
