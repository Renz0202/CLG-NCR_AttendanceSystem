import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CLG-NCR Attendance System",
    short_name: "CLG-NCR",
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
