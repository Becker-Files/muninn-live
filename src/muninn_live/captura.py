"""Captura de camera, tela e janelas.

Fase 2: camera com OpenCV, tela/janelas com mss. Rodando como programa
desktop, some o bloqueio de permissao que a pagina embutida do Space tinha
(camera/microfone negados mesmo com permissao no navegador/Windows).
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass
class FonteVideo:
    """Uma fonte de video capturavel (camera, tela ou janela)."""

    nome: str
    tipo: str  # "camera" | "tela" | "janela"
    largura: int = 1920
    altura: int = 1080


class Captura:
    """Gerencia as fontes de video. Esqueleto sem hardware real."""

    def __init__(self) -> None:
        self.fontes: list[FonteVideo] = []
        self.ativa = False

    def listar_cameras(self) -> list[FonteVideo]:
        """Fase 2: enumerar webcams reais."""
        return []

    def listar_janelas(self) -> list[FonteVideo]:
        """Fase 5: enumerar janelas (mesas do cliente de poker)."""
        return []

    def iniciar(self) -> None:
        self.ativa = True

    def parar(self) -> None:
        self.ativa = False
