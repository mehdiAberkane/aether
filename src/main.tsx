import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./App.css";
import { CommandPaletteOverlay } from "./components/palette/CommandPaletteOverlay";

const isPaletteWindow =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("window") === "palette";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isPaletteWindow ? <CommandPaletteOverlay /> : <App />}
  </React.StrictMode>,
);
