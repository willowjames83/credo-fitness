import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Credo — Train for Longevity",
  description:
    "Strength, stability, cardio, and nutrition. One app. One score. Built on the science of living longer and better.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
