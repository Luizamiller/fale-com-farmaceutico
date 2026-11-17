import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronDown, CircleHelp, LogOut, Pill, RefreshCw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Popover, Select, Switch, Tabs } from "radix-ui";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { Composer, Thread } from "@/components/thread";
import { useToast } from "@/components/toast";
import { Button, Skeleton } from "@/components/ui/primitives";
import { api, type Alerta, type Conversa, type ConversaResumo } from "@/lib/api";
import { useEu, useSair } from "@/lib/auth";
import { cn, DESFECHOS, espera, iniciais, reais, STATUS } from "@/lib/utils";

const COR_PRIORIDADE = ["border-l-transparent", "border-l-accent/50", "border-l-warn", "border-l-danger"];

export function ConsolePage() {
  const { id } = useParams();
  const cid = id ? Number(id) : null;
  const { data: eu } = useEu();
  const sair = useSair();
  const qc = useQueryClient();
  const { data: fila } = useQuery({ queryKey: ["fila"], queryFn: api.fila, refetchInterval: 4000 });
  const online = useMutation({ mutationFn: api.statusOnline, onSuccess: () => qc.invalidateQueries({ queryKey: ["eu"] }) });

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line bg-surface px-4">
        <Link to="/f" className="flex items-center gap-2 text-[13.5px] font-semibold">
          <span className="grid size-6 place-items-center rounded-[6px] bg-accent text-[13px] text-white">+</span>Console farmacêutico
        </Link>
        <span className="hidden text-[13px] text-ink-3 md:inline">Farmácia Bem Viver</span>
        <div className="ml-auto flex items-center gap-4">
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            <Switch.Root checked={!!eu?.online} onCheckedChange={(v) => online.mutate(v)}
              className="relative h-5 w-9 rounded-full bg-line-strong transition-colors data-[state=checked]:bg-ok">
              <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
            </Switch.Root>
            {eu?.online ? "Disponível" : "Indisponível"}
          </label>
          <span className="hidden items-center gap-2 text-[13px] sm:flex">
            <span className="grid size-7 place-items-center rounded-full bg-accent-wash text-[11px] font-semibold text-accent-ink">{eu && iniciais(eu.nome)}</span>
            <span>{eu?.nome}<span className="ml-2 font-mono text-[12px] text-ink-3">CRF-{eu?.crf_uf} {eu?.crf}</span></span>
          </span>
          <Button variant="ghost" size="icon" onClick={sair} aria-label="Sair"><LogOut className="size-4" /></Button>
        </div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_380px]">
        <FilaPainel fila={fila} ativa={cid} />
        {cid ? <Atendimento key={cid} id={cid} /> : <Vazio n={fila?.aguardando.length ?? 0} />}
      </div>
    </div>
  );
}

