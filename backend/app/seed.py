"""Dados de demonstração: farmácia, contas fictícias, produtos e conversas em vários estados.

Uso:  uv run python -m app.seed          (idempotente: não duplica se já houver dados)
Todas as pessoas e registros profissionais são FICTÍCIOS.
"""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select

from .ai.assist import contexto_clinico, resumo_deterministico
from .audit import registrar
from .clinical import interactions, triage
from .config import get_settings
from .db import Base, SessionLocal, engine
from .models import Consentimento, Conversa, Farmacia, Mensagem, Produto, Resumo, Triagem, Usuario, agora
from .api.publico import TERMO_HASH
from .security import hash_senha

CONTAS_DEMO = [
    {"papel": "cliente", "nome": "Ana Ribeiro", "email": "cliente@demo.bemviver.app", "senha": "cliente-demo-2026"},
    {"papel": "farmaceutico", "nome": "Helena Duarte", "email": "helena@demo.bemviver.app", "senha": "farma-demo-2026",
     "crf": "48211", "crf_uf": "SP"},
    {"papel": "farmaceutico", "nome": "Rafael Moreira", "email": "rafael@demo.bemviver.app", "senha": "farma-demo-2026",
     "crf": "52904", "crf_uf": "SP"},
    {"papel": "encarregado", "nome": "Marina Lopes", "email": "dpo@demo.bemviver.app", "senha": "dpo-demo-2026"},
]

PRODUTOS = [
    ("Dipirona monoidratada 500 mg", "dipirona", "Dor e febre", "20 comprimidos", 8.9, False, "isento"),
    ("Paracetamol 750 mg", "paracetamol", "Dor e febre", "20 comprimidos", 9.5, False, "isento"),
    ("Paracetamol gotas 200 mg/ml", "paracetamol", "Dor e febre", "Frasco 15 ml", 11.9, False, "isento"),
    ("Ibuprofeno 400 mg", "ibuprofeno", "Dor e febre", "10 cápsulas", 14.9, False, "isento"),
    ("Loratadina 10 mg", "loratadina", "Alergia", "12 comprimidos", 12.5, False, "isento"),
    ("Fexofenadina 180 mg", "fexofenadina", "Alergia", "10 comprimidos", 29.9, False, "isento"),
    ("Soro fisiológico 0,9%", None, "Nariz e garganta", "Frasco 500 ml", 8.5, False, "isento"),
    ("Descongestionante nasal (nafazolina)", "nafazolina", "Nariz e garganta", "Frasco 30 ml", 9.9, False, "isento"),
    ("Pastilhas para garganta", None, "Nariz e garganta", "12 pastilhas", 15.9, False, "isento"),
    ("Sais para reidratação oral", None, "Digestão", "4 envelopes", 13.9, False, "isento"),
    ("Omeprazol 20 mg", "omeprazol", "Digestão", "14 cápsulas", 18.9, False, "isento"),
    ("Carbonato de cálcio + vitamina D", "carbonato de calcio", "Suplementos", "60 comprimidos", 34.9, False, "isento"),
    ("Protetor solar FPS 50", None, "Dermocosméticos", "120 ml", 54.9, False, "isento"),
    ("Termômetro digital", None, "Cuidados", "Unidade", 29.9, False, "isento"),
    ("Losartana potássica 50 mg", "losartana", "Uso contínuo", "30 comprimidos", 16.9, True, "vermelha"),
    ("Amoxicilina 500 mg", "amoxicilina", "Antibióticos", "21 cápsulas · retenção de receita", 27.9, True, "vermelha"),
]


def _conversa(db, cliente, farmacia, *, tema, descricao, meds=(), condicoes=(), faixa=None, produto=None, sinais=(),
              minutos_atras=10):
    cfg = get_settings()
    consent = Consentimento(usuario_id=cliente.id, finalidade="atendimento_farmaceutico", versao_termo=cfg.versao_termo,
                            texto_hash=TERMO_HASH, concedido_em=agora() - timedelta(minutes=minutos_atras))
    db.add(consent)
    db.flush()
    chk = interactions.checar(list(meds), list(condicoes), produto.principio_ativo if produto and produto.principio_ativo else None,
                              texto=descricao)
    c = Conversa(cliente_id=cliente.id, farmacia_id=farmacia.id, consentimento_id=consent.id, tema=tema,
                 produto_id=produto.id if produto else None, criado_em=agora() - timedelta(minutes=minutos_atras),
                 status="emergencia" if triage.emergencia(list(sinais)) else "aguardando",
                 prioridade=triage.prioridade(list(sinais), list(condicoes), faixa, chk["alertas"]))
    c.triagem = Triagem(descricao=descricao, medicamentos=list(meds), condicoes=list(condicoes), faixa_etaria=faixa,
                        sinais_alerta=list(sinais), checagem=chk, alertas_revisados={})
    c.mensagens = [Mensagem(papel_autor="cliente", autor_id=cliente.id, conteudo=descricao, criado_em=c.criado_em),
                   Mensagem(papel_autor="sistema", tipo="sistema", criado_em=c.criado_em,
                            conteudo="Recebemos sua triagem. Um farmacêutico vai responder por aqui. "
                                     "A orientação farmacêutica não substitui consulta médica.")]
    db.add(c)
    db.flush()
    db.add(Resumo(conversa_id=c.id, motor="modelo_deterministico", conteudo=resumo_deterministico(contexto_clinico(c))))
    registrar(db, "conversa_aberta", "conversa", c.id, ator=cliente, detalhes={"tema": tema, "prioridade": c.prioridade, "seed": True})
    return c


