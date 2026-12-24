"use strict";
/* Muninn Live — interface completa (a aprovada no Space), agora no
   programa desktop Rust+Tauri. Foco de live/chat: só Kick.
   Instagram = cena de corte vertical 9:16.
   Sem Muninn interna: quem lê/responde é a Muninn real.
   Regra CoinPoker: nunca analisar mão ao vivo nem sugerir jogada. */

const $ = (s) => document.querySelector(s);
const inv = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;

const PADRAO = {
  config: {
    canal_kick: "", instagram: "becker.files", mesas_grade: 4,
    meta_ligada: false, meta_atual: 0, meta_objetivo: 50,
    horario_lives: "", comandos_ligados: true,
    frase_inicio: "A live já vai começar", frase_fim: "Valeu por assistir!",
    chave_pix: "", qr_pix_no_palco: false, meta_doacoes: 0,
    guias_zona_morta: true, inverter_corte: false, sensibilidade_corte: 5,
    react_url: "", nome_jogo: "", qualidade_live: "720p30",
    silencio_ligado: true, silencio_segundos: 45,
    volume_inteligente: true, volume_inteligente_intensidade: 65,
    boas_vindas: true, respostas_auto: true, respostas_personalizadas: [],
    saude_ligada: true, saude_automatica: true,
    suspeitos_opcoes: [],
    overlay: {
      accent: "#ff6d00", accent2: "#ff1744", opacidade: 0.92, radius: 14,
      fonte: "forte", espelhar: true, mostrar_cam: true, mostrar_chat: true,
      mostrar_insta: true, titulo_escala: 1, nome_canal: "Muninn",
      subtitulo: "Chega mais, a live já vai começar",
    },
    perfis_overlay: [],
  },
  mixer: {
    microfone: { volume: 100, mudo: false }, muninn: { volume: 90, mudo: false }, react: { volume: 70, mudo: false },
    jogo: { volume: 60, mudo: false }, poker: { volume: 27, mudo: false },
    saida_live: { volume: 100, mudo: false },
  },
  alertas: { seguidor: true, inscricao: true, doacao: true, raid: true, som: true, volume_som: 70, corvo: true },
  doacoes: [], pessoas: {}, banidos: [], historico: [], cortes: [],
};
let S = carregar();
function carregar() {
  try {
    const bruto = JSON.parse(localStorage.getItem("muninn-live-v2") || "null");
    if (!bruto) return structuredClone(PADRAO);
    return {
      ...structuredClone(PADRAO), ...bruto,
      cortes: (bruto.cortes || []).map(({ url, ...c }) => c),
      config: { ...PADRAO.config, ...(bruto.config || {}),
        overlay: { ...PADRAO.config.overlay, ...((bruto.config || {}).overlay || {}) } },
      mixer: Object.fromEntries(Object.entries(PADRAO.mixer).map(([k, v]) => [k, { ...v, ...((bruto.mixer || {})[k] || {}) }])),
      alertas: { ...PADRAO.alertas, ...(bruto.alertas || {}) },
    };
  } catch { return structuredClone(PADRAO); }
}
let timerSalvar = null;
function salvar() {
  clearTimeout(timerSalvar);
  timerSalvar = setTimeout(() => {
    try { localStorage.setItem("muninn-live-v2", JSON.stringify(S)); } catch { /* cheio: segue */ }
  }, 800);
}

const estado = {
  cena: "inicio", painel: null, aoVivo: false, inicioLive: null,
  semMic: !!S.mixer.microfone.mudo, mesaFoco: 0, mesasAcao: new Set(),
  micPronto: false, reactMostrarForm: false, pessoasNestaLive: new Set(), verifToken: 0,
  streamCamera: null, streamTela: null, mensagens: [],
  cooldowns: {}, filaMuninn: [], entradas: 0, saidas: 0, pico: 0,
  alertasContagem: 0, perguntas: 0, timerFim: null, timerVerif: null, falandoAte: 0,
  gravando: null, transmitindo: false, transmissaoErro: "",
  estadoTransmissao: null, gravadorLive: null, canvasLive: null,
  audioCtx: null, analisadores: {}, ganhosLive: null, filaEnvio: Promise.resolve(),
  medidoresAtivos: false,
  reactQuadro: null, reactCapturaAssinatura: "", reactAudioProximo: 0, reactIframe: null,
  respostaMuninn: null, muninnNivelAte: 0, muninnPico: 0, muninnPicoEm: 0, muninnAudioProximo: 0, vozMuninnAtiva: false,
  ultimoSomMic: Date.now(), silencioAtivo: false, ultimoRegistro: null,
  ducking: { fator: 1, ativo: false, ultimaVoz: 0 },
  boasVindasFeitas: new Set(), filaBoasVindas: [], ultimaBoasVindas: 0,
  cooldownRespostas: {}, ultimaRespostaAuto: 0,
  corvoInicio: 0,
  saude: { nivel: 0, pressao: 0, acima: 0, abaixo: 0, leitura: null, pausadaAte: 0 },
  contagemChatLive: {}, marcasChat: [], ultimoAvisoFollow: 0,
  suspeitosAtivo: false, votosSuspeitos: {}, suspeitosForm: false, ultimoResumo: null,
  chatKick: { conectado: false, detalhe: "" }, vozMuninnEstado: "", vozTentando: false,
};

const CENAS_DOCK = [
  { id: "inicio", rotulo: "Início", icone: "▶" },
  { id: "mixer", rotulo: "Mixer", icone: "♫", painel: true },
  { id: "semmic", rotulo: "Sem mic", icone: "", acao: true }, // ícone = microfone aberto/riscado conforme o estado
  { id: "pausa", rotulo: "Pausa", icone: "❚❚" },
  { id: "fim", rotulo: "Fim", icone: "■" },
  { sep: true },
  { id: "camera", rotulo: "Câmera", icone: "◉" },
  { id: "jogo", rotulo: "Jogo", icone: "✚" },
  { id: "poker", rotulo: "Pôquer", icone: "♠" },
  { id: "react", rotulo: "React", icone: "▷" },
  { id: "vibecode", rotulo: "Vibe Code", icone: "</>" },
  { id: "insta", rotulo: "Insta", icone: "◎" },
  { sep: true },
  { id: "comunidade", rotulo: "Comunidade", icone: "♥", painel: true },
  { id: "chat", rotulo: "Chat", icone: "✉", painel: true },
  { id: "doacoes", rotulo: "Doações", icone: "R$", painel: true },
  { id: "ajustes", rotulo: "Ajustes", icone: "⚙", painel: true },
];

function esc(t) { return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function uptimeSegundos() { return estado.aoVivo && estado.inicioLive ? Math.floor((Date.now() - estado.inicioLive) / 1000) : null; }
function fmtTempo(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}min` : m > 0 ? `${m}min${String(seg).padStart(2, "0")}s` : `${seg}s`;
}
function fmtRelogio(s) {
  const h = String(Math.floor(s / 3600)).padStart(2, "0"), m = String(Math.floor((s % 3600) / 60)).padStart(2, "0"), seg = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${seg}`;
}
setInterval(() => {
  const u = uptimeSegundos();
  $("#relogioLive").textContent = u == null ? "" : fmtRelogio(u);
}, 1000);

/* Overlay igual ao da versão web (tema salvo: Fogo). Ajustes ficam
   escondidos em Ajustes — sem aba Overlay na dock, como ele pediu. */
const TEMAS_OVERLAY = [
  ["Muninn", "#d9541e", "#8b5cf6"], ["Corvo", "#8b5cf6", "#ec4899"],
  ["Neon", "#00e5ff", "#76ff03"], ["Fogo", "#ff6d00", "#ff1744"],
  ["Gelo", "#40c4ff", "#b388ff"], ["Ouro", "#ffb300", "#ff7043"],
  ["Menta", "#00e676", "#00b0ff"],
];
function aplicarOverlay() {
  const o = S.config.overlay;
  const raiz = document.documentElement.style;
  raiz.setProperty("--accent", o.accent);
  raiz.setProperty("--accent2", o.accent2);
  raiz.setProperty("--ov-opacity", o.opacidade);
  raiz.setProperty("--ov-radius", `${o.radius}px`);
  raiz.setProperty("--titulo-escala", o.titulo_escala);
  document.body.dataset.fonte = o.fonte;
}
function fonteTitulo() { return "titulo-overlay"; }

/* Ícones do microfone: aberto quando desmutado, riscado quando mudo.
   Mesmo desenho nos dois estados — só entra o corte diagonal — para
   ler de relance na dock, no palco e no mixer. */
function iconeMic(mudo) {
  return `<svg class="mic-icone${mudo ? " mudo" : ""}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <rect x="9" y="2.5" width="6" height="11" rx="3" fill="currentColor"/>
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M12 17.5V21M8.5 21h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    ${mudo ? `<path d="M4 4l16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>` : ""}
  </svg>`;
}
function cenaMutaMic(cena) { return cena === "pausa" || cena === "fim"; }
function micMudo() {
  // Pausa e Fim mutam de verdade, sem mexer na preferência salva:
  // ao sair para uma cena normal, volta ao estado anterior.
  return estado.semMic || S.mixer.microfone.mudo || cenaMutaMic(estado.cena);
}
function seloMic() {
  const mudo = micMudo();
  return `<div class="mic-selo${mudo ? " mudo" : ""}" title="Microfone ${mudo ? "mudo" : "aberto"}">${iconeMic(mudo)}<span>${mudo ? "mudo" : "mic aberto"}</span></div>`;
}
function atualizarIndicadoresMic() {
  montarDock();
  document.querySelectorAll(".mic-selo").forEach((el) => { el.outerHTML = seloMic(); });
  $("#muninnAssumiu").classList.toggle("oculto", !estado.semMic && estado.cena !== "pausa");
}

/* ---------- dock e navegação ---------- */
function montarDock() {
  $("#dock").innerHTML = CENAS_DOCK.map((item) => {
    if (item.sep) return `<div class="dock-sep"></div>`;
    const ativo = estado.cena === item.id || estado.painel === item.id || (item.id === "semmic" && estado.semMic);
    const icone = item.id === "semmic" ? iconeMic(micMudo()) : esc(item.icone);
    const titulo = item.id === "semmic" ? `Sem mic — microfone ${micMudo() ? "mudo" : "aberto"}` : item.rotulo;
    return `<button class="dock-item ${ativo ? "ativo" : ""}" data-dock="${item.id}" title="${titulo}" aria-label="${titulo}"${item.id === "semmic" ? ` aria-pressed="${micMudo()}"` : ""}>
      <span class="icone">${icone}</span><span class="rotulo">${item.rotulo}</span></button>`;
  }).join("");
  document.querySelectorAll("[data-dock]").forEach((b) => b.addEventListener("click", () => {
    const item = CENAS_DOCK.find((i) => i.id === b.dataset.dock);
    if (item.acao) return alternarSemMic();
    if (item.painel) return abrirPainel(item.id);
    trocarCena(item.id);
  }));
}

function trocarCena(cena) {
  if (estado.timerFim && cena !== "fim") { clearInterval(estado.timerFim); estado.timerFim = null; }
  if (cena !== "inicio") { estado.verifToken += 1; if (estado.timerVerif) { clearTimeout(estado.timerVerif); estado.timerVerif = null; } }
  estado.cena = cena;
  estado.ultimoSomMic = Date.now(); encerrarSilencio();
  aplicarMuteMic(); // Pausa/Fim: trilha do microfone desativada de verdade
  atualizarGanhosLive();
  fecharPainel();
  montarDock();
  renderCena();
  if (cena === "inicio") verificarEComecar();
  if (cena === "fim") iniciarContagemFim();
}

function abrirPainel(id) {
  estado.painel = id;
  $("#painel").classList.remove("oculto");
  $("#painelTitulo").textContent = CENAS_DOCK.find((i) => i.id === id)?.rotulo || id;
  montarDock();
  PAINEIS[id]?.();
  sincronizarVozMuninn();
}
function fecharPainel() {
  estado.medidoresAtivos = false;
  estado.painel = null;
  sincronizarVozMuninn();
  $("#painel").classList.add("oculto");
  montarDock();
}
$("#btnVoltar").addEventListener("click", fecharPainel);

function aplicarMuteMic() {
  estado.streamCamera?.getAudioTracks().forEach((t) => { t.enabled = !micMudo(); });
}
function alternarSemMic() {
  estado.semMic = !estado.semMic;
  estado.ultimoSomMic = Date.now(); if (estado.semMic) encerrarSilencio();
  S.mixer.microfone.mudo = estado.semMic; salvar();
  aplicarMuteMic(); atualizarGanhosLive();
  if (estado.semMic) mensagemSistema("Muninn assumiu o chat enquanto você está sem mic.");
  atualizarIndicadoresMic(); renderFila(); atualizarAvatarFalando();
}

/* ---------- câmera e captura ---------- */
async function ligarCamera() {
  if (estado.streamCamera) return true;
  try {
    estado.streamCamera = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    estado.micPronto = estado.streamCamera.getAudioTracks().length > 0;
  } catch {
    try { // sem microfone liberado, a câmera ainda entra; a verificação avisa
      estado.streamCamera = await navigator.mediaDevices.getUserMedia({ video: true });
      estado.micPronto = false;
    } catch { return false; }
  }
  aplicarMuteMic(); garantirAudio();
  return true;
}
async function ligarCaptura(trocar = false) {
  if (estado.streamTela && !trocar) return true;
  try {
    // Pega a nova captura ANTES de soltar a antiga: trocar de
    // janela/tela nunca derruba webcam, microfone nem o React.
    const nova = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    const antiga = estado.streamTela;
    estado.streamTela = nova;
    nova.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (estado.streamTela === nova) { estado.streamTela = null; renderCena(); }
    });
    antiga?.getTracks().forEach((t) => t.stop());
    garantirAudio();
    return true;
  } catch { return false; }
}
function pararCaptura() {
  estado.streamTela?.getTracks().forEach((t) => t.stop());
  estado.streamTela = null;
  renderCena();
}
function botoesCaptura() {
  return estado.streamTela ? `<span class="botoes-captura">
    <button data-acao="captura-trocar" title="Trocar a janela/tela capturada (webcam continua)">Trocar captura</button>
    <button data-acao="captura-parar" title="Parar a captura">Parar</button></span>` : "";
}
function anexarStreams() {
  document.querySelectorAll("video[data-stream=camera]").forEach((v) => { if (estado.streamCamera) v.srcObject = estado.streamCamera; });
  document.querySelectorAll("video[data-stream=tela]").forEach((v) => { if (estado.streamTela) v.srcObject = estado.streamTela; });
}
/* Avatar circular da Muninn no palco. Só imagem/animação — sem voz interna:
   quem fala é a Muninn real. O estado "falando" acende no agradecimento/
   alerta e enquanto ela assume o chat (Sem mic/Pausa). */
function muninnFalandoAgora() {
  return Date.now() < estado.falandoAte || Date.now() < estado.muninnNivelAte || estado.semMic || estado.cena === "pausa";
}
function avatarMuninn(classeExtra = "") {
  return `<div class="avatar-muninn ${classeExtra}${muninnFalandoAgora() ? " falando" : ""}" title="Muninn" aria-label="Muninn"><img src="${MUNINN_LOGO}" alt="Muninn"><span class="barrinhas" aria-hidden="true"><i></i><i></i><i></i></span></div>`;
}
function faixaTopo(tituloHtml) {
  return `<div class="faixa-topo">
    ${avatarMuninn("avatar-topo-cena")}
    ${estado.transmitindo ? `<span class="selo-ao-vivo">AO VIVO</span>` : estado.aoVivo ? `<span class="selo-teste">TESTE</span>` : ""}
    ${estado.semMic || estado.cena === "pausa" ? `<span class="pill-assumiu">Muninn assumiu</span>` : ""}
    <div class="pill-cena">${tituloHtml}</div>
  </div>`;
}
function atualizarAvatarFalando() {
  const falando = muninnFalandoAgora();
  document.querySelectorAll(".avatar-muninn").forEach((el) => el.classList.toggle("falando", falando));
}
function caixaWebcam() {
  // Webcam 25% da largura do palco (480x270 em 1080p), moldura e
  // selos iguais aos da web: @ pequenininho embaixo dentro dela e
  // etiqueta do canal com o estado do microfone ao lado.
  const o = S.config.overlay;
  if (!o.mostrar_cam) return "";
  const mudo = micMudo();
  return `<div class="webcam-coluna">
    <div class="webcam-caixa" style="width:100%;aspect-ratio:16/9">
      ${estado.streamCamera ? `<video data-stream="camera" autoplay muted playsinline${o.espelhar ? ' style="transform:scaleX(-1)"' : ""}></video>`
        : `<div class="sem-camera"><img src="${MUNINN_LOGO}" alt=""><span>Câmera desligada</span><button data-acao="camera">Ligar câmera</button></div>`}
      <span class="etiqueta-canal"><span class="ponto-online"></span>${esc(o.nome_canal)}
        <span class="mic-selo${mudo ? " mudo" : ""}" title="Microfone ${mudo ? "mudo" : "aberto"}">${iconeMic(mudo)}<span>${mudo ? "mudo" : "mic aberto"}</span></span>
      </span>
      <div class="webcam-linha-inferior">
        ${o.mostrar_insta ? `<span class="insta-selo"><span class="ig">◎</span> @${esc(S.config.instagram)}</span>` : ""}
      </div>
    </div>
    <div class="meta-compacta${S.config.meta_ligada ? "" : " oculto"}" style="width:100%">
      <span class="meta-texto">★ ${esc("Meta de seguidores no Instagram")} ${S.config.meta_atual}/${S.config.meta_objetivo}</span>
      <div class="barra-meta"><div style="width:${Math.min(100, S.config.meta_atual * 100 / Math.max(1, S.config.meta_objetivo))}%"></div></div></div>
  </div>`;
}
function atualizarMetaPalco() {
  document.querySelectorAll(".meta-compacta").forEach((el) => {
    el.classList.toggle("oculto", !S.config.meta_ligada);
    const t = el.querySelector(".meta-texto");
    if (t) t.textContent = `Meta Instagram ${S.config.meta_atual}/${S.config.meta_objetivo}`;
    const barra = el.querySelector(".barra-meta > div");
    if (barra) barra.style.width = `${Math.min(100, S.config.meta_atual * 100 / Math.max(1, S.config.meta_objetivo))}%`;
  });
}
function chatMini() {
  if (!S.config.overlay.mostrar_chat) return "";
  const ultimas = estado.mensagens.slice(-7);
  return `<div class="chat-mini">
    <div class="chat-mini-cabecalho"><span>💬 CHAT</span><span class="ponto-online"></span></div>
    <div class="chat-mini-msgs">${ultimas.map((m) => `<div><strong class="${m.autor === "Muninn Live" ? "nome-muninn" : "nome-chat"}">${esc(m.autor)}</strong> ${esc(m.texto)}</div>`).join("") || "<div class='chat-vazio'>Os comentários aparecem aqui, alinhados com a webcam.</div>"}</div>
  </div>`;
}
function cartaoRespostaMuninn() {
  const r = estado.respostaMuninn;
  if (!r || Date.now() > r.ate) return "";
  return `<div class="cartao-resposta-muninn">
    ${avatarMuninn("avatar-resposta")}
    <div class="resposta-textos">
      <div class="resposta-pergunta"><strong>${esc(r.autor)}</strong> perguntou: ${esc(r.pergunta)}</div>
      <div class="resposta-muninn">${esc(r.resposta)}</div>
    </div></div>`;
}
function mostrarRespostaMuninn(autor, pergunta, resposta) {
  estado.respostaMuninn = { autor, pergunta, resposta, ate: Date.now() + 30000 };
  estado.falandoAte = Date.now() + 8000;
  renderCena();
}
function colunaDireita() {
  return `<div class="coluna-direita">${caixaWebcam()}${chatMini()}${cartaoRespostaMuninn()}</div>`;
}
function telaGrande(rotulo) {
  return `<div class="tela-grande">
    ${estado.streamTela ? `<video data-stream="tela" autoplay muted playsinline></video>${botoesCaptura()}`
      : `<div>${esc(rotulo)}<br><br><button data-acao="captura">Capturar tela/janela</button></div>`}
  </div>`;
}

/* ---------- cenas ---------- */
function renderCena() {
  const palco = $("#palco");
  const c = estado.cena;
  $("#muninnAssumiu").classList.toggle("oculto", !estado.semMic && c !== "pausa");
  if (c === "inicio" || c === "fim") {
    palco.innerHTML = `<div class="cena cena-inicio">
      <img class="muninn-gigante-img" src="${MUNINN_FULL}" alt="Muninn">
      <div class="inicio-texto">
        <div class="frase-grande titulo-overlay">${esc(c === "inicio" ? S.config.frase_inicio : S.config.frase_fim)}</div>
        <p class="inicio-sub">${esc(c === "inicio" ? S.config.overlay.subtitulo : "Segue o canal pra não perder a próxima")}</p>
        <div class="barrinha-inicio"><div style="width:${c === "inicio" ? 66 : 100}%"></div></div>
        ${c === "fim" ? `<div class="contagem" id="contagemFim">60</div><p class="pill-encerrando">Encerrando em <span id="contaFimTexto">60</span>s · troque de cena para cancelar</p>` : `<div id="verifArea"><p style="color:var(--muted)">Toque em Início na dock para verificar e começar.</p></div>`}
      </div></div>`;
  } else if (c === "camera") {
    palco.innerHTML = `<div class="cena-camera">
      <div class="camera-cheia">
        ${estado.streamCamera ? `<video data-stream="camera" autoplay muted playsinline${S.config.overlay.espelhar ? ' style="transform:scaleX(-1)"' : ""}></video>`
          : `<div class="sem-camera sem-camera-cheia"><button class="btn-ligar-camera" data-acao="camera">◉</button><span>LIGAR MINHA CÂMERA</span></div>`}
        ${S.config.overlay.mostrar_insta ? `<div class="insta-selo insta-selo-palco"><span class="ig">◎</span> @${esc(S.config.instagram)}</div>` : ""}
        ${seloMic()}
        <div class="meta-compacta meta-canto${S.config.meta_ligada ? "" : " oculto"}">
          <span class="meta-texto">★ Meta de seguidores no Instagram ${S.config.meta_atual}/${S.config.meta_objetivo}</span>
          <div class="barra-meta"><div style="width:${Math.min(100, S.config.meta_atual * 100 / Math.max(1, S.config.meta_objetivo))}%"></div></div></div>
      </div>
      <div class="camera-topo-esq">${avatarMuninn("avatar-cena")}
        ${estado.transmitindo ? `<span class="selo-ao-vivo">AO VIVO</span>` : estado.aoVivo ? `<span class="selo-teste">TESTE</span>` : ""}
        ${estado.semMic ? `<span class="pill-assumiu">Muninn assumiu</span>` : ""}</div>
      <div class="chat-sobreposto">${chatMini()}</div>
    </div>`;
  } else if (c === "pausa") {
    palco.innerHTML = `<div class="cena cena-pausa">
      <div class="pausa-titulo">
        <div class="titulo-overlay pausa-volto">VOLTO JÁ</div>
        <p class="inicio-sub">${esc(S.config.overlay.subtitulo)}</p>
        <div class="barrinha-inicio"><div style="width:66%"></div></div>
      </div>
      <div class="pausa-coluna">${caixaWebcam()}${chatMini()}</div>
      <div class="pausa-faixa">${avatarMuninn("avatar-pausa")}
        <div><strong>Muninn assumiu — manda aí que os melhores comentários entram na fila dela.</strong>
        <div class="pausa-comentario">${estado.filaMuninn.length ? `${esc(estado.filaMuninn[estado.filaMuninn.length - 1].autor)}: ${esc(estado.filaMuninn[estado.filaMuninn.length - 1].texto)}` : "Comenta aí no chat enquanto ele volta."}</div></div>
      </div></div>`;
  } else if (c === "jogo") {
    palco.innerHTML = `<div class="cena cena-live">${faixaTopo(`<span class="pill-icone">🎮</span><input id="nomeJogo" class="nome-jogo" type="text" value="${esc(S.config.nome_jogo)}" placeholder="JOGO — escreva o nome do jogo" title="Nome do jogo: aparece no título da live">`)}
      <div class="cena-corpo cena-jogo">${telaGrande(S.config.nome_jogo || "captura do jogo")}
      <div class="coluna-jogo">${caixaWebcam()}${chatMini()}</div></div></div>`;
    const campoJogo = $("#nomeJogo");
    campoJogo?.addEventListener("change", () => { S.config.nome_jogo = campoJogo.value.trim(); salvar(); });
    campoJogo?.addEventListener("keydown", (e) => { if (e.key === "Enter") campoJogo.blur(); });
  } else if (c === "vibecode") {
    palco.innerHTML = `<div class="cena cena-live">${faixaTopo(`<span class="pill-icone">&lt;/&gt;</span> VIBE CODE`)}
      <div class="cena-corpo">${telaGrande("captura do que está sendo construído")}${colunaDireita()}</div></div>`;
  } else if (c === "poker") {
    const grade = S.config.mesas_grade;
    const minis = Array.from({ length: grade }, (_, i) => i).filter((i) => i !== estado.mesaFoco)
      .map((i) => `<div class="mesa-mini" data-mesa="${i}"><span class="mesa-etiqueta">Mesa ${i + 1}</span>${estado.mesasAcao.has(i) ? "<br>pedindo ação" : ""}</div>`).join("");
    palco.innerHTML = `<div class="cena cena-live">${faixaTopo(`<span class="pill-icone">♠</span> Mesa ${estado.mesaFoco + 1} em foco`)}
      <div class="cena-corpo">
      <div class="mesas-coluna">${minis}</div>
      <div class="mesa-foco">${estado.streamTela
        ? `<video data-stream="tela" autoplay muted playsinline style="width:100%;height:100%;object-fit:contain"></video>${botoesCaptura()}`
        : `<div><h2>Mesa ${estado.mesaFoco + 1} em foco</h2>
           <p>Exemplo — no programa entram as mesas verdadeiras, ajustadas ao tamanho real.<br>
           Foco: mesa pedindo ação &gt; mesa sob o mouse. Máx. 8 mesas.</p>
           <button data-acao="captura">Capturar tela/janela</button></div>`}
      </div>${colunaDireita()}</div></div>`;
    palco.querySelectorAll("[data-mesa]").forEach((el) => el.addEventListener("click", () => {
      estado.mesaFoco = Number(el.dataset.mesa); renderCena();
    }));
  } else if (c === "react") {
    const embed = embedReact(S.config.react_url);
    const conteudo = estado.reactMostrarForm || (!embed && !estado.streamTela)
      ? `<div>vídeo do react<br><br>
           <input id="reactUrl" type="text" placeholder="link do YouTube/Vimeo" value="${esc(S.config.react_url)}" style="width:320px">
           <button data-acao="react-link">Abrir link</button>
           <button data-acao="captura">Capturar aba</button></div>`
      : `${embed ? `<div class="react-espaco"></div>` : `<video data-stream="tela" autoplay muted playsinline></video>`}
         <button class="btn-trocar-video" data-acao="react-trocar" title="Trocar o vídeo do react">Trocar vídeo</button>
        `;
    palco.innerHTML = `<div class="cena cena-live">${faixaTopo(`<span class="pill-icone">▷</span> REACT`)}
      <div class="cena-corpo"><div class="tela-grande">${conteudo}
        ${placarSuspeitosHtml()}
        <div class="suspeitos-controles">
          <button data-acao="suspeitos-form" title="Suspeitos do chat: chat vota em quem acha culpado">Suspeitos</button>
          ${estado.suspeitosAtivo ? `<button data-acao="suspeitos-encerrar">Encerrar votação</button>` : ""}
          ${S.config.suspeitos_opcoes.length ? `<button data-acao="suspeitos-limpar">Limpar</button>` : ""}
        </div>
        ${estado.suspeitosForm ? `<div class="suspeitos-form">
          <input id="suspeitosNomes" type="text" placeholder="suspeitos separados por vírgula (2 a 5)"
            value="${esc((S.config.suspeitos_opcoes || []).join(", "))}">
          <button data-acao="suspeitos-iniciar" class="primario">Começar votação</button>
        </div>` : ""}
      </div>${colunaDireita()}</div></div>`;
  } else if (c === "insta") {
    renderVertical(c);
    atualizarAvatarFalando();
    return;
  }
  ligarAcoesPalco();
  anexarStreams();
  atualizarAvatarFalando();
  requestAnimationFrame(() => { posicionarPlayerReact(); sincronizarCapturaReact(); });
}

function embedReact(url) {
  if (!url) return null;
  let m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (m) return `https://www.youtube.com/embed/${m[1]}`;
  m = url.match(/vimeo\.com\/(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return null;
}

/* Player do React fixo fora do palco: recriar ou mover o iframe no
   DOM recarrega o vídeo (parava/voltava ao início ao abrir painel
   ou trocar de cena). Então ele nasce uma vez, fica posicionado
   sobre a área do React e só é escondido (sem sair do DOM) nas
   outras cenas — o vídeo continua tocando. */
function posicionarPlayerReact() {
  const src = embedReact(S.config.react_url);
  let holder = $("#reactPlayer");
  if (!src || estado.streamTela) {
    if (holder) { holder.remove(); estado.reactIframe = null; }
    return;
  }
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "reactPlayer";
    holder.style.cssText = "position:fixed;z-index:5;left:-10000px;top:0;width:640px;height:360px;opacity:0;pointer-events:none;border-radius:16px;overflow:hidden;background:#000";
    document.body.appendChild(holder);
  }
  if (!estado.reactIframe || estado.reactIframe.src !== src) {
    holder.innerHTML = "";
    const iframe = document.createElement("iframe");
    iframe.src = src;
    iframe.allowFullscreen = true;
    iframe.style.cssText = "width:100%;height:100%;border:0;display:block";
    holder.appendChild(iframe);
    estado.reactIframe = iframe;
  }
  const area = estado.cena === "react" && !estado.reactMostrarForm
    ? document.querySelector(".tela-grande") : null;
  if (area) {
    const r = area.getBoundingClientRect();
    holder.style.left = `${r.left}px`;
    holder.style.top = `${r.top}px`;
    holder.style.width = `${r.width}px`;
    holder.style.height = `${r.height}px`;
    holder.style.opacity = "1";
    holder.style.pointerEvents = "auto";
  } else {
    holder.style.left = "-10000px";
    holder.style.opacity = "0";
    holder.style.pointerEvents = "none";
  }
}

function ligarAcoesPalco() {
  document.querySelectorAll("[data-acao]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.acao === "camera") { await ligarCamera(); renderCena(); }
    if (b.dataset.acao === "captura") { if (await ligarCaptura()) estado.reactMostrarForm = false; renderCena(); }
    if (b.dataset.acao === "captura-trocar") { await ligarCaptura(true); renderCena(); }
    if (b.dataset.acao === "captura-parar") pararCaptura();
    if (b.dataset.acao === "react-link") {
      S.config.react_url = $("#reactUrl")?.value.trim() || ""; estado.reactMostrarForm = false; salvar(); renderCena();
    }
    if (b.dataset.acao === "react-trocar") { estado.reactMostrarForm = true; renderCena(); }
    if (b.dataset.acao === "suspeitos-form") { estado.suspeitosForm = !estado.suspeitosForm; renderCena(); }
    if (b.dataset.acao === "suspeitos-iniciar") {
      const nomes = ($("#suspeitosNomes")?.value || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 5);
      if (nomes.length < 2) { avisoPrivado("Suspeitos: escreva pelo menos 2 nomes separados por vírgula."); return; }
      S.config.suspeitos_opcoes = nomes;
      estado.votosSuspeitos = {};
      estado.suspeitosAtivo = true;
      estado.suspeitosForm = false;
      salvar(); renderCena();
      mensagemSistema(`Suspeitos do chat: quem é o culpado? Vote pelo nome ou número — ${nomes.map((n, i) => `${i + 1} ${n}`).join(" · ")}`);
    }
    if (b.dataset.acao === "suspeitos-encerrar") { encerrarSuspeitos(); renderCena(); }
    if (b.dataset.acao === "suspeitos-limpar") {
      estado.suspeitosAtivo = false; estado.votosSuspeitos = {};
      S.config.suspeitos_opcoes = []; salvar(); renderCena();
    }
  }));
}

