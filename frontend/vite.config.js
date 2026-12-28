import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Configurazione di Vite per il frontend di Gauntlet.
export default defineConfig({
  // Il plugin di React trasforma i file .jsx; quello di Tailwind genera il CSS delle classi usate.
  plugins: [react(), tailwindcss()],
  server: {
    // Ascolta su 127.0.0.1 (IPv4): così http://localhost:5173 funziona sempre,
    // anche dove Vite ascolterebbe solo su IPv6 (per esempio sul Chromebook).
    host: "127.0.0.1",
    // Il backend ammette solo l'origine http://localhost:5173 (ORIGINE_FRONTEND).
    port: 5173,
    // Se la porta è occupata l'avvio fallisce invece di passare a un'altra porta.
    strictPort: true,
  },
});
