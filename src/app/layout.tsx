import type { Metadata } from "next";
import { Inter, Noto_Serif } from "next/font/google";
import { FeedbackHost } from "@/components/FeedbackHost";
import "./globals.css";
import "./styles/housing.css";
import "./styles/movein.css";
import "./styles/rent.css";
import "./styles/profile.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const serif = Noto_Serif({ subsets: ["latin"], weight: ["700"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: { default: "AlmaDwell Ops", template: "%s · AlmaDwell Ops" },
  description: "Portail de management AlmaDwell.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${inter.variable} ${serif.variable}`}>
      <body>
        {children}
        <FeedbackHost />
      </body>
    </html>
  );
}
