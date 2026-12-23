# Muninn Live

Estúdio de live do Muninn: pôquer, jogo, react e vibe code,
transmitindo para a **Kick**, com cortes verticais automáticos para
**Instagram** (@becker.files).

Programa desktop em **Rust + Tauri** (notebook fraco: Rust ocupa bem
menos memória). A interface é a aprovada cena por cena na versão web,
agora dentro do programa — não é mais esqueleto vazio.

> **Regra dura (política do CoinPoker):** nunca analisar mão ao vivo
> nem sugerir jogada com o cliente de pôquer aberto. Análise de mão
> só depois da sessão, com o cliente fechado. Cortes são pós-mão.

## O que já está dentro

- **Cenas:** Início (verificação → vai sozinho para a Câmera),
  Câmera, Jogo, Pôquer (2/4/6/8 mesas, foco ação > mouse), React
  (link YouTube/Vimeo ou captura de aba), Vibe Code e
  Instagram (vertical 9:16 respeitando a zona morta), Pausa, Fim
  (60s e resumo pós-live).
- **Dock laranja** estilo Apple; painéis em tela cheia (Mixer,
  Comunidade, Chat, Doações, Ajustes), nada abrindo embaixo da live.
- **Chat da Kick** à direita (maior), comandos automáticos
  `!instagram !pix !horario !uptime !comandos` com cooldown de 10s,
  curadoria para a Muninn real e modo Sem mic/Pausa ("Muninn assumiu").
- **Mixer:** microfone, react/vídeo, jogo, pôquer e saída da live,
  com **medidores de nível em tempo real** em cada canal e aviso
  **ESTOUROU** quando o pico passa do limite. Ícone do microfone
  distinto: aberto quando desmutado, riscado quando mudo (dock,
  palco e mixer, sempre sincronizados).
