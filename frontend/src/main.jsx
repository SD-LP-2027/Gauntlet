import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./stile.css";

// Punto di ingresso: monta l'applicazione React nel <div id="root"> di index.html.
// StrictMode (solo in sviluppo) esegue alcuni controlli in più per trovare errori.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
