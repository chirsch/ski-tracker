import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ski Tracker",
    short_name: "Ski Tracker",
    description: "Conditions, weather and history for Northeast ski mountains",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#12304f",
    theme_color: "#12304f",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