function FilaPainel({ fila, ativa }: { fila?: { aguardando: ConversaResumo[]; meus: ConversaResumo[]; encerradas: ConversaResumo[] }; ativa: number | null }) {
  const [aba, setAba] = useState("fila");
  useEffect(() => { if (fila && fila.meus.some((c) => c.id === ativa)) setAba("meus"); }, [ativa]); // eslint-disable-line react-hooks/exhaustive-deps
  const listas = { fila: fila?.aguardando, meus: fila?.meus, encerradas: fila?.encerradas };
  return (
    <aside className={cn("min-h-0 flex-col border-r border-line bg-surface", ativa ? "hidden md:flex" : "flex")} aria-label="Fila de atendimento">
      <Tabs.Root value={aba} onValueChange={setAba} className="flex min-h-0 flex-1 flex-col">
        <Tabs.List className="flex shrink-0 gap-1 border-b border-line px-3 pt-2">
          {([["fila", "Fila", fila?.aguardando.length], ["meus", "Meus", fila?.meus.length], ["encerradas", "Encerradas", undefined]] as const).map(([v, r, n]) => (
            <Tabs.Trigger key={v} value={v} className="relative -mb-px border-b-2 border-transparent px-2.5 pb-2 text-[13px] text-ink-2 data-[state=active]:border-accent data-[state=active]:font-medium data-[state=active]:text-ink">
              {r}{n !== undefined && <span className="ml-1.5 rounded-full bg-sunken px-1.5 font-mono text-[11px] text-ink-2">{n}</span>}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {Object.entries(listas).map(([k, lista]) => (
          <Tabs.Content key={k} value={k} className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            {!lista && <div className="space-y-2 p-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
            {lista && !lista.length && <p className="p-6 text-center text-[13px] text-ink-3">{k === "fila" ? "Ninguém aguardando agora." : "Nada por aqui."}</p>}
            <ul>
              <AnimatePresence initial={false}>
                {lista?.map((c) => (
                  <motion.li key={c.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <Link to={`/f/${c.id}`} aria-current={c.id === ativa ? "page" : undefined}
                      className={cn("block border-b border-l-[3px] border-b-line px-4 py-3 transition-colors hover:bg-sunken/70",
                        COR_PRIORIDADE[c.prioridade ?? 0], c.id === ativa && "bg-accent-wash/60")}>
                      <div className="flex items-center gap-2">
                        <span className="flex-1 truncate text-[13.5px] font-medium">{c.cliente?.primeiro_nome} · {c.tema_rotulo}</span>
                        <span className="font-mono text-[11px] text-ink-3">{espera(c.espera_min)}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[12.5px] text-ink-3">{c.ultima_mensagem}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {c.status === "emergencia" && <Etiqueta tom="danger">sinal de alerta</Etiqueta>}
                        {!!c.alertas_graves && <Etiqueta tom="warn">{c.alertas_graves} interação grave</Etiqueta>}
                        {!!c.nao_lidas && k === "meus" && <Etiqueta tom="accent">{c.nao_lidas} nova(s)</Etiqueta>}
                        {k === "encerradas" && c.desfecho && <Etiqueta>{DESFECHOS[c.desfecho] ?? c.desfecho}</Etiqueta>}
                      </div>
                    </Link>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </aside>
  );
}

function Etiqueta({ children, tom }: { children: React.ReactNode; tom?: "danger" | "warn" | "accent" }) {
  return (
    <span className={cn("rounded-[4px] px-1.5 py-px text-[11px] font-medium",
      tom === "danger" ? "bg-danger-wash text-danger" : tom === "warn" ? "bg-warn-wash text-warn" : tom === "accent" ? "bg-accent-wash text-accent-ink" : "bg-sunken text-ink-2")}>
      {children}
    </span>
  );
}

function Vazio({ n }: { n: number }) {
  return (
    <div className="hidden items-center justify-center md:flex xl:col-span-2">
      <div className="max-w-[340px] text-center">
        <p className="text-[16px] font-semibold">{n ? `${n} pessoa(s) aguardando` : "Fila vazia"}</p>
        <p className="mt-1 text-[13px] text-ink-3">Selecione um atendimento. A fila está ordenada por sinais de alerta, prioridade clínica e tempo de espera.</p>
      </div>
    </div>
  );
}

function Atendimento({ id }: { id: number }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: eu } = useEu();
  const { data: c, isLoading, isError, error } = useQuery({
    queryKey: ["atendimento", id], queryFn: () => api.atendimento(id),
    refetchInterval: (q) => (q.state.data?.status === "encerrada" ? false : 3000),
  });
  const set = (d: Conversa) => { qc.setQueryData(["atendimento", id], d); qc.invalidateQueries({ queryKey: ["fila"] }); };
  const onError = (e: Error) => toast(e.message, "erro");
  const assumir = useMutation({ mutationFn: () => api.assumir(id), onSuccess: set, onError });
  const enviar = useMutation({ mutationFn: (t: string) => api.enviarFarma(id, t), onSuccess: set, onError });
  const rascunho = useMutation({ mutationFn: () => api.gerarRascunho(id), onSuccess: set, onError });

  if (isError) return <div className="grid place-items-center p-8 text-ink-2 xl:col-span-2">{(error as Error).message}</div>;
  if (isLoading || !c) return <div className="space-y-3 p-6 xl:col-span-2"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64" /></div>;
  const meu = c.farmaceutico?.id === eu?.id;
  const encerrada = c.status === "encerrada";
  const pendente = c.rascunhos?.[0];

  return (
    <>
      <section className="flex min-h-0 flex-col" aria-label="Conversa">
        <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-5 py-3">
          <Button variant="ghost" size="sm" className="md:hidden" onClick={() => navigate("/f")}>Fila</Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{c.cliente?.nome} <span className="font-normal text-ink-3">· {c.tema_rotulo}</span></p>
            <p className="text-[12px] text-ink-3">{STATUS[c.status]}{c.produto ? ` · sobre ${c.produto.nome}` : ""}</p>
          </div>
          {!c.farmaceutico && !encerrada && (
            <Button variant="accent" onClick={() => assumir.mutate()} disabled={assumir.isPending}>Assumir atendimento</Button>
          )}
          {meu && !encerrada && <Encerrar c={c} onFeito={set} />}
        </div>

        {c.status === "emergencia" && (
          <div className="flex items-start gap-2 border-b border-danger/30 bg-danger-wash px-5 py-2.5 text-[13px] text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            O paciente marcou sinais de alerta: {c.triagem?.sinais_alerta.map((s) => s.rotulo.toLowerCase()).join("; ")}. Ele já recebeu os contatos de emergência.
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto bg-paper px-5 py-5 scrollbar-thin">
          <Thread mensagens={c.mensagens} eu="farmaceutico" mostrarOrigem />
        </div>

        <div className="shrink-0 space-y-2 border-t border-line bg-surface p-3">
          <AnimatePresence>
            {pendente && meu && !encerrada && <RascunhoCard key={pendente.id} r={pendente} onFeito={set} />}
          </AnimatePresence>
          <Composer desabilitado={!meu || encerrada} enviando={enviar.isPending} onEnviar={(t) => enviar.mutate(t)}
            placeholder={!meu ? "Assuma o atendimento para responder" : encerrada ? "Atendimento encerrado" : "Responder ao paciente"}
            extra={meu && !encerrada ? (
              <>
                <Button type="button" variant="ghost" size="sm" onClick={() => rascunho.mutate()} disabled={rascunho.isPending}>
                  {rascunho.isPending ? <RefreshCw className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} Sugerir rascunho
                </Button>
                <SugerirProduto id={c.id} onFeito={set} />
              </>
            ) : null} />
        </div>
      </section>
      <Contexto c={c} meu={meu} onFeito={set} />
    </>
  );
}

function RascunhoCard({ r, onFeito }: { r: NonNullable<Conversa["rascunhos"]>[number]; onFeito: (c: Conversa) => void }) {
  const toast = useToast();
  const [texto, setTexto] = useState(r.conteudo);
  const [editando, setEditando] = useState(false);
  const aprovar = useMutation({
    mutationFn: () => api.aprovarRascunho(r.id, editando ? texto : undefined),
    onSuccess: (d) => { onFeito(d); toast("Mensagem enviada ao paciente"); }, onError: (e) => toast((e as Error).message, "erro"),
  });
  const descartar = useMutation({ mutationFn: () => api.descartarRascunho(r.id), onSuccess: onFeito });
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}
      className="rounded-[12px] border border-dashed border-accent/50 bg-accent-wash/40 p-3.5">
      <div className="flex items-center gap-2 text-[12px]">
        <Sparkles className="size-3.5 text-accent" />
        <span className="font-medium text-accent-ink">Rascunho para sua revisão</span>
        <span className="text-ink-3">· {r.motor === "claude" ? "Claude" : "modelo de texto determinístico"} · o paciente não vê até você enviar</span>
      </div>
      {editando ? (
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} aria-label="Editar rascunho"
          className="mt-2 w-full resize-none rounded-[8px] border border-line-strong bg-surface p-2.5 text-[14px] outline-none focus:border-accent" />
      ) : <p className="mt-2 text-[14px] leading-relaxed">{r.conteudo}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="accent" onClick={() => aprovar.mutate()} disabled={aprovar.isPending || !texto.trim()}>
          <Check className="size-3.5" /> {editando ? "Enviar versão editada" : "Aprovar e enviar"}
        </Button>
        {!editando && <Button size="sm" variant="outline" onClick={() => setEditando(true)}>Editar</Button>}
        <Button size="sm" variant="ghost" onClick={() => descartar.mutate()}><X className="size-3.5" /> Descartar</Button>
      </div>
    </motion.div>
  );
}

function SugerirProduto({ id, onFeito }: { id: number; onFeito: (c: Conversa) => void }) {
  const { data: produtos } = useQuery({ queryKey: ["produtos"], queryFn: api.produtos, staleTime: Infinity });
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const toast = useToast();
  const sugerir = useMutation({
    mutationFn: (pid: number) => api.sugerirProduto(id, pid, ""),
    onSuccess: (d) => { onFeito(d); setAberto(false); }, onError: (e) => toast((e as Error).message, "erro"),
  });
  const lista = useMemo(() => produtos?.filter((p) => `${p.nome} ${p.principio_ativo ?? ""}`.toLowerCase().includes(busca.toLowerCase())) ?? [], [produtos, busca]);
  return (
    <Popover.Root open={aberto} onOpenChange={setAberto}>
      <Popover.Trigger asChild><Button type="button" variant="ghost" size="sm"><Pill className="size-3.5" /> Sugerir produto</Button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" align="start" sideOffset={8} className="z-50 w-[340px] rounded-[12px] border border-line bg-surface p-2 shadow-xl">
          <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto ou princípio ativo" aria-label="Buscar produto"
            className="h-9 w-full rounded-[8px] border border-line-strong bg-surface px-3 text-[13px] outline-none focus:border-accent" />
          <ul className="mt-2 max-h-72 overflow-y-auto scrollbar-thin">
            {lista.map((p) => (
              <li key={p.id}>
                <button onClick={() => sugerir.mutate(p.id)} className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left hover:bg-sunken">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{p.nome}</span>
                    <span className="block text-[11.5px] text-ink-3">{p.apresentacao}{p.exige_receita ? " · exige receita" : ""}</span>
                  </span>
                  <span className="tnum text-[12px] text-ink-2">{reais(p.preco)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Encerrar({ c, onFeito }: { c: Conversa; onFeito: (c: Conversa) => void }) {
  const toast = useToast();
  const [desfecho, setDesfecho] = useState("orientado");
  const encerrar = useMutation({ mutationFn: () => api.encerrar(c.id, desfecho), onSuccess: (d) => { onFeito(d); toast("Atendimento encerrado"); },
    onError: (e) => toast((e as Error).message, "erro") });
  return (
    <Popover.Root>
      <Popover.Trigger asChild><Button variant="outline" size="sm">Encerrar <ChevronDown className="size-3.5" /></Button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="z-50 w-[280px] rounded-[12px] border border-line bg-surface p-4 shadow-xl">
          <p className="text-[13px] font-semibold">Desfecho do atendimento</p>
          <Select.Root value={desfecho} onValueChange={setDesfecho}>
            <Select.Trigger className="mt-2 flex h-9 w-full items-center justify-between rounded-[8px] border border-line-strong px-3 text-[13px]" aria-label="Desfecho">
              <Select.Value /><ChevronDown className="size-3.5 text-ink-3" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Content position="popper" sideOffset={4} className="z-[60] w-[var(--radix-select-trigger-width)] rounded-[8px] border border-line bg-surface p-1 shadow-xl">
                <Select.Viewport>
                  {Object.entries(DESFECHOS).slice(0, 5).map(([k, v]) => (
                    <Select.Item key={k} value={k} className="cursor-pointer rounded-[6px] px-2.5 py-1.5 text-[13px] outline-none data-[highlighted]:bg-sunken">
                      <Select.ItemText>{v}</Select.ItemText>
                    </Select.Item>
                  ))}
                </Select.Viewport>
              </Select.Content>
            </Select.Portal>
          </Select.Root>
          <Button variant="primary" size="sm" className="mt-3 w-full" onClick={() => encerrar.mutate()} disabled={encerrar.isPending}>Encerrar atendimento</Button>
          <p className="mt-2 text-[11.5px] text-ink-3">Alertas graves de interação precisam estar revisados.</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Contexto({ c, meu, onFeito }: { c: Conversa; meu: boolean; onFeito: (c: Conversa) => void }) {
  const t = c.triagem;
  const toast = useToast();
  const resumo = useMutation({ mutationFn: () => api.novoResumo(c.id), onSuccess: onFeito, onError: (e) => toast((e as Error).message, "erro") });
  if (!t) return null;
  const chk = t.checagem;
  return (
    <aside className="hidden min-h-0 overflow-y-auto border-l border-line bg-surface scrollbar-thin xl:block" aria-label="Contexto clínico">
      <section className="border-b border-line p-5">
        <div className="flex items-center justify-between">
          <h2 className="eyebrow flex items-center gap-1.5"><Sparkles className="size-3.5" /> Resumo da triagem</h2>
          {meu && <button onClick={() => resumo.mutate()} className="text-[12px] text-ink-3 hover:text-ink" aria-label="Gerar resumo de novo"><RefreshCw className={cn("size-3.5", resumo.isPending && "animate-spin")} /></button>}
        </div>
        {c.resumo ? (
          <div className="mt-3 space-y-3 text-[13.5px]">
            <p className="leading-relaxed">{c.resumo.conteudo.queixa}</p>
            {!!c.resumo.conteudo.pontos_de_atencao.length && (
              <ul className="space-y-1.5">{c.resumo.conteudo.pontos_de_atencao.map((p) => <li key={p} className="flex gap-2 text-ink-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-warn" />{p}</li>)}</ul>
            )}
            {!!c.resumo.conteudo.perguntas_sugeridas.length && (
              <div>
                <p className="text-[12px] font-medium text-ink-3">Perguntas que podem ajudar</p>
                <ul className="mt-1 space-y-1">{c.resumo.conteudo.perguntas_sugeridas.map((p) => <li key={p} className="flex gap-2 text-ink-2"><CircleHelp className="mt-0.5 size-3.5 shrink-0 text-ink-3" />{p}</li>)}</ul>
              </div>
            )}
            <p className="text-[11px] text-ink-3">Gerado automaticamente ({c.resumo.motor === "claude" ? "Claude" : "modelo determinístico"}). Confirme com o paciente.</p>
          </div>
        ) : <p className="mt-3 text-[13px] text-ink-3">Sem resumo.</p>}
      </section>

      <section className="border-b border-line p-5">
        <h2 className="eyebrow">Checagem de interações</h2>
        {chk?.alertas.length ? (
          <ul className="mt-3 space-y-2.5">
            {chk.alertas.map((a) => <AlertaItem key={a.chave} a={a} c={c} meu={meu} onFeito={onFeito} />)}
          </ul>
        ) : <p className="mt-2 text-[13px] text-ink-3">Nenhum alerta na base para os itens informados.</p>}
        {chk && <p className="mt-3 text-[11px] leading-snug text-ink-3">Base de demonstração {chk.versao_base}, não validada clinicamente. Sinal para sua avaliação, não decisão.</p>}
      </section>

      <section className="space-y-4 p-5 text-[13.5px]">
        <Campo rotulo="Medicamentos informados">
          {chk?.medicamentos.length ? (
            <ul className="space-y-1">
              {chk.medicamentos.map((m) => (
                <li key={m.informado} className="flex items-baseline justify-between gap-2">
                  <span>{m.informado}{m.origem !== "informado" && <span className="ml-1.5 text-[11px] text-ink-3">{m.origem === "produto" ? "produto de interesse" : "citado na dúvida"}</span>}</span>
                  <span className={cn("font-mono text-[11.5px]", m.principio_ativo ? "text-ink-3" : "text-warn")}>{m.principio_ativo ?? "não reconhecido"}</span>
                </li>
              ))}
            </ul>
          ) : <span className="text-ink-3">Nenhum</span>}
        </Campo>
        <Campo rotulo="Condições">{t.condicoes.length ? t.condicoes.map((x) => x.rotulo).join(", ") : <span className="text-ink-3">Nenhuma informada</span>}</Campo>
        <Campo rotulo="Faixa etária">{t.faixa_etaria?.rotulo ?? <span className="text-ink-3">Não informada</span>}</Campo>
        <Campo rotulo="Alergias">{t.alergias ?? <span className="text-ink-3">Não informadas</span>}</Campo>
        <p className="border-t border-line pt-3 text-[11.5px] text-ink-3">Cada abertura deste painel é registrada na trilha de auditoria.</p>
      </section>
    </aside>
  );
}

function AlertaItem({ a, c, meu, onFeito }: { a: Alerta; c: Conversa; meu: boolean; onFeito: (c: Conversa) => void }) {
  const revisado = c.triagem?.alertas_revisados?.[a.chave];
  const revisar = useMutation({ mutationFn: () => api.revisarAlerta(c.id, a.chave), onSuccess: onFeito });
  return (
    <li className={cn("rounded-[10px] border p-3", a.gravidade === "grave" ? "border-danger/40" : a.gravidade === "moderada" ? "border-warn/40" : "border-line")}>
      <div className="flex items-center gap-2">
        <span className={cn("rounded-[4px] px-1.5 py-px text-[10.5px] font-semibold uppercase tracking-wide",
          a.gravidade === "grave" ? "bg-danger-wash text-danger" : a.gravidade === "moderada" ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2")}>{a.gravidade}</span>
        <span className="truncate text-[12.5px] font-medium">{a.envolvidos.join(" + ")}</span>
      </div>
      <p className="mt-1.5 text-[12.5px] text-ink">{a.efeito}</p>
      <p className="mt-1 text-[12px] text-ink-2">{a.conduta}</p>
      {revisado ? (
        <p className="mt-2 flex items-center gap-1 text-[11.5px] text-ok"><Check className="size-3" /> Revisado por {revisado.por}</p>
      ) : meu && (
        <Button size="sm" variant="outline" className="mt-2 h-7 text-[12px]" onClick={() => revisar.mutate()} disabled={revisar.isPending}>Marcar como revisado</Button>
      )}
    </li>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return <div><p className="text-[12px] font-medium text-ink-3">{rotulo}</p><div className="mt-1">{children}</div></div>;
}
