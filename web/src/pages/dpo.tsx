import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, LogOut, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { useToast } from "@/components/toast";
import { Button, Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { useEu, useSair } from "@/lib/auth";
import { cn, dataHora, DESFECHOS } from "@/lib/utils";

type Registro = Awaited<ReturnType<typeof api.auditoria>>["registros"][number];
const col = createColumnHelper<Registro>();
const colunas = [
  col.accessor("id", { header: "#", cell: (i) => <span className="font-mono text-ink-3">{i.getValue()}</span> }),
  col.accessor("em", { header: "Quando", cell: (i) => <span className="font-mono">{dataHora(i.getValue())}</span> }),
  col.accessor("ator", { header: "Quem", cell: (i) => <span>{i.getValue()} <span className="text-ink-3">· {i.row.original.papel}</span></span> }),
  col.accessor("acao", { header: "Ação", cell: (i) => <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[12px]">{i.getValue()}</code> }),
  col.accessor((r) => `${r.recurso}${r.recurso_id ? ` #${r.recurso_id}` : ""}`, { id: "recurso", header: "Recurso" }),
  col.accessor("detalhes", { header: "Detalhes", cell: (i) => <span className="font-mono text-[11.5px] text-ink-3">{Object.keys(i.getValue()).length ? JSON.stringify(i.getValue()) : "—"}</span> }),
  col.accessor("hash", { header: "Selo", cell: (i) => <span className="font-mono text-[11.5px] text-ink-3">{i.getValue()}</span> }),
];

export function DpoPage() {
  const { data: eu } = useEu();
  const sair = useSair();
  const qc = useQueryClient();
  const toast = useToast();
  const [acao, setAcao] = useState("");
  const [pagina, setPagina] = useState(1);
  const { data: m } = useQuery({ queryKey: ["metricas"], queryFn: api.metricas });
  const { data: aud, isLoading } = useQuery({ queryKey: ["auditoria", acao, pagina], queryFn: () => api.auditoria({ acao, pagina }), placeholderData: (p) => p });
  const verificar = useMutation({ mutationFn: api.verificarCadeia });
  const retencao = useMutation({
    mutationFn: api.retencao,
    onSuccess: (r) => { toast(`${r.anonimizadas} conversa(s) anonimizada(s) pela política de retenção`); qc.invalidateQueries(); },
  });
  const tabela = useReactTable({ data: aud?.registros ?? [], columns: colunas, getCoreRowModel: getCoreRowModel() });
  const paginas = aud ? Math.max(1, Math.ceil(aud.total / aud.por_pagina)) : 1;
  const maxTema = Math.max(1, ...(m?.por_tema.map((t) => t.n) ?? [1]));

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-4 px-5">
          <span className="flex items-center gap-2 text-[14px] font-semibold"><ShieldCheck className="size-4 text-accent" /> Governança de dados</span>
          <span className="hidden text-[13px] text-ink-3 sm:inline">Encarregada: {eu?.nome}</span>
          <Button variant="ghost" size="icon" className="ml-auto" onClick={sair} aria-label="Sair"><LogOut className="size-4" /></Button>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] space-y-10 px-5 py-8">
        <section aria-labelledby="ind-h">
          <h1 id="ind-h" className="text-[22px]">Indicadores do atendimento</h1>
          <p className="text-[13px] text-ink-3">Metadados apenas. Esta área não acessa conteúdo clínico das conversas.</p>
          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-line bg-line lg:grid-cols-4">
            {[
              ["Conversas", m?.conversas ?? "—", `${m?.anonimizadas ?? 0} anonimizadas`],
              ["Mediana até a 1ª resposta", m?.mediana_primeira_resposta_min != null ? `${m.mediana_primeira_resposta_min} min` : "—", "do envio da triagem à resposta"],
              ["Rascunhos aprovados sem edição", m?.rascunhos.taxa_aprovacao_sem_edicao != null ? `${Math.round(m.rascunhos.taxa_aprovacao_sem_edicao * 100)}%` : "—",
                `${m?.rascunhos.editados ?? 0} editados · ${m?.rascunhos.descartados ?? 0} descartados`],
              ["Sinais de alerta", m?.emergencias ?? "—", "encaminhados para emergência"],
            ].map(([k, v, d]) => (
              <div key={k as string} className="bg-surface px-5 py-4">
                <dt className="text-[12px] text-ink-3">{k}</dt>
                <dd className="tnum mt-1 text-[26px] font-semibold tracking-tight">{v}</dd>
                <dd className="text-[12px] text-ink-3">{d}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-[12px] border border-line bg-surface p-5">
              <h2 className="text-[14px]">Dúvidas por tema</h2>
              <ul className="mt-4 space-y-2.5">
                {m?.por_tema.map((t) => (
                  <li key={t.tema} className="grid grid-cols-[160px_1fr_32px] items-center gap-3 text-[13px]">
                    <span className="truncate text-ink-2">{t.tema}</span>
                    <span className="h-2 rounded-full bg-sunken"><span className="block h-full rounded-full bg-accent" style={{ width: `${(t.n / maxTema) * 100}%` }} /></span>
                    <span className="tnum text-right">{t.n}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[12px] border border-line bg-surface p-5">
              <h2 className="text-[14px]">Desfechos e origem das respostas</h2>
              <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
                {Object.entries(m?.por_desfecho ?? {}).map(([k, v]) => (
                  <li key={k} className="flex justify-between border-b border-line pb-1.5"><span className="text-ink-2">{DESFECHOS[k] ?? k}</span><span className="tnum">{v}</span></li>
                ))}
                {Object.entries(m?.mensagens_farmaceutico_por_origem ?? {}).map(([k, v]) => (
                  <li key={k} className="flex justify-between border-b border-line pb-1.5">
                    <span className="text-ink-2">{{ humano: "Escritas pelo farmacêutico", rascunho_aprovado: "Rascunho aprovado", rascunho_editado: "Rascunho editado" }[k] ?? k}</span>
                    <span className="tnum">{v}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="aud-h">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1">
              <h2 id="aud-h" className="text-[18px]">Trilha de auditoria</h2>
              <p className="text-[13px] text-ink-3">Somente acréscimo; cada registro sela o anterior com SHA-256.</p>
            </div>
            <select value={acao} onChange={(e) => { setAcao(e.target.value); setPagina(1); }} aria-label="Filtrar por ação"
              className="h-9 rounded-[8px] border border-line-strong bg-surface px-2.5 text-[13px]">
              <option value="">Todas as ações</option>
              {aud?.acoes.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <Button variant="outline" size="sm" onClick={() => verificar.mutate()} disabled={verificar.isPending}>Verificar integridade</Button>
            <Button variant="outline" size="sm" onClick={() => retencao.mutate()} disabled={retencao.isPending}>Executar retenção</Button>
          </div>
          {verificar.data && (
            <p role="status" className={cn("mt-3 flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px]",
              verificar.data.integra ? "bg-ok-wash text-ok" : "bg-danger-wash text-danger")}>
              {verificar.data.integra ? <ShieldCheck className="size-4" /> : <ShieldAlert className="size-4" />}
              {verificar.data.integra ? `Cadeia íntegra: ${verificar.data.registros} registros conferidos.`
                : `Cadeia quebrada no registro #${verificar.data.primeiro_invalido}.`}
            </p>
          )}
          <div className="mt-4 overflow-x-auto rounded-[12px] border border-line bg-surface">
            {isLoading ? <Skeleton className="m-4 h-40" /> : (
              <table className="w-full min-w-[920px] text-left text-[13px]">
                <thead className="border-b border-line bg-sunken/60">
                  {tabela.getHeaderGroups().map((g) => (
                    <tr key={g.id}>{g.headers.map((h) => <th key={h.id} className="px-3 py-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-ink-3">{flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-line">
                  {tabela.getRowModel().rows.map((r) => (
                    <tr key={r.id} className="hover:bg-sunken/40">{r.getVisibleCells().map((c) => <td key={c.id} className="max-w-[280px] truncate px-3 py-2">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="mt-3 flex items-center justify-end gap-2 text-[13px] text-ink-2">
            <span className="tnum">{aud?.total ?? 0} registros · página {pagina} de {paginas}</span>
            <Button variant="outline" size="icon" onClick={() => setPagina((p) => Math.max(1, p - 1))} disabled={pagina <= 1} aria-label="Página anterior"><ChevronLeft className="size-4" /></Button>
            <Button variant="outline" size="icon" onClick={() => setPagina((p) => Math.min(paginas, p + 1))} disabled={pagina >= paginas} aria-label="Próxima página"><ChevronRight className="size-4" /></Button>
          </div>
        </section>
      </main>
    </div>
  );
}
