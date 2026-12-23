# Muninn Live (Rust)

Estúdio de live do Muninn: pôquer (Spin & Go), jogo, react e
vibe code, transmitindo para as **principais plataformas** (multistream), com cortes automáticos para o
**Instagram** (@becker.files).

Versão desktop em **Rust + Tauri**: interface web (a aprovada no Space:
cenas Pôquer/Jogo/React/Vibe Code/Instagram, dock laranja, meta compacta,
@ pequeno embaixo da webcam) dentro de janela desktop leve, motor em Rust.
Escolhido porque o notebook é fraco: Rust ocupa bem menos memória e
processador que a versão Python anterior, que esta substitui.

> **Regra dura (política do CoinPoker):** nunca analisar mão ao vivo nem
> sugerir jogada com o cliente de pôquer aberto. Análise de mão só depois
> da sessão, com o cliente fechado. Cortes são pós-mão/pós-sessão.

## Baixar e usar (sem instalar nada além do programa)

1. Aba **Releases** (versões) ou **Actions** (execução manual) no GitHub.
2. Baixe o instalador/`MuninnLive.exe`, instale/abra. Dois cliques.
3. SmartScreen pode avisar (sem assinatura digital ainda):
   **Mais informações → Executar assim mesmo**.

O executável é gerado pelo GitHub Actions
(`.github/workflows/build-windows.yml`) numa máquina Windows da nuvem.

## Arquitetura

```
Janela desktop (Tauri, WebView2)
└── Interface web (ui/)  ← reaproveitada do Space
        │  ponte JS <-> Rust (commands)
Motor Rust (src-tauri/src/)
├── lib.rs          janela + commands p/ interface
├── captura.rs      câmera, tela e janelas (mesas do cliente)
├── audio.rs        microfone, mixagem, detecção de reação
├── transmissao.rs  composição -> FFmpeg -> RTMP p/ cada destino ligado
├── plataformas.rs  top 10 plataformas, destinos RTMP, multistream
├── chat.rs         chat por plataforma, comandos (cooldown 10s)
├── mesas.rs        foco: ação > mouse > primeira (máx. 8)
├── cortes.rs       cortes 9:16 1080x1920 + legenda, timelapse
├── atualizacao.rs  GitHub Releases
└── config.rs       preferências; segredos no cofre do Windows
```

Princípio: **automação máxima, tela mínima.** Aba Instagram só com cortes
prontos. Meta de seguidores do Instagram nasce desligada.

## Plano de fases

1. **Esqueleto** (esta fase): Tauri, módulos, regras, testes, .exe.
2. Interface completa do Space dentro do Tauri.
3. Câmera/microfone/tela nativos no Windows.
4. RTMP p/ Kick (FFmpeg, chave no cofre).
5. Chat real da Kick + comandos + curadoria + "Muninn, clipa isso".
6. Mesas/foco (2/4/6/8), sem assistência durante a mão.
7. Cortes automáticos 9:16 + legenda + timelapse.
8. Atualização automática via Releases.

## Rodar local (desenvolvimento)

Requer Rust stable + Node. `npm install && npm run tauri dev`.
Testes: `cargo test --manifest-path src-tauri/Cargo.toml`.
Nenhuma credencial fica no código nem no repositório.

Nota visual: ícone do Instagram segue o padrão alaranjado da dock,
igual ao resto dos ícones.


## Plataformas (top 10) e multistream

Destino configurável por plataforma (liga/desliga, chave no cofre do
Windows); transmissão simultânea para várias prevista na arquitetura.

| Plataforma | RTMP | Chat |
|---|---|---|
| Kick | sim | sim |
| Twitch | sim | sim |
| YouTube | sim | sim |
| TikTok | sim (chave no painel, com requisitos) | sim |
| Instagram | quando liberado (live producer) | sim |
| Facebook | sim | sim |
| X (Twitter) | sim | sim |
| Trovo | sim | sim |
| Rumble | sim | sim |
| DLive | sim | sim |

Cortes verticais continuam focados no Instagram.

Chat unificado: os chats de todas as plataformas vêm para UM chat só,
o do Muninn Live, e cada comentário aparece com a logo da plataforma
de onde veio na frente.
