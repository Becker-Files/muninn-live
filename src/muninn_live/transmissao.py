"""Composicao das cenas e transmissao RTMP para a Kick via FFmpeg.

Fase 3: o Python compoe a cena (mesa em foco, webcam, @ pequeno embaixo
da webcam, meta compacta, chat) e entrega os quadros ao FFmpeg, que
codifica e envia por RTMP. A chave de transmissao vem do cofre do
Windows (config.obter_segredo), nunca do codigo.
"""

from __future__ import annotations

from dataclasses import dataclass, field

CENAS = ("inicio", "camera", "pausa", "fim", "jogo", "poker", "react",
         "instagram", "vibe-code")


@dataclass
class Transmissao:
    """Estado da transmissao. Esqueleto: nao envia nada."""

    cena_atual: str = "inicio"
    ao_vivo: bool = False
    # Servidor RTMP da Kick; a chave entra so na hora de transmitir,
    # lida do cofre. Nao preencher com chave real neste arquivo.
    servidor_rtmp: str = "rtmp://fa723fc1b171.global-contribute.live-video.net/app"
    historico_cenas: list[str] = field(default_factory=list)

    def trocar_cena(self, cena: str) -> None:
        if cena not in CENAS:
            raise ValueError(f"cena desconhecida: {cena!r} (validas: {CENAS})")
        self.cena_atual = cena
        self.historico_cenas.append(cena)

    def comando_ffmpeg(self, chave: str) -> list[str]:
        """Monta o comando do FFmpeg (fase 3). A chave nao e registrada."""
        if not chave:
            raise ValueError("chave de transmissao vazia")
        return [
            "ffmpeg", "-f", "rawvideo", "-pix_fmt", "bgr24",
            "-s", "1920x1080", "-r", "30", "-i", "-",
            "-f", "s16le", "-ar", "48000", "-ac", "2", "-i", "-",
            "-c:v", "libx264", "-preset", "veryfast", "-b:v", "6000k",
            "-c:a", "aac", "-b:a", "160k",
            "-f", "flv", f"{self.servidor_rtmp}/{chave}",
        ]

    def iniciar(self) -> None:
        raise NotImplementedError("transmissao entra na fase 3 (RTMP Kick)")

    def encerrar(self) -> None:
        self.ao_vivo = False
        self.trocar_cena("fim")
