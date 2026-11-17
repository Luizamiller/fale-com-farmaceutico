import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ShieldCheck, Trash2 } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useState } from "react";

import { useToast } from "@/components/toast";
import { Button, Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { dataHora } from "@/lib/utils";

export function PrivacyPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["privacidade"], queryFn: api.privacidade });
  const revogar = useMutation({
    mutationFn: api.revogar,
    onSuccess: () => { qc.invalidateQueries(); toast("Consentimento revogado. As conversas ligadas a ele foram anonimizadas."); },
    onError: (e) => toast((e as Error).message, "erro"),
  });
  const [confirmacao, setConfirmacao] = useState("");

  if (isLoading || !data) return <Skeleton className="h-96" />;
  const ativos = data.consentimentos.filter((c) => !c.revogado_em);

  return (
    <div className="space-y-10">
      <header>
        <p className="eyebrow flex items-center gap-1.5"><ShieldCheck className="size-3.5" /> LGPD</p>
        <h1 className="mt-1 text-[24px]">Privacidade e seus dados</h1>
        <p className="mt-1 max-w-[600px] text-ink-2">
          Seus dados de saúde só são tratados com o seu consentimento. Conversas encerradas são anonimizadas após {data.retencao_dias} dias.
        </p>
      </header>

      <section aria-labelledby="consent-h">
        <h2 id="consent-h" className="text-[16px]">Consentimentos</h2>
        <p className="text-[13px] text-ink-3">{ativos.length} ativo(s). Revogar encerra e anonimiza as conversas ligadas ao consentimento.</p>
        <ul className="mt-3 divide-y divide-line rounded-[12px] border border-line bg-surface">
          {data.consentimentos.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium">Atendimento farmacêutico · termo {c.versao_termo}</p>
                <p className="font-mono text-[12px] text-ink-3">concedido em {dataHora(c.concedido_em)}{c.revogado_em ? ` · revogado em ${dataHora(c.revogado_em)}` : ""}</p>
              </div>
              {c.revogado_em ? <span className="text-[12px] text-ink-3">Revogado</span> : (
                <Confirmar titulo="Revogar este consentimento?" descricao="A conversa ligada a ele será encerrada e o conteúdo clínico removido. Isso não pode ser desfeito."
                  acao="Revogar" onConfirmar={() => revogar.mutate(c.id)}>
                  <Button size="sm" variant="outline">Revogar</Button>
                </Confirmar>
              )}
            </li>
          ))}
          {!data.consentimentos.length && <li className="px-4 py-6 text-center text-[13px] text-ink-3">Nenhum consentimento registrado.</li>}
        </ul>
      </section>

      <section aria-labelledby="export-h" className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[12px] border border-line bg-surface p-5">
          <h2 id="export-h" className="text-[15px]">Exportar meus dados</h2>
          <p className="mt-1 text-[13px] text-ink-2">Um arquivo JSON com sua conta, consentimentos e conversas (LGPD, art. 18, V).</p>
          <a href="/api/privacidade/exportar" download className="mt-4 inline-block">
            <Button variant="outline"><Download className="size-4" /> Baixar arquivo</Button>
          </a>
        </div>
        <div className="rounded-[12px] border border-line bg-surface p-5">
          <h2 className="text-[15px]">Excluir minha conta</h2>
          <p className="mt-1 text-[13px] text-ink-2">Anonimiza conversas e conta. A trilha de auditoria, sem conteúdo clínico, é mantida por segurança.</p>
          <Confirmar titulo="Excluir sua conta?" acao="Excluir conta" desabilitarAcao={confirmacao !== "EXCLUIR"}
            descricao="Digite EXCLUIR para confirmar. Esta ação não pode ser desfeita."
            extra={<input aria-label="Confirmação" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)}
              className="mt-3 h-10 w-full rounded-[8px] border border-line-strong bg-surface px-3 font-mono outline-none focus:border-danger" />}
            onConfirmar={async () => { await api.excluirConta(); window.location.assign("/entrar"); }}>
            <Button variant="outline" className="mt-4 text-danger"><Trash2 className="size-4" /> Excluir conta</Button>
          </Confirmar>
        </div>
      </section>
    </div>
  );
}

function Confirmar({ children, titulo, descricao, acao, onConfirmar, extra, desabilitarAcao }: {
  children: React.ReactNode; titulo: string; descricao: string; acao: string; onConfirmar: () => void;
  extra?: React.ReactNode; desabilitarAcao?: boolean;
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{children}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-[#0b1114]/40" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-line bg-surface p-6 shadow-xl">
          <AlertDialog.Title className="text-[17px] font-semibold">{titulo}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-[14px] text-ink-2">{descricao}</AlertDialog.Description>
          {extra}
          <div className="mt-6 flex justify-end gap-2">
            <AlertDialog.Cancel asChild><Button variant="ghost">Cancelar</Button></AlertDialog.Cancel>
            <AlertDialog.Action asChild><Button className="bg-danger text-white hover:bg-danger/90" disabled={desabilitarAcao} onClick={onConfirmar}>{acao}</Button></AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
