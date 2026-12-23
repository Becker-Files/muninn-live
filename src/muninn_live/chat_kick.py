"""Chat real da Kick: leitura, comandos e curadoria.

Fase 4: conectar no chat do canal, responder comandos automaticos com
cooldown e entregar para a Muninn so o que vale a pena (perguntas e
comentarios interessantes; xingamento/spam nao chegam ao usuario).
Na pausa/mute, a Muninn assume a conversa com os melhores comentarios.

Comandos ja aprovados no Space: !instagram, !pix, !horario, !uptime,
!comandos. Pedidos da cena Vibe Code entram com "pedido: ...".
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field

COOLDOWN_SEGUNDOS = 10


@dataclass
class Mensagem:
    autor: str
    texto: str
    quando: float = field(default_factory=time.time)


class ChatKick:
    """Esqueleto do chat (sem conexao real nesta fase)."""

    def __init__(self, instagram: str = "becker.files") -> None:
        self.instagram = instagram
        self.conectado = False
        self.mensagens: list[Mensagem] = []
        self._ultimo_comando: dict[str, float] = {}

    def conectar(self, canal: str) -> None:
        raise NotImplementedError("chat real entra na fase 4")

    def registrar(self, autor: str, texto: str) -> Mensagem:
        msg = Mensagem(autor=autor, texto=texto)
        self.mensagens.append(msg)
        return msg

    def pedido_vibe_code(self, texto: str) -> str | None:
        """Extrai o pedido de uma mensagem 'pedido: ...', se houver."""
        prefixo = "pedido:"
        if texto.strip().lower().startswith(prefixo):
            return texto.strip()[len(prefixo):].strip() or None
        return None

    def responder_comando(self, texto: str, agora: float | None = None) -> str | None:
        """Resposta automatica de comando, respeitando o cooldown."""
        comando = texto.strip().lower().split()[0] if texto.strip() else ""
        respostas = {
            "!instagram": f"Segue la: instagram.com/{self.instagram}",
            "!comandos": "!instagram !pix !horario !uptime !comandos",
        }
        if comando not in respostas:
            return None
        agora = time.time() if agora is None else agora
        if agora - self._ultimo_comando.get(comando, 0.0) < COOLDOWN_SEGUNDOS:
            return None
        self._ultimo_comando[comando] = agora
        return respostas[comando]
