import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AmgStoreProvider } from "@/context/AmgStoreContext";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AMG Labs — Smart Health Reports",
  description:
    "Beyond Results. Better Understanding. Digital laboratory reporting companion for AMG Labs staff and patients.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[#F0F2F1] font-sans text-[#202928] antialiased">
        <AmgStoreProvider>{children}</AmgStoreProvider>
      </body>
    </html>
  );
}
