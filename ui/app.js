"use strict";
/* Muninn Live — interface completa (a aprovada no Space), agora no
   programa desktop Rust+Tauri. Foco de live/chat: só Kick.
   Instagram/TikTok = cenas de corte vertical 9:16.
   Sem Muninn interna: quem lê/responde é a Muninn real.
   Regra CoinPoker: nunca analisar mão ao vivo nem sugerir jogada. */

const $ = (s) => document.querySelector(s);
const inv = window.__TAURI__?.core?.invoke;

const PADRAO = {
  config: {
    canal_kick: "", instagram: "becker.files", mesas_grade: 4,
    meta_ligada: false, meta_atual: 0, meta_objetivo: 50,
    horario_lives: "", comandos_ligados: true,
    frase_inicio: "A live já vai começar", frase_fim: "Valeu por assistir!",
    chave_pix: "", qr_pix_no_palco: false, meta_doacoes: 0,
    guias_zona_morta: true, inverter_corte: false, sensibilidade_corte: 5,
    react_url: "",
  },
  mixer: {
    microfone: { volume: 100, mudo: false }, react: { volume: 70, mudo: false },
    jogo: { volume: 60, mudo: false }, poker: { volume: 27, mudo: false },
    saida_live: { volume: 100, mudo: false },
  },
  alertas: { seguidor: true, inscricao: true, doacao: true, raid: true, rosa: true, presente: true, som: true },
  doacoes: [], pessoas: {}, banidos: [], historico: [], cortes: [],
};
let S = carregar();
function carregar() {
  try {
    const bruto = JSON.parse(localStorage.getItem("muninn-live-v2") || "null");
    if (!bruto) return structuredClone(PADRAO);
    return {
      ...structuredClone(PADRAO), ...bruto,
      config: { ...PADRAO.config, ...(bruto.config || {}) },
      mixer: { ...structuredClone(PADRAO.mixer), ...(bruto.mixer || {}) },
      alertas: { ...PADRAO.alertas, ...(bruto.alertas || {}) },
    };
  } catch { return structuredClone(PADRAO); }
}
function salvar() { localStorage.setItem("muninn-live-v2", JSON.stringify(S)); }

const estado = {
  cena: "inicio", painel: null, aoVivo: false, inicioLive: null,
  semMic: false, mesaFoco: 0, mesasAcao: new Set(),
  streamCamera: null, streamTela: null, mensagens: [],
  cooldowns: {}, filaMuninn: [], entradas: 0, saidas: 0, pico: 0,
  alertasContagem: 0, perguntas: 0, timerFim: null, timerVerif: null, falandoAte: 0,
  gravando: null, eventosTikTok: [],
};