/* ---------- vertical: Instagram ---------- */
function renderVertical(destino) {
  const guias = S.config.guias_zona_morta;
  $("#palco").innerHTML = `<div class="cena"><div class="vertical-wrap">
    <div class="quadro-vertical" id="quadroVertical">
      <canvas id="canvasCorte" width="1080" height="1920"></canvas>
      ${guias ? `
        <div class="zona-guia" style="top:0;left:0;right:0;height:12%">zona morta · topo</div>
        <div class="zona-guia" style="bottom:0;left:0;right:0;height:22%">zona morta · legenda</div>
        <div class="zona-guia" style="top:12%;right:0;width:16%;bottom:22%">botões</div>` : ""}
    </div>
    <div class="cortes-lista">
      <h3 style="color:var(--laranja);margin-top:0">Instagram · cortes prontos</h3>
      <p style="color:var(--muted);font-size:13px">Vertical 9:16, câmera e acontecimento só na zona livre. Cortes automáticos em Jogo, Pôquer e React; tecla <strong>C</strong> marca na hora.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button data-acao="camera">Ligar câmera</button>
        <button data-acao="captura">Capturar tela</button>
        <button id="btnGravarCorte" class="primario">${estado.gravando ? "Parar gravação" : "Gravar corte"}</button>
        <button id="btnGuias">${guias ? "Esconder guias" : "Mostrar guias"}</button>
        <button id="btnInverter">Inverter câmera/tela</button>
      </div>
      <div id="listaCortes">${listaCortesHtml()}</div>
      <details><summary>Avançado</summary>
        <label style="display:flex;justify-content:space-between;margin-top:8px">Sensibilidade do corte automático
          <input type="number" min="1" max="10" id="sensCorte" value="${S.config.sensibilidade_corte}" style="width:70px"></label>
        <p style="color:var(--muted);font-size:13px">Velocidades 1x/2x/4x/8x/16x (timelapse sem áudio), para sozinho em 3:00, legenda automática com .srt — a Muninn escolhe sozinha.</p>
      </details>
    </div>
  </div></div>`;
  ligarAcoesPalco();
  $("#btnGuias").addEventListener("click", () => { S.config.guias_zona_morta = !S.config.guias_zona_morta; salvar(); renderCena(); });
  $("#btnInverter").addEventListener("click", () => { S.config.inverter_corte = !S.config.inverter_corte; salvar(); });
  $("#sensCorte")?.addEventListener("change", (e) => { S.config.sensibilidade_corte = Number(e.target.value) || 5; salvar(); });
  $("#btnGravarCorte").addEventListener("click", () => alternarGravacao(destino));
  desenharVertical(destino);
}

function listaCortesHtml() {
  if (!S.cortes.length) return `<p style="color:var(--muted)">nenhum corte ainda — eles aparecem aqui prontos</p>`;
  return S.cortes.slice().reverse().map((c) => `<div class="corte-item">
    <strong>${esc(c.titulo)}</strong><br><span style="color:var(--muted);font-size:13px">${esc(c.destino)} · ${esc(c.quando)} · ${esc(c.origem)}</span>
    ${c.url ? `<br><a href="${c.url}" download="${esc(c.titulo)}.webm" style="color:var(--laranja)">baixar corte</a>` : ""}
  </div>`).join("");
}

function desenharVertical(destino) {
  const canvas = $("#canvasCorte");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const cam = document.createElement("video"); cam.muted = true; cam.playsInline = true;
  const tela = document.createElement("video"); tela.muted = true; tela.playsInline = true;
  if (estado.streamCamera) { cam.srcObject = estado.streamCamera; cam.play().catch(() => {}); }
  if (estado.streamTela) { tela.srcObject = estado.streamTela; tela.play().catch(() => {}); }
  // Zona livre do Instagram (igual à web): margens esq. 4%, dir. 17%,
  // topo 13%, base 25%. Câmera em cima, acontecimento embaixo.
  const x = 1080 * 0.04, larguraLivre = 1080 * 0.79;
  const topo = 1920 * 0.13, alturaLivre = 1920 * 0.62;
  const alturaCam = alturaLivre * 0.37, gap = 1920 * 0.016;
  const alturaAcontecimento = alturaLivre - alturaCam - gap;
  (function quadro() {
    if (!document.body.contains(canvas)) return;
    const o = S.config.overlay;
    const fundo = ctx.createRadialGradient(200, 0, 50, 540, 960, 1500);
    fundo.addColorStop(0, o.accent + "66"); fundo.addColorStop(0.55, "#0d0b16"); fundo.addColorStop(1, o.accent2 + "55");
    ctx.fillStyle = fundo; ctx.fillRect(0, 0, 1080, 1920);
    // zonas mortas ficam com o fundo do tema (blur em tela cheia
    // a 60fps fritava a CPU do notebook)
    const cima = S.config.inverter_corte ? tela : cam;
    const baixo = S.config.inverter_corte ? cam : tela;
    const desenha = (v, y, h, rotulo, etiqueta, borda) => {
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x, y, larguraLivre, h, 38); ctx.clip();
      if (v.videoWidth) {
        const escala = Math.max(larguraLivre / v.videoWidth, h / v.videoHeight);
        const w = v.videoWidth * escala, hh = v.videoHeight * escala;
        if (v === cam && o.espelhar) { ctx.translate(x + larguraLivre, 0); ctx.scale(-1, 1); ctx.drawImage(v, 0, y + (h - hh) / 2, w, hh); }
        else ctx.drawImage(v, x + (larguraLivre - w) / 2, y + (h - hh) / 2, w, hh);
      } else {
        ctx.fillStyle = "#16141f"; ctx.fillRect(x, y, larguraLivre, h);
        ctx.fillStyle = "#a49fc0"; ctx.font = "700 42px system-ui"; ctx.textAlign = "center";
        ctx.fillText(rotulo, x + larguraLivre / 2, y + h / 2);
      }
      ctx.restore();
      ctx.strokeStyle = borda; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(x, y, larguraLivre, h, 38); ctx.stroke();
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      const tw = ctx.measureText(etiqueta).width + 36;
      ctx.beginPath(); ctx.roundRect(x + 18, y + 18, tw, 52, 14); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "800 34px system-ui"; ctx.textAlign = "left";
      ctx.fillText(etiqueta, x + 36, y + 55);
    };
    desenha(cima, topo, alturaCam, S.config.inverter_corte ? "acontecimento" : "câmera",
      S.config.inverter_corte ? "ACONTECIMENTO" : "VOCÊ", o.accent);
    desenha(baixo, topo + alturaCam + gap, alturaAcontecimento, S.config.inverter_corte ? "câmera" : "acontecimento",
      S.config.inverter_corte ? "VOCÊ" : "ACONTECIMENTO", "rgba(255,255,255,0.35)");
    setTimeout(quadro, RegrasMuninn.intervalosPorNivel(estado.saude.nivel).previaVerticalMs); // prévia leve; saúde do PC espaça mais se precisar
  })();
}

function alternarGravacao(destino) {
  if (estado.gravando) { estado.gravando.stop(); return; }
  const canvas = $("#canvasCorte");
  if (!canvas || !window.MediaRecorder) { mensagemSistema("Gravação não suportada neste ambiente."); return; }
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
  const pedacos = [];
  rec.ondataavailable = (e) => pedacos.push(e.data);
  rec.onstop = () => {
    estado.gravando = null;
    const url = URL.createObjectURL(new Blob(pedacos, { type: "video/webm" }));
    S.cortes.push({ titulo: `corte-${new Date().toLocaleTimeString("pt-BR")}`, destino, origem: "gravação manual", quando: new Date().toLocaleString("pt-BR"), url });
    while (S.cortes.length > 30) { const velho = S.cortes.shift(); if (velho?.url) URL.revokeObjectURL(velho.url); }
    salvar(); renderCena();
  };
  estado.gravando = rec;
  rec.start();
  setTimeout(() => { if (estado.gravando === rec) rec.stop(); }, 180000); // para sozinho em 3:00
  const btn = $("#btnGravarCorte");
  if (btn) btn.textContent = "Parar gravação";
}

function marcarCorte(origem = "marcador manual (tecla C)") {
  S.cortes.push({ titulo: `corte-${new Date().toLocaleTimeString("pt-BR")}`, destino: "instagram", origem, quando: new Date().toLocaleString("pt-BR") });
  if (S.cortes.length > 30) S.cortes.splice(0, S.cortes.length - 30);
  salvar();
  mensagemSistema("Corte marcado — a Muninn prepara o vertical sozinha.");
  if (estado.cena === "insta") renderCena();
}
document.addEventListener("keydown", (e) => {
  if ((e.key === "c" || e.key === "C") && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) marcarCorte();
  const n = Number(e.key);
  if (estado.cena === "poker" && n >= 1 && n <= S.config.mesas_grade) { estado.mesaFoco = n - 1; renderCena(); }
});

