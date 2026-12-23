"""Microfone, mixagem e deteccao de reacao.

Fase 2: microfone com sounddevice. Fase 6: o nivel/assinatura do audio
(grito, risada) ajuda a marcar cortes automaticamente, junto com a
explosao do chat e mudanca forte na tela. Nada disso analisa a mao.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass
class EstadoAudio:
    microfone_ligado: bool = False
    mutado: bool = False  # mutado => Muninn assume a conversa (cena Pausa)
    nivel_db: float = -60.0


class Audio:
    """Esqueleto do subsistema de audio."""

    def __init__(self) -> None:
        self.estado = EstadoAudio()

    def ligar_microfone(self) -> None:
        self.estado.microfone_ligado = True
        self.estado.mutado = False

    def mutar(self) -> None:
        """Usuario mutou (familia, comer...): Muninn segura a live."""
        self.estado.mutado = True

    def desmutar(self) -> None:
        self.estado.mutado = False

    def reacao_forte(self, limiar_db: float = -12.0) -> bool:
        """True se o audio passou do limiar (candidato a corte)."""
        return self.estado.nivel_db >= limiar_db
