"""Serialização com visões diferentes por papel: o cliente nunca recebe alertas, resumos ou rascunhos."""
from __future__ import annotations

from datetime import UTC, datetime

from ..clinical.triage import CONDICOES, FAIXAS_ETARIAS, SINAIS_ALERTA, TEMAS
from ..models import Conversa, Mensagem, Produto, Rascunho, Resumo, Usuario


def iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return (dt if dt.tzinfo else dt.replace(tzinfo=UTC)).isoformat()


def minutos_desde(dt: datetime | None) -> int | None:
    if dt is None:
        return None
    dt = dt if dt.tzinfo else dt.replace(tzinfo=UTC)
    return int((datetime.now(UTC) - dt).total_seconds() // 60)


def utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _nao_lidas(c: Conversa) -> int:
    """Mensagens do cliente depois da última resposta do farmacêutico."""
    ultima = max((utc(m.criado_em) for m in c.mensagens if m.papel_autor == "farmaceutico"), default=None)
    return sum(1 for m in c.mensagens if m.papel_autor == "cliente" and (ultima is None or utc(m.criado_em) > ultima))


def usuario_api(u: Usuario) -> dict:
    return {"id": u.id, "nome": u.nome, "email": u.email, "papel": u.papel, "crf": u.crf, "crf_uf": u.crf_uf,
            "online": u.online}


def profissional_api(u: Usuario | None) -> dict | None:
    if not u:
        return None
    return {"id": u.id, "nome": u.nome, "crf": u.crf, "crf_uf": u.crf_uf}


def produto_api(p: Produto | None) -> dict | None:
    if not p:
        return None
    return {"id": p.id, "nome": p.nome, "principio_ativo": p.principio_ativo, "categoria": p.categoria,
            "apresentacao": p.apresentacao, "preco": p.preco, "exige_receita": p.exige_receita, "tarja": p.tarja}


def mensagem_api(m: Mensagem, visao: str) -> dict:
    d = {"id": m.id, "papel_autor": m.papel_autor, "tipo": m.tipo, "conteudo": m.conteudo,
         "produto": produto_api(m.produto), "criado_em": iso(m.criado_em)}
    if visao == "farmaceutico":
        d["origem"] = m.origem  # o profissional vê se a mensagem nasceu de um rascunho de IA
    return d


def conversa_resumo_api(c: Conversa, visao: str) -> dict:
    d = {
        "id": c.id, "status": c.status, "tema": c.tema, "tema_rotulo": TEMAS.get(c.tema, c.tema),
        "criado_em": iso(c.criado_em), "encerrado_em": iso(c.encerrado_em), "desfecho": c.desfecho,
        "farmaceutico": profissional_api(c.farmaceutico), "produto": produto_api(c.produto),
        "ultima_mensagem": next((m.conteudo[:140] for m in reversed(c.mensagens) if m.tipo != "sistema"), None),
        "anonimizada": c.anonimizada_em is not None,
    }
    if visao == "farmaceutico":
        alertas = (c.triagem.checagem or {}).get("alertas", []) if c.triagem else []
        d |= {"prioridade": c.prioridade, "espera_min": minutos_desde(c.criado_em),
              "cliente": {"id": c.cliente.id, "primeiro_nome": c.cliente.nome.split()[0] if c.cliente else ""},
              "alertas_graves": sum(1 for a in alertas if a["gravidade"] == "grave"),
              "nao_lidas": _nao_lidas(c)}
    return d


def triagem_api(c: Conversa, visao: str) -> dict | None:
    t = c.triagem
    if not t:
        return None
    d = {
        "descricao": t.descricao, "medicamentos": t.medicamentos, "alergias": t.alergias,
        "condicoes": [{"id": x, "rotulo": CONDICOES.get(x, x)} for x in t.condicoes],
        "faixa_etaria": {"id": t.faixa_etaria, "rotulo": FAIXAS_ETARIAS.get(t.faixa_etaria or "", "")} if t.faixa_etaria else None,
        "sinais_alerta": [{"id": s, "rotulo": SINAIS_ALERTA.get(s, s)} for s in t.sinais_alerta],
    }
    if visao == "farmaceutico":
        d["checagem"] = t.checagem
        d["alertas_revisados"] = t.alertas_revisados
    return d


def conversa_api(c: Conversa, visao: str, resumo: Resumo | None = None, rascunhos: list[Rascunho] | None = None) -> dict:
    d = conversa_resumo_api(c, visao) | {
        "triagem": triagem_api(c, visao),
        "mensagens": [mensagem_api(m, visao) for m in c.mensagens],
    }
    if visao == "farmaceutico":
        d["resumo"] = {"motor": resumo.motor, "conteudo": resumo.conteudo, "criado_em": iso(resumo.criado_em)} if resumo else None
        d["rascunhos"] = [{"id": r.id, "motor": r.motor, "conteudo": r.conteudo, "status": r.status,
                           "criado_em": iso(r.criado_em)} for r in (rascunhos or [])]
        d["cliente"] = {"id": c.cliente.id, "nome": c.cliente.nome}
    return d
