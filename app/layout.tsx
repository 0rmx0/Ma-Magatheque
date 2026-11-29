import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ma Mangathèque",
  description: "Liste tous les mangas que je possède.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
