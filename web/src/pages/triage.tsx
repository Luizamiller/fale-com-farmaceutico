import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, CircleHelp, Phone, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { useToast } from "@/components/toast";
import { Button, Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { cn, reais } from "@/lib/utils";

const ETAPAS = ["Assunto", "Sua dúvida", "Saúde", "Sinais de alerta", "Consentimento"];
type Med = { nome: string; reconhecido: boolean | null };

export function TriagePage() {
  const [params] = useSearchParams();
  const produtoId = params.get("produto") ? Number(params.get("produto")) : null;
  const { data: op } = useQuery({ queryKey: ["opcoes"], queryFn: api.opcoes, staleTime: Infinity });
  const { data: termo } = useQuery({ queryKey: ["termo"], queryFn: api.termo, staleTime: Infinity });
  const { data: produtos } = useQuery({ queryKey: ["produtos"], queryFn: api.produtos, staleTime: Infinity });
  const produto = useMemo(() => produtos?.find((p) => p.id === produtoId) ?? null, [produtos, produtoId]);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();

  const [etapa, setEtapa] = useState(0);
  const [tema, setTema] = useState(produtoId ? "escolha" : "");
  const [descricao, setDescricao] = useState("");
  const [meds, setMeds] = useState<Med[]>([]);
  const [novoMed, setNovoMed] = useState("");
  const [alergias, setAlergias] = useState("");
  const [condicoes, setCondicoes] = useState<string[]>([]);
  const [faixa, setFaixa] = useState("");
  const [sinais, setSinais] = useState<string[]>([]);
  const [nenhumSinal, setNenhumSinal] = useState(false);
  const [consentiu, setConsentiu] = useState(false);
  const [verTermo, setVerTermo] = useState(false);
  const [emergencia, setEmergencia] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const abrir = useMutation({
    mutationFn: () => api.abrir({
      tema, descricao, produto_id: produtoId, medicamentos: meds.map((m) => m.nome), alergias: alergias || null, condicoes,
      faixa_etaria: faixa || null, sinais_alerta: sinais, consentimento: consentiu, versao_termo: termo!.versao, hash_termo: termo!.hash,
    }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["minhas"] }); navigate(`/c/conversas/${r.conversa.id}`, { replace: true }); },
    onError: (e) => toast((e as Error).message, "erro"),
  });

  const adicionarMed = async () => {
    const nome = novoMed.trim();
    if (nome.length < 2 || meds.some((m) => m.nome.toLowerCase() === nome.toLowerCase())) return;
    setMeds((v) => [...v, { nome, reconhecido: null }]);
    setNovoMed("");
    try {
      const r = await api.reconhecer(nome);
      setMeds((v) => v.map((m) => (m.nome === nome ? { ...m, reconhecido: r.reconhecido } : m)));
    } catch { /* reconhecimento é só uma ajuda visual */ }
  };

  const validar = (): string | null => {
    if (etapa === 0 && !tema) return "Escolha o assunto da dúvida.";
    if (etapa === 1 && descricao.trim().length < 10) return "Conte um pouco mais sobre a sua dúvida.";
    if (etapa === 3 && !sinais.length && !nenhumSinal) return "Marque os sinais presentes ou confirme que nenhum deles está acontecendo.";
    if (etapa === 4 && !consentiu) return "Para atender, o farmacêutico precisa do seu consentimento.";
    return null;
  };
  const avancar = () => {
    const e = validar();
    setErro(e);
    if (e) return;
    if (etapa === 3 && sinais.length) { setEmergencia(true); return; }
    if (etapa < ETAPAS.length - 1) setEtapa(etapa + 1); else abrir.mutate();
  };

  if (!op || !termo) return <Skeleton className="h-[60vh]" />;

  if (emergencia) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto max-w-[560px]">
        <div className="rounded-[14px] border-2 border-danger bg-surface p-6 sm:p-8" role="alert">
          <div className="flex items-center gap-2 text-danger"><AlertTriangle className="size-5" /><p className="font-semibold">Isto pode ser uma emergência</p></div>
          <p className="mt-3 text-[15px] text-ink">Os sinais que você marcou precisam de avaliação imediata. Não espere a resposta do chat.</p>
          <ul className="mt-6 space-y-2">
            {op.contatos_emergencia.map((c) => (
              <li key={c.numero}>
                <a href={`tel:${c.numero.replace(/\s/g, "")}`} className="flex items-center gap-4 rounded-[10px] border border-line px-4 py-3 hover:border-danger">
                  <Phone className="size-4 text-danger" />
                  <span className="flex-1"><span className="block font-semibold">{c.nome}</span><span className="text-[13px] text-ink-3">{c.quando}</span></span>
                  <span className="font-mono text-[18px] font-medium">{c.numero}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-6 border-t border-line pt-5">
            <p className="text-[13px] text-ink-2">Se você já está em segurança, ainda pode enviar sua dúvida: ela entra no topo da fila do farmacêutico.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { setEmergencia(false); setEtapa(4); }}>Continuar para o consentimento</Button>
              <Button variant="ghost" onClick={() => { setEmergencia(false); setSinais([]); }}>Corrigir os sinais marcados</Button>
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="mx-auto max-w-[620px]">
      <Link to="/c" className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink"><ArrowLeft className="size-3.5" /> Farmácia</Link>
      <h1 className="mt-4 text-[24px]">Falar com o farmacêutico</h1>
      {produto && (
        <p className="mt-1 text-[13px] text-ink-2">Sobre: <span className="font-medium text-ink">{produto.nome}</span> · {reais(produto.preco)}</p>
      )}

      <ol className="mt-6 grid grid-cols-5 gap-1.5" aria-label="Etapas">
        {ETAPAS.map((e, i) => (
          <li key={e} aria-current={i === etapa ? "step" : undefined}>
            <div className={cn("h-1 rounded-full transition-colors", i <= etapa ? "bg-accent" : "bg-line")} />
            <p className={cn("mt-1.5 hidden text-[11.5px] sm:block", i === etapa ? "font-medium text-ink" : "text-ink-3")}>{e}</p>
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-[14px] border border-line bg-surface p-5 sm:p-7">
        <AnimatePresence mode="wait">
          <motion.div key={etapa} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.18 }}>
            {etapa === 0 && (
              <fieldset>
                <legend className="text-[17px] font-semibold">Sobre o que é a sua dúvida?</legend>
                <div className="mt-4 grid gap-2">
                  {op.temas.map((t) => (
                    <button key={t.id} type="button" aria-pressed={tema === t.id} onClick={() => setTema(t.id)}
                      className={cn("flex items-center justify-between rounded-[10px] border px-4 py-3 text-left text-[14.5px] transition-colors",
                        tema === t.id ? "border-accent bg-accent-wash text-accent-ink" : "border-line hover:border-line-strong")}>
                      {t.rotulo}{tema === t.id && <Check className="size-4" />}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {etapa === 1 && (
              <div>
                <label htmlFor="desc" className="text-[17px] font-semibold">Conte o que está acontecendo</label>
                <p className="mt-1 text-[13px] text-ink-3">Para quem é, desde quando, o que já tentou. Evite colocar CPF, endereço ou telefone.</p>
                <textarea id="desc" rows={6} value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={2000}
                  placeholder="Tomo remédio para pressão e estou com o nariz entupido. Posso usar descongestionante?"
                  className="mt-4 w-full resize-none rounded-[10px] border border-line-strong bg-surface p-3.5 outline-none focus:border-accent" />
                <p className="mt-1 text-right font-mono text-[11px] text-ink-3">{descricao.length}/2000</p>
              </div>
            )}

            {etapa === 2 && (
              <div className="space-y-6">
                <div>
                  <label htmlFor="med" className="text-[15px] font-semibold">Medicamentos que você usa</label>
                  <p className="mt-0.5 text-[13px] text-ink-3">Inclua os de uso contínuo, anticoncepcional, suplementos e fitoterápicos. Opcional, mas ajuda muito.</p>
                  <div className="mt-3 flex gap-2">
                    <input id="med" value={novoMed} onChange={(e) => setNovoMed(e.target.value)} placeholder="Losartana 50 mg"
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionarMed(); } }}
                      className="h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 outline-none focus:border-accent" />
                    <Button type="button" onClick={adicionarMed}><Plus className="size-4" /> Adicionar</Button>
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {meds.map((m) => (
                      <li key={m.nome} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-sunken py-1 pr-1 pl-3 text-[13px]">
                        {m.nome}
                        {m.reconhecido === true && <Check className="size-3.5 text-ok" aria-label="reconhecido" />}
                        {m.reconhecido === false && <span title="O farmacêutico vai conferir este nome"><CircleHelp className="size-3.5 text-ink-3" aria-label="o farmacêutico vai conferir" /></span>}
                        <button type="button" onClick={() => setMeds((v) => v.filter((x) => x.nome !== m.nome))} aria-label={`Remover ${m.nome}`}
                          className="grid size-5 place-items-center rounded-full text-ink-3 hover:bg-line hover:text-ink"><X className="size-3" /></button>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <label htmlFor="alergias" className="text-[15px] font-semibold">Alergias</label>
                  <input id="alergias" value={alergias} onChange={(e) => setAlergias(e.target.value)} placeholder="Dipirona, frutos do mar…" maxLength={300}
                    className="mt-2 h-10 w-full rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 outline-none focus:border-accent" />
                </div>
                <fieldset>
                  <legend className="text-[15px] font-semibold">Alguma destas se aplica?</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {op.condicoes.map((c) => {
                      const on = condicoes.includes(c.id);
                      return (
                        <button key={c.id} type="button" aria-pressed={on} onClick={() => setCondicoes((v) => on ? v.filter((x) => x !== c.id) : [...v, c.id])}
                          className={cn("rounded-full border px-3 py-1.5 text-[13px]", on ? "border-accent bg-accent-wash text-accent-ink" : "border-line hover:border-line-strong")}>
                          {c.rotulo}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className="text-[15px] font-semibold">Idade de quem vai usar</legend>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {op.faixas_etarias.map((f) => (
                      <button key={f.id} type="button" aria-pressed={faixa === f.id} onClick={() => setFaixa(faixa === f.id ? "" : f.id)}
                        className={cn("rounded-[8px] border px-2 py-2 text-[12.5px]", faixa === f.id ? "border-accent bg-accent-wash text-accent-ink" : "border-line hover:border-line-strong")}>
                        {f.rotulo}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            )}

            {etapa === 3 && (
              <fieldset>
                <legend className="text-[17px] font-semibold">Algum destes está acontecendo agora?</legend>
                <p className="mt-1 text-[13px] text-ink-3">Se sim, mostramos na hora como buscar atendimento de urgência.</p>
                <div className="mt-4 grid gap-1.5">
                  {op.sinais_alerta.map((s) => {
                    const on = sinais.includes(s.id);
                    return (
                      <label key={s.id} className={cn("flex cursor-pointer items-center gap-3 rounded-[8px] border px-3.5 py-2.5 text-[14px]",
                        on ? "border-danger bg-danger-wash" : "border-line hover:border-line-strong")}>
                        <input type="checkbox" checked={on} className="size-4 accent-[var(--danger)]"
                          onChange={() => { setNenhumSinal(false); setSinais((v) => on ? v.filter((x) => x !== s.id) : [...v, s.id]); }} />
                        {s.rotulo}
                      </label>
                    );
                  })}
                  <label className={cn("mt-2 flex cursor-pointer items-center gap-3 rounded-[8px] border px-3.5 py-2.5 text-[14px]",
                    nenhumSinal ? "border-accent bg-accent-wash" : "border-line")}>
                    <input type="checkbox" checked={nenhumSinal} className="size-4 accent-[var(--accent)]"
                      onChange={(e) => { setNenhumSinal(e.target.checked); if (e.target.checked) setSinais([]); }} />
                    Nenhum destes
                  </label>
                </div>
              </fieldset>
            )}

            {etapa === 4 && (
              <div>
                <p className="text-[17px] font-semibold">Seus dados de saúde</p>
                <p className="mt-2 text-[14px] text-ink-2">
                  Para orientar você, o farmacêutico precisa ver as informações desta triagem. São dados sensíveis e só são usados neste atendimento.
                  Você pode revogar este consentimento a qualquer momento em Privacidade.
                </p>
                <button type="button" onClick={() => setVerTermo((v) => !v)} className="mt-3 text-[13px] font-medium text-accent-ink hover:underline" aria-expanded={verTermo}>
                  {verTermo ? "Ocultar o termo" : "Ler o termo completo"} · versão {termo.versao}
                </button>
                {verTermo && (
                  <div className="mt-3 max-h-64 overflow-y-auto rounded-[10px] border border-line bg-sunken/60 p-4 text-[13px] leading-relaxed text-ink-2 scrollbar-thin">
                    {termo.texto.split("\n").filter(Boolean).map((l, i) => (
                      <p key={i} className={cn("mb-2", l.startsWith("##") && "font-semibold text-ink")}
                        dangerouslySetInnerHTML={{ __html: l.replace(/^##\s*/, "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>") }} />
                    ))}
                  </div>
                )}
                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-[10px] border border-line-strong p-4">
                  <input type="checkbox" checked={consentiu} onChange={(e) => setConsentiu(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
                  <span className="text-[14px]">Concordo que o farmacêutico da Farmácia Bem Viver trate meus dados de saúde informados aqui para me orientar nesta conversa.</span>
                </label>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {erro && <p role="alert" className="mt-4 text-[13px] text-danger">{erro}</p>}
        <div className="mt-6 flex items-center justify-between border-t border-line pt-5">
          <Button variant="ghost" onClick={() => { setErro(null); setEtapa(Math.max(0, etapa - 1)); }} disabled={etapa === 0}>Voltar</Button>
          <Button variant={etapa === 4 ? "accent" : "primary"} onClick={avancar} disabled={abrir.isPending}>
            {etapa === 4 ? (abrir.isPending ? "Enviando" : "Enviar ao farmacêutico") : "Continuar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
