# Muninn Live (Python)

Estúdio de live do Muninn: pôquer (Spin & Go / satélites), jogo, react e
vibe code, transmitindo para a **Kick**, com cortes automáticos para o
**Instagram** (@becker.files).

Este repositório é a versão desktop em **Python**. A interface visual
aprovada no Space web (cenas Pôquer/Jogo/React/Vibe Code/Instagram, dock
laranja, meta compacta, @ pequeno embaixo da webcam) é reaproveitada como
interface web dentro de uma janela desktop (pywebview). O Python é o motor:
captura, composição, transmissão, chat, mesas, cortes e atualização.

> **Regra dura (política do CoinPoker):** nunca analisar mão ao vivo nem
> sugerir jogada com o cliente de pôquer aberto. Análise de mão só depois
> da sessão, com o cliente fechado. Cortes são pós-mão/pós-sessão.

## Baixar e usar (sem instalar nada)

Não precisa instalar Python nem dependência nenhuma:

1. Abra a aba **Releases** deste repositório no GitHub.
2. Baixe o **`MuninnLive.exe`** da versão mais recente.
3. Dê dois cliques. Pronto — tudo que o programa precisa já vai dentro
   do próprio executável.

> **Aviso do Windows SmartScreen:** como o executável ainda não tem
> assinatura digital, o Windows pode mostrar "O Windows protegeu o
> computador" na primeira vez. É esperado para programa novo sem
> assinatura. Para abrir: clique em **Mais informações** →
> **Executar assim mesmo**.

O `.exe` é gerado automaticamente pelo GitHub Actions
(`.github/workflows/build-windows.yml`) numa máquina Windows da nuvem a
cada versão marcada com tag `v*`, e publicado na Release — é de lá que
a atualização automática busca versões novas. Ninguém precisa compilar
nada na mão.

## Arquitetura

```
Janela desktop (pywebview)
└── Interface web (cenas, dock, overlay)  ← reaproveitada do Space
        │  ponte JS <-> Python
Motor Python (src/muninn_live/)
├── app.py          ponto de entrada: janela + ponte com a interface
├── captura.py      câmera, tela e janelas (mesas do cliente)
├── audio.py        microfone, mixagem e detecção de reação (grito/risada)
├── transmissao.py  composição -> FFmpeg -> RTMP para a Kick
├── chat_kick.py    chat real da Kick: leitura, comandos, moderação
├── mesas.py        detecção das mesas, foco por ação/mouse (máx. 8)
├── cortes.py       cortes automáticos 9:16 p/ Instagram + legenda
├── atualizacao.py  checagem de versão no GitHub Releases
└── config.py       configurações locais e segredos (cofre do Windows)
```

Princípio de design: **automação máxima, tela mínima.** Se a Muninn escolhe
sozinha velocidade, legenda, reação do chat e cortes, o usuário não precisa
ver esses controles. A aba Instagram mostra só os cortes prontos.

## Como rodar (esqueleto)

Requer Python 3.11+.

```bash
python -m venv .venv
# Windows:  .venv\Scripts\activate
# Linux:    source .venv/bin/activate
pip install -r requirements.txt   # vazio por enquanto: só biblioteca padrão
PYTHONPATH=src python -m muninn_live
```

No Windows (PowerShell):

```powershell
$env:PYTHONPATH = "src"
python -m muninn_live
```

O esqueleto só imprime o estado dos módulos; nenhuma captura, transmissão
ou login acontece nesta fase. **Nenhuma credencial ou chave de transmissão
fica no código** — a chave da Kick e tokens vão para o cofre de credenciais
do Windows (ver `config.py`), nunca para o repositório.

## Plano de fases

1. **Esqueleto** (esta fase): estrutura, módulos, configuração, testes.
2. **Câmera/microfone/tela nativos**: captura real no Windows, fora da
   página embutida que bloqueava as permissões no Space.
3. **RTMP para a Kick**: composição das cenas + FFmpeg, chave no cofre.
4. **Chat real da Kick**: leitura, comandos (`!instagram`, `!pix`,
   `!horario`, `!uptime`, `!comandos`), curadoria pela Muninn, palavra de
   ativação "Muninn" e "Muninn, clipa isso".
5. **Mesas e foco**: detectar as janelas do cliente (2/4/6/8 mesas),
   foco na mesa que pede ação; se nenhuma pedir, na mesa sob o mouse.
   Sem qualquer assistência durante a mão.
6. **Cortes automáticos**: detecção de reação/chat, corte vertical 9:16
   respeitando a zona morta do Instagram, legenda automática, timelapse.
7. **Executável e atualização**: `MuninnLive.exe` único (PyInstaller
   onefile, sem instalar nada), gerado pelo GitHub Actions e publicado
   no GitHub Releases, com atualização automática ao abrir. Assinatura
   digital do executável fica para quando fizer sentido pagar por ela.

## Testes

```bash
PYTHONPATH=src python -m unittest discover -s tests -v
python -m compileall src tests
```