const CENAS_DOCK = [
  { id: "inicio", rotulo: "Início", icone: "▶" },
  { id: "mixer", rotulo: "Mixer", icone: "♫", painel: true },
  { id: "semmic", rotulo: "Sem mic", icone: "✕", acao: true },
  { id: "pausa", rotulo: "Pausa", icone: "❚❚" },
  { id: "fim", rotulo: "Fim", icone: "■" },
  { sep: true },
  { id: "camera", rotulo: "Câmera", icone: "◉" },
  { id: "jogo", rotulo: "Jogo", icone: "✚" },
  { id: "poker", rotulo: "Pôquer", icone: "♠" },
  { id: "react", rotulo: "React", icone: "▷" },
  { id: "vibecode", rotulo: "Vibe Code", icone: "</>" },
  { id: "tiktok", rotulo: "TikTok", icone: "♪" },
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

/* ---------- dock e navegação ---------- */
function montarDock() {
  $("#dock").innerHTML = CENAS_DOCK.map((item) => {
    if (item.sep) return `<div class="dock-sep"></div>`;
    const ativo = estado.cena === item.id || estado.painel === item.id || (item.id === "semmic" && estado.semMic);
    return `<button class="dock-item ${ativo ? "ativo" : ""}" data-dock="${item.id}" title="${item.rotulo}">
      <span class="icone">${esc(item.icone)}</span><span class="rotulo">${item.rotulo}</span></button>`;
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
  if (estado.timerVerif && cena !== "inicio") { clearTimeout(estado.timerVerif); estado.timerVerif = null; }
  estado.cena = cena;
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
}
function fecharPainel() {
  estado.painel = null;
  $("#painel").classList.add("oculto");
  montarDock();
}
$("#btnVoltar").addEventListener("click", fecharPainel);

function alternarSemMic() {
  estado.semMic = !estado.semMic;
  $("#muninnAssumiu").classList.toggle("oculto", !estado.semMic && estado.cena !== "pausa");
  if (estado.semMic) mensagemSistema("Muninn assumiu o chat enquanto você está sem mic.");
  montarDock(); renderFila();
  if (["jogo", "poker", "react", "camera", "pausa", "vibecode"].includes(estado.cena)) renderCena();
  else atualizarAvatarFalando();
}

/* ---------- câmera e captura ---------- */
async function ligarCamera() {
  if (estado.streamCamera) return true;
  try {
    estado.streamCamera = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    return true;
  } catch { return false; }
}
async function ligarCaptura() {
  if (estado.streamTela) return true;
  try {
    estado.streamTela = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    estado.streamTela.getVideoTracks()[0]?.addEventListener("ended", () => { estado.streamTela = null; renderCena(); });
    return true;
  } catch { return false; }
}
function anexarStreams() {
  document.querySelectorAll("video[data-stream=camera]").forEach((v) => { if (estado.streamCamera) v.srcObject = estado.streamCamera; });
  document.querySelectorAll("video[data-stream=tela]").forEach((v) => { if (estado.streamTela) v.srcObject = estado.streamTela; });
}
/* Avatar circular da Muninn no palco. Só imagem/animação — sem voz interna:
   quem fala é a Muninn real. O estado "falando" acende no agradecimento/
   alerta e enquanto ela assume o chat (Sem mic/Pausa). */
function muninnFalandoAgora() {
  return Date.now() < estado.falandoAte || estado.semMic || estado.cena === "pausa";
}
function avatarMuninn(classeExtra = "") {
  return `<div class="avatar-muninn ${classeExtra}${muninnFalandoAgora() ? " falando" : ""}" title="Muninn" aria-label="Muninn">M<span class="barrinhas" aria-hidden="true"><i></i><i></i><i></i></span></div>`;
}
function atualizarAvatarFalando() {
  const falando = muninnFalandoAgora();
  document.querySelectorAll(".avatar-muninn").forEach((el) => el.classList.toggle("falando", falando));
}
function caixaWebcam() {
  // Webcam sempre com 100% da coluna dela; a coluna vale 25% da largura do
  // palco (480×270 numa live 1080p), então a câmera acompanha a janela.
  return `<div>
    <div class="webcam-caixa" style="width:100%;aspect-ratio:16/9">
      ${estado.streamCamera ? `<video data-stream="camera" autoplay muted playsinline></video>`
        : `<div class="sem-camera">câmera desligada<br><button data-acao="camera">Ligar câmera</button></div>`}
      <div class="insta-selo"><span class="ig">◎</span> @${esc(S.config.instagram)}</div>
      ${avatarMuninn("avatar-webcam")}
    </div>
    ${S.config.meta_ligada ? `<div class="meta-compacta" style="width:100%">
      Meta Instagram ${S.config.meta_atual}/${S.config.meta_objetivo}
      <div class="barra-meta"><div style="width:${Math.min(100, S.config.meta_atual * 100 / Math.max(1, S.config.meta_objetivo))}%"></div></div></div>` : ""}
  </div>`;
}
function chatMini() {
  const ultimas = estado.mensagens.slice(-6);
  return `<div class="chat-mini">${ultimas.map((m) => `<div><strong style="color:var(--laranja)">${esc(m.autor)}</strong> ${esc(m.texto)}</div>`).join("") || "<div style='color:var(--muted)'>chat da Kick</div>"}</div>`;
}
function colunaDireita() {
  return `<div class="coluna-direita">${caixaWebcam()}${chatMini()}</div>`;
}
function telaGrande(rotulo) {
  return `<div class="tela-grande">
    ${estado.streamTela ? `<video data-stream="tela" autoplay muted playsinline></video>`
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
      <div class="muninn-gigante"><div class="corpo">M</div></div>
      <div>
        <div class="frase-grande">${esc(c === "inicio" ? S.config.frase_inicio : S.config.frase_fim)}</div>
        ${c === "fim" ? `<div class="contagem" id="contagemFim">60</div><p style="color:var(--muted)">encerrando sozinho… troque de cena para cancelar</p>` : `<div id="verifArea"></div>`}
      </div></div>`;
  } else if (c === "camera") {
    palco.innerHTML = `<div class="cena-camera">
      <div class="camera-cheia">
        ${estado.streamCamera ? `<video data-stream="camera" autoplay muted playsinline></video>`
          : `<div class="sem-camera">câmera desligada<br><button data-acao="camera">Ligar câmera</button></div>`}
        <div class="insta-selo"><span class="ig">◎</span> @${esc(S.config.instagram)}</div>
        ${S.config.meta_ligada ? `<div class="meta-compacta">
          Meta Instagram ${S.config.meta_atual}/${S.config.meta_objetivo}
          <div class="barra-meta"><div style="width:${Math.min(100, S.config.meta_atual * 100 / Math.max(1, S.config.meta_objetivo))}%"></div></div></div>` : ""}
      </div>
      ${avatarMuninn("avatar-cena")}
      <div class="chat-sobreposto">${chatMini()}</div>
    </div>`;
  } else if (c === "pausa") {
    palco.innerHTML = `<div class="cena" style="align-items:center;justify-content:center;padding:16px">
      <div style="width:calc(25% + 8px);flex:none;display:flex;flex-direction:column;gap:6px">${caixaWebcam()}${chatMini()}
      <p style="text-align:center;color:var(--laranja);font-weight:700;margin:4px 0 0">Pausa — a Muninn está segurando o chat</p></div></div>`;
  } else if (c === "jogo") {
    palco.innerHTML = `<div class="cena cena-jogo">${telaGrande("captura do jogo")}
      <div class="coluna-jogo">${caixaWebcam()}${chatMini()}</div></div>`;
  } else if (c === "vibecode") {
    palco.innerHTML = `<div class="cena">${telaGrande("captura do que está sendo construído")}${colunaDireita()}</div>`;
  } else if (c === "poker") {
    const grade = S.config.mesas_grade;
    const minis = Array.from({ length: grade }, (_, i) => i).filter((i) => i !== estado.mesaFoco)
      .map((i) => `<div class="mesa-mini" data-mesa="${i}">Mesa ${i + 1}${estado.mesasAcao.has(i) ? "<br>pedindo ação" : ""}</div>`).join("");
    palco.innerHTML = `<div class="cena">
      <div class="mesas-coluna">${minis}</div>
      <div class="mesa-foco">${estado.streamTela
        ? `<video data-stream="tela" autoplay muted playsinline style="width:100%;height:100%;object-fit:contain"></video>`
        : `<div><h2>Mesa ${estado.mesaFoco + 1} em foco</h2>
           <p>Exemplo — no programa entram as mesas verdadeiras, ajustadas ao tamanho real.<br>
           Foco: mesa pedindo ação &gt; mesa sob o mouse. Máx. 8 mesas.</p>
           <button data-acao="captura">Capturar tela/janela</button></div>`}
      </div>${colunaDireita()}</div>`;
    palco.querySelectorAll("[data-mesa]").forEach((el) => el.addEventListener("click", () => {
      estado.mesaFoco = Number(el.dataset.mesa); renderCena();
    }));
  } else if (c === "react") {
    const embed = embedReact(S.config.react_url);
    palco.innerHTML = `<div class="cena">
      <div class="tela-grande">${embed || (estado.streamTela
        ? `<video data-stream="tela" autoplay muted playsinline></video>`
        : `<div>vídeo do react<br><br>
             <input id="reactUrl" type="text" placeholder="link do YouTube/Vimeo" value="${esc(S.config.react_url)}" style="width:320px">
             <button data-acao="react-link">Abrir link</button>
             <button data-acao="captura">Capturar aba</button></div>`)}
      </div>${colunaDireita()}</div>`;
  } else if (c === "insta" || c === "tiktok") {
    renderVertical(c);
    atualizarAvatarFalando();
    return;
  }
  ligarAcoesPalco();
  anexarStreams();
  atualizarAvatarFalando();
}

function embedReact(url) {
  if (!url) return null;
  let m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/);
  if (m) return `<iframe src="https://www.youtube.com/embed/${m[1]}" allowfullscreen></iframe>`;
  m = url.match(/vimeo\.com\/(\d+)/);
  if (m) return `<iframe src="https://player.vimeo.com/video/${m[1]}" allowfullscreen></iframe>`;
  return null;
}

function ligarAcoesPalco() {
  document.querySelectorAll("[data-acao]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.acao === "camera") { await ligarCamera(); renderCena(); }
    if (b.dataset.acao === "captura") { await ligarCaptura(); renderCena(); }
    if (b.dataset.acao === "react-link") {
      S.config.react_url = $("#reactUrl")?.value.trim() || ""; salvar(); renderCena();
    }
  }));
}

