"use client"

import { Fragment } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Droplet, BarChart3, Users, FileText, Settings, LogOut, CreditCard, Gift, LifeBuoy, Building2, Mail, ShieldCheck, FileSpreadsheet, MessageSquare } from "lucide-react"
import { Button } from "@/components/ui/button"
import { signOut } from "@/lib/auth-client"

interface SidebarProps {
  userRole: string
  isSuperAdmin?: boolean
  className?: string
  onNavigate?: () => void
}

export function Sidebar({ userRole, isSuperAdmin = false, className, onNavigate }: SidebarProps) {
  const pathname = usePathname()

  const getMenuItems = () => {
    const commonItems = [
      { href: "/dashboard", label: "Painel", icon: BarChart3 },
      { href: "/dashboard/tickets", label: "Suporte", icon: LifeBuoy },
    ]

    const adminItems = [
      ...commonItems,
      { href: "/dashboard/plan", label: "Plano e pagamento", icon: CreditCard },
      { href: "/dashboard/referrals", label: "Referências e descontos", icon: Gift },
      { href: "/dashboard/clients", label: "Clientes", icon: Users },
      //{ href: "/dashboard/client-import", label: "Carregar mapa", icon: FileSpreadsheet },
      { href: "/dashboard/readings", label: "Leituras de Contadores", icon: FileText },
      { href: "/dashboard/meters", label: "Contadores", icon: FileText },
      { href: "/dashboard/invoices", label: "Facturas", icon: FileText },
      { href: "/dashboard/reports", label: "Relatórios", icon: BarChart3 },
      { href: "/dashboard/payments", label: "Pagamentos", icon: CreditCard },
      { href: "/dashboard/my-invoices", label: "As Minhas Facturas", icon: FileText },
      { href: "/dashboard/my-meters", label: "Os Meus Contadores", icon: FileText },
      { href: "/dashboard/users", label: "Utilizadores", icon: Users },
      { href: "/dashboard/company", label: "Configurações", icon: Settings },
    ]

    const cashierItems = [
      ...commonItems,
      // { href: "/dashboard/client-import", label: "Carregar mapa", icon: FileSpreadsheet },
      { href: "/dashboard/readings", label: "Leituras de Contadores", icon: FileText },
      { href: "/dashboard/invoices", label: "Facturas", icon: FileText },
      { href: "/dashboard/reports", label: "Relatórios", icon: BarChart3 },
      { href: "/dashboard/payments", label: "Pagamentos", icon: CreditCard },
      { href: "/dashboard/my-meters", label: "Os Meus Contadores", icon: FileText },
      { href: "/dashboard/my-invoices", label: "As Minhas Facturas", icon: FileText },
    ]

    const clientItems = [
      ...commonItems,
      { href: "/dashboard/my-invoices", label: "As Minhas Facturas", icon: FileText },
      { href: "/dashboard/my-meters", label: "Os Meus Contadores", icon: FileText },
    ]

    if (isSuperAdmin) {
      return [
        { href: "/dashboard/companies", label: "Empresas e planos", icon: Building2 },
        { href: "/dashboard/pricing", label: "Preços dos planos", icon: CreditCard },
        { href: "/dashboard/cut-notification-emails", label: "Relatórios de corte por e-mail", icon: Mail },
        { href: "/dashboard/marketing", label: "Email marketing", icon: Mail },
        { href: "/dashboard/feedback", label: "Opiniões", icon: MessageSquare },
        { href: "/dashboard/auth-settings", label: "Segurança e OTP", icon: ShieldCheck },
        { href: "/dashboard/ticket-management", label: "Gestão de tickets", icon: LifeBuoy },
        { href: "/dashboard/tickets", label: "Suporte", icon: LifeBuoy },
        ...adminItems
          .filter((item) => item.href !== "/dashboard/tickets")
          .map((item) => {
            if (item.href === "/dashboard/my-invoices") return { ...item, label: "Facturas da empresa" }
            if (item.href === "/dashboard/my-meters") return { ...item, label: "Contadores da empresa" }
            return item
          }),
      ]
    }
    if (userRole === "ADMIN") return adminItems
    if (userRole === "CASHIER") return cashierItems
    return clientItems
  }

  const menuItems = getMenuItems()

  return (
    <div className={cn("w-64 bg-white border-r border-neutral-200 flex flex-col h-full", className)}>
      <div className="p-6 border-b border-neutral-200">
        <Link href="/dashboard" onClick={onNavigate} className="flex items-center gap-3">
          <Droplet className="w-8 h-8 text-primary" />
          <h2 className="text-xl font-bold text-neutral-dark">AquaFlow</h2>
        </Link>
      </div>

      <nav className="flex-1 p-4 space-y-2 overflow-auto">
        {menuItems.map((item, index) => {
          const Icon = item.icon
          const isActive =
            pathname === item.href ||
            (item.href === "/dashboard/feedback" &&
              pathname.startsWith("/dashboard/feedback/"))
          return (
            <Fragment key={item.href}>
              {isSuperAdmin && index === 4 && (
                <div role="separator" className="my-3 border-t border-neutral-200" />
              )}
              <Link
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-3 px-4 py-2 rounded-lg text-sm font-medium transition-colors",
                  isActive ? "bg-primary text-white" : "text-neutral-dark hover:bg-neutral-light",
                )}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </Link>
            </Fragment>
          )
        })}
      </nav>

      <div className="p-4 border-t border-neutral-200">
        <Button onClick={() => signOut()} variant="outline" className="w-full justify-start gap-2 cursor-pointer">
          <LogOut className="w-5 h-5" />
          Terminar Sessão
        </Button>
      </div>
    </div>
  )
}
