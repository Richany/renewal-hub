import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "localhost:9001";
  const proto =
    headerList.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");

  return {
    metadataBase: new URL(`${proto}://${host}`),
    title: "续期面板 · Renewal Hub",
    description: "统一管理订阅、会员、服务器、域名与周期任务的个人续期面板。",
    icons: {
      icon: "/favicon.svg",
    },
    openGraph: {
      title: "续期面板 · Renewal Hub",
      description: "把订阅、续费、充值和周期任务放在一张清晰的监控面板中。",
      type: "website",
      images: [
        {
          url: "/og.png",
          width: 1733,
          height: 909,
          alt: "续期面板 Renewal Hub",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      images: ["/og.png"],
    },
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
