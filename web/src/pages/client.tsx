import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Clock, FileWarning, LogOut, MessageCircle, ShieldCheck } from "lucide-react";
import { Link, NavLink, Outlet, useNavigate, useParams } from "react-router";

import { Composer, Thread } from "@/components/thread";
import { useToast } from "@/components/toast";
import { Button, Skeleton } from "@/components/ui/primitives";
import { api, type Produto } from "@/lib/api";
import { useEu, useSair } from "@/lib/auth";
import { cn, dataHora, iniciais, reais, STATUS } from "@/lib/utils";

export function ClientShell() {
  const { data: eu } = useEu();
  const sair = useSair();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[880px] items-center gap-4 px-4">
          <Link to="/c" className="flex items-center gap-2 text-[14px] font-semibold">
            <span className="grid size-6 place-items-center rounded-[6px] bg-accent text-[13px] text-white">+</span>
            Farmácia Bem Viver
          </Link>
          <nav className="ml-auto flex items-center gap-1 text-[13.5px]" aria-label="Principal">
            {[["/c/conversas", "Conversas"], ["/c/privacidade", "Privacidade"]].map(([to, r]) => (
              <NavLink key={to} to={to} className={({ isActive }) => cn("rounded-[6px] px-2.5 py-1.5", isActive ? "text-ink font-medium" : "text-ink-2 hover:text-ink")}>{r}</NavLink>
            ))}
            <span className="mx-2 hidden h-5 w-px bg-line sm:block" />
            <span className="hidden text-ink-3 sm:inline">{eu?.nome.split(" ")[0]}</span>
            <Button variant="ghost" size="icon" onClick={sair} aria-label="Sair"><LogOut className="size-4" /></Button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[880px] px-4 pb-16 pt-6"><Outlet /></main>
    </div>
  );
}

