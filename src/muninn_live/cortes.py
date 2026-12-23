"""Cortes automaticos para o Instagram (Reels 9:16).

Vale para Jogo, Poker e React, sem o usuario tocar em nada: o motor grava
em segundo plano e salva o corte ao detectar reacao forte (audio), explosao
do chat ou mudanca forte na tela. Mao silenciosa (blefe, ases) o usuario
marca com a tecla C ou falando "Muninn, clipa isso" (fase 4).

Formato aprovado: camera em cima, acontecimento embaixo, conteudo so na
zona livre (fora da zona morta de like/comentarios/legenda). Sem logo/@
nem meta dentro do corte: quem assiste ja esta no Instagram. Legenda
automatica queimada no video; timelapse 2x/4x/8x/16x sem audio.

Corte e pos-mao/pos-sessao: nunca usa analise durante a mao (CoinPoker).
"""

from __future__ import annotations

from dataclasses import dataclass, field

LARGURA_REELS = 1080
ALTURA_REELS = 1920
VELOCIDADES = (1, 2, 4, 8, 16)
CLASSIFICACOES = ("bad-beat", "blefe", "engracada", "ases", "all-in", "outra")


@dataclass
class Corte:
    titulo: str
    inicio_seg: float
    duracao_seg: float = 60.0
    velocidade: int = 1
    classificacao: str = "outra"
    pronto: bool = False

    def duracao_video(self) -> float:
        """Duracao final apos acelerar (timelapse)."""
        if self.velocidade not in VELOCIDADES:
            raise ValueError(f"velocidade invalida: {self.velocidade}")
        return self.duracao_seg / self.velocidade


@dataclass
class FilaDeCortes:
    """Cortes prontos esperando postagem (aba Instagram mostra so isto)."""

    cortes: list[Corte] = field(default_factory=list)

    def adicionar(self, corte: Corte) -> None:
        if corte.classificacao not in CLASSIFICACOES:
            raise ValueError(f"classificacao invalida: {corte.classificacao}")
        self.cortes.append(corte)

    def prontos(self) -> list[Corte]:
        return [c for c in self.cortes if c.pronto]