/* ---------- chat, comandos, alertas ---------- */
function registrarPessoa(nome) {
  const hoje = Math.floor(Date.now() / 86400000);
  const existente = S.pessoas[nome];
  // retorno = já tinha histórico antes desta live (quem assiste calado
  // sem aparecer no chat não é inventado)
  estado.ultimoRegistro = {
    nome, novo: !existente,
    retorno: !!existente && (existente.lives > 0 || existente.mensagens > 0 || existente.ultima < hoje),
    lives: existente ? existente.lives : 0,
  };
  if (!existente) {
    S.pessoas[nome] = { nome, lives: 0, minutos: 0, mensagens: 0, doado: 0, cortes: 0, primeira: hoje, ultima: hoje };
  }
  S.pessoas[nome].ultima = hoje;
  if (estado.aoVivo && !estado.pessoasNestaLive.has(nome)) {
    estado.pessoasNestaLive.add(nome);
    S.pessoas[nome].lives += 1;
    estado.entradas = estado.pessoasNestaLive.size;
    estado.pico = Math.max(estado.pico, estado.pessoasNestaLive.size);
  }
  return S.pessoas[nome];
}

function mensagemSistema(texto) { adicionarMensagem("Muninn Live", texto, "sistema"); }
/* Aviso só pra ele: fica no chat lateral privado, nunca no palco. */
function avisoPrivado(texto) {
  const el = $("#avisoPrivado");
  if (!el) return;
  el.textContent = texto;
  el.classList.remove("oculto");
  clearTimeout(avisoPrivado._t);
  avisoPrivado._t = setTimeout(() => el.classList.add("oculto"), 14000);
}

function adicionarMensagem(autor, texto, tipo = "", plataforma = "Kick") {
  estado.mensagens.push({ autor, texto, tipo, plataforma });
  if (estado.mensagens.length > 200) estado.mensagens.splice(0, estado.mensagens.length - 200);
  const caixa = $("#chatMensagens");
  const div = document.createElement("div");
  div.className = `msg ${tipo}`;
  div.innerHTML = `<span class="plat">${esc(plataforma)}</span><span class="autor">${esc(autor)}</span> ${esc(texto)}`;
  caixa.appendChild(div);
  while (caixa.children.length > 100) caixa.firstChild.remove();
  caixa.scrollTop = caixa.scrollHeight;
  document.querySelectorAll(".chat-mini").forEach((el) => { el.outerHTML = chatMini(); });
}

function respostaComando(texto) {
  const cmd = texto.trim().split(/\s+/)[0].toLowerCase();
  const cfg = S.config;
  switch (cmd) {
    case "!instagram": return `Segue lá no Instagram: @${cfg.instagram}`;
    case "!pix": return cfg.chave_pix ? `Pix para apoiar a live: ${cfg.chave_pix}` : "A chave Pix ainda não foi configurada.";
    case "!horario": return cfg.horario_lives ? `Horário das lives: ${cfg.horario_lives}` : "O horário das lives ainda não foi definido.";
    case "!uptime": { const u = uptimeSegundos(); return u == null ? "A live ainda não começou." : `A live está no ar há ${fmtTempo(u)}.`; }
    case "!comandos": return "Comandos: !instagram !pix !horario !uptime !comandos";
    default: return null;
  }
}

function cumprimentar(nome, info) {
  estado.boasVindasFeitas.add(nome);
  estado.ultimaBoasVindas = Date.now();
  const texto = RegrasMuninn.textoBoasVindas(nome, info);
  mensagemSistema(texto);
  if (estado.semMic || estado.cena === "pausa") mostrarRespostaMuninn(nome, "chegou na live", texto);
}
function tentarBoasVindas(nome, info) {
  const pode = RegrasMuninn.podeDarBoasVindas({
    ligado: S.config.boas_vindas, nome, agora: Date.now(),
    banido: S.banidos.some((b) => b.nome === nome),
    jaCumprimentado: estado.boasVindasFeitas.has(nome),
    ultimaBoasVindas: estado.ultimaBoasVindas,
  });
  if (pode) { cumprimentar(nome, info); return; }
  // anti-spam: quem chegou junto espera na fila curta, uma vez por live
  if (S.config.boas_vindas && !estado.boasVindasFeitas.has(nome) && !/^você/i.test(nome)
      && !S.banidos.some((b) => b.nome === nome)
      && !estado.filaBoasVindas.some((f) => f.nome === nome)
      && estado.filaBoasVindas.length < 5) {
    estado.filaBoasVindas.push({ nome, info });
  }
}
function processarFilaBoasVindas() {
  if (!estado.filaBoasVindas.length) return;
  if (Date.now() - estado.ultimaBoasVindas < 20000) return;
  const proximo = estado.filaBoasVindas.shift();
  if (proximo && !estado.boasVindasFeitas.has(proximo.nome)) cumprimentar(proximo.nome, proximo.info);
}
function contextoRespostas() {
  const jogo = estado.cena === "poker" ? "pôquer"
    : estado.cena === "react" ? "React"
    : estado.cena === "vibecode" ? "Vibe Code"
    : S.config.nome_jogo || "a live";
  return { instagram: S.config.instagram, horario: S.config.horario_lives, pix: S.config.chave_pix, jogo };
}

function receberMensagem(autor, texto, plataforma = "Kick") {
  const pessoa = registrarPessoa(autor);
  const registro = estado.ultimoRegistro;
  pessoa.mensagens += 1;
  if (!/^você/i.test(autor)) {
    estado.contagemChatLive[autor] = (estado.contagemChatLive[autor] || 0) + 1;
    estado.marcasChat.push(Date.now());
    if (estado.marcasChat.length > 300) estado.marcasChat.splice(0, estado.marcasChat.length - 300);
  }
  if (texto.includes("?")) estado.perguntas += 1;
  adicionarMensagem(autor, texto, "", plataforma);
  if (registro && registro.nome === autor) tentarBoasVindas(autor, registro);
  // Suspeitos do chat: voto conta e não polui curadoria/respostas
  if (estado.suspeitosAtivo && S.config.suspeitos_opcoes.length) {
    const voto = RegrasMuninn.votoSuspeito(texto, S.config.suspeitos_opcoes);
    if (voto != null) {
      estado.votosSuspeitos[autor] = voto; // 1 voto por pessoa; de novo troca
      atualizarPlacarSuspeitos();
      salvar();
      return;
    }
  }
  // pergunta repetida conhecida: responde sozinha (com cooldown) e
  // não sobe pra curadoria; pergunta nova continua indo pra Muninn
  const ehComando = texto.trim().startsWith("!");
  let respondeuAutomatico = false;
  if (!ehComando && S.config.respostas_auto) {
    const freq = RegrasMuninn.respostaFrequente(texto, contextoRespostas(), S.config.respostas_personalizadas);
    if (freq && RegrasMuninn.podeResponderAutomatico({
      ligado: true, agora: Date.now(), ultimaGlobal: estado.ultimaRespostaAuto,
      ultimaDaCategoria: estado.cooldownRespostas[freq.id] || 0,
    })) {
      estado.cooldownRespostas[freq.id] = Date.now();
      estado.ultimaRespostaAuto = Date.now();
      respondeuAutomatico = true;
      setTimeout(() => {
        adicionarMensagem("Muninn Live", freq.resposta, "sistema");
        if (estado.semMic || estado.cena === "pausa") mostrarRespostaMuninn(autor, texto, freq.resposta);
      }, 400);
    } else if (freq) {
      respondeuAutomatico = true; // repetida em cooldown: não enche a fila
    }
  }
  // curadoria: pergunta/menção sobe para a fila da Muninn; spam/link não
  const limpo = !/https?:\/\/|www\./i.test(texto) && texto.trim().length >= 3;
  if (!respondeuAutomatico && limpo && (texto.includes("?") || /muninn/i.test(texto))) {
    estado.filaMuninn.push({ autor, texto });
    if (estado.filaMuninn.length > 20) estado.filaMuninn.splice(0, estado.filaMuninn.length - 20);
    renderFila();
  }
  if (S.config.comandos_ligados) {
    const cmd = texto.trim().split(/\s+/)[0].toLowerCase();
    const resposta = respostaComando(texto);
    if (resposta && Date.now() - (estado.cooldowns[cmd] || 0) >= 10000) {
      estado.cooldowns[cmd] = Date.now();
      setTimeout(() => {
        adicionarMensagem("Muninn Live", resposta, "sistema");
        if (estado.semMic || estado.cena === "pausa") mostrarRespostaMuninn(autor, texto, resposta);
      }, 400);
    }
  }
  salvar();
}

function placarSuspeitosHtml() {
  const opcoes = S.config.suspeitos_opcoes || [];
  if (!opcoes.length) return "";
  const placar = RegrasMuninn.placarSuspeitos(opcoes, estado.votosSuspeitos);
  const total = placar.reduce((a, b) => a + b.votos, 0);
  return `<div class="placar-suspeitos" id="placarSuspeitos">
    <div class="placar-titulo">Quem é o culpado? ${estado.suspeitosAtivo ? "· vote pelo nome ou número" : "· votação encerrada"}</div>
    ${placar.map((p, i) => `<div class="placar-linha"><span>${i + 1}. ${esc(p.nome)}</span>
      <span class="placar-barra"><span style="width:${p.percentual}%"></span></span>
      <strong>${p.percentual}%</strong></div>`).join("")}
    <div class="placar-total">${total} voto${total === 1 ? "" : "s"}</div>
  </div>`;
}
function atualizarPlacarSuspeitos() {
  const el = $("#placarSuspeitos");
  if (el) el.outerHTML = placarSuspeitosHtml();
}
function encerrarSuspeitos() {
  if (!estado.suspeitosAtivo) return;
  estado.suspeitosAtivo = false;
  const placar = RegrasMuninn.placarSuspeitos(S.config.suspeitos_opcoes, estado.votosSuspeitos);
  const total = placar.reduce((a, b) => a + b.votos, 0);
  if (total > 0) {
    const vencedor = placar.slice().sort((a, b) => b.votos - a.votos)[0];
    mensagemSistema(`Suspeitos: o chat acha que foi ${vencedor.nome}, com ${vencedor.percentual}% dos ${total} votos.`);
  } else {
    mensagemSistema("Suspeitos: votação encerrada sem votos.");
  }
  atualizarPlacarSuspeitos();
}
function atualizarTermometroChat() {
  const agora = Date.now();
  estado.marcasChat = estado.marcasChat.filter((t) => agora - t < 60000);
  const t = RegrasMuninn.nivelTermometroChat(estado.marcasChat, agora);
  const el = $("#termometroChat");
  if (el) {
    const texto = `chat ${t.rotulo}${t.porMinuto ? ` · ${t.porMinuto}/min` : ""}`;
    if (el.textContent !== texto) el.textContent = texto;
    el.className = `selo termometro-${t.nivel}`;
    el.title = "Termômetro do chat: ritmo real de mensagens (só você vê)";
  }
  if (RegrasMuninn.podeAvisarPedirFollow({
    aoVivo: estado.aoVivo, nivel: t.nivel, cena: estado.cena,
    agora, ultimoAviso: estado.ultimoAvisoFollow,
  })) {
    estado.ultimoAvisoFollow = agora;
    avisoPrivado(`Chat ${t.rotulo} (${t.porMinuto} msgs/min) — hora boa de pedir o follow e o @ do Instagram.`);
  }
}
setInterval(atualizarTermometroChat, 1000);

function renderFila() {
  const el = $("#filaMuninn");
  const mostrar = estado.semMic || estado.cena === "pausa" || estado.silencioAtivo;
  el.classList.toggle("oculto", !mostrar || !estado.filaMuninn.length);
  el.innerHTML = `<strong style="color:var(--laranja)">${estado.silencioAtivo && !estado.semMic && estado.cena !== "pausa"
    ? "Silêncio na live — Muninn pode puxar assunto:"
    : "Melhores comentários pra Muninn ler (clique para mostrar no palco):"}</strong><br>` +
    estado.filaMuninn.slice(-5).map((m, i) =>
      `<button class="fila-item" data-fila="${estado.filaMuninn.length - Math.min(5, estado.filaMuninn.length) + i}">${esc(m.autor)}: ${esc(m.texto)}</button>`).join("");
  el.querySelectorAll("[data-fila]").forEach((b) => b.addEventListener("click", () => {
    const m = estado.filaMuninn[Number(b.dataset.fila)];
    if (m) mostrarRespostaMuninn(m.autor, m.texto, m.sistema ? "Puxando assunto com o chat 🎙" : "Respondendo ao vivo 🎙");
  }));
}

$("#chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const texto = $("#chatEntrada").value.trim();
  if (!texto) return;
  $("#chatEntrada").value = "";
  receberMensagem("você (teste)", texto);
});

function mostrarAlerta(texto) {
  estado.alertasContagem += 1;
  estado.falandoAte = Date.now() + 5000;
  const faixa = $("#alertaFaixa");
  faixa.innerHTML = `${avatarMuninn("avatar-alerta")}<span>${esc(texto)}</span>`;
  faixa.classList.remove("oculto");
  atualizarAvatarFalando();
  clearTimeout(mostrarAlerta._t);
  mostrarAlerta._t = setTimeout(() => {
    faixa.classList.add("oculto");
    atualizarAvatarFalando();
  }, 5000);
}

const TEXTOS_ALERTA = {
  seguidor: (q) => `${q} começou a seguir!`,
  inscricao: (q) => `${q} se inscreveu!`,
  doacao: (q, d) => `${q} doou ${d}!`,
  raid: (q, d) => `${q} chegou de raid com ${d}!`,
};
const NOTAS_ALERTA = {
  seguidor: [880, 1174.66],
  inscricao: [659.25, 880, 1318.51],
  doacao: [1046.5, 1318.51, 1567.98, 2093],
  raid: [523.25, 659.25, 783.99, 1046.5],
};
function tocarSomAlerta(evento) {
  if (!S.alertas.som) return;
  garantirAudio();
  const ctx = estado.audioCtx;
  if (!ctx) return;
  const volume = Math.max(0, Math.min(100, S.alertas.volume_som ?? 70)) / 100 * 0.5;
  if (!volume) return;
  const notas = NOTAS_ALERTA[evento] || NOTAS_ALERTA.seguidor;
  notas.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = ctx.currentTime + i * 0.11;
    ganho.gain.setValueAtTime(0, t);
    ganho.gain.linearRampToValueAtTime(volume, t + 0.02);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.connect(ganho);
    ganho.connect(ctx.destination); // audível para ele
    if (estado.ganhosLive) ganho.connect(estado.ganhosLive.saida); // e na live
    osc.start(t);
    osc.stop(t + 0.5);
  });
}
function voarCorvo() {
  if (S.alertas.corvo === false) return;
  estado.corvoInicio = Date.now();
  const el = $("#corvoAlerta");
  if (!el) return;
  el.classList.remove("voando");
  void el.offsetWidth; // reinicia a animação
  el.classList.add("voando");
  clearTimeout(voarCorvo._t);
  voarCorvo._t = setTimeout(() => el.classList.remove("voando"), RegrasMuninn.CORVO_DURACAO_MS + 100);
}
function dispararAlerta(evento, quem, detalhe = "") {
  if (S.alertas[evento] === false) return;
  tocarSomAlerta(evento);
  voarCorvo();
  mostrarAlerta(TEXTOS_ALERTA[evento](quem, detalhe));
  adicionarMensagem("Muninn Live", TEXTOS_ALERTA[evento](quem, detalhe), "sistema", "Kick");
}


/* ---------- verificação do Início, live, fim e resumo ---------- */
function configValida() {
  const c = S.config;
  return [2, 4, 6, 8].includes(c.mesas_grade) && c.meta_objetivo > 0
    && c.sensibilidade_corte >= 1 && c.sensibilidade_corte <= 10;
}
async function verificarEComecar() {
  const area = $("#verifArea");
  if (!area) return;
  const token = ++estado.verifToken;
  area.innerHTML = `<p style="color:var(--muted)">verificando câmera, microfone, transmissão e configurações…</p>`;
  const cameraOk = await ligarCamera();
  if (token !== estado.verifToken || estado.cena !== "inicio") return;
  const trans = await consultarTransmissao();
  if (token !== estado.verifToken || estado.cena !== "inicio") return;
  const transOk = !!(trans && trans.chave_guardada && trans.ffmpeg_pronto);
  const itens = [
    { nome: "Câmera", estado: cameraOk ? "ok" : "falha", detalhe: cameraOk ? "webcam pronta" : "câmera não liberada" },
    { nome: "Microfone", estado: estado.micPronto ? "ok" : "falha", detalhe: estado.micPronto ? "microfone pronto" : "microfone não liberado" },
    { nome: "Transmissão Kick", estado: transOk ? "ok" : "falha",
      detalhe: transOk ? "chave no cofre e motor prontos — transmite sem OBS"
        : !trans ? "não consegui falar com o programa — feche e abra de novo; depois confira em Ajustes → Transmissão"
        : [!trans.chave_guardada && "guardar a chave", !trans.ffmpeg_pronto && "baixar o motor"].filter(Boolean).join(" e ")
          .replace(/^/, "falta ") + " em Ajustes → Transmissão" },
    { nome: "Configurações", estado: configValida() ? "ok" : "falha", detalhe: configValida() ? "tudo válido" : "configuração inválida — confira em Ajustes" },
  ];
  const critica = itens.some((i) => i.estado === "falha");
  area.innerHTML = `<div class="cartao" style="margin-top:16px;max-width:480px">
    <h3>Verificação</h3>
    ${itens.map((i) => `<div class="item-check"><span>${i.nome}</span><span class="${i.estado}">${esc(i.detalhe)}</span></div>`).join("")}
    ${critica
      ? `<p class="falha">Problema crítico — largada segurada.</p>
         ${!transOk ? `<button data-verif="ajustes" class="primario">Abrir Ajustes → Transmissão</button>` : ""}
         <button data-verif="refazer">Corrigir e refazer</button>
         <button data-verif="mesmo-assim">Começar mesmo assim (teste, sem transmitir)</button>`
      : `<p class="ok">Tudo certo. Indo para a cena Câmera em <strong id="contaVerif">3</strong>…</p>
         <button data-verif="agora" class="primario">Ir agora</button>
         <button data-verif="ficar">Ficar no Início</button>`}
  </div>`;
  area.querySelectorAll("[data-verif]").forEach((b) => b.addEventListener("click", () => {
    clearTimeout(estado.timerVerif); estado.timerVerif = null;
    if (b.dataset.verif === "ajustes") abrirPainel("ajustes");
    if (b.dataset.verif === "refazer") verificarEComecar();
    if (b.dataset.verif === "mesmo-assim") { entrarAoVivo(true); trocarCena("camera"); }
    if (b.dataset.verif === "agora") { entrarAoVivo(false); trocarCena("camera"); }
  }));
  if (!critica) {
    let n = 3;
    const conta = () => {
      const el = $("#contaVerif");
      if (!el) return;
      el.textContent = n;
      if (n-- <= 0) { entrarAoVivo(false); trocarCena("camera"); return; }
      estado.timerVerif = setTimeout(conta, 1000);
    };
    conta();
  }
}

async function entrarAoVivo(modoTeste = false) {
  if (estado.aoVivo) return;
  estado.aoVivo = true;
  estado.inicioLive = Date.now();
  estado.entradas = 0; estado.saidas = 0; estado.pico = 0; estado.pessoasNestaLive = new Set();
  estado.alertasContagem = 0; estado.perguntas = 0;
  estado.boasVindasFeitas = new Set(); estado.filaBoasVindas = [];
  estado.contagemChatLive = {}; estado.marcasChat = []; estado.ultimoAvisoFollow = 0;
  estado.ultimoSomMic = Date.now(); encerrarSilencio();
  atualizarBotaoLive();
  if (modoTeste) {
    mensagemSistema("Modo teste: fora do ar, nada está sendo transmitido para a Kick.");
    return;
  }
  const r = await iniciarTransmissao();
  atualizarBotaoLive();
  if (r.ok) mensagemSistema("Transmitindo para a Kick, sem OBS.");
  else mensagemSistema(`Não transmitiu (${r.motivo}). Você está em modo teste, fora do ar.`);
}
function encerrarLive() {
  if (!estado.aoVivo) return;
  const resumo = {
    duracao: uptimeSegundos() || 0, entradas: estado.entradas, saidas: estado.saidas,
    pico: estado.pico, mensagens: estado.mensagens.length, perguntas: estado.perguntas,
    alertas: estado.alertasContagem, quando: new Date().toLocaleString("pt-BR"),
  };
  estado.pessoasNestaLive.forEach((nome) => {
    if (S.pessoas[nome]) S.pessoas[nome].minutos += Math.round(resumo.duracao / 60);
  });
  S.historico.push(resumo); if (S.historico.length > 30) S.historico.splice(0, S.historico.length - 30);
  salvar();
  pararTransmissao();
  estado.aoVivo = false; estado.inicioLive = null;
  atualizarBotaoLive();
  mostrarResumo(resumo);
}
function atualizarBotaoLive() {
  const selo = $("#seloEstado");
  selo.textContent = estado.transmitindo ? "AO VIVO · Kick" : estado.aoVivo ? "teste · fora do ar" : "fora do ar";
  selo.classList.toggle("ao-vivo", estado.transmitindo);
  $("#btnLive").textContent = estado.aoVivo ? "Encerrar live" : "Entrar ao vivo";
}
$("#btnLive").addEventListener("click", () => estado.aoVivo ? encerrarLive() : trocarCena("inicio"));

