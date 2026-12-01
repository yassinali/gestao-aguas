"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Mail, Sparkles } from "lucide-react";

type Recipient = {
  id: string;
  name: string;
  email: string;
  companyName: string;
};

type RecipientMode = "all" | "selected";

export default function MarketingPage() {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [invalidEmailCount, setInvalidEmailCount] = useState(0);
  const [maximumRecipients, setMaximumRecipients] = useState(500);
  const [isLoadingRecipients, setIsLoadingRecipients] = useState(true);
  const [mode, setMode] = useState<RecipientMode>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [showSendConfirmation, setShowSendConfirmation] = useState(false);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function loadRecipients() {
      try {
        const response = await fetch("/api/super-admin/marketing", {
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Não foi possível carregar os destinatários.");
        }
        if (active) {
          setRecipients(data.recipients);
          setInvalidEmailCount(data.invalidEmailCount);
          setMaximumRecipients(data.maximumRecipients);
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Não foi possível carregar os destinatários.",
          );
        }
      } finally {
        if (active) setIsLoadingRecipients(false);
      }
    }

    loadRecipients();
    return () => {
      active = false;
    };
  }, []);

  const recipientCount = useMemo(
    () =>
      mode === "all"
        ? recipients.length
        : recipients.filter((recipient) => selectedIds.includes(recipient.id)).length,
    [mode, recipients, selectedIds],
  );

  function toggleRecipient(id: string, checked: boolean) {
    setSelectedIds((current) =>
      checked ? [...new Set([...current, id])] : current.filter((value) => value !== id),
    );
  }

  async function generateDraft() {
    setError("");
    setNotice("");
    setIsGenerating(true);
    try {
      const response = await fetch("/api/super-admin/marketing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível gerar o rascunho.");
      }

      setSubject(data.subject);
      setMessage(data.body);
      setNotice("Rascunho gerado. Revise e edite o assunto e a mensagem antes de enviar.");
    } catch (generateError) {
      setError(
        generateError instanceof Error
          ? generateError.message
          : "Não foi possível gerar o rascunho.",
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function sendCampaign() {
    setError("");
    setNotice("");
    setIsSending(true);
    const activeCampaignId = campaignId ?? crypto.randomUUID();
    setCampaignId(activeCampaignId);

    try {
      const response = await fetch("/api/super-admin/marketing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: activeCampaignId,
          mode,
          userIds: mode === "selected" ? selectedIds : undefined,
          subject,
          message,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        const partialCount =
          typeof data.acceptedCount === "number" && data.acceptedCount > 0
            ? ` Já foram aceites ${data.acceptedCount} mensagens; não volte a enviar sem verificar o estado.`
            : "";
        throw new Error(`${data.error || "Não foi possível enviar a campanha."}${partialCount}`);
      }

      setNotice(`Campanha aceite pelo serviço de e-mail para ${data.acceptedCount} destinatários.`);
      setCampaignId(null);
      setShowSendConfirmation(false);
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : "Não foi possível enviar a campanha.",
      );
      setShowSendConfirmation(false);
    } finally {
      setIsSending(false);
    }
  }

  const canSend =
    subject.trim().length > 0 &&
    message.trim().length > 0 &&
    recipientCount > 0 &&
    recipientCount <= maximumRecipients &&
    !isSending;

  return (
    <div className="space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark">Email marketing</h1>
        <p className="mt-2 text-neutral-medium">
          Crie uma mensagem com OpenRouter e envie-a aos administradores que autorizaram receber campanhas.
        </p>
      </div>

      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" /> Gerar rascunho</CardTitle>
          <CardDescription>
            Descreva o que pretende comunicar. A IA gera um assunto e uma mensagem editáveis; nada é enviado nesta etapa.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="marketing-prompt">O que pretende enviar?</Label>
            <Textarea
              id="marketing-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Ex.: Anunciar uma nova funcionalidade de relatórios para administradores, explicar os benefícios e convidá-los a experimentá-la."
              maxLength={4000}
              rows={4}
            />
          </div>
          <Button onClick={generateDraft} disabled={!prompt.trim() || isGenerating}>
            {isGenerating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
            {isGenerating ? <><Sparkles className="mr-2 h-4 w-4 animate-spin" /> A gerar...</> : <><Sparkles className="mr-2 h-4 w-4" /> Gerar com AI</>}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Rever mensagem</CardTitle>
          <CardDescription>
            Confirme o conteúdo. O link de descadastro é acrescentado automaticamente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="marketing-subject">Assunto</Label>
            <Input
              id="marketing-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              maxLength={180}
              placeholder="Assunto do e-mail"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="marketing-message">Mensagem</Label>
            <Textarea
              id="marketing-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={10000}
              rows={12}
              placeholder="O rascunho gerado aparecerá aqui. Pode editá-lo antes do envio."
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Mail className="h-5 w-5" /> Destinatários</CardTitle>
          <CardDescription>
            Apenas administradores com e-mail verificado e consentimento activo são elegíveis.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoadingRecipients ? (
            <p className="text-sm text-neutral-medium">A carregar administradores autorizados...</p>
          ) : recipients.length === 0 ? (
            <p className="text-sm text-neutral-medium">
              Ainda não há administradores autorizados. Cada administrador pode aderir em Definições da Empresa.
            </p>
          ) : (
            <>
              <div className="space-y-3">
                <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
                  <input
                    type="radio"
                    name="recipient-mode"
                    checked={mode === "all"}
                    onChange={() => setMode("all")}
                    className="mt-1"
                  />
                  <span>
                    <span className="block font-medium">Todos os administradores autorizados</span>
                    <span className="text-sm text-neutral-medium">{recipients.length} destinatários elegíveis</span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
                  <input
                    type="radio"
                    name="recipient-mode"
                    checked={mode === "selected"}
                    onChange={() => setMode("selected")}
                    className="mt-1"
                  />
                  <span>
                    <span className="block font-medium">Escolher administradores</span>
                    <span className="text-sm text-neutral-medium">Seleccione destinatários individualmente</span>
                  </span>
                </label>
              </div>

              {mode === "selected" && (
                <div className="max-h-72 space-y-2 overflow-auto rounded-md border p-3">
                  {recipients.map((recipient) => (
                    <label key={recipient.id} className="flex cursor-pointer items-start gap-3 rounded px-2 py-2 hover:bg-neutral-50">
                      <Checkbox
                        checked={selectedIds.includes(recipient.id)}
                        onCheckedChange={(checked) => toggleRecipient(recipient.id, checked === true)}
                      />
                      <span className="min-w-0 text-sm">
                        <span className="block font-medium">{recipient.name} · {recipient.companyName}</span>
                        <span className="break-all text-neutral-medium">{recipient.email}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </>
          )}

          <p className="text-sm text-neutral-medium">
            Seleccionados: {recipientCount}
            {invalidEmailCount > 0 && ` · ${invalidEmailCount} e-mail(s) inválido(s) serão ignorados`}
            {" "}· Limite por campanha: {maximumRecipients}
          </p>
          {recipientCount > maximumRecipients && (
            <p role="alert" className="text-sm text-red-700">
              Seleccione no máximo {maximumRecipients} destinatários por campanha.
            </p>
          )}
          <Button onClick={() => setShowSendConfirmation(true)} disabled={!canSend}>
            Enviar campanha
          </Button>
        </CardContent>
      </Card>

      <Dialog open={showSendConfirmation} onOpenChange={setShowSendConfirmation}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar envio da campanha?</DialogTitle>
            <DialogDescription>
              Será enviado “{subject || "Sem assunto"}” para {recipientCount} administrador(es) com consentimento activo.
              Esta acção não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSendConfirmation(false)} disabled={isSending}>
              Rever mensagem
            </Button>
            <Button onClick={sendCampaign} disabled={!canSend}>
              {isSending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isSending ? "A enviar..." : "Confirmar e enviar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
