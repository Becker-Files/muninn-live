"""Testes do esqueleto: importacao e regras basicas ja aprovadas."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from muninn_live import __version__  # noqa: E402
from muninn_live.app import MuninnLive  # noqa: E402
from muninn_live.atualizacao import tem_versao_nova  # noqa: E402
from muninn_live.chat_kick import ChatKick  # noqa: E402
from muninn_live.config import Config  # noqa: E402
from muninn_live.cortes import Corte, FilaDeCortes  # noqa: E402
from muninn_live.mesas import Mesa, escolher_foco  # noqa: E402
from muninn_live.transmissao import Transmissao  # noqa: E402


class TestEsqueleto(unittest.TestCase):
    def test_versao_e_estado(self):
        self.assertTrue(__version__)
        estado = MuninnLive(Config()).estado()
        self.assertEqual(estado["cena"], "inicio")
        self.assertFalse(estado["ao_vivo"])
        self.assertEqual(estado["problemas_config"], [])

    def test_config_invalida(self):
        self.assertTrue(Config(mesas_maximas=9).validar())

    def test_foco_acao_antes_do_mouse(self):
        mesas = [Mesa("a", sob_mouse=True), Mesa("b", pedindo_acao=True)]
        self.assertEqual(escolher_foco(mesas).titulo, "b")
        self.assertEqual(escolher_foco(mesas[:1]).titulo, "a")
        self.assertIsNone(escolher_foco([]))

    def test_comando_com_cooldown(self):
        chat = ChatKick()
        self.assertIn("becker.files", chat.responder_comando("!instagram", agora=100.0))
        self.assertIsNone(chat.responder_comando("!instagram", agora=105.0))
        self.assertEqual(chat.pedido_vibe_code("pedido: calculadora"), "calculadora")

    def test_corte_timelapse(self):
        corte = Corte("mesa", inicio_seg=0, duracao_seg=480, velocidade=8)
        self.assertEqual(corte.duracao_video(), 60.0)
        fila = FilaDeCortes()
        fila.adicionar(corte)
        self.assertEqual(fila.prontos(), [])

    def test_cena_invalida_e_versao(self):
        with self.assertRaises(ValueError):
            Transmissao().trocar_cena("nao-existe")
        self.assertTrue(tem_versao_nova("v0.2.0", atual="0.1.0"))
        self.assertFalse(tem_versao_nova("0.1.0", atual="0.1.0"))


if __name__ == "__main__":
    unittest.main()