function iniciarContagemFim() {
  let n = 60;
  clearInterval(estado.timerFim);
  estado.timerFim = setInterval(() => {
    const el = $("#contagemFim");
    if (!el || estado.cena !== "fim") { clearInterval(estado.timerFim); estado.timerFim = null; return; }
    el.textContent = --n;
    if (n <= 0) {
      clearInterval(estado.timerFim); estado.timerFim = null;
      if (estado.aoVivo) encerrarLive(); else trocarCena("inicio");
    }
  }, 1000);
}

function mostrarResumo(r) {
  estado.ultimoResumo = r;
  const retencao = r.entradas ? Math.round((r.entradas - r.saidas) * 100 / r.entradas) : 0;
  const carta = RegrasMuninn.dadosCarta(r, S.pessoas, estado.contagemChatLive, S.cortes);
  $("#palco").innerHTML = `<div class="cena" style="align-items:center;justify-content:center">
    <div class="cartao" style="width:min(520px,92%)">
      <h3>Resumo da live</h3>
      <table>
        <tr><td>Duração</td><td>${fmtTempo(r.duracao)}</td></tr>
        <tr><td>Entradas / saídas</td><td>${r.entradas} / ${r.saidas}</td></tr>
        <tr><td>Retenção</td><td>${retencao}%</td></tr>
        <tr><td>Pico no chat</td><td>${r.pico}</td></tr>
        <tr><td>Mensagens / perguntas</td><td>${r.mensagens} / ${r.perguntas}</td></tr>
        <tr><td>Alertas</td><td>${r.alertas}</td></tr>
      </table>
      <p style="color:var(--muted);font-size:13px">Sem a Kick conectada, mede participantes do chat do estúdio, não espectadores reais.</p>
      <div class="carta-muninn" id="cartaMuninn">
        <div class="carta-topo">${avatarMuninn("avatar-carta")}<div>
          <strong>Carta da Muninn</strong>
          <div style="color:var(--muted);font-size:13px">${esc(r.quando || "")} · live de ${fmtTempo(r.duracao)}</div>
        </div></div>
        ${carta.melhorMomento ? `<p><span class="carta-rotulo">Melhor momento</span><br>${esc(carta.melhorMomento)}</p>` : ""}
        ${carta.mvp ? `<p><span class="carta-rotulo">MVP do chat</span><br>${esc(carta.mvp.nome)} · ${carta.mvp.mensagens} mensagens</p>` : ""}
        <p>Obrigada a quem colou, comentou e ficou até o fim. Amanhã tem mais — segue o canal e o @${esc(S.config.instagram)} pra não perder. 🐦‍⬛</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button id="btnBaixarCarta" class="primario">Baixar carta (imagem)</button>
          <button id="btnCompartilharCarta">Compartilhar</button>
        </div>
      </div>
      <button onclick="trocarCena('inicio')">Voltar ao Início</button>
    </div></div>`;
  $("#btnBaixarCarta")?.addEventListener("click", () => baixarCarta(r, carta));
  $("#btnCompartilharCarta")?.addEventListener("click", () => compartilharCarta(r, carta));
}
function desenharCarta(r, carta) {
  const W = 1080, H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const o = S.config.overlay;
  const fundo = ctx.createRadialGradient(200, 0, 80, W / 2, H / 2, 1100);
  fundo.addColorStop(0, o.accent + "88"); fundo.addColorStop(0.55, "#14100d"); fundo.addColorStop(1, o.accent2 + "77");
  ctx.fillStyle = fundo; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = o.accent; ctx.lineWidth = 6;
  rr(ctx, 36, 36, W - 72, H - 72, 36); ctx.stroke();
  if (imgLogoLive.complete) {
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, 230, 130, 0, 7); ctx.clip();
    ctx.drawImage(imgLogoLive, W / 2 - 130, 100, 260, 260); ctx.restore();
    ctx.strokeStyle = o.accent; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(W / 2, 230, 130, 0, 7); ctx.stroke();
  }
  ctx.textAlign = "center"; ctx.fillStyle = "#fff";
  ctx.font = "800 84px system-ui"; ctx.fillText("Carta da Muninn", W / 2, 470);
  ctx.font = "600 40px system-ui"; ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText(`live de ${fmtTempo(r.duracao)} · ${r.quando || ""}`, W / 2, 535);
  let y = 650;
  const bloco = (rotulo, texto) => {
    ctx.fillStyle = o.accent; ctx.font = "800 36px system-ui";
    ctx.fillText(rotulo.toUpperCase(), W / 2, y); y += 58;
    ctx.fillStyle = "#fff"; ctx.font = "700 46px system-ui";
    ctx.fillText(textoCortado(ctx, texto, W - 180), W / 2, y); y += 105;
  };
  if (carta.melhorMomento) bloco("Melhor momento", carta.melhorMomento);
  if (carta.mvp) bloco("MVP do chat", `${carta.mvp.nome} · ${carta.mvp.mensagens} mensagens`);
  bloco("A live em números", `${r.entradas} entradas · pico de ${r.pico} no chat · ${r.mensagens} mensagens`);
  ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.font = "600 42px system-ui";
  ctx.fillText("Obrigada a quem colou e ficou até o fim.", W / 2, H - 210);
  ctx.fillText(`Segue o canal e o @${S.config.instagram}`, W / 2, H - 145);
  return canvas;
}
function baixarCarta(r, carta) {
  desenharCarta(r, carta).toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "carta-da-muninn.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, "image/png");
}
async function compartilharCarta(r, carta) {
  const canvas = desenharCarta(r, carta);
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) return;
  const arquivo = new File([blob], "carta-da-muninn.png", { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo], title: "Carta da Muninn" }); return; }
    catch { /* cancelou: cai pro download */ }
  }
  baixarCarta(r, carta);
}

/* ---------- transmissão nativa para a Kick (sem OBS) ----------
   A interface compõe SÓ o palco (com o overlay) num canvas, mistura o
   áudio do mixer e manda pedaços WebM para o motor Rust, que codifica
   H.264 CBR (limites da Kick) e empurra para o RTMPS com a chave que
   fica no cofre do Windows. Sem chave/motor, NÃO finge transmitir:
   entra em modo teste, fora do ar, e o selo diz isso. */
const QUALIDADES_LIVE = {
  "1080p60": { largura: 1920, altura: 1080, fps: 60, bitrate_kbps: 8000 },
  "1080p30": { largura: 1920, altura: 1080, fps: 30, bitrate_kbps: 6000 },
  "720p30": { largura: 1280, altura: 720, fps: 30, bitrate_kbps: 3500 },
  "540p30": { largura: 960, altura: 540, fps: 30, bitrate_kbps: 2200 },
};
async function consultarTransmissao() {
  if (!inv) { estado.estadoTransmissao = null; return null; }
  try { estado.estadoTransmissao = await inv("estado_transmissao"); }
  catch { estado.estadoTransmissao = null; }
  return estado.estadoTransmissao;
}

/* Áudio: microfone + captura, ganhos do mixer, analisadores p/ medidores. */
function garantirAudio() {
  if (!estado.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    estado.audioCtx = new Ctx({ sampleRate: 48000 });
    estado.destinoLive = estado.audioCtx.createMediaStreamDestination();
    estado.ganhosLive = {};
    for (const nome of ["microfone", "tela", "muninn", "saida"]) {
      const g = estado.audioCtx.createGain();
      estado.ganhosLive[nome] = g;
    }
    estado.ganhosLive.microfone.connect(estado.ganhosLive.saida);
    estado.ganhosLive.tela.connect(estado.ganhosLive.saida);
    estado.ganhosLive.muninn.connect(estado.ganhosLive.saida);
    estado.ganhosLive.saida.connect(estado.destinoLive);
    estado.fontesAudio = {};
    // fonte silenciosa mantém a trilha de áudio mesmo sem mic/captura
    const osc = estado.audioCtx.createOscillator();
    const g0 = estado.audioCtx.createGain(); g0.gain.value = 0;
    osc.connect(g0); g0.connect(estado.ganhosLive.saida); osc.start();
  }
  if (estado.audioCtx.state === "suspended") estado.audioCtx.resume().catch(() => {});
  ligarFonteAudio("microfone", estado.streamCamera);
  ligarFonteAudio("tela", estado.streamTela);
  atualizarGanhosLive();
  return estado.audioCtx;
}
function ligarFonteAudio(nome, stream) {
  if (!estado.audioCtx || !stream || !stream.getAudioTracks().length) return;
  const chave = `${nome}:${stream.id}`;
  if (estado.fontesAudio[chave]) return;
  try {
    const fonte = estado.audioCtx.createMediaStreamSource(stream);
    const analisador = estado.audioCtx.createAnalyser();
    analisador.fftSize = 2048;
    fonte.connect(analisador);
    fonte.connect(estado.ganhosLive[nome]);
    estado.analisadores[nome] = analisador;
    estado.fontesAudio[chave] = fonte;
  } catch { /* stream sem áudio utilizável */ }
}
function ganhoCanal(id) {
  const c = S.mixer[id];
  return c.mudo ? 0 : c.volume / 100;
}
function atualizarGanhosLive() {
  if (!estado.ganhosLive) return;
  const canalTela = { react: "react", jogo: "jogo", poker: "poker", vibecode: "jogo" }[estado.cena];
  estado.ganhosLive.microfone.gain.value = micMudo() ? 0 : ganhoCanal("microfone");
  // volume inteligente: ganho efetivo abaixa, slider salvo não muda
  estado.ganhosLive.tela.gain.value = canalTela ? ganhoCanal(canalTela) * estado.ducking.fator : 0;
  if (estado.ganhosLive.muninn) estado.ganhosLive.muninn.gain.value = ganhoCanal("muninn");
  estado.ganhosLive.saida.gain.value = ganhoCanal("saida_live");
}
function picoAnalisador(nome) {
  const a = estado.analisadores[nome];
  if (!a) return 0;
  if (!a._dados || a._dados.length !== a.fftSize) a._dados = new Float32Array(a.fftSize);
  const dados = a._dados;
  if (a.getFloatTimeDomainData) a.getFloatTimeDomainData(dados);
  else { const b = new Uint8Array(a.fftSize); a.getByteTimeDomainData(b); b.forEach((v, i) => dados[i] = (v - 128) / 128); }
  let pico = 0;
  for (const v of dados) pico = Math.max(pico, Math.abs(v));
  return pico;
}
function nivelCanal(id) {
  if (id === "microfone") return micMudo() ? 0 : picoAnalisador("microfone") * ganhoCanal("microfone");
  if (id === "muninn") return picoAnalisador("muninn") * ganhoCanal("muninn");
  if (id === "saida_live") {
    const canalTela = { react: "react", jogo: "jogo", poker: "poker", vibecode: "jogo" }[estado.cena] || "jogo";
    return Math.max(micMudo() ? 0 : picoAnalisador("microfone") * ganhoCanal("microfone"),
      picoAnalisador("tela") * ganhoCanal(canalTela) * estado.ducking.fator,
      picoAnalisador("muninn") * ganhoCanal("muninn")) * ganhoCanal("saida_live");
  }
  return picoAnalisador("tela") * ganhoCanal(id) * estado.ducking.fator;
}
/* Vigia leve (4x/s, só com áudio ligado): detector de silêncio e
   volume inteligente. Sem voz sintética — o silêncio só sinaliza
   pra Muninn real puxar assunto; falou, ela cala. */
function encerrarSilencio() {
  if (!estado.silencioAtivo) return;
  estado.silencioAtivo = false;
  estado.filaMuninn = estado.filaMuninn.filter((m) => !m.sistema);
  const faixa = $("#silencioMuninn");
  if (faixa) faixa.classList.add("oculto");
  renderFila();
}
function vigiaAudio() {
  processarFilaBoasVindas();
  if (!estado.audioCtx) return;
  const agora = Date.now();
  const nivelMic = micMudo() ? 0 : picoAnalisador("microfone");
  const vozMuninn = agora < estado.muninnNivelAte || picoAnalisador("muninn") > 0.02;
  if (nivelMic > 0.035) {
    estado.ultimoSomMic = agora;
    encerrarSilencio();
  }
  const fatorAntes = estado.ducking.fator;
  RegrasMuninn.passoDucking(estado.ducking, nivelMic > 0.035 || vozMuninn, agora,
    S.config.volume_inteligente_intensidade, S.config.volume_inteligente);
  if (Math.abs(estado.ducking.fator - fatorAntes) > 0.005) atualizarGanhosLive();
  const deve = RegrasMuninn.silencioDevePuxarAssunto({
    ligado: S.config.silencio_ligado, aoVivo: estado.aoVivo, cena: estado.cena,
    semMic: estado.semMic, micMudo: micMudo(), micPronto: estado.micPronto,
    agora, ultimoSom: estado.ultimoSomMic, limiteSegundos: S.config.silencio_segundos,
  });
  if (deve && !estado.silencioAtivo) {
    estado.silencioAtivo = true;
    if (!estado.filaMuninn.some((m) => m.sistema)) {
      estado.filaMuninn.push({ autor: "Muninn", texto: "Ele ficou quieto — puxa um assunto leve com o chat", sistema: true });
    }
    renderFila();
  }
  if (!deve && estado.silencioAtivo && nivelMic <= 0.035) encerrarSilencio();
  const faixa = $("#silencioMuninn");
  if (faixa) {
    faixa.classList.toggle("oculto", !estado.silencioAtivo);
    if (estado.silencioAtivo) {
      const seg = Math.floor((agora - estado.ultimoSomMic) / 1000);
      const texto = `Silêncio há ${seg}s — Muninn pode puxar assunto`;
      if (faixa.textContent !== texto) faixa.textContent = texto;
    }
  }
}
setInterval(vigiaAudio, 250);

/* Medidores do mixer: reagem em tempo real; vermelho + ESTOUROU no pico. */
function iniciarMedidores() {
  garantirAudio();
  if (estado.medidoresAtivos) return;
  estado.medidoresAtivos = true;
  const clips = {};
  const passo = () => {
    if (!estado.medidoresAtivos || estado.painel !== "mixer") { estado.medidoresAtivos = false; return; }
    garantirAudio();
    document.querySelectorAll("[data-medidor]").forEach((el) => {
      const id = el.dataset.medidor;
      const nivel = Math.min(1.2, nivelCanal(id));
      el.style.width = `${Math.min(100, nivel * 100)}%`;
      el.classList.toggle("quente", nivel > 0.75 && nivel < 0.99);
      el.classList.toggle("estourando", nivel >= 0.99);
      if (nivel >= 0.99) clips[id] = Date.now();
      const clip = document.querySelector(`[data-clip="${id}"]`);
      if (clip) {
        const ativo = clips[id] && Date.now() - clips[id] < 1500;
        clip.textContent = ativo ? "ESTOUROU" : "";
        clip.classList.toggle("ativo", !!ativo);
      }
    });
    atualizarEstadoVozMixer();
    const elDuck = $("#duckingEstado");
    if (elDuck) elDuck.textContent = !S.config.volume_inteligente
      ? "Volume inteligente desligado."
      : estado.ducking.ativo
        ? `Volume inteligente: React/Jogo/Pôquer em ${Math.round(estado.ducking.fator * 100)}% enquanto vocês falam (seu slider não muda).`
        : "Volume inteligente ligado: quando você ou a Muninn falarem, React/Jogo/Pôquer abaixam sozinhos.";
    setTimeout(passo, RegrasMuninn.intervalosPorNivel(estado.saude.nivel).medidoresMs);
  };
  passo();
}

/* Composição do palco para transmissão (só o palco + overlay). */
const imgLogoLive = new Image(); imgLogoLive.src = MUNINN_LOGO;
const imgFullLive = new Image(); imgFullLive.src = MUNINN_FULL;
function videoOculto(nome, stream) {
  const chave = `videoLive_${nome}`;
  if (!estado[chave]) { estado[chave] = document.createElement("video"); estado[chave].muted = true; estado[chave].playsInline = true; }
  const v = estado[chave];
  if (stream && v.srcObject !== stream) { v.srcObject = stream; v.play().catch(() => {}); }
  return v;
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function desenharVideoCover(ctx, v, x, y, w, h, espelhar) {
  if (!v || !v.videoWidth) return false;
  const escala = Math.max(w / v.videoWidth, h / v.videoHeight);
  const vw = v.videoWidth * escala, vh = v.videoHeight * escala;
  ctx.save(); rr(ctx, x, y, w, h, 14); ctx.clip();
  if (espelhar) { ctx.translate(x + w, 0); ctx.scale(-1, 1); ctx.drawImage(v, (w - vw) / 2, y + (h - vh) / 2, vw, vh); }
  else ctx.drawImage(v, x + (w - vw) / 2, y + (h - vh) / 2, vw, vh);
  ctx.restore();
  return true;
}
function desenharVideoContain(ctx, v, x, y, w, h) {
  if (!v || !v.videoWidth) return false;
  const escala = Math.min(w / v.videoWidth, h / v.videoHeight);
  const vw = v.videoWidth * escala, vh = v.videoHeight * escala;
  ctx.drawImage(v, x + (w - vw) / 2, y + (h - vh) / 2, vw, vh);
  return true;
}
function textoCortado(ctx, texto, maxW) {
  let t = String(texto);
  while (t.length > 3 && ctx.measureText(t).width > maxW) t = t.slice(0, -2);
  return t === String(texto) ? t : t + "…";
}
function desenharChatLive(ctx, x, y, w, h, u) {
  const o = S.config.overlay;
  ctx.save(); ctx.globalAlpha = o.opacidade;
  ctx.fillStyle = "rgba(0,0,0,0.5)"; rr(ctx, x, y, w, h, 12 * u); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.lineWidth = 1.5 * u; ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.font = `800 ${27 * u}px system-ui`; ctx.textAlign = "left";
  ctx.fillText("CHAT", x + 20 * u, y + 38 * u);
  ctx.fillStyle = "#34d399"; ctx.beginPath(); ctx.arc(x + w - 26 * u, y + 30 * u, 7 * u, 0, 7); ctx.fill();
  ctx.font = `600 ${29 * u}px system-ui`;
  const msgs = estado.mensagens.slice(-7);
  msgs.forEach((m, i) => {
    const yy = y + h - 24 * u - (msgs.length - 1 - i) * 40 * u;
    ctx.fillStyle = m.autor === "Muninn Live" ? o.accent : o.accent2;
    const nome = textoCortado(ctx, m.autor, w * 0.4);
    ctx.fillText(nome, x + 20 * u, yy);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fillText(textoCortado(ctx, m.texto, w - 40 * u - ctx.measureText(nome).width - 10 * u),
      x + 30 * u + ctx.measureText(nome).width, yy);
  });
  ctx.restore();
}
function desenharWebcamLive(ctx, x, y, w, u) {
  const o = S.config.overlay;
  const h = w * 9 / 16;
  const cam = videoOculto("camera", estado.streamCamera);
  ctx.save(); ctx.globalAlpha = o.opacidade;
  ctx.fillStyle = "rgba(0,0,0,0.7)"; rr(ctx, x, y, w, h, o.radius * u); ctx.fill();
  if (!desenharVideoCover(ctx, cam, x, y, w, h, o.espelhar)) {
    if (imgLogoLive.complete) ctx.drawImage(imgLogoLive, x + w / 2 - 45 * u, y + h / 2 - 80 * u, 90 * u, 90 * u);
    ctx.fillStyle = "#fff"; ctx.font = `700 ${30 * u}px system-ui`; ctx.textAlign = "center";
    ctx.fillText("Câmera desligada", x + w / 2, y + h / 2 + 45 * u);
  }
  ctx.strokeStyle = o.accent; ctx.lineWidth = 3 * u;
  
  rr(ctx, x, y, w, h, o.radius * u); ctx.stroke();
  // @ inteiro embaixo, à esquerda; etiqueta do canal/mic discreta no
  // topo direito, sem tampar o rosto nem sobrepor o Instagram.
  if (o.mostrar_insta) {
    const rotulo = `◎ @${S.config.instagram}`;
    ctx.font = `800 ${23 * u}px system-ui`;
    const tw = ctx.measureText(rotulo).width + 24 * u;
    const bx = x + 12 * u, by = y + h - 44 * u;
    const grad = ctx.createLinearGradient(bx, by, bx + tw, by);
    grad.addColorStop(0, "#833ab4"); grad.addColorStop(0.55, "#fd1d1d"); grad.addColorStop(1, "#fcb045");
    ctx.fillStyle = grad; rr(ctx, bx, by, tw, 34 * u, 17 * u); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.fillText(rotulo, bx + 12 * u, by + 25 * u);
  }
  const mudo = micMudo();
  const etiqueta = `${mudo ? "🔇" : "🎤"} ${o.nome_canal} · ${mudo ? "mudo" : "mic aberto"}`;
  ctx.font = `700 ${20 * u}px system-ui`;
  const ew = ctx.measureText(etiqueta).width + 22 * u;
  const ex = x + w - ew - 10 * u, ey = y + 10 * u;
  ctx.fillStyle = mudo ? "rgba(190,40,40,0.75)" : "rgba(0,0,0,0.55)";
  rr(ctx, ex, ey, ew, 30 * u, 15 * u); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.textAlign = "left";
  ctx.fillText(etiqueta, ex + 11 * u, ey + 21 * u);
  ctx.restore();
  return h;
}
function desenharMetaLive(ctx, x, y, w, u) {
  if (!S.config.meta_ligada) return 0;
  const o = S.config.overlay;
  const h = 62 * u;
  ctx.save(); ctx.globalAlpha = o.opacidade;
  ctx.fillStyle = "rgba(0,0,0,0.55)"; rr(ctx, x, y, w, h, 10 * u); ctx.fill();
  ctx.strokeStyle = o.accent + "66"; ctx.lineWidth = 1.5 * u; ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.font = `700 ${24 * u}px system-ui`; ctx.textAlign = "left";
  ctx.fillText(textoCortado(ctx, `★ Meta de seguidores no Instagram ${S.config.meta_atual}/${S.config.meta_objetivo}`, w - 30 * u), x + 15 * u, y + 30 * u);
  ctx.fillStyle = "rgba(255,255,255,0.15)"; rr(ctx, x + 15 * u, y + 42 * u, w - 30 * u, 9 * u, 5 * u); ctx.fill();
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, o.accent); grad.addColorStop(1, o.accent2);
  ctx.fillStyle = grad;
  rr(ctx, x + 15 * u, y + 42 * u, (w - 30 * u) * Math.min(1, S.config.meta_atual / Math.max(1, S.config.meta_objetivo)), 9 * u, 5 * u); ctx.fill();
  ctx.restore();
  return h;
}
function desenharAvatarLive(ctx, x, y, tamanho, u) {
  const o = S.config.overlay;
  ctx.save();
  ctx.beginPath(); ctx.arc(x + tamanho / 2, y + tamanho / 2, tamanho / 2, 0, 7); ctx.clip();
  ctx.fillStyle = "#16141f"; ctx.fillRect(x, y, tamanho, tamanho);
  if (imgLogoLive.complete) ctx.drawImage(imgLogoLive, x, y, tamanho, tamanho);
  ctx.restore();
  ctx.strokeStyle = o.accent; ctx.lineWidth = 3 * u;
  ctx.beginPath(); ctx.arc(x + tamanho / 2, y + tamanho / 2, tamanho / 2 - 1.5 * u, 0, 7); ctx.stroke();
}
/* Título grande do Início/Fim: quebra em linhas e encolhe a fonte
   até caber inteiro na área — nunca corta no topo nem nas laterais. */
