import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { PwaRegister, InstallPrompt } from "@/components/pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bylify — تمرین، پیشرفت، قدرت",
  description:
    "Bylify اپلیکیشن حرفه‌ای مدیریت تمرین و پیشرفت ورزشی؛ بدنسازی و کلستنیکس در یک مسیر روشن.",
  applicationName: "Bylify",
  icons: {
    icon: [{ url: "/logo.png", type: "image/png" }],
    apple: [{ url: "/logo.png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F9F7" },
    { media: "(prefers-color-scheme: dark)", color: "#101613" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeScript = `(function(){try{var s=localStorage.getItem('bylify-theme');var d=s==='dark'||((!s||s==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/fonts/vazirmatn-arabic-wght-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh overflow-x-hidden bg-canvas text-ink antialiased">
        {children}
        <PwaRegister />
        <InstallPrompt />
        <Toaster
          position="top-center"
          dir="rtl"
          toastOptions={{
            style: {
              fontFamily: "var(--font-sans)",
              background: "var(--surface)",
              color: "var(--ink)",
              border: "1px solid var(--line)",
            },
          }}
        />
      </body>
    </html>
  );
}
