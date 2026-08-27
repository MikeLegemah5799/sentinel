import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Sentinel",
  description: "MCP server that scores AI agent responses before they reach a user.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