function desenharTituloGrande(ctx, texto, x, yTopo, maxW, fonteMax) {
  const palavras = String(texto).split(/\s+/).filter(Boolean);
  for (let fonte = fonteMax; fonte >= 30; fonte -= 4) {
    ctx.font = `800 ${fonte}px system-ui`;
    const linhas = [];
    let atual = "";
    for (const palavra of palavras) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (ctx.measureText(tentativa).width <= maxW || !atual) atual = tentativa;
      else { linhas.push(atual); atual = palavra; }
    }
    if (atual) linhas.push(atual);
    if (linhas.length <= 3 && linhas.every((l) => ctx.measureText(l).width <= maxW)) {
      linhas.forEach((l, i) => ctx.fillText(l, x, yTopo + fonte * (i + 0.85) * 1.12));
      return;
    }
  }
  ctx.font = `800 30px system-ui`;
  ctx.fillText(textoCortado(ctx, texto, maxW), x, yTopo + 30);
}
function desenharPalcoLive(ctx, W, H) {
  const u = W / 1920;
  const o = S.config.overlay;
  const c = estado.cena;
  const fundo = ctx.createRadialGradient(W * 0.2, 0, 50, W / 2, H / 2, W * 0.85);
  fundo.addColorStop(0, o.accent + "55"); fundo.addColorStop(0.55, "#0d0b16"); fundo.addColorStop(1, o.accent2 + "44");
  ctx.fillStyle = fundo; ctx.fillRect(0, 0, W, H);
  const tela = videoOculto("tela", estado.streamTela);
  const cam = videoOculto("camera", estado.streamCamera);
  const pad = 23 * u, gap = 23 * u, faixaH = 88 * u;
  const titulos = { jogo: S.config.nome_jogo || "JOGO", react: "REACT", vibecode: "VIBE CODE",
    poker: `Mesa ${estado.mesaFoco + 1} em foco` };
  if (c === "inicio" || c === "fim") {
    if (imgFullLive.complete) ctx.drawImage(imgFullLive, -60 * u, H * 0.09, H * 0.86, H * 0.86);
    ctx.fillStyle = "#fff"; ctx.textAlign = "left";
    desenharTituloGrande(ctx, c === "inicio" ? S.config.frase_inicio : S.config.frase_fim,
      W * 0.33, H * 0.30, W * 0.62, 92 * u * Math.min(o.titulo_escala, 1.2));
    ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = `600 ${42 * u}px system-ui`;
    ctx.fillText(textoCortado(ctx, c === "inicio" ? o.subtitulo : "Segue o canal pra não perder a próxima", W * 0.62), W * 0.33, H * 0.54);
    ctx.fillStyle = "rgba(255,255,255,0.15)"; rr(ctx, W * 0.33, H * 0.58, 280 * u, 10 * u, 5 * u); ctx.fill();
    const grad = ctx.createLinearGradient(W * 0.33, 0, W * 0.33 + 280 * u, 0);
    grad.addColorStop(0, o.accent); grad.addColorStop(1, o.accent2);
    ctx.fillStyle = grad; rr(ctx, W * 0.33, H * 0.58, 280 * u * 0.66, 10 * u, 5 * u); ctx.fill();
  } else if (c === "camera") {
    if (!desenharVideoCover(ctx, cam, 0, 0, W, H, o.espelhar)) {
      ctx.fillStyle = "#fff"; ctx.font = `800 ${44 * u}px system-ui`; ctx.textAlign = "center";
      ctx.fillText("LIGAR MINHA CÂMERA", W / 2, H / 2);
    }
    desenharAvatarLive(ctx, 38 * u, 32 * u, 106 * u, u);
    ctx.fillStyle = "#ff2d55"; rr(ctx, 160 * u, 60 * u, 130 * u, 40 * u, 8 * u); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = `800 ${26 * u}px system-ui`; ctx.textAlign = "center";
    ctx.fillText(estado.transmitindo ? "AO VIVO" : "TESTE", 225 * u, 88 * u);
    if (o.mostrar_chat) desenharChatLive(ctx, W * 0.71, H * 0.16, W * 0.27, H * 0.68, u);
    desenharMetaLive(ctx, 38 * u, H - 170 * u, W * 0.24, u);
    if (o.mostrar_insta) {
      ctx.font = `800 ${26 * u}px system-ui`;
      const rotulo = `◎ @${S.config.instagram}`;
      const tw = ctx.measureText(rotulo).width + 30 * u;
      const grad = ctx.createLinearGradient(38 * u, 0, 38 * u + tw, 0);
      grad.addColorStop(0, "#833ab4"); grad.addColorStop(0.55, "#fd1d1d"); grad.addColorStop(1, "#fcb045");
      ctx.fillStyle = grad; rr(ctx, 38 * u, H - 86 * u, tw, 44 * u, 22 * u); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.fillText(rotulo, 53 * u, H - 56 * u);
    }
  } else if (c === "pausa") {
    ctx.fillStyle = "#fff"; ctx.textAlign = "left";
    ctx.font = `800 ${100 * u * o.titulo_escala}px system-ui`;
    ctx.fillText("VOLTO JÁ", W * 0.06, H * 0.34);
    ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = `600 ${38 * u}px system-ui`;
    ctx.fillText(textoCortado(ctx, o.subtitulo, W * 0.55), W * 0.06, H * 0.41);
    const colW = W * 0.33, colX = W - colW - 38 * u;
    let y = H * 0.15;
    if (o.mostrar_cam) y += desenharWebcamLive(ctx, colX, y, colW, u) + 17 * u;
    if (o.mostrar_chat) desenharChatLive(ctx, colX, y, colW, H * 0.27, u);
    ctx.fillStyle = "rgba(0,0,0,0.65)"; rr(ctx, 38 * u, H * 0.72, W * 0.6, 150 * u, 18 * u); ctx.fill();
    ctx.strokeStyle = o.accent + "88"; ctx.lineWidth = 2 * u; ctx.stroke();
    desenharAvatarLive(ctx, 70 * u, H * 0.72 + 18 * u, 115 * u, u);
    ctx.fillStyle = "#fff"; ctx.font = `700 ${34 * u}px system-ui`;
    ctx.fillText("Muninn assumiu — manda aí que os melhores", 215 * u, H * 0.72 + 68 * u);
    ctx.fillText("comentários entram na fila dela.", 215 * u, H * 0.72 + 112 * u);
  } else if (c === "insta") {
    const vw = H * 9 / 16, vx = (W - vw) / 2;
    ctx.save(); rr(ctx, vx, 10 * u, vw, H - 20 * u, 23 * u); ctx.clip();
    ctx.translate(vx, 10 * u); ctx.scale(vw / 1080, (H - 20 * u) / 1920);
    const uu = 1080 / 1920 * (H / 1080);
    const x = 1080 * 0.04, larguraLivre = 1080 * 0.79, topo = 1920 * 0.13;
    const alturaCam = 1920 * 0.62 * 0.37, alturaAcontecimento = 1920 * 0.62 - alturaCam - 1920 * 0.016;
    const cima = S.config.inverter_corte ? tela : cam;
    const baixo = S.config.inverter_corte ? cam : tela;
    desenharVideoCover(ctx, cima, x, topo, larguraLivre, alturaCam, cima === cam && o.espelhar);
    desenharVideoCover(ctx, baixo, x, topo + alturaCam + 1920 * 0.016, larguraLivre, alturaAcontecimento, baixo === cam && o.espelhar);
    ctx.restore();
  } else {
    // Jogo / Pôquer / React / Vibe Code: faixa de topo + conteúdo + coluna 25%
    desenharAvatarLive(ctx, pad, pad, faixaH, u);
    ctx.fillStyle = "#ff2d55"; rr(ctx, pad + faixaH + 14 * u, pad + 24 * u, 130 * u, 40 * u, 8 * u); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = `800 ${26 * u}px system-ui`; ctx.textAlign = "center";
    ctx.fillText(estado.transmitindo ? "AO VIVO" : "TESTE", pad + faixaH + 79 * u, pad + 52 * u);
    if (estado.semMic) {
      const grad = ctx.createLinearGradient(0, 0, 320 * u, 0);
      grad.addColorStop(0, o.accent); grad.addColorStop(1, o.accent2);
      ctx.fillStyle = grad; rr(ctx, pad + faixaH + 158 * u, pad + 24 * u, 250 * u, 40 * u, 20 * u); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillText("Muninn assumiu", pad + faixaH + 283 * u, pad + 52 * u);
    }
    ctx.font = `800 ${34 * u}px system-ui`;
    const titulo = textoCortado(ctx, titulos[c] || c, W * 0.4);
    const tw = ctx.measureText(titulo).width + 60 * u;
    ctx.fillStyle = "rgba(0,0,0,0.55)"; rr(ctx, (W - tw) / 2, pad + 14 * u, tw, 58 * u, 29 * u); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(titulo, W / 2, pad + 53 * u);
    const corpoY = pad + faixaH + gap, corpoH = H - corpoY - pad;
    const colW = W * 0.25, colX = W - pad - colW;
    let conteudoX = pad, conteudoW = colX - gap - pad;
    if (c === "poker") {
      const minisW = W * (S.config.mesas_grade >= 8 ? 0.18 : S.config.mesas_grade >= 6 ? 0.16 : 0.15);
      const outras = Array.from({ length: S.config.mesas_grade }, (_, i) => i).filter((i) => i !== estado.mesaFoco);
      const miniH = (corpoH - gap * (outras.length - 1)) / Math.max(1, outras.length);
      outras.forEach((i, k) => {
        const y = corpoY + k * (miniH + gap);
        ctx.fillStyle = "rgba(0,0,0,0.5)"; rr(ctx, pad, y, minisW, miniH, 12 * u); ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.lineWidth = 1.5 * u; ctx.stroke();
        ctx.fillStyle = "#fff"; ctx.font = `700 ${28 * u}px system-ui`; ctx.textAlign = "left";
        ctx.fillText(`Mesa ${i + 1}`, pad + 16 * u, y + 40 * u);
      });
      conteudoX = pad + minisW + gap; conteudoW = colX - gap - conteudoX;
    }
    ctx.fillStyle = "rgba(0,0,0,0.7)"; rr(ctx, conteudoX, corpoY, conteudoW, corpoH, 16 * u); ctx.fill();
    const quadroReact = c === "react" && !estado.streamTela ? estado.reactQuadro : null;
    const desenhouConteudo = quadroReact
      ? desenharImagemContain(ctx, quadroReact, conteudoX, corpoY, conteudoW, corpoH)
      : desenharVideoContain(ctx, tela, conteudoX, corpoY, conteudoW, corpoH);
    if (!desenhouConteudo) {
      ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = `800 ${44 * u}px system-ui`; ctx.textAlign = "center";
      const placeholder = { jogo: "Bora jogar o quê?", react: "Bora reagir a quê?", vibecode: "O que a gente constrói hoje?", poker: `Mesa ${estado.mesaFoco + 1} em foco` }[c] || "";
      ctx.fillText(textoCortado(ctx, placeholder, conteudoW - 60 * u), conteudoX + conteudoW / 2, corpoY + corpoH / 2);
    }
    ctx.strokeStyle = o.accent + "99"; ctx.lineWidth = 3 * u;
    rr(ctx, conteudoX, corpoY, conteudoW, corpoH, 16 * u); ctx.stroke();
    if (c === "react" && S.config.suspeitos_opcoes.length) {
      const placar = RegrasMuninn.placarSuspeitos(S.config.suspeitos_opcoes, estado.votosSuspeitos);
      const pw = 460 * u, linhaH = 44 * u, ph = 64 * u + placar.length * linhaH;
      const px = conteudoX + 18 * u, py = corpoY + corpoH - ph - 18 * u;
      ctx.fillStyle = "rgba(20,16,13,0.88)"; rr(ctx, px, py, pw, ph, 14 * u); ctx.fill();
      ctx.strokeStyle = o.accent + "aa"; ctx.lineWidth = 2 * u; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = `800 ${26 * u}px system-ui`; ctx.textAlign = "left";
      ctx.fillText(estado.suspeitosAtivo ? "Quem é o culpado? Vote no chat" : "Suspeitos — votação encerrada", px + 18 * u, py + 40 * u);
      placar.forEach((p, i) => {
        const y = py + 64 * u + i * linhaH;
        ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.font = `700 ${25 * u}px system-ui`;
        ctx.fillText(textoCortado(ctx, `${i + 1}. ${p.nome}`, 200 * u), px + 18 * u, y + 30 * u);
        ctx.fillStyle = "rgba(255,255,255,0.16)"; rr(ctx, px + 230 * u, y + 10 * u, 140 * u, 16 * u, 8 * u); ctx.fill();
        const grad = ctx.createLinearGradient(px + 230 * u, 0, px + 370 * u, 0);
        grad.addColorStop(0, o.accent); grad.addColorStop(1, o.accent2);
        ctx.fillStyle = grad;
        if (p.percentual > 0) { rr(ctx, px + 230 * u, y + 10 * u, 140 * u * p.percentual / 100, 16 * u, 8 * u); ctx.fill(); }
        ctx.fillStyle = "#fff"; ctx.font = `800 ${25 * u}px system-ui`;
        ctx.fillText(`${p.percentual}%`, px + 382 * u, y + 30 * u);
      });
    }
    let y = corpoY;
    if (o.mostrar_cam) y += desenharWebcamLive(ctx, colX, y, colW, u) + 17 * u;
    y += desenharMetaLive(ctx, colX, y, colW, u);
    if (S.config.meta_ligada) y += 17 * u;
    const resp = estado.respostaMuninn && Date.now() < estado.respostaMuninn.ate
      ? estado.respostaMuninn : null;
    const alturaResp = resp ? 230 * u : 0;
    if (o.mostrar_chat) desenharChatLive(ctx, colX, y, colW, corpoY + corpoH - y - alturaResp - (resp ? 17 * u : 0), u);
    if (resp) {
      const ry = corpoY + corpoH - alturaResp;
      ctx.fillStyle = "rgba(20,16,13,0.92)"; rr(ctx, colX, ry, colW, alturaResp, 16 * u); ctx.fill();
      ctx.strokeStyle = o.accent; ctx.lineWidth = 3 * u; ctx.stroke();
      desenharAvatarLive(ctx, colX + 18 * u, ry + 18 * u, 84 * u, u);
      ctx.textAlign = "left";
      ctx.fillStyle = o.accent; ctx.font = `800 ${27 * u}px system-ui`;
      ctx.fillText(textoCortado(ctx, `${resp.autor} perguntou`, colW - 130 * u), colX + 118 * u, ry + 52 * u);
      ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.font = `600 ${27 * u}px system-ui`;
      ctx.fillText(textoCortado(ctx, resp.pergunta, colW - 130 * u), colX + 118 * u, ry + 90 * u);
      ctx.fillStyle = "#fff"; ctx.font = `700 ${30 * u}px system-ui`;
      ctx.fillText(textoCortado(ctx, resp.resposta, colW - 40 * u), colX + 20 * u, ry + 155 * u);
      ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = `600 ${23 * u}px system-ui`;
      ctx.fillText("Muninn respondendo", colX + 20 * u, ry + 198 * u);
    }
  }
  // corvo dos alertas: atravessa a faixa superior, sem tampar
  // mesa, rosto ou chat — e entra na transmissão
  if (S.alertas.corvo !== false) {
    const prog = RegrasMuninn.progressoCorvo(estado.corvoInicio, Date.now());
    if (prog != null) desenharCorvoLive(ctx, W, u, prog);
  }
  // alerta em faixa no topo (sem tampar mesa/webcam/chat)
  const faixa = $("#alertaFaixa");
  if (faixa && !faixa.classList.contains("oculto") && faixa.textContent.trim()) {
    const grad = ctx.createLinearGradient(0, 0, W * 0.72, 0);
    grad.addColorStop(0, o.accent); grad.addColorStop(1, o.accent2);
    ctx.fillStyle = grad; rr(ctx, W * 0.14, 17 * u, W * 0.72, 92 * u, 14 * u); ctx.fill();
    desenharAvatarLive(ctx, W * 0.14 + 16 * u, 25 * u, 76 * u, u);
    ctx.fillStyle = "#fff"; ctx.font = `800 ${38 * u}px system-ui`; ctx.textAlign = "left";
    ctx.fillText(textoCortado(ctx, faixa.textContent.trim(), W * 0.72 - 140 * u), W * 0.14 + 112 * u, 76 * u);
  }
}
function desenharCorvoLive(ctx, W, u, prog) {
  const x = -140 * u + prog * (W * 0.86 + 140 * u);
  const y = 150 * u + Math.sin(prog * Math.PI * 6) * 14 * u;
  const asa = Math.sin(Date.now() / 90) * 0.55;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  ctx.fillStyle = "#17121c";
  ctx.strokeStyle = "rgba(255,140,66,0.85)";
  ctx.lineWidth = 2.5;
  // cauda
  ctx.beginPath();
  ctx.moveTo(-52, 6); ctx.lineTo(-98, 26); ctx.lineTo(-88, 2); ctx.lineTo(-100, -14); ctx.lineTo(-50, -8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // corpo
  ctx.beginPath(); ctx.ellipse(0, 0, 58, 24, -0.12, 0, 7); ctx.fill(); ctx.stroke();
  // asa batendo
  ctx.save(); ctx.translate(-6, -8); ctx.rotate(-0.5 - asa);
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.quadraticCurveTo(-38, -58, -86, -66);
  ctx.quadraticCurveTo(-48, -26, -14, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  // cabeça e bico
  ctx.beginPath(); ctx.arc(52, -16, 21, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(68, -22); ctx.lineTo(102, -12); ctx.lineTo(68, -4);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ff8c42";
  ctx.beginPath(); ctx.arc(58, -20, 4, 0, 7); ctx.fill();
  ctx.restore();
}
function pedacoParaBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function desenharImagemContain(ctx, img, x, y, w, h) {
  if (!img || !img.naturalWidth) return false;
  const escala = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const vw = img.naturalWidth * escala, vh = img.naturalHeight * escala;
  ctx.save(); rr(ctx, x, y, w, h, 16); ctx.clip();
  ctx.drawImage(img, x + (w - vw) / 2, y + (h - vh) / 2, vw, vh);
  ctx.restore();
  return true;
}

/* Captura nativa do React por link: o iframe é de outra origem e o
   canvas não lê os pixels dele, então o Rust captura a região da
   janela onde o vídeo está (sem seletor de aba) e manda os quadros
   para cá; o áudio vem do loopback do Windows para o canal React
   do mixer. Liga só com live transmitindo + cena React + vídeo por
   link; desliga ao sair da cena ou encerrar. */
let ouvintesReactLigados = false;
function ligarOuvintesReact() {
  if (ouvintesReactLigados || !window.__TAURI__?.event?.listen) return;
  ouvintesReactLigados = true;
  const ouvir = window.__TAURI__.event.listen;
  ouvir("react-quadro", (ev) => {
    if (!estado.reactQuadroImg) estado.reactQuadroImg = new Image();
    const img = estado.reactQuadroImg;
    img.onload = () => { estado.reactQuadro = img; };
    img.src = `data:image/jpeg;base64,${ev.payload}`;
  });
  ouvir("react-audio", (ev) => tocarPedacoAudio(ev.payload, "tela", "reactAudioProximo",
    () => !!estado.reactCapturaAssinatura));
  ouvir("muninn-audio", (ev) => tocarPedacoAudio(ev.payload, "muninn", "muninnAudioProximo",
    () => estado.vozMuninnAtiva, true));
  ouvir("muninn-voz-erro", (ev) => {
    estado.vozMuninnAtiva = false; // libera tentar de novo sozinho
    estado.vozMuninnEstado = String(ev.payload);
    atualizarEstadoVozMixer();
    mensagemSistema(String(ev.payload));
  });
  ouvir("muninn-voz-estado", (ev) => {
    estado.vozMuninnEstado = String(ev.payload);
    atualizarEstadoVozMixer();
  });
  ouvir("chat-kick-mensagem", (ev) => {
    const m = ev.payload || {};
    if (m.autor && m.texto) receberMensagem(m.autor, m.texto, "Kick");
  });
  ouvir("chat-kick-alerta", (ev) => {
    const a = ev.payload || {};
    if (a.evento && a.quem) dispararAlerta(a.evento, a.quem, a.detalhe || "");
  });
  ouvir("chat-kick-estado", (ev) => {
    const e = ev.payload || {};
    const eraConectado = estado.chatKick.conectado;
    estado.chatKick = { conectado: !!e.conectado, detalhe: e.detalhe || "" };
    const selo = $("#chatKickEstado");
    if (selo) selo.textContent = e.conectado ? "chat conectado" : "chat: conectando…";
    if (e.conectado && !eraConectado) mensagemSistema(e.detalhe || "Chat da Kick conectado.");
    const campo = $("#chatKickDetalhe");
    if (campo) campo.textContent = estado.chatKick.detalhe;
  });
  ouvir("react-captura-erro", (ev) => {
    estado.reactCapturaAssinatura = "";
    mensagemSistema(String(ev.payload));
  });
}
function tocarPedacoAudio(payload, ganhoNome, campoProximo, ativo, ehMuninn = false) {
    if (!ativo() || !estado.audioCtx || !estado.ganhosLive) return;
    try {
      const { dados_base64, taxa, canais } = payload;
      const bin = atob(dados_base64);
      const amostras = new Int16Array(bin.length / 2);
      for (let i = 0; i < amostras.length; i++) {
        amostras[i] = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
      }
      const quadros = Math.floor(amostras.length / canais);
      const buffer = estado.audioCtx.createBuffer(canais, quadros, taxa);
      for (let c = 0; c < canais; c++) {
        const canal = buffer.getChannelData(c);
        for (let i = 0; i < quadros; i++) canal[i] = amostras[i * canais + c] / 32768;
      }
      const fonte = estado.audioCtx.createBufferSource();
      fonte.buffer = buffer;
      fonte.connect(estado.ganhosLive[ganhoNome]);
      if (!estado.analisadores[ganhoNome]) {
        const analisador = estado.audioCtx.createAnalyser();
        analisador.fftSize = 2048;
        estado.analisadores[ganhoNome] = analisador;
      }
      fonte.connect(estado.analisadores[ganhoNome]);
      if (ehMuninn) {
        let pico = 0;
        for (let i = 0; i < amostras.length; i += 16) pico = Math.max(pico, Math.abs(amostras[i]) / 32768);
        if (pico > estado.muninnPico || Date.now() - estado.muninnPicoEm > 10000) {
          estado.muninnPico = pico; estado.muninnPicoEm = Date.now();
        }
        if (pico > 0.02) { estado.muninnNivelAte = Date.now() + 600; atualizarAvatarFalando(); }
      }
      const agora = estado.audioCtx.currentTime;
      if ((estado[campoProximo] || 0) > agora + 0.5) return; // atrasado: descarta
      if ((estado[campoProximo] || 0) < agora) estado[campoProximo] = agora + 0.08;
      const quando = Math.max(agora + 0.08, estado[campoProximo] || 0);
      fonte.start(quando);
      estado[campoProximo] = quando + buffer.duration;
    } catch { /* pedaço de áudio inválido: ignora */ }
}
function atualizarEstadoVozMixer() {
  const el = $("#vozMuninnEstado");
  if (!el) return;
  let texto = estado.vozMuninnEstado
    || (estado.vozMuninnAtiva ? "capturando a voz da Muninn do app Muse"
      : "voz da Muninn: captura liga ao transmitir ou abrir o mixer");
  if (estado.vozMuninnAtiva) {
    // Pico real recebido: sem isso, "capturando" não prova nada —
    // o medidor parado com ela falando foi o defeito de 2026-12-23.
    texto += estado.muninnPicoEm && Date.now() - estado.muninnPicoEm < 15000
      ? ` · pico da voz recebido: ${Math.round(estado.muninnPico * 100)}%`
      : " · ainda sem sinal da voz (peça pra Muninn falar)";
  }
  if (el.textContent !== texto) el.textContent = texto;
}
async function sincronizarVozMuninn() {
  if (!inv || estado.vozTentando) return;
  ligarOuvintesReact();
  const quer = estado.transmitindo || estado.painel === "mixer";
  if (quer && !estado.vozMuninnAtiva) {
    estado.vozTentando = true;
    estado.muninnAudioProximo = 0;
    garantirAudio();
    try {
      estado.vozMuninnEstado = await inv("iniciar_voz_muninn");
      estado.vozMuninnAtiva = true;
    } catch (e) {
      estado.vozMuninnAtiva = false;
      estado.vozMuninnEstado = `voz da Muninn ainda não entrou: ${e} — tentando de novo sozinho`;
    } finally {
      estado.vozTentando = false;
      atualizarEstadoVozMixer();
    }
  } else if (!quer && estado.vozMuninnAtiva) {
    estado.vozMuninnAtiva = false;
    estado.vozMuninnEstado = "";
    inv("parar_voz_muninn").catch(() => {});
  }
}
/* Se a captura da voz falhar (app Muse fechado, processo novo),
   tenta de novo sozinho enquanto transmitir ou o mixer estiver
   aberto — sem ele precisar fechar e abrir nada. */
setInterval(sincronizarVozMuninn, 5000);
/* Chat real da Kick: conecta ao abrir se o canal já estiver salvo
   e reconecta ao trocar o nome do canal. Leitura sem login;
   responder dentro da Kick exige login oficial (ainda não). */
let timerCanalKick = null;
function ligarCampoCanalKick(el) {
  if (!el) return;
  // Salva e conecta ao digitar (não só ao sair do campo): campo
  // vazio era o motivo do chat nunca conectar no teste ao vivo.
  const aplicar = () => {
    const valor = el.value.trim();
    if (valor === (S.config.canal_kick || "")) return;
    S.config.canal_kick = valor; salvar(); conectarChatKick();
  };
  el.addEventListener("input", () => { clearTimeout(timerCanalKick); timerCanalKick = setTimeout(aplicar, 700); });
  el.addEventListener("change", aplicar);
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); aplicar(); } });
}
async function conectarChatKick() {
  ligarOuvintesReact();
  const selo = $("#chatKickEstado");
  const canal = (S.config.canal_kick || "").trim();
  if (!inv) { if (selo) selo.textContent = "chat: só no programa"; return; }
  if (!canal) {
    estado.chatKick = { conectado: false, detalhe: "informe o nome do canal em Chat ou Ajustes" };
    if (selo) selo.textContent = "chat: informe o canal";
    return;
  }
  if (selo) selo.textContent = "chat: conectando…";
  try { await inv("conectar_chat_kick", { canal }); }
  catch (e) {
    estado.chatKick = { conectado: false, detalhe: String(e) };
    if (selo) selo.textContent = "chat: erro";
    mensagemSistema(`Chat da Kick: ${e}`);
  }
}
async function sincronizarCapturaReact() {
  if (!inv) return;
  ligarOuvintesReact();
  const iframe = estado.cena === "react" && !estado.streamTela && !estado.reactMostrarForm
    ? estado.reactIframe : null;
  if (!estado.transmitindo || !iframe) {
    if (estado.reactCapturaAssinatura) {
      estado.reactCapturaAssinatura = "";
      estado.reactQuadro = null;
      inv("parar_captura_react").catch(() => {});
    }
    return;
  }
  try {
    const [janX, janY, escala] = await inv("posicao_janela");
    const r = iframe.getBoundingClientRect();
    const x = Math.round(janX + r.left * escala);
    const y = Math.round(janY + r.top * escala);
    const largura = Math.round(r.width * escala);
    const altura = Math.round(r.height * escala);
    const assinatura = `${x},${y},${largura}x${altura}`;
    if (assinatura === estado.reactCapturaAssinatura) return;
    estado.reactCapturaAssinatura = assinatura;
    estado.reactAudioProximo = 0;
    await inv("iniciar_captura_react", { x, y, largura, altura });
  } catch (e) {
    estado.reactCapturaAssinatura = "";
    mensagemSistema(`Não consegui capturar o vídeo do React para a live: ${e}`);
  }
}
let timerResizeReact = null;
window.addEventListener("resize", () => {
  clearTimeout(timerResizeReact);
  timerResizeReact = setTimeout(() => { posicionarPlayerReact(); sincronizarCapturaReact(); }, 400);
});

