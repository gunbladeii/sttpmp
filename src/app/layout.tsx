import type { Metadata } from "next";
import { Poppins, Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from '@/hooks/useAuthSimple'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import UpdateBanner from '@/components/UpdateBanner'
import StagingBadge from '@/components/StagingBadge'

// MYDS Typography Guidelines
// Poppins for headings (h1-h6)
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

// Inter for body text and content
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata = {
  title: "STRiKe - Dashboard Status Tindakan Terhadap Perakuan Menteri Pendidikan",
  description: "Government system for tracking ministerial approval recommendations",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ms" suppressHydrationWarning>
      <body
        className={`${poppins.variable} ${inter.variable} font-sans antialiased`}
      >
        <UpdateBanner />
        <StagingBadge />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <ErrorBoundary>
            <AuthProvider>
              {children}
            </AuthProvider>
          </ErrorBoundary>
        </ThemeProvider>
      </body>
    </html>
  );
}
