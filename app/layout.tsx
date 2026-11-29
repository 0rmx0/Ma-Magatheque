import type { Metadata } from "next";
import "./globals.css";
import NavBar from "@/components/NavBar";
import AppFooter from "@/components/AppFooter";

export const metadata: Metadata = {
  title: "Ma Mangathèque",
  description: "Liste tous les mangas que je possède.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {children}
        <NavBar />
        <AppFooter />
      </body>
    </html>
  );
}