async function iniciarTransmissao() {
  if (estado.transmitindo) return { ok: true };
  if (!inv) return { ok: false, motivo: "fora do programa desktop" };
  const est = await consultarTransmissao();
  if (!est) return { ok: false, motivo: "motor de transmissão não respondeu" };
  if (!est.chave_guardada) return { ok: false, motivo: "chave da Kick ainda não guardada (Ajustes → Transmissão)" };
  if (!est.ffmpeg_pronto) return { ok: false, motivo: "motor de transmissão não baixado (Ajustes → Transmissão)" };
  const qualidadeUsada = RegrasMuninn.qualidadeEfetiva(S.config.qualidade_live, estado.saude.nivel);
  if (qualidadeUsada !== S.config.qualidade_live) {
    mensagemSistema(`Saúde do PC: qualidade reduzida para ${qualidadeUsada} nesta entrada pra não travar (sua escolha salva não mudou).`);
  }
  const q = QUALIDADES_LIVE[qualidadeUsada] || QUALIDADES_LIVE["720p30"];
  garantirAudio();
  const canvas = document.createElement("canvas");
  canvas.width = q.largura; canvas.height = q.altura;
  estado.canvasLive = canvas;
  const ctx = canvas.getContext("2d");
  desenharPalcoLive(ctx, q.largura, q.altura);
  estado.desenhoLive = { ctx, largura: q.largura, altura: q.altura, fpsBase: q.fps, desenhando: false };
  ligarTimerDesenhoLive();
  // H.264 direto da interface (MP4) quando o WebView2 suporta:
  // o FFmpeg só remuxa, sem a segunda codificação que travava o
  // notebook. Sem suporte, cai no WebM/VP8 + recodificação leve.
  const mime = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"]
    .find((m) => window.MediaRecorder?.isTypeSupported(m));
  const formato = mime && mime.startsWith("video/mp4") ? "h264" : "webm";
  try {
    await inv("iniciar_transmissao", { largura: q.largura, altura: q.altura, fps: q.fps, bitrateKbps: q.bitrate_kbps, formato });
  } catch (e) {
    clearInterval(estado.timerDesenhoLive);
    return { ok: false, motivo: String(e) };
  }
  const stream = canvas.captureStream(q.fps);
  if (estado.destinoLive) estado.destinoLive.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  const gravador = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: q.bitrate_kbps * 1000, audioBitsPerSecond: 160000 } : undefined);
  estado.gravadorLive = gravador;
  estado.filaEnvio = Promise.resolve();
  estado.pedacosPendentes = 0;
  gravador.ondataavailable = (ev) => {
    if (!ev.data || !ev.data.size) return;
    estado.pedacosPendentes += 1;
    if (estado.pedacosPendentes > 12) {
      mensagemSistema("Transmissão parada: o notebook não acompanhou o vídeo. O programa continua respondendo — tente qualidade menor nos Ajustes.");
      pararTransmissao().then(atualizarBotaoLive);
      return;
    }
    estado.filaEnvio = estado.filaEnvio.then(async () => {
      estado.pedacosPendentes -= 1;
      const base64 = pedacoParaBase64(await ev.data.arrayBuffer());
      await inv("enviar_pedaco_transmissao", { dadosBase64: base64 });
    }).catch(async (e) => {
      estado.transmissaoErro = String(e);
      mensagemSistema(`Transmissão caiu: ${estado.transmissaoErro}. A live continua em modo teste, fora do ar.`);
      await pararTransmissao();
      atualizarBotaoLive();
    });
  };
  gravador.start(500);
  estado.transmitindo = true;
  document.body.classList.add("transmitindo");
  clearInterval(estado.timerVigiaTransmissao);
  estado.timerVigiaTransmissao = setInterval(async () => {
    if (!estado.transmitindo) { clearInterval(estado.timerVigiaTransmissao); return; }
    const est = await consultarTransmissao();
    if (est && !est.transmitindo) {
      clearInterval(estado.timerVigiaTransmissao);
      mensagemSistema(`Transmissão caiu: ${est.ultimo_erro || "motor encerrou sem dizer o motivo"}. Você está fora do ar (modo teste).`);
      await pararTransmissao();
      atualizarBotaoLive();
    }
  }, 3000);
  sincronizarCapturaReact();
  sincronizarVozMuninn();
  atualizarGanhosLive();
  return { ok: true };
}
function ligarTimerDesenhoLive() {
  clearInterval(estado.timerDesenhoLive);
  const d = estado.desenhoLive;
  if (!d) return;
  const fps = Math.min(d.fpsBase, RegrasMuninn.intervalosPorNivel(estado.saude.nivel).desenhoLiveFpsMax);
  estado.timerDesenhoLive = setInterval(() => {
    if (d.desenhando) return; // quadro atrasado é pulado, nunca acumula
    d.desenhando = true;
    try { desenharPalcoLive(d.ctx, d.largura, d.altura); } finally { d.desenhando = false; }
  }, 1000 / fps);
}
async function pararTransmissao() {
  clearInterval(estado.timerVigiaTransmissao);
  const estava = estado.transmitindo;
  estado.transmitindo = false;
  document.body.classList.remove("transmitindo");
  sincronizarCapturaReact();
  sincronizarVozMuninn();
  if (estado.timerDesenhoLive) { clearInterval(estado.timerDesenhoLive); estado.timerDesenhoLive = null; }
  estado.desenhoLive = null;
  if (estado.gravadorLive && estado.gravadorLive.state !== "inactive") {
    try { estado.gravadorLive.stop(); } catch { /* já parou */ }
  }
  estado.gravadorLive = null;
  if (estado.canvasLive) { estado.canvasLive.width = 0; estado.canvasLive.height = 0; estado.canvasLive = null; }
  estado.reactQuadro = null;
  if (inv && estava) { try { await inv("parar_transmissao"); } catch { /* motor já caiu */ } }
}

/* ---------- Pix copia e cola (EMV + CRC16, igual ao núcleo Rust) ---------- */
function payloadPix(chave, valor) {
  const campo = (id, v) => `${id}${String(v.length).padStart(2, "0")}${v}`;
  let p = campo("00", "01") + campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chave.trim()))
    + campo("52", "0000") + campo("53", "986");
  if (valor > 0) p += campo("54", valor.toFixed(2));
  p += campo("58", "BR") + campo("59", "Muninn Live") + campo("60", "Brasil")
    + campo("62", campo("05", "***")) + "6304";
  let crc = 0xffff;
  for (const b of new TextEncoder().encode(p)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return p + crc.toString(16).toUpperCase().padStart(4, "0");
}

/* ---------- saúde do PC (privado, fora do palco) ----------
   Mede de verdade no Windows via Rust (sysinfo): CPU/memória do
   programa e do sistema, a cada 3s. Sem temperatura inventada.
   Pressão sustentada desce degraus (prévia/medidores, desenho da
   live, qualidade da próxima entrada) com histerese pra não oscilar. */
const ROTULOS_SAUDE = ["normal", "aliviando prévia e medidores", "aliviando desenho da live", "modo leve máximo"];
function textoSaude(l) {
  if (!l) return "PC: medindo…";
  return `PC · programa ${Math.round(l.cpu_programa)}% CPU · ${Math.round(l.memoria_programa_mb)} MB`;
}
function aplicarNivelSaude(nivelAntes) {
  if (estado.transmitindo) ligarTimerDesenhoLive();
  const el = $("#saudePc");
  if (el) {
    el.classList.toggle("saude-alerta", estado.saude.nivel >= 2);
    el.title = estado.saude.leitura
      ? `Programa: ${Math.round(estado.saude.leitura.cpu_programa)}% CPU, ${Math.round(estado.saude.leitura.memoria_programa_mb)} MB · `
        + `Sistema: ${Math.round(estado.saude.leitura.cpu_sistema)}% CPU, ${Math.round(estado.saude.leitura.memoria_sistema_percentual)}% memória · `
        + `Degrau: ${ROTULOS_SAUDE[estado.saude.nivel]} (só você vê, não vai pra live)`
      : "Saúde do PC (só você vê, não vai pra live)";
  }
  const detalhe = $("#saudeDetalhe");
  if (detalhe && estado.saude.leitura) {
    const l = estado.saude.leitura;
    detalhe.textContent = `Programa: ${Math.round(l.cpu_programa)}% de CPU e ${Math.round(l.memoria_programa_mb)} MB · `
      + `Sistema: ${Math.round(l.cpu_sistema)}% de CPU e ${Math.round(l.memoria_sistema_percentual)}% de memória · `
      + `Degrau atual: ${ROTULOS_SAUDE[estado.saude.nivel]}.`;
  }
  if (nivelAntes != null && estado.saude.nivel !== nivelAntes) {
    avisoPrivado(estado.saude.nivel > nivelAntes
      ? `Saúde do PC: pressão alta sustentada — ${ROTULOS_SAUDE[estado.saude.nivel]} pra não travar.`
      : `Saúde do PC: folga de volta — degrau agora é ${ROTULOS_SAUDE[estado.saude.nivel]}.`);
  }
}
async function consultarSaudePc() {
  const el = $("#saudePc");
  if (!S.config.saude_ligada) {
    if (el) el.classList.add("oculto");
    if (estado.saude.nivel !== 0) { const a = estado.saude.nivel; estado.saude.nivel = 0; aplicarNivelSaude(a); }
    return;
  }
  if (el) el.classList.remove("oculto");
  if (!inv) { if (el) el.textContent = "PC: só no programa"; return; }
  try {
    const leitura = await inv("saude_pc");
    estado.saude.leitura = leitura;
    const nivelAntes = estado.saude.nivel;
    const automatica = S.config.saude_automatica && Date.now() > estado.saude.pausadaAte;
    estado.saude.mudou = false;
    RegrasMuninn.passoSaude(estado.saude, leitura, automatica);
    if (el) el.textContent = textoSaude(leitura) + (estado.saude.nivel ? ` · ${ROTULOS_SAUDE[estado.saude.nivel]}` : "");
    aplicarNivelSaude(estado.saude.mudou ? nivelAntes : null);
  } catch {
    if (el) el.textContent = "PC: sem leitura";
  }
}
setInterval(consultarSaudePc, 3000);