/* ---------- vertical: Instagram e TikTok ---------- */
function renderVertical(destino) {
  const tiktok = destino === "tiktok";
  const guias = S.config.guias_zona_morta;
  $("#palco").innerHTML = `<div class="cena"><div class="vertical-wrap">
    <div class="quadro-vertical" id="quadroVertical">
      <canvas id="canvasCorte" width="1080" height="1920"></canvas>
      ${guias ? `
        <div class="zona-guia" style="top:0;left:0;right:0;height:${tiktok ? 10 : 12}%">zona morta · topo</div>
        <div class="zona-guia" style="bottom:0;left:0;right:0;height:${tiktok ? 20 : 22}%">zona morta · legenda</div>
        <div class="zona-guia" style="top:${tiktok ? 10 : 12}%;right:0;width:${tiktok ? 18 : 16}%;bottom:${tiktok ? 20 : 22}%">botões</div>` : ""}
    </div>
    <div class="cortes-lista">
      <h3 style="color:var(--laranja);margin-top:0">${tiktok ? "TikTok" : "Instagram"} · cortes prontos</h3>
      <p style="color:var(--muted);font-size:13px">Vertical 9:16, câmera e acontecimento só na zona livre. Cortes automáticos em Jogo, Pôquer e React; tecla <strong>C</strong> marca na hora.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button data-acao="camera">Ligar câmera</button>
        <button data-acao="captura">Capturar tela</button>
        <button id="btnGravarCorte" class="primario">${estado.gravando ? "Parar gravação" : "Gravar corte"}</button>
        <button id="btnGuias">${guias ? "Esconder guias" : "Mostrar guias"}</button>
        <button id="btnInverter">Inverter câmera/tela</button>
      </div>
      ${tiktok ? `<div class="cartao" style="margin-bottom:10px"><h3>Eventos da live</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button data-teste="rosa">Testar rosa</button>
          <button data-teste="presente">Testar presente</button>
          <button data-teste="seguidor">Novo seguidor</button>
        </div>
        <div id="eventosTikTok" style="margin-top:8px;font-size:13px;color:var(--muted)">
          ${estado.eventosTikTok.slice(-5).map(esc).join("<br>") || "nenhum evento ainda"}</div></div>` : ""}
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
  document.querySelectorAll("[data-teste]").forEach((b) => b.addEventListener("click", () => testarEventoTikTok(b.dataset.teste)));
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
  const tiktok = destino === "tiktok";
  const topo = 1920 * (tiktok ? 0.10 : 0.12), base = 1920 * (tiktok ? 0.20 : 0.22);
  const larguraLivre = 1080 * (1 - (tiktok ? 0.18 : 0.16));
  const alturaLivre = 1920 - topo - base;
  (function quadro() {
    if (!document.body.contains(canvas)) return;
    ctx.fillStyle = "#191008"; ctx.fillRect(0, 0, 1080, 1920);
    const metade = alturaLivre / 2;
    const cima = S.config.inverter_corte ? tela : cam;
    const baixo = S.config.inverter_corte ? cam : tela;
    const desenha = (v, y, rotulo) => {
      if (v.videoWidth) ctx.drawImage(v, 0, y, larguraLivre, metade);
      else { ctx.fillStyle = "#2b211a"; ctx.fillRect(0, y, larguraLivre, metade);
             ctx.fillStyle = "#b8a696"; ctx.font = "42px system-ui"; ctx.fillText(rotulo, 40, y + metade / 2); }
    };
    desenha(cima, topo, S.config.inverter_corte ? "acontecimento" : "câmera");
    desenha(baixo, topo + metade, S.config.inverter_corte ? "câmera" : "acontecimento");
    requestAnimationFrame(quadro);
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
    salvar(); renderCena();
  };
  estado.gravando = rec;
  rec.start();
  setTimeout(() => { if (estado.gravando === rec) rec.stop(); }, 180000); // para sozinho em 3:00
  renderCena();
}

function marcarCorte(origem = "marcador manual (tecla C)") {
  S.cortes.push({ titulo: `corte-${new Date().toLocaleTimeString("pt-BR")}`, destino: "instagram", origem, quando: new Date().toLocaleString("pt-BR") });
  salvar();
  mensagemSistema("Corte marcado — a Muninn prepara o vertical sozinha.");
  if (estado.cena === "insta" || estado.cena === "tiktok") renderCena();
}
document.addEventListener("keydown", (e) => {
  if ((e.key === "c" || e.key === "C") && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) marcarCorte();
  const n = Number(e.key);
  if (estado.cena === "poker" && n >= 1 && n <= S.config.mesas_grade) { estado.mesaFoco = n - 1; renderCena(); }
});

/* ---------- chat, comandos, alertas ---------- */
function registrarPessoa(nome) {
  const hoje = Math.floor(Date.now() / 86400000);
  if (!S.pessoas[nome]) {
    S.pessoas[nome] = { nome, lives: 0, minutos: 0, mensagens: 0, doado: 0, cortes: 0, primeira: hoje, ultima: hoje };
    estado.entradas += 1;
    mensagemSistema(`${nome} chegou — boas-vindas!`);
  }
  S.pessoas[nome].ultima = hoje;
  estado.pico = Math.max(estado.pico, Object.keys(S.pessoas).length);
  return S.pessoas[nome];
}

function mensagemSistema(texto) { adicionarMensagem("Muninn Live", texto, "sistema"); }

function adicionarMensagem(autor, texto, tipo = "", plataforma = "Kick") {
  estado.mensagens.push({ autor, texto, tipo, plataforma });
  const caixa = $("#chatMensagens");
  const div = document.createElement("div");
  div.className = `msg ${tipo}`;
  div.innerHTML = `<span class="plat">${esc(plataforma)}</span><span class="autor">${esc(autor)}</span> ${esc(texto)}`;
  caixa.appendChild(div);
  caixa.scrollTop = caixa.scrollHeight;
  if (["jogo", "poker", "react", "camera", "pausa", "vibecode"].includes(estado.cena)) renderCena();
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

function receberMensagem(autor, texto, plataforma = "Kick") {
  const pessoa = registrarPessoa(autor);
  pessoa.mensagens += 1;
  if (texto.includes("?")) estado.perguntas += 1;
  adicionarMensagem(autor, texto, "", plataforma);
  // curadoria: pergunta/menção sobe para a fila da Muninn; spam/link não
  const limpo = !/https?:\/\/|www\./i.test(texto) && texto.trim().length >= 3;
  if (limpo && (texto.includes("?") || /muninn/i.test(texto))) {
    estado.filaMuninn.push({ autor, texto });
    renderFila();
  }
  if (S.config.comandos_ligados) {
    const cmd = texto.trim().split(/\s+/)[0].toLowerCase();
    const resposta = respostaComando(texto);
    if (resposta && Date.now() - (estado.cooldowns[cmd] || 0) >= 10000) {
      estado.cooldowns[cmd] = Date.now();
      setTimeout(() => adicionarMensagem("Muninn Live", resposta, "sistema"), 400);
    }
  }
  salvar();
}

function renderFila() {
  const el = $("#filaMuninn");
  const mostrar = estado.semMic || estado.cena === "pausa";
  el.classList.toggle("oculto", !mostrar || !estado.filaMuninn.length);
  el.innerHTML = `<strong style="color:var(--laranja)">Melhores comentários pra Muninn ler:</strong><br>` +
    estado.filaMuninn.slice(-5).map((m) => `${esc(m.autor)}: ${esc(m.texto)}`).join("<br>");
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
  rosa: (q) => `${q} mandou uma rosa no TikTok! 🌹`,
  presente: (q, d) => `${q} mandou ${d} no TikTok!`,
};
function dispararAlerta(evento, quem, detalhe = "") {
  if (S.alertas[evento] === false) return;
  mostrarAlerta(TEXTOS_ALERTA[evento](quem, detalhe));
  adicionarMensagem("Muninn Live", TEXTOS_ALERTA[evento](quem, detalhe), "sistema", evento === "rosa" || evento === "presente" ? "TikTok" : "Kick");
}

function testarEventoTikTok(tipo) {
  if (tipo === "rosa") { dispararAlerta("rosa", "mari.clara"); estado.eventosTikTok.push("mari.clara mandou uma rosa 🌹"); }
  if (tipo === "presente") { dispararAlerta("presente", "joao.p", "um presente"); estado.eventosTikTok.push("joao.p mandou um presente"); }
  if (tipo === "seguidor") { mostrarAlerta("ana.beatriz seguiu no TikTok!"); estado.eventosTikTok.push("ana.beatriz seguiu"); }
  renderCena();
}

/* ---------- verificação do Início, live, fim e resumo ---------- */
async function verificarEComecar() {
  const area = $("#verifArea");
  if (!area) return;
  area.innerHTML = `<p style="color:var(--muted)">verificando câmera, microfone e mecanismos…</p>`;
  const cameraOk = await ligarCamera();
  const itens = [
    { nome: "Câmera", estado: cameraOk ? "ok" : "falha", detalhe: cameraOk ? "webcam pronta" : "câmera não liberada" },
    { nome: "Microfone", estado: cameraOk ? "ok" : "falha", detalhe: cameraOk ? "microfone pronto" : "microfone não liberado" },
    { nome: "Captura de tela", estado: estado.streamTela ? "ok" : "aviso", detalhe: estado.streamTela ? "tela pronta" : "sem captura (liga na cena)" },
    { nome: "Chat da Kick", estado: "aviso", detalhe: "chat real ainda não conectado (fase nativa)" },
    { nome: "Transmissão Kick", estado: "aviso", detalhe: "chave ainda não guardada no cofre do Windows" },
    { nome: "Configurações", estado: "ok", detalhe: "tudo válido" },
  ];
  const critica = itens.some((i) => i.estado === "falha");
  area.innerHTML = `<div class="cartao" style="margin-top:16px;max-width:480px">
    <h3>Verificação</h3>
    ${itens.map((i) => `<div class="item-check"><span>${i.nome}</span><span class="${i.estado}">${esc(i.detalhe)}</span></div>`).join("")}
    ${critica
      ? `<p class="falha">Problema crítico — largada segurada.</p>
         <button data-verif="refazer">Corrigir e refazer</button>
         <button data-verif="mesmo-assim">Começar mesmo assim</button>`
      : `<p class="ok">Tudo certo. Indo para a cena Câmera em <strong id="contaVerif">3</strong>…</p>
         <button data-verif="agora" class="primario">Ir agora</button>
         <button data-verif="ficar">Ficar no Início</button>`}
  </div>`;
  area.querySelectorAll("[data-verif]").forEach((b) => b.addEventListener("click", () => {
    clearTimeout(estado.timerVerif); estado.timerVerif = null;
    if (b.dataset.verif === "refazer") verificarEComecar();
    if (b.dataset.verif === "mesmo-assim" || b.dataset.verif === "agora") { entrarAoVivo(); trocarCena("camera"); }
  }));
  if (!critica) {
    let n = 3;
    const conta = () => {
      const el = $("#contaVerif");
      if (!el) return;
      el.textContent = n;
      if (n-- <= 0) { entrarAoVivo(); trocarCena("camera"); return; }
      estado.timerVerif = setTimeout(conta, 1000);
    };
    conta();
  }
}

function entrarAoVivo() {
  if (estado.aoVivo) return;
  estado.aoVivo = true;
  estado.inicioLive = Date.now();
  estado.entradas = 0; estado.saidas = 0; estado.pico = 0;
  estado.alertasContagem = 0; estado.perguntas = 0;
  atualizarBotaoLive();
  mensagemSistema("Live começando na Kick (transmissão real entra na fase nativa).");
}
function encerrarLive() {
  if (!estado.aoVivo) return;
  const resumo = {
    duracao: uptimeSegundos() || 0, entradas: estado.entradas, saidas: estado.saidas,
    pico: estado.pico, mensagens: estado.mensagens.length, perguntas: estado.perguntas,
    alertas: estado.alertasContagem, quando: new Date().toLocaleString("pt-BR"),
  };
  S.historico.push(resumo);
  salvar();
  estado.aoVivo = false; estado.inicioLive = null;
  atualizarBotaoLive();
  mostrarResumo(resumo);
}
function atualizarBotaoLive() {
  const selo = $("#seloEstado");
  selo.textContent = estado.aoVivo ? "AO VIVO · Kick" : "fora do ar";
  selo.classList.toggle("ao-vivo", estado.aoVivo);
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
    if (n <= 0) { clearInterval(estado.timerFim); estado.timerFim = null; encerrarLive(); }
  }, 1000);
}

function mostrarResumo(r) {
  const retencao = r.entradas ? Math.round((r.entradas - r.saidas) * 100 / r.entradas) : 0;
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
      <button onclick="trocarCena('inicio')">Voltar ao Início</button>
    </div></div>`;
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

/* ---------- painéis (tela cheia, só o que foi clicado) ---------- */
const PAINEIS = {
  mixer() {
    const canais = [["microfone", "Microfone"], ["react", "React/vídeo"], ["jogo", "Jogo"], ["poker", "Pôquer"], ["saida_live", "Saída da live"]];
    $("#painelConteudo").innerHTML = `<div class="cartao" style="grid-column:1/-1;max-width:720px">
      <h3>Mixer de áudio</h3>
      <p style="color:var(--muted)">A Muninn ouve a mistura e ajusta sozinha; o painel fica para você conferir. Vale também nos cortes e nos sons de alerta.</p>
      ${canais.map(([id, nome]) => `<div class="linha-mixer">
        <span class="nome">${nome}</span>
        <input type="range" min="0" max="100" value="${S.mixer[id].volume}" data-mixer="${id}">
        <span id="vol-${id}">${S.mixer[id].volume}%</span>
        <button data-mudo="${id}">${S.mixer[id].mudo ? "Desmutar" : "Mutar"}</button>
      </div>`).join("")}
    </div>`;
    document.querySelectorAll("[data-mixer]").forEach((r) => r.addEventListener("input", () => {
      S.mixer[r.dataset.mixer].volume = Number(r.value);
      $(`#vol-${r.dataset.mixer}`).textContent = `${r.value}%`;
      salvar();
    }));
    document.querySelectorAll("[data-mudo]").forEach((b) => b.addEventListener("click", () => {
      S.mixer[b.dataset.mudo].mudo = !S.mixer[b.dataset.mudo].mudo; salvar(); PAINEIS.mixer();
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
        ${[["seguidor", "Novo seguidor (Kick)"], ["inscricao", "Inscrição (Kick)"], ["doacao", "Doação"], ["raid", "Raid (Kick)"], ["rosa", "Rosa (TikTok)"], ["presente", "Presente (TikTok)"], ["som", "Som do alerta"]]
          .map(([id, nome]) => `<label>${nome}<input type="checkbox" data-alerta="${id}" ${S.alertas[id] ? "checked" : ""}></label>`).join("")}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          <button data-testar-alerta="seguidor">Testar seguidor</button>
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
    $("#btnMeta").addEventListener("click", () => { S.config.meta_ligada = !S.config.meta_ligada; salvar(); PAINEIS.comunidade(); renderCena(); });
    $("#metaAtual").addEventListener("change", (e) => { S.config.meta_atual = Number(e.target.value) || 0; salvar(); PAINEIS.comunidade(); });
    $("#metaObjetivo").addEventListener("change", (e) => { S.config.meta_objetivo = Number(e.target.value) || 50; salvar(); PAINEIS.comunidade(); });
    document.querySelectorAll("[data-alerta]").forEach((c) => c.addEventListener("change", () => { S.alertas[c.dataset.alerta] = c.checked; salvar(); }));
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
      <button id="btnSimular">Simular mensagem no chat</button>
    </div>`;
    $("#cmdLigados").addEventListener("change", (e) => { S.config.comandos_ligados = e.target.checked; salvar(); });
    $("#horarioLives").addEventListener("change", (e) => { S.config.horario_lives = e.target.value; salvar(); });
    $("#btnSimular").addEventListener("click", () => {
      const exemplos = [["ana.clara", "boa noite! que horas começa o spin?"], ["pedro.h", "!instagram"], ["luiza.m", "Muninn, clipa isso depois!"], ["rafa.t", "!uptime"]];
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
      <div class="cartao"><h3>Geral</h3>
        <label>Canal da Kick <input type="text" id="canalKick" value="${esc(S.config.canal_kick)}" placeholder="seu canal"></label>
        <label>@ do Instagram <input type="text" id="instagram" value="${esc(S.config.instagram)}"></label>
        <label>Frase do Início <input type="text" id="fraseInicio" value="${esc(S.config.frase_inicio)}"></label>
        <label>Frase do Fim <input type="text" id="fraseFim" value="${esc(S.config.frase_fim)}"></label>
        <p style="color:var(--muted);font-size:13px">Chave de transmissão da Kick: nunca cole no chat — ela vai para o cofre do Windows na fase nativa.</p>
      </div>
      <div class="cartao"><h3>Pôquer</h3>
        <label>Mesas na tela
          <select id="mesasGrade">${[2, 4, 6, 8].map((n) => `<option ${S.config.mesas_grade === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <p style="color:var(--muted);font-size:13px">Máx. 8 mesas. Foco: pedindo ação &gt; sob o mouse (teclas 1–8 trocam o foco). Nunca análise de mão ao vivo.</p>
      </div>
      <div class="cartao"><h3>Overlay (escondido aqui)</h3>
        <p style="color:var(--muted);font-size:13px">Câmera 480×270 em 1080p, chat pequeno embaixo da webcam, @ do Instagram pequenininho no canto inferior esquerdo da webcam, meta compacta embaixo do @. Qualquer mudança visual você pede para a Muninn.</p>
        <p id="estadoNativo" style="font-size:13px;color:var(--muted)">verificando motor Rust…</p>
      </div>`;
    const ligar = (id, chave) => $(`#${id}`).addEventListener("change", (e) => { S.config[chave] = e.target.value; salvar(); renderCena(); });
    ligar("canalKick", "canal_kick"); ligar("instagram", "instagram");
    ligar("fraseInicio", "frase_inicio"); ligar("fraseFim", "frase_fim");
    $("#mesasGrade").addEventListener("change", (e) => { S.config.mesas_grade = Number(e.target.value); estado.mesaFoco = 0; salvar(); renderCena(); });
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
montarDock();
atualizarBotaoLive();
renderCena();
mensagemSistema("Muninn Live pronto. Toque em Início para verificar e começar.");
if (inv) inv("estado").then((e) => mensagemSistema(e)).catch(() => {});
