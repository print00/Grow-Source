import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Grow : P&L for Business",
  description: "Business profit and loss dashboard"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