/* ---------- painéis (tela cheia, só o que foi clicado) ---------- */
const PAINEIS = {
  mixer() {
    const canais = [["microfone", "Microfone"], ["muninn", "Muninn (voz)"], ["react", "React/vídeo"], ["jogo", "Jogo"], ["poker", "Pôquer"], ["saida_live", "Saída da live"]];
    $("#painelConteudo").innerHTML = `<div class="cartao" style="grid-column:1/-1;max-width:720px">
      <h3>Mixer de áudio</h3>
      <p style="color:var(--muted)">A Muninn ouve a mistura e ajusta sozinha; o painel fica para você conferir. As barrinhas reagem em tempo real — se aparecer <strong style="color:#fb7185">ESTOUROU</strong>, abaixe o volume daquele canal.</p>
      ${!estado.micPronto ? `<p><button id="btnMicMedidor">Ligar microfone para medir</button></p>` : ""}
      ${canais.map(([id, nome]) => `<div class="linha-mixer">
        <span class="nome">${nome}</span>
        <input type="range" min="0" max="100" value="${S.mixer[id].volume}" data-mixer="${id}">
        <span id="vol-${id}">${S.mixer[id].volume}%</span>
        <button data-mudo="${id}" class="btn-mudo" aria-pressed="${id === "microfone" ? micMudo() : S.mixer[id].mudo}">${id === "microfone" ? iconeMic(micMudo()) : ""}${(id === "microfone" ? micMudo() : S.mixer[id].mudo) ? "Desmutar" : "Mutar"}${id === "microfone" && cenaMutaMic(estado.cena) ? " (Pausa/Fim)" : ""}</button>
        <span class="medidor"><span class="medidor-preenchimento" data-medidor="${id}"></span></span>
        <span class="clip" data-clip="${id}"></span>
      </div>`).join("")}
      <p id="vozMuninnEstado" style="color:var(--muted);font-size:13px"></p>
      <p style="color:var(--muted);font-size:13px">React, Jogo e Pôquer medem o áudio da captura de tela com o volume de cada canal (separar por programa é a próxima fase nativa). O microfone reage à sua voz de verdade.</p>
      <h4>Volume inteligente</h4>
      <label>Baixar React/Jogo/Pôquer quando você ou a Muninn falarem
        <input type="checkbox" id="volInteligente" ${S.config.volume_inteligente ? "checked" : ""}></label>
      <label>Intensidade <input type="range" min="0" max="100" id="volInteligenteForca" value="${S.config.volume_inteligente_intensidade}">
        <span id="volInteligenteValor">${S.config.volume_inteligente_intensidade}%</span></label>
      <p id="duckingEstado" style="color:var(--muted);font-size:13px"></p>
    </div>`;
    $("#btnMicMedidor")?.addEventListener("click", async () => { await ligarCamera(); PAINEIS.mixer(); });
    $("#volInteligente")?.addEventListener("change", (e) => {
      S.config.volume_inteligente = e.target.checked; salvar();
      if (!e.target.checked) { estado.ducking.fator = 1; estado.ducking.ativo = false; atualizarGanhosLive(); }
    });
    $("#volInteligenteForca")?.addEventListener("input", (e) => {
      S.config.volume_inteligente_intensidade = Number(e.target.value);
      $("#volInteligenteValor").textContent = `${e.target.value}%`; salvar();
    });
    iniciarMedidores();
    atualizarEstadoVozMixer();
    document.querySelectorAll("[data-mixer]").forEach((r) => r.addEventListener("input", () => {
      S.mixer[r.dataset.mixer].volume = Number(r.value);
      $(`#vol-${r.dataset.mixer}`).textContent = `${r.value}%`;
      salvar(); atualizarGanhosLive();
    }));
    document.querySelectorAll("[data-mudo]").forEach((b) => b.addEventListener("click", () => {
      S.mixer[b.dataset.mudo].mudo = !S.mixer[b.dataset.mudo].mudo;
      if (b.dataset.mudo === "microfone") { estado.semMic = S.mixer.microfone.mudo; aplicarMuteMic(); }
      atualizarGanhosLive();
      salvar(); PAINEIS.mixer(); atualizarIndicadoresMic(); renderFila(); atualizarAvatarFalando();
    }));
  },

  comunidade() {
    const pessoas = Object.values(S.pessoas);
    const top = (chave, n = 5) => pessoas.slice().sort((a, b) => chave(b) - chave(a)).slice(0, n);
    const tabela = (lista, valor) => lista.length
      ? `<table>${lista.map((p, i) => `<tr><td>${i + 1}. ${esc(p.nome)}</td><td>${valor(p)}</td></tr>`).join("")}</table>`
      : `<p style="color:var(--muted)">ainda sem dados (chat real da Kick entra na fase nativa)</p>`;
    const hoje = Math.floor(Date.now() / 86400000);
    const novos = pessoas.filter((p) => p.primeira === hoje);
    const sumidos = pessoas.filter((p) => p.lives >= 3 && hoje - p.ultima >= 14);
    const mvp = top((p) => p.mensagens + p.doado * 10, 1)[0];
    $("#painelConteudo").innerHTML = `
      <div class="cartao"><h3>Quem mais fica</h3>${tabela(top((p) => p.minutos + p.lives * 60), (p) => `${p.lives} lives`)}</div>
      <div class="cartao"><h3>Quem mais doou</h3>${tabela(top((p) => p.doado), (p) => `R$ ${p.doado.toFixed(2)}`)}</div>
      <div class="cartao"><h3>Quem mais falou</h3>${tabela(top((p) => p.mensagens), (p) => `${p.mensagens} msgs`)}</div>
      <div class="cartao"><h3>Olho na comunidade</h3>
        <p>Novos de hoje: ${novos.map((p) => esc(p.nome)).join(", ") || "—"}</p>
        <p>Sumidos: ${sumidos.map((p) => esc(p.nome)).join(", ") || "—"}</p>
        <p>MVP da live: ${mvp ? esc(mvp.nome) : "—"}</p>
        <p>Quem mais gerou corte: ${top((p) => p.cortes, 1)[0]?.nome ? esc(top((p) => p.cortes, 1)[0].nome) : "—"}</p>
        <button id="btnSorteio">Sortear alguém do chat (grátis)</button>
        <p id="sorteioResultado" style="color:var(--laranja)"></p></div>
      <div class="cartao"><h3>Meta da live</h3>
        <label>Meta de seguidores no Instagram
          <button id="btnMeta">${S.config.meta_ligada ? "Ligada — desligar" : "Desligada — ligar"}</button></label>
        <label>Atual <input type="number" id="metaAtual" value="${S.config.meta_atual}"></label>
        <label>Objetivo <input type="number" id="metaObjetivo" value="${S.config.meta_objetivo}"></label>
        <div class="barra-meta"><div style="width:${Math.min(100, S.config.meta_atual * 100 / Math.max(1, S.config.meta_objetivo))}%"></div></div>
        <p style="color:var(--muted);font-size:13px">Aparece nas cenas da live, nunca no corte.</p></div>
      <div class="cartao"><h3>Alertas</h3>
        ${[["seguidor", "Novo seguidor (Kick)"], ["inscricao", "Inscrição (Kick)"], ["doacao", "Doação"], ["raid", "Raid (Kick)"], ["som", "Som do alerta"], ["corvo", "Corvo voando no alerta"]]
          .map(([id, nome]) => `<label>${nome}<input type="checkbox" data-alerta="${id}" ${S.alertas[id] ? "checked" : ""}></label>`).join("")}
        <label>Volume do som <input type="range" min="0" max="100" value="${S.alertas.volume_som ?? 70}" id="volumeSomAlerta"> <span id="volumeSomValor">${S.alertas.volume_som ?? 70}%</span></label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          <button data-testar-alerta="seguidor">Testar seguidor</button>
          <button data-testar-alerta="inscricao">Testar inscrição</button>
          <button data-testar-alerta="doacao">Testar doação</button>
          <button data-testar-alerta="raid">Testar raid</button>
        </div>
        <p style="color:var(--muted);font-size:13px">Faixa no topo, sem tampar a tela. Avatar anima quando a Muninn fala.</p></div>
      <div class="cartao"><h3>Histórico de lives</h3>
        ${S.historico.length ? `<table><tr><th>Quando</th><th>Duração</th><th>Entradas</th><th>Pico</th></tr>
          ${S.historico.slice().reverse().map((h) => `<tr><td>${esc(h.quando)}</td><td>${fmtTempo(h.duracao)}</td><td>${h.entradas}</td><td>${h.pico}</td></tr>`).join("")}</table>`
          : `<p style="color:var(--muted)">nenhuma live registrada ainda</p>`}
        <p style="color:var(--muted);font-size:13px">Termômetro da sessão: ${uptimeSegundos() == null ? "fora do ar" : `no ar há ${fmtTempo(uptimeSegundos())}`} — a Muninn sugere pausa só para você.</p></div>
      <div class="cartao"><h3>Banidos</h3>
        ${S.banidos.length ? `<table>${S.banidos.map((b) => `<tr><td>${esc(b.nome)}</td><td>${esc(b.motivo)}</td><td><button data-desbanir="${esc(b.nome)}">Desbanir</button></td></tr>`).join("")}</table>`
          : `<p style="color:var(--muted)">ninguém banido</p>`}</div>`;
    $("#btnMeta").addEventListener("click", () => { S.config.meta_ligada = !S.config.meta_ligada; salvar(); PAINEIS.comunidade(); atualizarMetaPalco(); });
    $("#metaAtual").addEventListener("change", (e) => { S.config.meta_atual = Number(e.target.value) || 0; salvar(); PAINEIS.comunidade(); atualizarMetaPalco(); });
    $("#metaObjetivo").addEventListener("change", (e) => { S.config.meta_objetivo = Number(e.target.value) || 50; salvar(); PAINEIS.comunidade(); atualizarMetaPalco(); });
    document.querySelectorAll("[data-alerta]").forEach((c) => c.addEventListener("change", () => { S.alertas[c.dataset.alerta] = c.checked; salvar(); }));
    $("#volumeSomAlerta")?.addEventListener("input", (e) => {
      S.alertas.volume_som = Number(e.target.value);
      $("#volumeSomValor").textContent = `${e.target.value}%`;
      salvar();
    });
    document.querySelectorAll("[data-testar-alerta]").forEach((b) => b.addEventListener("click", () => {
      fecharPainel();
      dispararAlerta(b.dataset.testarAlerta, "visitante.teste", b.dataset.testarAlerta === "doacao" ? "R$ 10,00" : "42 pessoas");
    }));
    document.querySelectorAll("[data-desbanir]").forEach((b) => b.addEventListener("click", () => {
      S.banidos = S.banidos.filter((x) => x.nome !== b.dataset.desbanir); salvar(); PAINEIS.comunidade();
    }));
    $("#btnSorteio").addEventListener("click", () => {
      const nomes = Object.keys(S.pessoas);
      $("#sorteioResultado").textContent = nomes.length
        ? `Sorteado: ${nomes[Math.floor(Math.random() * nomes.length)]} (sorteio gratuito, sem compra nem chance extra)`
        : "Ninguém no chat ainda.";
    });
  },

  chat() {
    $("#painelConteudo").innerHTML = `<div class="cartao">
      <h3>Chat real da Kick</h3>
      <label>Nome do seu canal na Kick <input type="text" id="canalKickChat" value="${esc(S.config.canal_kick)}" placeholder="só o nome do canal"></label>
      <p id="chatKickDetalhe" style="color:var(--muted);font-size:13px">${esc(estado.chatKick.detalhe || "As mensagens da Kick aparecem aqui no programa e alimentam boas-vindas, respostas, Suspeitos e termômetro.")}</p>
      <p style="color:var(--muted);font-size:13px">Leitura sem login. As respostas automáticas aparecem no programa; enviar mensagem dentro da Kick exige login oficial dela, que ainda não foi ligado — nenhum segredo é pedido aqui.</p>
      <h3>Comandos do chat (Kick)</h3>
      <label>Comandos automáticos <input type="checkbox" id="cmdLigados" ${S.config.comandos_ligados ? "checked" : ""}></label>
      <label>Horário das lives <input type="text" id="horarioLives" value="${esc(S.config.horario_lives)}" placeholder="seg a sex, 20h"></label>
      <table>
        <tr><td>!instagram</td><td>@${esc(S.config.instagram)}</td></tr>
        <tr><td>!pix</td><td>chave Pix configurada</td></tr>
        <tr><td>!horario</td><td>horário das lives</td></tr>
        <tr><td>!uptime</td><td>tempo de live</td></tr>
        <tr><td>!comandos</td><td>lista de comandos</td></tr>
      </table>
      <p style="color:var(--muted);font-size:13px">Cooldown de 10s por comando. A Muninn filtra xingamento/spam e traz as perguntas boas; no Sem mic/Pausa ela assume o chat.</p>
      <h4>Detector de silêncio</h4>
      <label>Se você ficar quieto, a Muninn pode puxar assunto
        <input type="checkbox" id="silencioLigado" ${S.config.silencio_ligado ? "checked" : ""}></label>
      <label>Depois de quantos segundos <input type="number" min="10" max="600" id="silencioSegundos" value="${S.config.silencio_segundos}" style="width:80px"></label>
      <h4>Boas-vindas e respostas repetidas</h4>
      <label>Cumprimentar pelo nome quem chega/volta (1x por live)
        <input type="checkbox" id="boasVindas" ${S.config.boas_vindas ? "checked" : ""}></label>
      <label>Responder sozinha perguntas repetidas (horário, Instagram, Pix, jogo…)
        <input type="checkbox" id="respostasAuto" ${S.config.respostas_auto ? "checked" : ""}></label>
      <label style="display:block">Suas respostas (uma por linha: palavra-chave = resposta; pode usar {instagram} {horario} {pix} {jogo})
        <textarea id="respostasPersonalizadas" rows="4" style="width:100%" placeholder="spin = Hoje tem Spin &amp; Go!">${esc((S.config.respostas_personalizadas || []).map((r) => `${r.chave} = ${r.resposta}`).join("\n"))}</textarea></label>
      <button id="btnSimular">Simular mensagem no chat</button>
    </div>`;
    ligarCampoCanalKick($("#canalKickChat"));
    $("#cmdLigados").addEventListener("change", (e) => { S.config.comandos_ligados = e.target.checked; salvar(); });
    $("#horarioLives").addEventListener("change", (e) => { S.config.horario_lives = e.target.value; salvar(); });
    $("#silencioLigado").addEventListener("change", (e) => {
      S.config.silencio_ligado = e.target.checked; salvar();
      estado.ultimoSomMic = Date.now(); if (!e.target.checked) encerrarSilencio();
    });
    $("#silencioSegundos").addEventListener("change", (e) => {
      S.config.silencio_segundos = Math.max(10, Math.min(600, Number(e.target.value) || 45));
      e.target.value = S.config.silencio_segundos; salvar(); estado.ultimoSomMic = Date.now();
    });
    $("#boasVindas").addEventListener("change", (e) => { S.config.boas_vindas = e.target.checked; salvar(); });
    $("#respostasAuto").addEventListener("change", (e) => { S.config.respostas_auto = e.target.checked; salvar(); });
    $("#respostasPersonalizadas").addEventListener("change", (e) => {
      S.config.respostas_personalizadas = e.target.value.split("\n")
        .map((linha) => linha.split("=").map((x) => x.trim()))
        .filter(([chave, resposta]) => chave && resposta)
        .slice(0, 30)
        .map(([chave, resposta]) => ({ chave, resposta }));
      salvar();
    });
    $("#btnSimular").addEventListener("click", () => {
      const exemplos = [["ana.clara", "boa noite! que horas começa o spin?"], ["pedro.h", "!instagram"], ["luiza.m", "Muninn, clipa isso depois!"], ["rafa.t", "!uptime"], ["bia.souza", "qual seu instagram?"], ["leo.m", "como faço pra doar no pix?"]];
      const [autor, texto] = exemplos[Math.floor(Math.random() * exemplos.length)];
      receberMensagem(autor, texto);
    });
  },

  doacoes() {
    const total = S.doacoes.reduce((s, d) => s + d.valor, 0);
    const payload = S.config.chave_pix ? payloadPix(S.config.chave_pix, 0) : "";
    $("#painelConteudo").innerHTML = `
      <div class="cartao"><h3>Doações Pix</h3>
        <label>Chave Pix <input type="text" id="chavePix" value="${esc(S.config.chave_pix)}" placeholder="sua chave Pix"></label>
        <label>QR no palco <input type="checkbox" id="qrPalco" ${S.config.qr_pix_no_palco ? "checked" : ""}></label>
        <label>Meta de doações (R$) <input type="number" id="metaDoacoes" value="${S.config.meta_doacoes}"></label>
        ${payload ? `<p style="font-size:13px;color:var(--muted)">Pix copia e cola:</p>
          <textarea readonly rows="3" style="width:100%">${esc(payload)}</textarea>
          <button id="btnCopiarPix">Copiar</button>` : `<p style="color:var(--muted)">Configure a chave para gerar o copia e cola. O QR Code visual e a detecção automática entram com a API Pix própria (sem solução de terceiros).</p>`}
      </div>
      <div class="cartao"><h3>Registrar doação</h3>
        <label>Nome <input type="text" id="doadorNome"></label>
        <label>Valor (R$) <input type="number" id="doadorValor" step="0.01"></label>
        <label>Mensagem <input type="text" id="doadorMsg"></label>
        <button id="btnRegistrarDoacao" class="primario">Registrar e alertar</button>
        <p>Total registrado: <strong>R$ ${total.toFixed(2)}</strong>${S.config.meta_doacoes ? ` de R$ ${Number(S.config.meta_doacoes).toFixed(2)}` : ""}</p>
      </div>
      <div class="cartao"><h3>Histórico e ranking</h3>
        ${S.doacoes.length ? `<table>${S.doacoes.slice().reverse().map((d) => `<tr><td>${esc(d.nome)}</td><td>R$ ${d.valor.toFixed(2)}</td><td>${esc(d.mensagem)}</td></tr>`).join("")}</table>`
          : `<p style="color:var(--muted)">nenhuma doação registrada (registro manual por enquanto; Pix cai direto na sua conta)</p>`}
      </div>`;
    $("#chavePix").addEventListener("change", (e) => { S.config.chave_pix = e.target.value.trim(); salvar(); PAINEIS.doacoes(); });
    $("#qrPalco").addEventListener("change", (e) => { S.config.qr_pix_no_palco = e.target.checked; salvar(); });
    $("#metaDoacoes").addEventListener("change", (e) => { S.config.meta_doacoes = Number(e.target.value) || 0; salvar(); PAINEIS.doacoes(); });
    $("#btnCopiarPix")?.addEventListener("click", () => navigator.clipboard?.writeText(payload));
    $("#btnRegistrarDoacao").addEventListener("click", () => {
      const nome = $("#doadorNome").value.trim() || "anônimo";
      const valor = Number($("#doadorValor").value) || 0;
      const mensagem = $("#doadorMsg").value.trim();
      if (valor <= 0) return;
      S.doacoes.push({ nome, valor, mensagem });
      registrarPessoa(nome).doado += valor;
      salvar(); fecharPainel();
      dispararAlerta("doacao", nome, `R$ ${valor.toFixed(2)}`);
      if (mensagem) adicionarMensagem(nome, mensagem, "", "Pix");
    });
  },

  ajustes() {
    $("#painelConteudo").innerHTML = `
      <div class="cartao"><h3>Atualização do programa</h3>
        <p id="estadoAtualizacao" style="font-size:13px;color:var(--muted)">versão atual: conferindo…</p>
        <p>
          <button id="btnVerificarAtualizacao">Verificar atualização</button>
          <button id="btnBaixarAtualizacao" class="primario" style="display:none">Baixar e atualizar agora</button>
        </p>
        <div id="progressoAtualizacao" style="display:none;margin:6px 0">
          <div style="height:10px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden">
            <div id="progressoAtualizacaoBarra" style="height:100%;width:0%;background:var(--laranja);transition:width .3s"></div>
          </div>
          <p id="progressoAtualizacaoTexto" style="font-size:13px;color:var(--muted);margin:4px 0 0"></p>
        </div>
        <p style="color:var(--muted);font-size:13px">Sem ir ao GitHub: o programa confere, baixa a versão nova, abre ela e fecha esta.</p>
      </div>
      <div class="cartao"><h3>Saúde do PC</h3>
        <p id="saudeDetalhe" style="font-size:13px;color:var(--muted)">medindo CPU e memória do programa e do sistema…</p>
        <label>Mostrar no topo (só você vê, não vai pra live)
          <input type="checkbox" id="saudeLigada" ${S.config.saude_ligada ? "checked" : ""}></label>
        <label>Aliviar sozinho se apertar (prévia, desenho e qualidade, sem travar)
          <input type="checkbox" id="saudeAutomatica" ${S.config.saude_automatica ? "checked" : ""}></label>
        <button id="btnSaudeNormal">Voltar ao normal agora</button>
        <p style="color:var(--muted);font-size:13px">Mede CPU/memória de verdade a cada 3s. Temperatura não é mostrada porque a leitura não é confiável em todo notebook.</p>
      </div>
      <div class="cartao"><h3>Geral</h3>
        <label>Canal da Kick <input type="text" id="canalKick" value="${esc(S.config.canal_kick)}" placeholder="seu canal"></label>
        <label>@ do Instagram <input type="text" id="instagram" value="${esc(S.config.instagram)}"></label>
        <label>Frase do Início <input type="text" id="fraseInicio" value="${esc(S.config.frase_inicio)}"></label>
        <label>Frase do Fim <input type="text" id="fraseFim" value="${esc(S.config.frase_fim)}"></label>
      </div>
      <div class="cartao"><h3>Transmissão para a Kick (sem OBS)</h3>
        <p id="estadoTransmissao" style="font-size:13px;color:var(--muted)">verificando chave e motor…</p>
        <label>Chave de transmissão da Kick
          <input type="password" id="chaveKick" autocomplete="off" placeholder="cole aqui — vai para o cofre do Windows"></label>
        <p>
          <button id="btnSalvarChave" class="primario">Guardar chave no cofre</button>
          <button id="btnApagarChave">Apagar chave</button>
          <button id="btnBaixarMotor">Baixar motor de transmissão (~30 MB)</button>
        </p>
        <div id="progressoMotor" style="display:none;margin:6px 0">
          <div style="height:10px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden">
            <div id="progressoMotorBarra" style="height:100%;width:0%;background:var(--laranja);transition:width .3s"></div>
          </div>
          <p id="progressoMotorTexto" style="font-size:13px;color:var(--muted);margin:4px 0 0"></p>
        </div>
        <label>Qualidade
          <select id="qualidadeLive">
            <option value="1080p60" ${S.config.qualidade_live === "1080p60" ? "selected" : ""}>1080p60 · 8.000 kbps</option>
            <option value="1080p30" ${S.config.qualidade_live === "1080p30" ? "selected" : ""}>1080p30 · 6.000 kbps</option>
            <option value="720p30" ${S.config.qualidade_live === "720p30" ? "selected" : ""}>720p30 · 3.500 kbps (recomendado, leve)</option>
            <option value="540p30" ${S.config.qualidade_live === "540p30" ? "selected" : ""}>540p30 · 2.200 kbps (notebook fraco)</option>
          </select></label>
        <p style="color:var(--muted);font-size:13px">Servidor: rtmps://fa723fc1b171.global-contribute.live-video.net:443/app<br>
        A chave fica no Creator Dashboard da Kick, em Channel → Stream URL and Key. Nunca cole a chave no chat nem em arquivo — só aqui, que ela vai para o cofre do Windows. Título e categoria continuam definidos no painel da Kick.</p>
      </div>
      <div class="cartao"><h3>Pôquer</h3>
        <label>Mesas na tela
          <select id="mesasGrade">${[2, 4, 6, 8].map((n) => `<option ${S.config.mesas_grade === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <p style="color:var(--muted);font-size:13px">Máx. 8 mesas. Foco: pedindo ação &gt; sob o mouse (teclas 1–8 trocam o foco). Nunca análise de mão ao vivo.</p>
      </div>
      <div class="cartao"><h3>Overlay (escondido aqui)</h3>
        <p style="color:var(--muted);font-size:13px">Mesmo visual da versão web. No dia a dia você pede para a Muninn; os ajustes ficam aqui.</p>
        <div class="temas-overlay">${TEMAS_OVERLAY.map(([nome, a, b]) => `<button data-tema="${nome}" title="${nome}" style="background:linear-gradient(90deg,${a},${b})">${nome}</button>`).join("")}</div>
        <label>Cor 1 <input type="color" id="ovAccent" value="${S.config.overlay.accent}"></label>
        <label>Cor 2 <input type="color" id="ovAccent2" value="${S.config.overlay.accent2}"></label>
        <label>Fonte dos títulos
          <select id="ovFonte">
            <option value="forte" ${S.config.overlay.fonte === "forte" ? "selected" : ""}>Forte</option>
            <option value="redonda" ${S.config.overlay.fonte === "redonda" ? "selected" : ""}>Redonda</option>
            <option value="mono" ${S.config.overlay.fonte === "mono" ? "selected" : ""}>Mono</option>
          </select></label>
        <label>Nome do canal (etiqueta da webcam) <input type="text" id="ovNomeCanal" value="${esc(S.config.overlay.nome_canal)}"></label>
        <label>Texto do Início/Pausa <input type="text" id="ovSubtitulo" value="${esc(S.config.overlay.subtitulo)}"></label>
        <label><input type="checkbox" id="ovCam" ${S.config.overlay.mostrar_cam ? "checked" : ""}> Webcam nas cenas</label>
        <label><input type="checkbox" id="ovChat" ${S.config.overlay.mostrar_chat ? "checked" : ""}> Chat no palco</label>
        <label><input type="checkbox" id="ovInsta" ${S.config.overlay.mostrar_insta ? "checked" : ""}> Instagram pequenininho na webcam</label>
        <label><input type="checkbox" id="ovEspelhar" ${S.config.overlay.espelhar ? "checked" : ""}> Espelhar câmera</label>
        <label>Tamanho dos títulos <input type="range" id="ovTitulo" min="70" max="180" value="${Math.round(S.config.overlay.titulo_escala * 100)}"></label>
        <label>Cantos arredondados <input type="range" id="ovRadius" min="0" max="32" value="${S.config.overlay.radius}"></label>
        <label>Opacidade das camadas <input type="range" id="ovOpacidade" min="40" max="100" value="${Math.round(S.config.overlay.opacidade * 100)}"></label>
        <h4>Perfis de overlay</h4>
        <label>Nome do perfil <input type="text" id="perfilNome" placeholder="ex.: pôquer"></label>
        <button id="btnSalvarPerfil">Salvar atual</button>
        <div id="listaPerfis">${S.config.perfis_overlay.map((pf, i) => `<div class="item-check"><span>${esc(pf.nome)}</span><span><button data-aplicar-perfil="${i}">Aplicar</button> <button data-apagar-perfil="${i}">Apagar</button></span></div>`).join("") || "<p style='color:var(--muted);font-size:13px'>Nenhum perfil salvo ainda.</p>"}</div>
        <p id="estadoNativo" style="font-size:13px;color:var(--muted)">verificando motor Rust…</p>
      </div>`;
    $("#saudeLigada").addEventListener("change", (e) => { S.config.saude_ligada = e.target.checked; salvar(); consultarSaudePc(); });
    $("#saudeAutomatica").addEventListener("change", (e) => { S.config.saude_automatica = e.target.checked; salvar(); });
    $("#btnSaudeNormal").addEventListener("click", () => {
      const antes = estado.saude.nivel;
      estado.saude.nivel = 0; estado.saude.acima = 0; estado.saude.abaixo = 0;
      estado.saude.pausadaAte = Date.now() + 5 * 60000; // respeita a mão dele por 5 min
      aplicarNivelSaude(antes);
      avisoPrivado("Saúde do PC: voltei ao normal e seguro o alívio automático por 5 minutos.");
    });
    aplicarNivelSaude(null);
    const ligar = (id, chave) => $(`#${id}`).addEventListener("change", (e) => { S.config[chave] = e.target.value; salvar(); });
    ligarCampoCanalKick($("#canalKick"));
    $("#instagram").addEventListener("change", (e) => {
      S.config.instagram = e.target.value.replace(/^@/, "").trim(); salvar();
      document.querySelectorAll(".insta-selo").forEach((el) => { el.innerHTML = `<span class="ig">◎</span> @${esc(S.config.instagram)}`; });
    });
    $("#fraseInicio").addEventListener("change", (e) => { S.config.frase_inicio = e.target.value; salvar(); if (estado.cena === "inicio") { const f = $(".frase-grande"); if (f) f.textContent = e.target.value; } });
    $("#fraseFim").addEventListener("change", (e) => { S.config.frase_fim = e.target.value; salvar(); if (estado.cena === "fim") { const f = $(".frase-grande"); if (f) f.textContent = e.target.value; } });
    $("#mesasGrade").addEventListener("change", (e) => { S.config.mesas_grade = Number(e.target.value); estado.mesaFoco = 0; salvar(); if (estado.cena === "poker") renderCena(); });
    const mb = (b) => (b / 1048576).toFixed(1).replace(".", ",");
    const mostrarEstadoTransmissao = async () => {
      const el = $("#estadoTransmissao");
      if (!el) return null;
      const est = await consultarTransmissao();
      el.textContent = !est ? "motor de transmissão não respondeu (fora do programa desktop?)"
        : `Chave: ${est.chave_guardada ? "guardada no cofre ✓" : est.chave_erro ? `cofre não respondeu (${est.chave_erro})` : "não guardada"} · Motor: ${est.ffmpeg_pronto ? "pronto ✓" : est.motor_baixando ? "baixando…" : "não baixado"}${est.motor_erro && !est.ffmpeg_pronto ? ` · Erro: ${est.motor_erro}` : ""}${est.ultimo_erro ? ` · Último erro: ${est.ultimo_erro}` : ""}`;
      const btnMotor = $("#btnBaixarMotor");
      const caixa = $("#progressoMotor");
      if (est && est.motor_baixando) {
        const pct = est.motor_total > 0 ? Math.min(100, Math.floor(est.motor_baixados * 100 / est.motor_total)) : 0;
        if (btnMotor) { btnMotor.disabled = true; btnMotor.textContent = `Baixando motor… ${pct}%`; }
        if (caixa) {
          caixa.style.display = "block";
          $("#progressoMotorBarra").style.width = `${pct}%`;
          $("#progressoMotorTexto").textContent = est.motor_total > 0
            ? `Baixando o motor: ${mb(est.motor_baixados)} de ${mb(est.motor_total)} MB (${pct}%) — sem janela de terminal, é só esperar.`
            : `Baixando o motor: ${mb(est.motor_baixados)} MB…`;
        }
      } else {
        if (caixa) caixa.style.display = "none";
        if (btnMotor) {
          btnMotor.disabled = !!(est && est.ffmpeg_pronto);
          btnMotor.textContent = est && est.ffmpeg_pronto ? "Motor pronto ✓"
            : est && est.motor_erro ? "Tentar baixar o motor de novo (~30 MB)"
            : "Baixar motor de transmissão (~30 MB)";
        }
      }
      return est;
    };
    let acompanhandoMotor = false;
    const acompanharDownloadMotor = async () => {
      if (acompanhandoMotor) return;
      acompanhandoMotor = true;
      try {
        for (;;) {
          const est = await mostrarEstadoTransmissao();
          if (!est || !est.motor_baixando) break;
          await new Promise((r) => setTimeout(r, 500));
        }
      } finally { acompanhandoMotor = false; }
    };
    mostrarEstadoTransmissao();
    $("#btnSalvarChave").addEventListener("click", async () => {
      const campo = $("#chaveKick");
      const chave = campo.value.trim();
      campo.value = "";
      if (!chave) return;
      try { await inv("salvar_chave_kick", { chave }); mensagemSistema("Chave guardada no cofre do Windows."); }
      catch (e) { mensagemSistema(`Não guardou a chave: ${e}`); }
      mostrarEstadoTransmissao();
    });
    $("#btnApagarChave").addEventListener("click", async () => {
      try { await inv("apagar_chave_kick"); mensagemSistema("Chave apagada do cofre."); } catch (e) { mensagemSistema(String(e)); }
      mostrarEstadoTransmissao();
    });
    $("#btnBaixarMotor").addEventListener("click", async (e) => {
      e.target.disabled = true; e.target.textContent = "Baixando motor… 0%";
      const promessa = inv("baixar_motor_transmissao");
      acompanharDownloadMotor();
      try { await promessa; mensagemSistema("Motor de transmissão pronto."); }
      catch (erro) { mensagemSistema(`Não baixou o motor: ${erro}`); }
      mostrarEstadoTransmissao();
    });
    mostrarEstadoTransmissao().then((est) => { if (est && est.motor_baixando) acompanharDownloadMotor(); });
    $("#qualidadeLive").addEventListener("change", (e) => { S.config.qualidade_live = e.target.value; salvar(); });
    document.querySelectorAll("[data-tema]").forEach((b) => b.addEventListener("click", () => {
      const tema = TEMAS_OVERLAY.find(([nome]) => nome === b.dataset.tema);
      S.config.overlay.accent = tema[1]; S.config.overlay.accent2 = tema[2];
      salvar(); aplicarOverlay(); PAINEIS.ajustes();
    }));
    const ovCor = (id, chave) => $(`#${id}`).addEventListener("input", (e) => { S.config.overlay[chave] = e.target.value; salvar(); aplicarOverlay(); });
    ovCor("ovAccent", "accent"); ovCor("ovAccent2", "accent2");
    $("#ovFonte").addEventListener("change", (e) => { S.config.overlay.fonte = e.target.value; salvar(); aplicarOverlay(); });
    $("#ovNomeCanal").addEventListener("change", (e) => { S.config.overlay.nome_canal = e.target.value; salvar(); renderCena(); });
    $("#ovSubtitulo").addEventListener("change", (e) => { S.config.overlay.subtitulo = e.target.value; salvar(); if (estado.cena === "inicio" || estado.cena === "pausa") renderCena(); });
    const ovToggle = (id, chave) => $(`#${id}`).addEventListener("change", (e) => { S.config.overlay[chave] = e.target.checked; salvar(); renderCena(); });
    ovToggle("ovCam", "mostrar_cam"); ovToggle("ovChat", "mostrar_chat");
    ovToggle("ovInsta", "mostrar_insta"); ovToggle("ovEspelhar", "espelhar");
    $("#ovTitulo").addEventListener("input", (e) => { S.config.overlay.titulo_escala = Number(e.target.value) / 100; salvar(); aplicarOverlay(); });
    $("#ovRadius").addEventListener("input", (e) => { S.config.overlay.radius = Number(e.target.value); salvar(); aplicarOverlay(); });
    $("#ovOpacidade").addEventListener("input", (e) => { S.config.overlay.opacidade = Number(e.target.value) / 100; salvar(); aplicarOverlay(); });
    $("#btnSalvarPerfil").addEventListener("click", () => {
      const nome = $("#perfilNome").value.trim() || `Perfil ${S.config.perfis_overlay.length + 1}`;
      S.config.perfis_overlay.push({ nome, overlay: structuredClone(S.config.overlay) });
      salvar(); PAINEIS.ajustes();
    });
    document.querySelectorAll("[data-aplicar-perfil]").forEach((b) => b.addEventListener("click", () => {
      S.config.overlay = { ...S.config.overlay, ...structuredClone(S.config.perfis_overlay[Number(b.dataset.aplicarPerfil)].overlay) };
      salvar(); aplicarOverlay(); renderCena(); PAINEIS.ajustes();
    }));
    document.querySelectorAll("[data-apagar-perfil]").forEach((b) => b.addEventListener("click", () => {
      S.config.perfis_overlay.splice(Number(b.dataset.apagarPerfil), 1);
      salvar(); PAINEIS.ajustes();
    }));
    const mostrarAtualizacao = (est, erro) => {
      const el = $("#estadoAtualizacao"); if (!el) return;
      const btnBaixar = $("#btnBaixarAtualizacao");
      if (erro) { el.textContent = erro; if (btnBaixar) btnBaixar.style.display = "none"; return; }
      if (!est) { el.textContent = "atualização só no programa desktop"; return; }
      el.textContent = est.tem_atualizacao
        ? `Versão nova disponível: ${est.versao_nova} (você está na ${est.versao_atual})${est.notas ? ` — ${est.notas}` : ""}`
        : `Você está na versão ${est.versao_atual}${est.versao_nova ? " — é a mais nova" : ""}.`;
      if (btnBaixar) btnBaixar.style.display = est.tem_atualizacao ? "" : "none";
    };
    if (inv) inv("estado_atualizacao").then((est) => mostrarAtualizacao(est)).catch(() => mostrarAtualizacao(null));
    else mostrarAtualizacao(null);
    $("#btnVerificarAtualizacao").addEventListener("click", async (e) => {
      if (!inv) return mostrarAtualizacao(null);
      e.target.disabled = true; e.target.textContent = "Verificando…";
      try { mostrarAtualizacao(await inv("verificar_atualizacao")); }
      catch (erro) { mostrarAtualizacao(null, String(erro)); }
      e.target.disabled = false; e.target.textContent = "Verificar atualização";
    });
    $("#btnBaixarAtualizacao").addEventListener("click", async (e) => {
      e.target.disabled = true;
      const caixa = $("#progressoAtualizacao"); if (caixa) caixa.style.display = "block";
      const promessa = inv("baixar_atualizacao");
      const timer = setInterval(async () => {
        try {
          const est = await inv("estado_atualizacao");
          const pct = est.total > 0 ? Math.min(100, Math.floor(est.baixados * 100 / est.total)) : 0;
          const barra = $("#progressoAtualizacaoBarra"); if (barra) barra.style.width = `${pct}%`;
          const txt = $("#progressoAtualizacaoTexto");
          if (txt) txt.textContent = `Baixando a versão nova: ${mb(est.baixados)} de ${mb(est.total)} MB (${pct}%) — quando terminar, ela abre sozinha e esta fecha.`;
          e.target.textContent = `Baixando… ${pct}%`;
        } catch { /* painel fechou */ }
      }, 500);
      try { await promessa; mensagemSistema("Atualização baixada — abrindo a versão nova."); }
      catch (erro) {
        mensagemSistema(`Não atualizou: ${erro}`);
        mostrarAtualizacao(null, `Não atualizou: ${erro} — pode tentar de novo.`);
        e.target.disabled = false; e.target.textContent = "Tentar atualizar de novo";
      }
      clearInterval(timer);
    });
    if (inv) {
      Promise.all([inv("estado"), inv("estado_nativo")])
        .then(([e, n]) => { $("#estadoNativo").textContent = `${e} · ${n.join(" · ")}`; })
        .catch(() => { $("#estadoNativo").textContent = "motor Rust não respondeu"; });
    } else {
      $("#estadoNativo").textContent = "abrindo fora do programa desktop (sem motor Rust)";
    }
  },
};

/* ---------- início ---------- */
aplicarOverlay();
const avatarTopoImg = $("#avatarTopoImg"); if (avatarTopoImg) avatarTopoImg.src = MUNINN_LOGO;
montarDock();
atualizarBotaoLive();
consultarSaudePc();
renderCena();
mensagemSistema("Muninn Live pronto. Toque em Início para verificar e começar.");
conectarChatKick();
if (inv) inv("estado").then((e) => mensagemSistema(e)).catch(() => {});
if (inv) inv("verificar_atualizacao").then((est) => {
  if (est && est.tem_atualizacao) mensagemSistema(`Tem versão nova do Muninn Live (${est.versao_nova}) — atualiza em Ajustes → Atualização, sem ir ao GitHub.`);
}).catch(() => {});
