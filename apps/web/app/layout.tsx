import type { Metadata } from "next";

import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
  title:
    "Arqivo AI | Unified Intelligence Platform",

  description:
    "A unified AI workspace for intelligent agents, knowledge retrieval, creative generation, and productivity.",

  applicationName: "Arqivo AI",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}