def semear(db) -> bool:
    if db.scalar(select(Farmacia).limit(1)):
        return False
    f = Farmacia(nome="Farmácia Bem Viver", endereco="Rua Harmonia, 180 · Vila Madalena · São Paulo",
                 responsavel_tecnico="Helena Duarte · CRF-SP 48211")
    db.add(f)
    db.flush()
    contas = {}
    for c in CONTAS_DEMO:
        u = Usuario(email=c["email"], nome=c["nome"], papel=c["papel"], senha_hash=hash_senha(c["senha"]),
                    crf=c.get("crf"), crf_uf=c.get("crf_uf"), farmacia_id=f.id if c["papel"] != "cliente" else None,
                    online=c["papel"] == "farmaceutico")
        db.add(u)
        contas[c["email"]] = u
    extras = {n: Usuario(email=f"{n.split()[0].lower()}@exemplo.invalid", nome=n, papel="cliente", senha_hash="!")
              for n in ("Carlos Menezes", "Júlia Prado", "Roberto Alves", "Beatriz Nunes", "Tiago Lima")}
    db.add_all(extras.values())
    prods = {p[0]: Produto(nome=p[0], principio_ativo=p[1], categoria=p[2], apresentacao=p[3], preco=p[4],
                           exige_receita=p[5], tarja=p[6]) for p in PRODUTOS}
    db.add_all(prods.values())
    db.flush()

    ana = contas["cliente@demo.bemviver.app"]
    helena = contas["helena@demo.bemviver.app"]
    _conversa(db, ana, f, tema="interacao", minutos_atras=6, produto=prods["Ibuprofeno 400 mg"], meds=["Marevan 5 mg"],
              descricao="Tomo Marevan todos os dias e estou com dor de cabeça forte desde ontem. Posso tomar ibuprofeno?")
    _conversa(db, extras["Carlos Menezes"], f, tema="escolha", minutos_atras=4, faixa="crianca",
              descricao="Meu filho de 6 anos está com febre de 38,5 °C desde ontem à noite. Qual antitérmico posso dar e em que dose?")
    _conversa(db, extras["Júlia Prado"], f, tema="uso", minutos_atras=2, meds=["Puran T4 50 mcg", "carbonato de cálcio"],
              descricao="Comecei a tomar levotiroxina e também tomo cálcio. Em que horário devo tomar cada um?")

    rob = _conversa(db, extras["Roberto Alves"], f, tema="escolha", minutos_atras=18, meds=["losartana 50 mg"],
                    condicoes=["hipertensao"], produto=prods["Descongestionante nasal (nafazolina)"],
                    descricao="Estou com o nariz muito entupido por causa de um resfriado. Esse descongestionante resolve?")
    rob.farmaceutico_id, rob.status, rob.atribuido_em = helena.id, "em_atendimento", agora() - timedelta(minutes=15)
    rob.primeira_resposta_em = agora() - timedelta(minutes=14)
    rob.mensagens += [
        Mensagem(papel_autor="sistema", tipo="sistema", conteudo="Helena Duarte (CRF-SP 48211) entrou na conversa.",
                 criado_em=agora() - timedelta(minutes=15)),
        Mensagem(papel_autor="farmaceutico", autor_id=helena.id, origem="humano", criado_em=agora() - timedelta(minutes=14),
                 conteudo="Oi, Roberto! Como você usa losartana para pressão, descongestionantes como esse podem elevar a "
                          "pressão. Sua pressão está controlada? Você costuma medir em casa?"),
        Mensagem(papel_autor="cliente", autor_id=rob.cliente_id, criado_em=agora() - timedelta(minutes=12),
                 conteudo="Está controlada sim, mediu 12 por 8 ontem. Tem alguma opção mais segura?"),
    ]
    for nome, tema, desfecho, h in (("Beatriz Nunes", "receita", "orientado", 26), ("Tiago Lima", "efeitos", "encaminhado_medico", 50)):
        c = _conversa(db, extras[nome], f, tema=tema, minutos_atras=h * 60,
                      descricao="Minha receita de antibiótico é de outra cidade, vale aqui?" if tema == "receita"
                      else "Comecei um remédio novo e fiquei com manchas vermelhas na pele.")
        c.farmaceutico_id, c.status, c.desfecho = helena.id, "encerrada", desfecho
        c.atribuido_em = c.criado_em + timedelta(minutes=3)
        c.primeira_resposta_em = c.criado_em + timedelta(minutes=4)
        c.encerrado_em = c.criado_em + timedelta(minutes=20)
    registrar(db, "seed_executado", "sistema", detalhes={"contas": len(CONTAS_DEMO)})
    db.commit()
    return True


if __name__ == "__main__":
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        print("Dados de demonstração criados." if semear(db) else "Banco já tinha dados; nada a fazer.")
