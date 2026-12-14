import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Muscle Map",
  description: "Interactive fitness and anatomy platform",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        <link
          rel="preload"
          href="/models/ecorche.meshopt.glb"
          as="fetch"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
