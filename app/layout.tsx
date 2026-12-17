import type { Metadata } from "next";
import "./globals.css";
import "alertifyjs/build/css/alertify.min.css";
import "alertifyjs/build/css/themes/default.min.css";

export const metadata: Metadata = {
  title: "CLG-NCR Attendance Monitoring",
  description: "Attendance Monitoring Dashboard For CLG-NCR.",
  icons: {
    icon: "/clg-logo-ncr-icon.png",
    shortcut: "/clg-logo-ncr-icon.png",
    apple: "/clg-logo-ncr-icon.png"
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
