"""Ponto de entrada: janela desktop + ponte com a interface web.

Fase 2: abrir a janela com pywebview carregando a interface aprovada
(cenas/dock/overlay) e expor este motor para a interface chamar
(captura, cena, corte manual...). No esqueleto, so imprime o estado.
"""

from __future__ import annotations

from . import __version__
from .audio import Audio
from .captura import Captura
from .chat_kick import ChatKick
from .config import Config, caminho_config_padrao
from .cortes import FilaDeCortes
from .transmissao import CENAS, Transmissao


class MuninnLive:
    """Junta os subsistemas. A interface fala com esta classe."""

    def __init__(self, config: Config | None = None) -> None:
        self.config = config or Config.carregar(caminho_config_padrao())
        self.captura = Captura()
        self.audio = Audio()
        self.transmissao = Transmissao()
        self.chat = ChatKick(instagram=self.config.instagram)
        self.cortes = FilaDeCortes()

    def estado(self) -> dict:
        """Resumo para a interface/diagnostico (sem segredos)."""
        return {
            "versao": __version__,
            "cena": self.transmissao.cena_atual,
            "cenas": list(CENAS),
            "ao_vivo": self.transmissao.ao_vivo,
            "camera_ativa": self.captura.ativa,
            "microfone_ligado": self.audio.estado.microfone_ligado,
            "mutado": self.audio.estado.mutado,
            "chat_conectado": self.chat.conectado,
            "cortes_prontos": len(self.cortes.prontos()),
            "problemas_config": self.config.validar(),
        }


def main() -> int:
    app = MuninnLive()
    print(f"Muninn Live {__version__} (esqueleto)")
    for chave, valor in app.estado().items():
        print(f"  {chave}: {valor}")
    print("Proxima fase: janela pywebview + camera/microfone/tela nativos.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
