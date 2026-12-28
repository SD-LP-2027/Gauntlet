import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
// Font installati da npm: Vite li mette nella build, quindi funzionano anche senza rete.
import "@fontsource-variable/inter";
import "@fontsource-variable/orbitron";
import "@fontsource-variable/jetbrains-mono";
import "./stile.css";

// Punto di ingresso: monta l'applicazione React nel <div id="root"> di index.html.
// StrictMode (solo in sviluppo) esegue alcuni controlli in più per trovare errori.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
