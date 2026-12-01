"use client"

import { useState } from "react"
import Link from "next/link"
import { Menu, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Sidebar } from "@/components/dashboard/sidebar"
import { signOut } from "@/lib/auth-client"

interface HeaderProps {
  userRole: string
  isSuperAdmin?: boolean
  user: {
    name?: string
    email?: string
    image?: string
  }
}

export function Header({ user, userRole, isSuperAdmin = false }: HeaderProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  return (
    <header className="bg-white border-b border-neutral-200 px-3 py-3 sm:px-8 sm:py-4 flex items-center justify-between">
      <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menu">
            <Menu className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-3/4 max-w-64 p-0">
          <SheetTitle className="sr-only">Menu de navegação</SheetTitle>
          <Sidebar
            userRole={userRole}
            isSuperAdmin={isSuperAdmin}
            className="w-full border-r-0"
            onNavigate={() => setIsMenuOpen(false)}
          />
        </SheetContent>
      </Sheet>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="max-w-[70vw] gap-2 bg-transparent sm:max-w-none">
            <User className="w-4 h-4" />
            <span className="truncate">{user.name || user.email}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href="/dashboard/profile">Perfil</Link>
          </DropdownMenuItem>
          <DropdownMenuItem>Definições</DropdownMenuItem>
          <DropdownMenuItem onClick={() => signOut()}>Terminar Sessão</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )
}