export function ClientHome() {
  const { data: f } = useQuery({ queryKey: ["farmacia"], queryFn: api.farmacia, refetchInterval: 15000 });
  const { data: produtos } = useQuery({ queryKey: ["produtos"], queryFn: api.produtos, staleTime: Infinity });
  const { data: conversas } = useQuery({ queryKey: ["minhas"], queryFn: api.minhas });
  const abertas = conversas?.filter((c) => c.status !== "encerrada") ?? [];
  const categorias = [...new Set(produtos?.map((p) => p.categoria))];
  const plantao = f?.farmaceuticos_online[0];

  return (
    <div className="space-y-10">
      <section className="overflow-hidden rounded-[14px] border border-line bg-surface">
        <div className="grid gap-6 p-6 sm:grid-cols-[1fr_auto] sm:items-center sm:p-8">
          <div>
            <p className="eyebrow">Atenção farmacêutica</p>
            <h1 className="mt-2 text-[26px] leading-tight sm:text-[30px]">Ficou com dúvida antes de comprar? Pergunte ao farmacêutico.</h1>
            <p className="mt-2 max-w-[520px] text-ink-2">Interações, horários, efeitos colaterais ou qual produto escolher. A resposta vem de um profissional habilitado.</p>
          </div>
          <Link to="/c/nova"><Button variant="accent" size="lg"><MessageCircle className="size-4" /> Falar com o farmacêutico</Button></Link>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line bg-sunken/60 px-6 py-3 text-[13px] sm:px-8">
          {plantao ? (
            <span className="flex items-center gap-2">
              <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-50" /><span className="relative inline-flex size-2 rounded-full bg-ok" /></span>
              {plantao.nome} <span className="font-mono text-ink-3">CRF-{plantao.crf_uf} {plantao.crf}</span>
              {f!.farmaceuticos_online.length > 1 && <span className="text-ink-3">+{f!.farmaceuticos_online.length - 1}</span>}
            </span>
          ) : <span className="text-ink-3">Nenhum farmacêutico online agora. Você pode deixar sua dúvida.</span>}
          {f?.espera_estimada_min != null && <span className="flex items-center gap-1.5 text-ink-2"><Clock className="size-3.5" /> espera estimada de {f.espera_estimada_min} min</span>}
        </div>
      </section>

      {abertas.length > 0 && (
        <section aria-labelledby="abertas-h">
          <h2 id="abertas-h" className="text-[16px]">Em andamento</h2>
          <ul className="mt-3 divide-y divide-line rounded-[12px] border border-line bg-surface">
            {abertas.map((c) => (
              <li key={c.id}>
                <Link to={`/c/conversas/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken/60">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium">{c.tema_rotulo}</span>
                    <span className="block truncate text-[13px] text-ink-3">{c.ultima_mensagem}</span>
                  </span>
                  <span className="text-[12px] text-ink-2">{c.farmaceutico ? c.farmaceutico.nome : STATUS[c.status]}</span>
                  <ChevronRight className="size-4 text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="prod-h">
        <h2 id="prod-h" className="text-[16px]">Produtos</h2>
        <p className="text-[13px] text-ink-3">Toque em "Tirar dúvida" para perguntar sobre um produto específico.</p>
        {!produtos && <Skeleton className="mt-4 h-48" />}
        {categorias.map((cat) => (
          <div key={cat} className="mt-6">
            <h3 className="eyebrow">{cat}</h3>
            <ul className="mt-2 divide-y divide-line rounded-[12px] border border-line bg-surface">
              {produtos!.filter((p) => p.categoria === cat).map((p) => <ProdutoLinha key={p.id} p={p} />)}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}

function ProdutoLinha({ p }: { p: Produto }) {
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium">{p.nome}</p>
        <p className="text-[12.5px] text-ink-3">
          {p.apresentacao}
          {p.exige_receita && <span className="ml-2 inline-flex items-center gap-1 text-warn"><FileWarning className="size-3" /> exige receita</span>}
        </p>
      </div>
      <span className="tnum text-[14px]">{reais(p.preco)}</span>
      <Link to={`/c/nova?produto=${p.id}`} className="text-[13px] font-medium text-accent-ink hover:underline">Tirar dúvida</Link>
    </li>
  );
}

export function ClientConversas() {
  const { data, isLoading } = useQuery({ queryKey: ["minhas"], queryFn: api.minhas });
  return (
    <div>
      <div className="flex items-end justify-between">
        <h1 className="text-[24px]">Conversas</h1>
        <Link to="/c/nova"><Button variant="accent">Nova dúvida</Button></Link>
      </div>
      {isLoading && <Skeleton className="mt-6 h-32" />}
      {data && !data.length && <p className="mt-10 rounded-[12px] border border-dashed border-line-strong p-10 text-center text-ink-3">Suas conversas com o farmacêutico aparecem aqui.</p>}
      <ul className="mt-6 divide-y divide-line rounded-[12px] border border-line bg-surface">
        {data?.map((c) => (
          <li key={c.id}>
            <Link to={`/c/conversas/${c.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-sunken/60">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">{c.tema_rotulo}</span>
                <span className="block truncate text-[13px] text-ink-3">{c.anonimizada ? "Conteúdo removido (LGPD)" : c.ultima_mensagem}</span>
              </span>
              <span className="text-right text-[12px]">
                <span className={cn("block", c.status === "encerrada" ? "text-ink-3" : "text-accent-ink")}>{STATUS[c.status]}</span>
                <span className="font-mono text-ink-3">{dataHora(c.criado_em)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ClientChat() {
  const { id } = useParams();
  const cid = Number(id);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: c, isLoading, isError } = useQuery({
    queryKey: ["minha", cid], queryFn: () => api.minha(cid),
    refetchInterval: (q) => (q.state.data?.status === "encerrada" ? false : 3000),
  });
  const enviar = useMutation({
    mutationFn: (t: string) => api.enviarCliente(cid, t),
    onSuccess: (d) => qc.setQueryData(["minha", cid], d),
    onError: (e) => toast((e as Error).message, "erro"),
  });

  if (isError) return <p className="text-ink-2">Conversa não encontrada. <Link className="underline" to="/c/conversas">Voltar</Link></p>;
  if (isLoading || !c) return <Skeleton className="h-[60vh]" />;
  const f = c.farmaceutico;
  const encerrada = c.status === "encerrada";

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] flex-col">
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <Button variant="ghost" size="icon" onClick={() => navigate("/c/conversas")} aria-label="Voltar"><ArrowLeft className="size-4" /></Button>
        {f ? (
          <>
            <span className="grid size-10 place-items-center rounded-full bg-accent-wash text-[13px] font-semibold text-accent-ink">{iniciais(f.nome)}</span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold">{f.nome}</p>
              <p className="flex items-center gap-1.5 text-[12px] text-ink-3"><ShieldCheck className="size-3.5 text-accent" /> Responsável pelo atendimento · <span className="font-mono">CRF-{f.crf_uf} {f.crf}</span></p>
            </div>
          </>
        ) : (
          <div>
            <p className="text-[15px] font-semibold">{c.tema_rotulo}</p>
            <p className="text-[12px] text-ink-3">{c.status === "emergencia" ? "Sinal de alerta indicado · prioridade máxima" : "Aguardando um farmacêutico"}</p>
          </div>
        )}
        <span className="ml-auto rounded-full border border-line px-2.5 py-0.5 text-[12px] text-ink-2">{STATUS[c.status]}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-5 scrollbar-thin">
        <Thread mensagens={c.mensagens} eu="cliente"
          onProduto={encerrada ? undefined : (m) => toast(`${m.produto!.nome} adicionado à sacola`)} />
      </div>
      <div className="space-y-2">
        <Composer desabilitado={encerrada || c.anonimizada} enviando={enviar.isPending}
          placeholder={encerrada ? "Conversa encerrada" : "Escreva sua mensagem"} onEnviar={(t) => enviar.mutate(t)} />
        <p className="text-center text-[11.5px] text-ink-3">A orientação farmacêutica não substitui consulta médica. Em emergência, ligue 192.</p>
      </div>
    </div>
  );
}
