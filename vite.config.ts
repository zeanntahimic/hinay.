import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    VitePWA({
      // A new version downloads quietly and is used the next time the app is opened.
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      includeAssets: ["apple-touch-icon.png", "icon.svg"],
      workbox: { globPatterns: ["**/*.{html,js,css,woff2,png,svg}"] },
      manifest: {
        id: "/",
        name: "Hinay",
        short_name: "Hinay",
        description: "A calm study planner that fills each day like a glass.",
        lang: "en",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#e9e5de",
        theme_color: "#e9e5de",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});
