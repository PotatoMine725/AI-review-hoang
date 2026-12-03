import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SiteShell } from "@/features/workspace/site-shell";
import { PreferencesProvider } from "@/features/preferences/provider";
import { ErrorBoundary } from "@/features/workspace/error-boundary";
import { AuthProvider } from "@/features/auth/provider";
import "./base.css";
import "@/features/auth/auth.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "vietnamese"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Reviewlab — Video workspace",
  description: "Create product videos from a link",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ErrorBoundary>
          <PreferencesProvider><AuthProvider><SiteShell>{children}</SiteShell></AuthProvider></PreferencesProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
