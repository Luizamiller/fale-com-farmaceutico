"""Modelo de dados.

Separação deliberada: dados clínicos (Triagem, Mensagem, Resumo, Rascunho) ficam ligados à
Conversa, que tem prazo de retenção e pode ser anonimizada sem perder a trilha de auditoria.
"""
from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def agora() -> datetime:
    return datetime.now(UTC)


class Farmacia(Base):
    __tablename__ = "farmacias"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nome: Mapped[str] = mapped_column(String(120))
    endereco: Mapped[str] = mapped_column(String(200))
    responsavel_tecnico: Mapped[str] = mapped_column(String(120))


class Usuario(Base):
    __tablename__ = "usuarios"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    nome: Mapped[str] = mapped_column(String(120))
    papel: Mapped[str] = mapped_column(String(20))  # cliente | farmaceutico | encarregado
    senha_hash: Mapped[str] = mapped_column(String(200))
    crf: Mapped[str | None] = mapped_column(String(20), nullable=True)
    crf_uf: Mapped[str | None] = mapped_column(String(2), nullable=True)
    farmacia_id: Mapped[int | None] = mapped_column(ForeignKey("farmacias.id"), nullable=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
    online: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    anonimizado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Produto(Base):
    __tablename__ = "produtos"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nome: Mapped[str] = mapped_column(String(160))
    principio_ativo: Mapped[str | None] = mapped_column(String(120), nullable=True)
    categoria: Mapped[str] = mapped_column(String(60))
    apresentacao: Mapped[str] = mapped_column(String(120))
    preco: Mapped[float] = mapped_column()
    exige_receita: Mapped[bool] = mapped_column(Boolean, default=False)
    tarja: Mapped[str] = mapped_column(String(20), default="isento")  # isento | vermelha | preta


class Consentimento(Base):
    """Consentimento específico e destacado para dados de saúde (LGPD, art. 11, I)."""
    __tablename__ = "consentimentos"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    finalidade: Mapped[str] = mapped_column(String(60))
    versao_termo: Mapped[str] = mapped_column(String(20))
    texto_hash: Mapped[str] = mapped_column(String(64))
    concedido_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    revogado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Conversa(Base):
    __tablename__ = "conversas"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), index=True)
    farmacia_id: Mapped[int] = mapped_column(ForeignKey("farmacias.id"))
    farmaceutico_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"), nullable=True, index=True)
    consentimento_id: Mapped[int] = mapped_column(ForeignKey("consentimentos.id"))
    produto_id: Mapped[int | None] = mapped_column(ForeignKey("produtos.id"), nullable=True)
    # aguardando | em_atendimento | encerrada | emergencia
    status: Mapped[str] = mapped_column(String(20), default="aguardando", index=True)
    prioridade: Mapped[int] = mapped_column(Integer, default=0)
    tema: Mapped[str] = mapped_column(String(30))
    desfecho: Mapped[str | None] = mapped_column(String(40), nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    atribuido_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    primeira_resposta_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    encerrado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    anonimizada_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    triagem: Mapped[Triagem] = relationship(uselist=False, cascade="all, delete-orphan", lazy="selectin")
    mensagens: Mapped[list[Mensagem]] = relationship(cascade="all, delete-orphan", order_by="Mensagem.id", lazy="selectin")
    cliente: Mapped[Usuario] = relationship(foreign_keys=[cliente_id], lazy="selectin")
    farmaceutico: Mapped[Usuario | None] = relationship(foreign_keys=[farmaceutico_id], lazy="selectin")
    produto: Mapped[Produto | None] = relationship(lazy="selectin")


class Triagem(Base):
    __tablename__ = "triagens"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    conversa_id: Mapped[int] = mapped_column(ForeignKey("conversas.id", ondelete="CASCADE"), unique=True)
    descricao: Mapped[str] = mapped_column(Text)
    medicamentos: Mapped[list] = mapped_column(JSON, default=list)
    alergias: Mapped[str | None] = mapped_column(String(300), nullable=True)
    condicoes: Mapped[list] = mapped_column(JSON, default=list)
    faixa_etaria: Mapped[str | None] = mapped_column(String(20), nullable=True)
    sinais_alerta: Mapped[list] = mapped_column(JSON, default=list)
    checagem: Mapped[dict] = mapped_column(JSON, default=dict)  # resultado da checagem de interações
    alertas_revisados: Mapped[dict] = mapped_column(JSON, default=dict)  # chave -> {por, em}


class Mensagem(Base):
    __tablename__ = "mensagens"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    conversa_id: Mapped[int] = mapped_column(ForeignKey("conversas.id", ondelete="CASCADE"), index=True)
    autor_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"), nullable=True)
    papel_autor: Mapped[str] = mapped_column(String(20))  # cliente | farmaceutico | sistema
    tipo: Mapped[str] = mapped_column(String(20), default="texto")  # texto | produto | sistema
    conteudo: Mapped[str] = mapped_column(Text)
    produto_id: Mapped[int | None] = mapped_column(ForeignKey("produtos.id"), nullable=True)
    # humano | rascunho_aprovado | rascunho_editado — rastreia o papel da IA em cada mensagem enviada
    origem: Mapped[str] = mapped_column(String(20), default="humano")
    rascunho_id: Mapped[int | None] = mapped_column(ForeignKey("rascunhos.id"), nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    produto: Mapped[Produto | None] = relationship(lazy="selectin")


class Rascunho(Base):
    """Sugestão de resposta gerada por IA. Nunca chega ao cliente sem ação explícita do farmacêutico."""
    __tablename__ = "rascunhos"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    conversa_id: Mapped[int] = mapped_column(ForeignKey("conversas.id", ondelete="CASCADE"), index=True)
    motor: Mapped[str] = mapped_column(String(30))
    conteudo: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="pendente")  # pendente | aprovado | editado | descartado
    revisado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"), nullable=True)
    revisado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class Resumo(Base):
    __tablename__ = "resumos"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    conversa_id: Mapped[int] = mapped_column(ForeignKey("conversas.id", ondelete="CASCADE"), index=True)
    motor: Mapped[str] = mapped_column(String(30))
    conteudo: Mapped[dict] = mapped_column(JSON)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class Auditoria(Base):
    """Trilha de auditoria somente-acréscimo, encadeada por hash (cada registro sela o anterior)."""
    __tablename__ = "auditoria"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)
    ator_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    papel: Mapped[str] = mapped_column(String(20))
    acao: Mapped[str] = mapped_column(String(60), index=True)
    recurso: Mapped[str] = mapped_column(String(40))
    recurso_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    detalhes: Mapped[dict] = mapped_column(JSON, default=dict)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    hash_anterior: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64), unique=True)
