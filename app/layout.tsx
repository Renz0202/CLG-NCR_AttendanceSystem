import type { Metadata, Viewport } from "next";
import "driver.js/dist/driver.css";
import "./globals.css";
import "./version-history.css";
import "./responsive-layout.css";
import "alertifyjs/build/css/alertify.min.css";
import "alertifyjs/build/css/themes/default.min.css";
import { PWAInstallProvider } from "./components/PWAInstallProvider";
import { APP_NAME } from "../lib/app-brand";

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_NAME} for the Church of the Living God, NCR.`,
  icons: {
    icon: "/clg-logo-ncr-icon.png",
    shortcut: "/clg-logo-ncr-icon.png",
    apple: "/clg-logo-ncr-icon.png"
  },
  appleWebApp: {
    capable: true,
    title: APP_NAME,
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
