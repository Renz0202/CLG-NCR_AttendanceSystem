import type { Metadata, Viewport } from "next";
import "driver.js/dist/driver.css";
import "./globals.css";
import "./version-history.css";
import "./responsive-layout.css";
import "alertifyjs/build/css/alertify.min.css";
import "alertifyjs/build/css/themes/default.min.css";
import { PWAInstallProvider } from "./components/PWAInstallProvider";

export const metadata: Metadata = {
  title: "CLG-NCR Attendance Monitoring",
  description: "Attendance Monitoring Dashboard For CLG-NCR.",
  icons: {
    icon: "/clg-logo-ncr-icon.png",
    shortcut: "/clg-logo-ncr-icon.png",
    apple: "/clg-logo-ncr-icon.png"
  },
  appleWebApp: {
    capable: true,
    title: "CLG-NCR",
    statusBarStyle: "default"
  }
};

export const viewport: Viewport = {
  themeColor: "#172235"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><PWAInstallProvider>{children}</PWAInstallProvider></body>
    </html>
  );
}
