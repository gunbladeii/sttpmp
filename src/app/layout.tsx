import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from '@/hooks/useAuthSimple'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import UpdateBanner from '@/components/UpdateBanner'
import StagingBadge from '@/components/StagingBadge'

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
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
        className={`${inter.variable} font-sans antialiased`}
      >
        <UpdateBanner />
        <StagingBadge />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          themes={['dark', 'light']}
          enableSystem={false}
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
