import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MARS- Miqaat Access and Registration System",
  description:
    "Closed-loop community event sign-up, family management, and Sherullah Seat Master portal.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col antialiased">{children}</body>
    </html>
  );
}
