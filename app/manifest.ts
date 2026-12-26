import type { MetadataRoute } from "next";
import { APP_NAME } from "../lib/app-brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Attendance monitoring for the Church of the Living God - NCR.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fbfcfe",
    theme_color: "#172235",
    icons: [
      {
        src: "/clg-ncr-pwa-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/clg-ncr-pwa-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any"
      }
    ]
  };
}
