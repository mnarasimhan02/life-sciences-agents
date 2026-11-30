import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WhyDidThisTrialFail",
  description: "Public-source trial investigation from one NCT ID.",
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
