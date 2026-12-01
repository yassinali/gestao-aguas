"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_TICKET_IMAGE_BYTES, MAX_TICKET_IMAGES_PER_MESSAGE } from "@/lib/ticket-images";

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

export default function NewTicketPage() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  function chooseImages(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length > MAX_TICKET_IMAGES_PER_MESSAGE) {
      setError(`Pode anexar no máximo ${MAX_TICKET_IMAGES_PER_MESSAGE} imagens.`);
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

  async function submitTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSending(true);

    try {
      const encodedImages = await Promise.all(
        images.map(async (file) => ({ fileName: file.name, dataUrl: await readAsDataUrl(file) })),
      );
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content, images: encodedImages }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Não foi possível criar o ticket.");
        return;
      }

      router.push(`/dashboard/tickets/${result.ticket.id}`);
    } catch (submitError) {
      console.error("Erro ao criar ticket:", submitError);
      setError("Ocorreu um erro ao enviar o ticket. Tente novamente.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
      <div>
        <Link href="/dashboard/tickets" className="text-sm font-medium text-primary hover:underline">← Voltar ao suporte</Link>
        <h1 className="mt-3 text-3xl font-bold text-neutral-dark">Contactar o suporte</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Como podemos ajudar?</CardTitle>
          <CardDescription>A equipa de suporte responderá nesta conversa. Pode anexar até duas imagens, com até 1 MB cada.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitTicket} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="ticket-title">Assunto</Label>
              <Input id="ticket-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required disabled={isSending} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ticket-content">Mensagem</Label>
              <textarea
                id="ticket-content"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                maxLength={10000}
                rows={7}
                disabled={isSending}
                placeholder="Explique o que aconteceu e como podemos ajudar."
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ticket-images">Imagens (opcional)</Label>
              <Input
                ref={fileInput}
                id="ticket-images"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                onChange={chooseImages}
                disabled={isSending}
              />
              {images.length > 0 && (
                <ul className="space-y-1 text-sm text-neutral-medium">
                  {images.map((image, index) => (
                    <li key={`${image.name}-${index}`} className="flex items-center justify-between gap-2">
                      <span>{image.name}</span>
                      <button
                        type="button"
                        className="text-red-700 hover:underline"
                        onClick={() => {
                          setImages((current) => current.filter((_, currentIndex) => currentIndex !== index));
                          if (fileInput.current) fileInput.current.value = "";
                        }}
                      >
                        Remover
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <Button type="submit" disabled={isSending}>
              {isSending ? "A enviar..." : "Enviar pedido"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
