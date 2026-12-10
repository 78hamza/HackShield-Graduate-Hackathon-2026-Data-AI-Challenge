import type { Metadata } from "next";
import Script from "next/script";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-inter",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VeriClaim · Claims workspace",
  description: "A faster, clearer way to review claims.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${mono.variable}`}>
      <body className="bg-vc-bg font-vc-sans text-sm leading-5 text-vc-ink antialiased">
        <Script
          id="vc-motion-gate"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html:
              '(function(){try{var d=document.documentElement;if(location.pathname!=="/")return;if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;d.setAttribute("data-vc-motion","pending");window.setTimeout(function(){if(d.getAttribute("data-vc-motion")==="pending")d.removeAttribute("data-vc-motion")},5000)}catch(e){}})();',
          }}
        />
        {children}
      </body>
    </html>
  );
}
