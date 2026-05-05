import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SilentLink",
  description: "Silent party MVP for QR-joined WebRTC audio streaming.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
