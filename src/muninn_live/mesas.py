"""Deteccao das mesas e foco automatico (maximo 8 mesas).

Fase 5 (Windows): ler as janelas reais do cliente de poker e escolher a
mesa em foco nesta ordem, ja aprovada pelo usuario:
  1. mesa pedindo acao;
  2. se nenhuma pedir, a mesa sob o mouse;
  3. as demais ficam pequenas a esquerda.
Tocar numa mesa pequena troca o foco manualmente.

Isto e organizacao de janelas/transmissao, nao assistencia de jogo:
nenhuma leitura de cartas, nenhuma sugestao de jogada (CoinPoker).
"""

from __future__ import annotations

from dataclasses import dataclass

MAX_MESAS = 8
GRADES_VALIDAS = (2, 4, 6, 8)


@dataclass
class Mesa:
    titulo: str
    pedindo_acao: bool = False
    sob_mouse: bool = False


def escolher_foco(mesas: list[Mesa]) -> Mesa | None:
    """Aplica a ordem aprovada: acao > mouse > primeira mesa."""
    if not mesas:
        return None
    if len(mesas) > MAX_MESAS:
        raise ValueError(f"maximo de {MAX_MESAS} mesas")
    for mesa in mesas:
        if mesa.pedindo_acao:
            return mesa
    for mesa in mesas:
        if mesa.sob_mouse:
            return mesa
    return mesas[0]
