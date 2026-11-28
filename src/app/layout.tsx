import type { Metadata } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Sitecraft Intel — Website Intelligence & Reconstruction",
    template: "%s · Sitecraft Intel",
  },
  description:
    "Analyse an entire website and generate a measured, AI-ready reconstruction package. Runs locally with no paid services.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>
        {children}
        <Toaster
          theme="dark"
          position="bottom-right"
          toastOptions={{
            style: {
              background: "#12151a",
              border: "1px solid #2a2f37",
              color: "#e9ecef",
            },
          }}
        />
      </body>
    </html>
  );
}
