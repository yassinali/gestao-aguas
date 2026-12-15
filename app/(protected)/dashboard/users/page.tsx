"use client";

import { useState, useEffect } from "react";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Edit, Trash2, Ban, CircleCheck, Search } from "lucide-react";
import { toast } from "sonner";
import { isValidEmail } from "@/lib/email";
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface User {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "CASHIER" | "CLIENT";
  emailVerified: boolean;
  isActive: boolean;
  hasActivity: boolean;
  createdAt: string;
}

export default function UsersPage() {
  const { data: session } = useSessionData();
  const [users, setUsers] = useState<User[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  // NOVO: modal de edição
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    role: "CASHIER" as const,
  });

  // NOVO: form de edição
  const [editData, setEditData] = useState({
    name: "",
    email: "",
    role: "CASHIER" as const as User["role"],
  });

  useEffect(() => {
    if (session?.user.role !== "ADMIN") return;

    const fetchUsers = async () => {
      try {
        const response = await fetch("/api/admin/users");
        if (response.ok) {
          const data = await response.json();
          setUsers(data.users);
        }
      } catch (error) {
        console.error("Falha ao carregar utilizadores:", error);
        toast("Falha ao carregar utilizadores");
      } finally {
        setIsLoading(false);
      }
    };

    fetchUsers();
  }, [session, toast]);

  const handleAddUser = async () => {
    if (!formData.name || !formData.email || !formData.password) {
      toast("Preencha todos os campos");
      return;
    }
    if (!isValidEmail(formData.email)) {
      toast("Introduza um endereço de e-mail válido");
      return;
    }
    if (!isStrongPassword(formData.password)) {
      toast(PASSWORD_POLICY_MESSAGE);
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        const data = await response.json();
        setUsers([
          {
            ...data.user,
            isActive: data.user.isActive ?? true,
            hasActivity: false,
          },
          ...users,
        ]);
        setFormData({
          name: "",
          email: "",
          password: "",
          role: "CASHIER",
        });
        setIsDialogOpen(false);
        toast("Utilizador criado com sucesso");
      } else {
        throw new Error("Falha ao criar utilizador");
      }
    } catch (error) {
      console.error("Falha ao adicionar utilizador:", error);
      toast("Falha ao criar utilizador");
    }

    setIsSaving(false);
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;

    try {
      const response = await fetch(`/api/admin/users?id=${userToDelete.id}`, {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Falha ao eliminar utilizador");
      }

      setUsers((currentUsers) =>
        currentUsers.filter((user) => user.id !== userToDelete.id)
      );
      setUserToDelete(null);
      toast("Utilizador eliminado com sucesso");
    } catch (error) {
      console.error("Falha ao eliminar utilizador:", error);
      toast(
        error instanceof Error ? error.message : "Falha ao eliminar utilizador"
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleUserStatus = async (user: User) => {
    setUpdatingStatusId(user.id);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: user.id, isActive: !user.isActive }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Falha ao alterar o estado");

      setUsers((currentUsers) =>
        currentUsers.map((currentUser) =>
          currentUser.id === user.id
            ? { ...currentUser, isActive: data.user.isActive }
            : currentUser,
        ),
      );
      toast(user.isActive ? "Utilizador bloqueado" : "Utilizador desbloqueado");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Falha ao alterar o estado");
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setEditData({
      name: user.name,
      email: user.email,
      role: user.role,
    });
    setIsEditDialogOpen(true);
  };

  const handleEditUser = async () => {
    if (!editingUser) return;
    if (!isValidEmail(editData.email)) {
      toast("Introduza um endereço de e-mail válido");
      return;
    }

    setIsUpdating(true);

    try {
      const response = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editData),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Falha ao editar utilizador");
      }

      setUsers(
        users.map((user) =>
          user.id === editingUser.id ? { ...user, ...data.user } : user
        )
      );
      toast("Utilizador actualizado com sucesso");
      setIsEditDialogOpen(false);
    } catch (error) {
      console.error("Erro ao editar utilizador:", error);
      toast(
        error instanceof Error ? error.message : "Falha ao editar utilizador"
      );
    }

    setIsUpdating(false);
  };

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case "ADMIN":
        return "bg-red-100 text-red-800";
      case "CASHIER":
        return "bg-blue-100 text-blue-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const activeAdminCount = users.filter(
    (user) => user.role === "ADMIN" && user.isActive,
  ).length;
  const filteredUsers = users.filter((user) => {
    const query = userSearch.trim().toLocaleLowerCase();
    return (
      !query ||
      user.name.toLocaleLowerCase().includes(query) ||
      user.email.toLocaleLowerCase().includes(query)
    );
  });
  const isEditingOwnAccount = editingUser?.id === session?.user.id;

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark">Utilizadores</h1>
          <p className="text-neutral-medium mt-2">
            Gerir administradores e caixas
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2 cursor-pointer">
              <Plus className="w-4 h-4" />
              Adicionar Utilizador
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Adicionar Novo Utilizador</DialogTitle>
              <DialogDescription>
                Criar uma conta de administrador ou caixa
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="name">Nome Completo</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="João Silva"
                />
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  placeholder="joao@exemplo.com"
                />
              </div>
              <div>
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={formData.password}
                  onChange={(e) =>
                    setFormData({ ...formData, password: e.target.value })
                  }
                  placeholder="••••••••"
                />
                <p className="mt-1 text-xs text-neutral-medium">{PASSWORD_POLICY_MESSAGE}</p>
              </div>
              <div>
                <Label htmlFor="role">Função</Label>
                <Select
                  value={formData.role}
                  onValueChange={(value: any) =>
                    setFormData({ ...formData, role: value })
                  }
                >
                  <SelectTrigger id="role">
                    <SelectValue placeholder="Selecionar função" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADMIN">Administrador</SelectItem>
                    <SelectItem value="CASHIER">Caixa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                onClick={handleAddUser}
                className="w-full cursor-pointer"
                disabled={isSaving}
              >
                {isSaving ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 100 16v-4l-3 3 3 3v-4a8 8 0 01-8-8z"
                      ></path>
                    </svg>
                    A criar...
                  </span>
                ) : (
                  "Criar Utilizador"
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* NOVO: MODAL DE EDIÇÃO */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Editar Utilizador</DialogTitle>
              <DialogDescription>
                {isEditingOwnAccount
                  ? "Na sua conta, só pode alterar o nome."
                  : "O endereço de e-mail é permanente. Pode actualizar o nome e a função."}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Nome Completo</Label>
                <Input
                  value={editData.name}
                  onChange={(e) =>
                    setEditData({ ...editData, name: e.target.value })
                  }
                />
              </div>

              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  required
                  value={editData.email}
                  disabled
                  onChange={(e) =>
                    setEditData({ ...editData, email: e.target.value })
                  }
                />
              </div>

              <div>
                <Label>Função</Label>
                <Select
                  value={editData.role}
                  disabled={isEditingOwnAccount}
                  onValueChange={(value: any) =>
                    setEditData({ ...editData, role: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecionar função" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADMIN">Administrador</SelectItem>
                    <SelectItem value="CASHIER">Caixa</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button
                onClick={handleEditUser}
                className="w-full cursor-pointer"
                disabled={isUpdating}
              >
                {isUpdating ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 100 16v-4l-3 3 3 3v-4a8 8 0 01-8-8z"
                      ></path>
                    </svg>
                    A actualizar...
                  </span>
                ) : (
                  "Guardar Alterações"
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <AlertDialog
          open={userToDelete !== null}
          onOpenChange={(open) => {
            if (!open && !isDeleting) setUserToDelete(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Eliminar utilizador?</AlertDialogTitle>
              <AlertDialogDescription>
                Tem a certeza de que pretende eliminar{" "}
                <span className="font-medium">{userToDelete?.name}</span>? Esta
                ação não pode ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeleting}>
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isDeleting}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(event) => {
                  event.preventDefault();
                  setIsDeleting(true);
                  void handleDeleteUser();
                }}
              >
                {isDeleting ? "A eliminar..." : "Eliminar"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Todos os Utilizadores</CardTitle>
          <CardDescription>Lista de administradores e caixas</CardDescription>
          <div className="relative mt-3 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-medium" />
            <Input
              value={userSearch}
              onChange={(event) => setUserSearch(event.target.value)}
              placeholder="Pesquisar por nome ou email..."
              className="pl-9"
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-neutral-medium">
              A carregar utilizadores...
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-center py-8 text-neutral-medium">
              {users.length === 0
                ? "Nenhum utilizador encontrado"
                : "Nenhum utilizador corresponde à pesquisa"}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Função</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Adesão</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((user) => {
                    const isCurrentUser = user.id === session?.user.id;
                    const isLastAdmin =
                      user.role === "ADMIN" && activeAdminCount <= 1;
                    const cannotBlockLastAdmin =
                      user.isActive && user.role === "ADMIN" && activeAdminCount <= 1;
                    const deleteLabel = isCurrentUser
                      ? "Não pode eliminar a sua própria conta"
                      : user.hasActivity
                        ? "Este utilizador tem registos associados; só pode ser bloqueado."
                      : isLastAdmin
                        ? "A empresa deve manter pelo menos um administrador"
                        : `Eliminar utilizador ${user.name}`;

                    return (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium">
                          {user.name}
                        </TableCell>
                        <TableCell>{user.email}</TableCell>
                        <TableCell>
                          <Badge className={getRoleBadgeColor(user.role)}>
                            {user.role}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              user.isActive ? "default" : "destructive"
                            }
                          >
                            {user.isActive ? "Activo" : "Bloqueado"}
                          </Badge>
                          {!user.emailVerified && (
                            <Badge variant="outline">E-mail pendente</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {new Date(user.createdAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right space-x-2 flex justify-end">
                          <Button
                            size="sm"
                            variant="outline"
                            className="cursor-pointer"
                            onClick={() => handleOpenEdit(user)}
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                tabIndex={0}
                                className={`inline-flex ${
                                  isCurrentUser || cannotBlockLastAdmin
                                    ? "cursor-not-allowed"
                                    : "cursor-pointer"
                                }`}
                              >
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className={
                                    isCurrentUser || cannotBlockLastAdmin
                                      ? "cursor-not-allowed"
                                      : "cursor-pointer"
                                  }
                                  disabled={
                                    isCurrentUser ||
                                    cannotBlockLastAdmin ||
                                    updatingStatusId === user.id
                                  }
                                  aria-label={
                                    user.isActive
                                      ? `Bloquear ${user.name}`
                                      : `Desbloquear ${user.name}`
                                  }
                                  onClick={() => void handleToggleUserStatus(user)}
                                >
                                  {user.isActive ? (
                                    <Ban className="w-4 h-4" />
                                  ) : (
                                    <CircleCheck className="w-4 h-4" />
                                  )}
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              {isCurrentUser
                                ? "Não pode bloquear a sua própria conta."
                                : cannotBlockLastAdmin
                                  ? "Não pode bloquear administrador activo."
                                  : user.isActive
                                    ? "Bloquear utilizador"
                                    : "Desbloquear utilizador"}
                            </TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                tabIndex={0}
                                className={`inline-flex ${
                                  isCurrentUser || isLastAdmin || user.hasActivity
                                    ? "cursor-not-allowed"
                                    : "cursor-pointer"
                                }`}
                              >
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className={`text-red-600 bg-transparent ${
                                    isCurrentUser || isLastAdmin || user.hasActivity
                                      ? "cursor-not-allowed"
                                      : "cursor-pointer"
                                  }`}
                                  disabled={
                                    isCurrentUser || isLastAdmin || user.hasActivity
                                  }
                                  aria-label={deleteLabel}
                                  onClick={() => setUserToDelete(user)}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{deleteLabel}</TooltipContent>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
