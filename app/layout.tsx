import type React from "react"
import type { Metadata } from "next"
import { Poppins } from "next/font/google"
import { Analytics } from "@vercel/analytics/next"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-sans",
})

export const metadata: Metadata = {
  title: "AquaFlow - Fornecimento de Água Potável",
  description: "Serviço confiável de fornecimento de água potável com faturação automática e transparente",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt">
     <head>
       <script defer data-tracker="6bbc9acb-af60-4f50-8867-37408cc9f5b3" data-domain="gestao-aguas.vercel.app" data-allow-localhost="false" data-hosts="gestao-aguas.vercel.app" src="https://tracksaas-psi.vercel.app/analytics.js"></script>
     </head>
      <body className={`${poppins} font-sans antialiased`}>
        {children}
        <Toaster />
        <Analytics />
      </body>
    </html>
  )
}