- **Overlay igual ao da versão web:** tema Fogo salvo
  (#ff6d00/#ff1744), faixa de topo com avatar da Muninn + AO VIVO +
  título da cena, molduras nas cores do tema, webcam 480×270 com
  @ do Instagram pequenininho embaixo dentro dela e etiqueta do
  canal, meta compacta, chat no palco, Muninn gigante no
  Início/Fim. Ajustes do overlay (temas, cores, textos, camadas,
  perfis) escondidos em Ajustes — sem aba Overlay na dock.
- **Nome do jogo** editável no título da cena Jogo: aparece no
  overlay, vai para a live e fica salvo.
- **Transmissão nativa para a Kick, sem OBS:** o programa compõe só
  o palco (com overlay, sem dock/painéis/chat privado), mistura o
  áudio do mixer e codifica H.264 CBR dentro dos limites da Kick
  (1.000–8.000 kbps, keyframe de 2s, até 1080p60, áudio estéreo
  48 kHz) para o servidor RTMPS oficial. A chave fica **no cofre
  do Windows** (Ajustes → Transmissão), nunca em arquivo comum, no
  chat ou no repositório. O motor de transmissão (FFmpeg) é
  baixado pelo botão nos Ajustes, só quando você apertar. Entrar
  ao vivo pelo Início liga a transmissão; Encerrar live/Fim
  desliga. Sem chave ou sem motor, o programa entra em **modo
  teste, fora do ar** e o selo diz isso — nunca finge transmitir.
- **Chat real da Kick (leitura):** informe o nome do canal em Chat
  ou Ajustes; as mensagens chegam no programa sem login, com
  reconexão automática, e alimentam curadoria, boas-vindas,
  respostas repetidas, Suspeitos, termômetro e comandos. Enviar
  mensagem dentro da Kick exige login oficial dela (ainda não
  ligado); nenhum segredo é pedido no chat.
- **Comunidade:** quem mais fica/doou/falou, novos, sumidos, MVP,
  sorteio gratuito, banidos, histórico de lives, meta de seguidores
  do Instagram (nasce desligada) e alertas em faixa no topo
  (seguidor, inscrição, doação, raid).
- **Automações (2026-12-23):** detector de silêncio (Muninn real
  puxa assunto, sem voz sintética), volume inteligente (ducking de
  React/Jogo/Pôquer quando ele ou a Muninn falam), boas-vindas pelo
  nome 1x por live, respostas automáticas a perguntas repetidas
  (editáveis no painel Chat), corvo voando nos alertas, saúde do PC
  privada no topo (CPU/memória reais, alívio automático em degraus
  sem travar), Carta da Muninn no resumo pós-live (baixar/
  compartilhar imagem), Suspeitos do chat no React (votação por
  nome/número, placar no palco e na transmissão) e termômetro do
  chat privado com aviso de hora boa de pedir follow.
- **Cortes:** gravação vertical 1080×1920 no quadro, marcador na
  tecla **C**, cortes prontos na aba, guias de zona morta.
- **Doações Pix:** chave, copia e cola gerado, registro manual,
  total, meta, ranking e alerta. Sem solução de terceiros.

## O que ainda NÃO funciona de verdade (fase nativa)

- Chat real da Kick conectado. A transmissão nativa está
  implementada, mas ainda precisa do teste real no PC: guardar a
  chave, baixar o motor, entrar ao vivo e confirmar na Kick.
  Vídeo do React por link (iframe) entra na live por captura nativa
  da região da janela (FFmpeg gdigrab, sem seletor de aba) + áudio
  por loopback do Windows no canal React do mixer — implementado na
  0.3.1, aguardando o teste real no PC (janela na frente durante o
  React; se outra janela cobrir o vídeo, a captura pega o que está
  por cima).
- Captura nativa das janelas do cliente de pôquer (mesas reais,
  mouse sobre a mesa, mesa pedindo ação) — hoje câmera/tela vêm do
  WebView2 e as mesas são exemplo até capturar a tela.
- Mixagem por fonte/processo com ajuste automático, cortes 100%
  automáticos com legenda, detecção automática de doação via API
  Pix própria e atualização automática.

## Baixar e usar

Aba **Actions** → workflow **Build Windows (.exe)** → **Run
workflow** → baixe o artefato **MuninnLive** (instalador). Tags `v*`
publicam na aba **Releases**. SmartScreen pode avisar (sem
assinatura digital ainda): **Mais informações → Executar assim mesmo**.

## Arquitetura

```
Janela desktop (Tauri, WebView2)
└── ui/                    interface completa (HTML/CSS/JS)
        │  ponte JS <-> Rust (commands)
src-tauri/src/             janela + captura/áudio/transmissão/atualização
crates/muninn-core/        regras testáveis sem janela:
├── config.rs              preferências (meta desligada, máx. 8 mesas)
├── chat_kick.rs           comandos (cooldown 10s) + curadoria
├── mesas.rs               foco: ação > mouse > primeira
├── cortes.rs              9:16, zona morta Instagram, timelapse
├── mixer.rs               canais e ganhos
├── alertas.rs             eventos Kick, liga/desliga
├── comunidade.rs          rankings, banidos, histórico, retenção
├── doacoes.rs             Pix copia e cola (EMV/CRC16), ranking
├── transmissao.rs         limites da Kick, args do codificador, cofre
└── verificacao.rs         checagem do Início
```

Princípio: **automação máxima, tela mínima** — se a Muninn faz
sozinha, o controle não precisa aparecer.

## Verificação / testes

```
cargo test --manifest-path crates/muninn-core/Cargo.toml
```

O núcleo compila e testa em qualquer sistema. O programa completo
(Tauri) compila e testa no workflow do Windows, que gera o instalador.

## Rodar local (desenvolvimento)

Requer Rust stable + Node: `npm install && npm run tauri dev`.
Nenhuma credencial fica no código nem no repositório.

## Atualização dentro do programa

Ajustes → **Atualização do programa** → "Verificar atualização".
Na abertura, o programa também confere sozinho e avisa discretamente
se houver versão nova. Havendo, "Baixar e atualizar agora" baixa com
progresso, confere o sha256 (se o manifesto trouxer), salva
`MuninnLive-<versao>.exe` ao lado do atual, abre a versão nova e
fecha a antiga — sem ir ao GitHub e sem janela de terminal.

**Por que não direto do GitHub:** o repositório é privado. Sem login,
ninguém baixa release/artefato dele, e embutir um token no .exe
vazaria acesso ao repositório para quem pegasse o arquivo. Então a
atualização lê um manifesto público HTTPS:

- `https://raw.githubusercontent.com/Becker-Files/muninn-live/main/update.json`
  (trocável pela variável `MUNINN_UPDATE_URL`)
- formato: `{"versao":"0.4.0","url_download":"https://…/MuninnLive.exe","notas":"…","sha256":"<hex do exe>"}`

**O que falta para funcionar de ponta a ponta** (aprovação do dono):
publicar, a cada build nova, o `.exe` e o `update.json` num endereço
público (ex.: o domínio acima via Cloudflare, ou um repositório
público só de releases). Enquanto não publicar, o botão avisa que
ainda não há atualização publicada — não finge sucesso.

Alternativa futura (Tauri updater com assinatura): exige gerar par de
chaves, guardar a chave privada como segredo nas configurações do
GitHub Actions e alterar `.github/workflows` para assinar/publicar.
Nada disso foi feito; segredo nunca vai pelo chat.

## Correções 0.3.2

- Trocar/parar captura de tela sem desligar webcam, microfone ou React.
- Canal "Muninn" no mixer: a voz da Muninn real (app Muse) é
  capturada por processo no Windows (WASAPI process loopback, sem
  eco do microfone), entra na live com o ganho do canal e anima o
  avatar pelo nível. Captura só com live transmitindo ou mixer aberto.
- Cartão de resposta da Muninn no palco e na transmissão: avatar
  falando, quem perguntou, a pergunta e a resposta (clique num item
  da fila de melhores comentários para mostrar; respostas de comando
  no Sem mic/Pausa entram sozinhas).
- Sons de alerta gerados no programa (seguidor, inscrição, doação,
  raid), audíveis e na saída da live, com volume e liga/desliga na
  Comunidade → Alertas.
