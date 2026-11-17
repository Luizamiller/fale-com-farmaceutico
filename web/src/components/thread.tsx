import { ArrowUp, FileWarning, LoaderCircle, Pill, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/primitives";
import type { Mensagem } from "@/lib/api";
import { cn, hora, reais } from "@/lib/utils";

/** Conversa compartilhada entre cliente e farmacêutico; `eu` define o lado de cada balão. */
export function Thread({ mensagens, eu, onProduto, mostrarOrigem }: {
  mensagens: Mensagem[]; eu: "cliente" | "farmaceutico"; onProduto?: (m: Mensagem) => void; mostrarOrigem?: boolean;
}) {
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [mensagens.length]);

  return (
    <ol className="space-y-3" aria-live="polite" aria-relevant="additions">
      {mensagens.map((m) => {
        if (m.tipo === "sistema") {
          return (
            <li key={m.id} className="mx-auto max-w-[520px] py-1 text-center text-[12px] leading-snug text-ink-3">{m.conteudo}</li>
          );
        }
        const meu = m.papel_autor === eu;
        return (
          <motion.li key={m.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}
            className={cn("flex", meu ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[78%] sm:max-w-[68%]")}>
              {m.tipo === "produto" && m.produto ? (
                <div className={cn("overflow-hidden rounded-[12px] border", meu ? "border-accent/30 bg-accent-wash" : "border-line bg-surface")}>
                  <div className="flex gap-3 px-4 py-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-surface text-accent ring-1 ring-line"><Pill className="size-4" /></span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium leading-snug">{m.produto.nome}</p>
                      <p className="text-[12px] text-ink-3">{m.produto.apresentacao}</p>
                      <p className="tnum mt-1 text-[13px]">{reais(m.produto.preco)}</p>
                    </div>
                  </div>
                  {m.conteudo && <p className="border-t border-line/70 px-4 py-2.5 text-[13.5px]">{m.conteudo}</p>}
                  {m.produto.exige_receita && (
                    <p className="flex items-center gap-1.5 border-t border-line/70 px-4 py-2 text-[12px] text-warn">
                      <FileWarning className="size-3.5" /> Exige receita: será conferida na entrega.
                    </p>
                  )}
                  {onProduto && (
                    <div className="border-t border-line/70 px-4 py-2.5">
                      <Button size="sm" variant="accent" onClick={() => onProduto(m)}>Adicionar à sacola</Button>
                    </div>
                  )}
                </div>
              ) : (
                <p className={cn("whitespace-pre-wrap rounded-[14px] px-3.5 py-2.5 text-[14.5px] leading-relaxed",
                  meu ? "rounded-br-[4px] bg-accent text-white" : "rounded-bl-[4px] border border-line bg-surface")}>
                  {m.conteudo}
                </p>
              )}
              <p className={cn("mt-1 flex items-center gap-1.5 text-[11px] text-ink-3", meu ? "justify-end" : "justify-start")}>
                {mostrarOrigem && m.origem && m.origem !== "humano" && (
                  <span className="inline-flex items-center gap-1" title="Mensagem que partiu de um rascunho de IA revisado por você">
                    <Sparkles className="size-3" /> {m.origem === "rascunho_editado" ? "rascunho editado" : "rascunho aprovado"} ·
                  </span>
                )}
                <span className="font-mono">{hora(m.criado_em)}</span>
              </p>
            </div>
          </motion.li>
        );
      })}
      <div ref={fim} />
    </ol>
  );
}

export function Composer({ onEnviar, desabilitado, placeholder, enviando, extra }: {
  onEnviar: (t: string) => void; desabilitado?: boolean; placeholder: string; enviando?: boolean; extra?: React.ReactNode;
}) {
  const [texto, setTexto] = useState("");
  const enviar = () => { const t = texto.trim(); if (t) { onEnviar(t); setTexto(""); } };
  return (
    <form onSubmit={(e) => { e.preventDefault(); enviar(); }}
      className="rounded-[12px] border border-line-strong bg-surface transition-colors focus-within:border-accent">
      <label htmlFor="composer" className="sr-only">Mensagem</label>
      <textarea id="composer" rows={2} value={texto} disabled={desabilitado} maxLength={2000} placeholder={placeholder}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }}
        className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[14.5px] outline-none placeholder:text-ink-3 disabled:opacity-50" />
      <div className="flex items-center gap-2 px-2 pb-2">
        <div className="flex flex-1 items-center gap-1">{extra}</div>
        <Button type="submit" size="sm" variant="primary" disabled={desabilitado || !texto.trim() || enviando} aria-label="Enviar mensagem">
          {enviando ? <LoaderCircle className="size-3.5 animate-spin" /> : <ArrowUp className="size-3.5" />} Enviar
        </Button>
      </div>
    </form>
  );
}
