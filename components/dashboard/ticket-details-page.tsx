"use client";

import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Paperclip, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MAX_TICKET_IMAGE_BYTES, MAX_TICKET_IMAGES_PER_MESSAGE } from "@/lib/ticket-images";
import { useSessionData } from "@/lib/hooks/useSessionData";

type Ticket = {
  id: string;
  title: string;
  status: "OPEN" | "CLOSED";
  createdById: string;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string; email?: string; companyName: string | null };
};

type TicketAttachment = {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  base64Data: string;
};

type TicketMessage = {
  id: string;
  content: string;
  createdAt: string;
  sender: { id: string; name: string; isSuperAdmin: boolean };
  attachments: TicketAttachment[];
};

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Não foi possível ler a imagem."));
    };
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });
}

export function TicketDetailsPage({ isSuperAdminArea }: { isSuperAdminArea: boolean }) {
  const params = useParams<{ id: string }>();
  const ticketId = params.id;
  const ticketListPath = isSuperAdminArea ? "/dashboard/ticket-management" : "/dashboard/tickets";
  const ticketListLabel = isSuperAdminArea ? "Voltar à gestão de tickets" : "Voltar ao suporte";
  const router = useRouter();
  const { data: session } = useSessionData();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [content, setContent] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const messagesContainer = useRef<HTMLDivElement>(null);
  const lastMessageAt = useRef<string | null>(null);

  useEffect(() => {
    const container = messagesContainer.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages]);

  async function loadTicket() {
    const response = await fetch(`/api/tickets/${ticketId}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Não foi possível carregar o ticket.");
    setTicket(result.ticket);
    setMessages(result.messages);
    lastMessageAt.current = result.messages.at(-1)?.createdAt ?? null;
  }

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError("");

    fetch(`/api/tickets/${ticketId}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar o ticket.");
        if (!active) return;
        setTicket(result.ticket);
        setMessages(result.messages);
        lastMessageAt.current = result.messages.at(-1)?.createdAt ?? null;
      })
      .catch((fetchError: Error) => {
        if (active) setError(fetchError.message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ticketId]);

  useEffect(() => {
    if (!ticket) return;
    let isFetching = false;

    const poll = window.setInterval(async () => {
      if (isFetching) return;
      isFetching = true;
      try {
        const after = lastMessageAt.current
          ? `?after=${encodeURIComponent(lastMessageAt.current)}`
          : "";
        const response = await fetch(`/api/tickets/${ticketId}${after}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível actualizar a conversa.");

        setTicket(result.ticket);
        if (result.messages.length > 0) {
          setMessages((current) => {
            const knownIds = new Set(current.map((message) => message.id));
            const added = result.messages.filter((message: TicketMessage) => !knownIds.has(message.id));
            return [...current, ...added];
          });
          lastMessageAt.current = result.messages[result.messages.length - 1].createdAt;
        }
      } catch (pollError) {
        console.error("Erro ao actualizar mensagens do ticket:", pollError);
      } finally {
        isFetching = false;
      }
    }, 2000);

    return () => window.clearInterval(poll);
  }, [ticket?.id, ticketId]);

  function chooseImages(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length > MAX_TICKET_IMAGES_PER_MESSAGE) {
      setError(`Pode anexar no máximo ${MAX_TICKET_IMAGES_PER_MESSAGE} imagens por mensagem.`);
      event.target.value = "";
      return;
    }
    if (selected.some((file) => file.size > MAX_TICKET_IMAGE_BYTES)) {
      setError("Cada imagem deve ter no máximo 1 MB.");
      event.target.value = "";
      return;
    }
    setError("");
    setImages(selected);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSending(true);

    try {
      const encodedImages = await Promise.all(
        images.map(async (file) => ({ fileName: file.name, dataUrl: await readAsDataUrl(file) })),
      );
      const response = await fetch(`/api/tickets/${ticketId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, images: encodedImages }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Não foi possível enviar a mensagem.");
        return;
      }

      setMessages((current) => [...current, result.message]);
      lastMessageAt.current = result.message.createdAt;
      setContent("");
      setImages([]);
      if (fileInput.current) fileInput.current.value = "";
    } catch (submitError) {
      console.error("Erro ao enviar mensagem:", submitError);
      setError("Ocorreu um erro ao enviar a mensagem. Tente novamente.");
    } finally {
      setIsSending(false);
    }
  }

  async function changeStatus(action: "close" | "reopen") {
    setError("");
    setIsChangingStatus(true);
    try {
      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Não foi possível alterar o estado do ticket.");
        return;
      }
      await loadTicket();
    } catch (statusError) {
      console.error("Erro ao alterar estado do ticket:", statusError);
      setError("Ocorreu um erro. Tente novamente.");
    } finally {
      setIsChangingStatus(false);
    }
  }

  function shareTicket() {
    if (!ticket) return;

    const ticketLink = `${window.location.origin}${ticketListPath}/${ticket.id}`;
    const snapshot = messages.slice(-5).map((message) => {
      const sender = message.sender.isSuperAdmin ? "Suporte" : message.sender.name;
      const text = message.content || "Imagem anexada";
      return `${sender}: ${text.slice(0, 500)}`;
    }).join("\n");
    const shareText = [
      `Ticket ${ticket.id.slice(-8).toUpperCase()}: ${ticket.title}`,
      `Estado: ${ticket.status === "OPEN" ? "Aberto" : "Encerrado"}`,
      "",
      "Últimas mensagens:",
      snapshot,
      "",
      `Abrir ticket: ${ticketLink}`,
    ].join("\n");

    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer");
  }

  if (isLoading) return <p className="p-8">A carregar ticket...</p>;
  if (error && !ticket) {
    return (
      <div className="space-y-4 p-8">
        <p role="alert" className="text-red-700">{error}</p>
        <Button variant="outline" onClick={() => router.push(ticketListPath)}>{ticketListLabel}</Button>
      </div>
    );
  }
  if (!ticket) return null;

  const isSuperAdmin = isSuperAdminArea;
  const isOwner = session?.user?.id === ticket.createdById;
  const canReopen = ticket.status === "CLOSED" && ticket.closedAt
    ? Date.now() <= new Date(ticket.closedAt).getTime() + 4 * 24 * 60 * 60 * 1000
    : false;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={ticketListPath} className="text-sm font-medium text-primary hover:underline">← {ticketListLabel}</Link>
          <h1 className="mt-3 text-2xl font-bold text-neutral-dark sm:text-3xl">{ticket.title}</h1>
          <p className="mt-1 text-sm text-neutral-medium">
            Ticket {ticket.id.slice(-8).toUpperCase()} · Criado por {ticket.createdBy.name}
            {isSuperAdmin && ticket.createdBy.companyName ? ` · ${ticket.createdBy.companyName}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={shareTicket}>
            <ArrowUpRight className="mr-2 h-4 w-4" />Partilhar no WhatsApp
          </Button>
          {isSuperAdmin && ticket.status === "OPEN" && (
            <Button type="button" variant="outline" disabled={isChangingStatus} onClick={() => changeStatus("close")}>
              <CheckCircle2 className="mr-2 h-4 w-4" />Encerrar
            </Button>
          )}
          {ticket.status === "CLOSED" && canReopen && (isOwner || isSuperAdmin) && (
            <Button type="button" disabled={isChangingStatus} onClick={() => changeStatus("reopen")}>
              <RotateCcw className="mr-2 h-4 w-4" />Reabrir
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Conversa</CardTitle>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
            ticket.status === "OPEN" ? "bg-green-100 text-green-800" : "bg-neutral-100 text-neutral-700"
          }`}>
            {ticket.status === "OPEN" ? "Aberto" : "Encerrado"}
          </span>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            ref={messagesContainer}
            className="max-h-[55vh] space-y-4 overflow-y-auto pr-1"
            aria-live="polite"
          >
            {messages.map((message) => (
              <article
                key={message.id}
                className={`max-w-[90%] rounded-lg p-4 ${
                  message.sender.isSuperAdmin ? "mr-auto bg-primary/10" : "ml-auto bg-neutral-100"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {message.sender.isSuperAdmin ? "Suporte AquaFlow" : message.sender.name}
                  </p>
                  <time className="text-xs text-neutral-medium">
                    {new Date(message.createdAt).toLocaleString("pt-MZ")}
                  </time>
                </div>
                {message.content && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{message.content}</p>}
                {message.attachments.map((attachment) => (
                  <a
                    key={attachment.id}
                    href={`data:${attachment.mimeType};base64,${attachment.base64Data}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 block"
                  >
                    <img
                      src={`data:${attachment.mimeType};base64,${attachment.base64Data}`}
                      alt={attachment.fileName}
                      className="max-h-80 max-w-full rounded-md object-contain"
                      onLoad={() => {
                        const container = messagesContainer.current;
                        if (container) container.scrollTop = container.scrollHeight;
                      }}
                    />
                    <span className="mt-1 block text-xs text-primary underline">{attachment.fileName}</span>
                  </a>
                ))}
              </article>
            ))}
          </div>

          {ticket.status === "OPEN" ? (
            <form onSubmit={sendMessage} className="space-y-3 border-t pt-4">
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                maxLength={10000}
                rows={4}
                placeholder="Escreva a sua mensagem..."
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
                disabled={isSending}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Input
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    onChange={chooseImages}
                    disabled={isSending}
                    aria-label="Anexar imagens"
                    className="max-w-xs"
                  />
                  <Paperclip className="hidden h-4 w-4 text-neutral-medium sm:block" />
                </div>
                <Button type="submit" disabled={isSending}>
                  <Send className="mr-2 h-4 w-4" />{isSending ? "A enviar..." : "Enviar"}
                </Button>
              </div>
              {images.length > 0 && (
                <p className="text-xs text-neutral-medium">
                  {images.map((image) => image.name).join(", ")} · máximo 1 MB por imagem
                </p>
              )}
            </form>
          ) : (
            <div className="border-t pt-4 text-sm text-neutral-medium">
              {canReopen
                ? "Este ticket está encerrado. Pode reabri-lo nos primeiros 4 dias após o encerramento."
                : "Este ticket está encerrado e o prazo de 4 dias para reabertura terminou."}
            </div>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
