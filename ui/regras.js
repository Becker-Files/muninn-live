"use strict";
/* Regras puras das automações escolhidas em 2026-12-23:
   detector de silêncio, volume inteligente (ducking), boas-vindas,
   respostas repetidas, corvo dos alertas e saúde do PC.
   Sem DOM, sem voz sintética: quem fala é a Muninn real; aqui só
   decidimos estados. Testável em Node (tests/automacoes.test.mjs). */
const RegrasMuninn = (() => {
  const CENAS_SILENCIO = ["camera", "jogo", "poker", "react", "vibecode"];

  function normalizar(texto) {
    return String(texto ?? "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9@! ]+/g, " ")
      .replace(/\s+/g, " ").replace(/ !+$/, "").trim();
  }

  /* --- 1) Detector de silêncio --- */
  function silencioDevePuxarAssunto(o) {
    if (!o.ligado || !o.aoVivo || !o.micPronto) return false;
    if (o.semMic || o.micMudo) return false; // ela já assumiu / mute proposital
    if (!CENAS_SILENCIO.includes(o.cena)) return false;
    const limite = Math.max(10, Number(o.limiteSegundos) || 45) * 1000;
    return o.agora - o.ultimoSom >= limite;
  }

  /* --- 2) Volume inteligente (ducking) ---
     Voz dele ou da Muninn baixa React/Jogo/Pôquer com ataque rápido,
     segura ~0,9s após a fala (histerese) e restaura suave. O slider
     salvo não muda: só o ganho efetivo. */
  function passoDucking(duck, vozAgora, agora, intensidade, ligado) {
    if (vozAgora) duck.ultimaVoz = agora;
    const ativo = !!ligado && agora - (duck.ultimaVoz || 0) < 900;
    const forca = Math.max(0, Math.min(100, Number(intensidade) || 0)) / 100;
    const alvo = ativo ? 1 - forca * 0.85 : 1;
    const passo = alvo < duck.fator ? 0.4 : 0.14; // ataque x liberação
    duck.fator += (alvo - duck.fator) * passo;
    if (Math.abs(alvo - duck.fator) < 0.01) duck.fator = alvo;
    duck.ativo = ativo;
    return duck;
  }

  /* --- 3) Boas-vindas personalizada --- */
  function textoBoasVindas(nome, info) {
    if (info && info.retorno) {
      const lives = info.lives || 0;
      return lives >= 2
        ? `Voltou! Bom te ver de novo, ${nome} — já são ${lives} lives com a gente.`
        : `Voltou! Bom te ver de novo, ${nome}.`;
    }
    return `Boas-vindas, ${nome}! Chega mais.`;
  }
  function podeDarBoasVindas(o) {
    if (!o.ligado || !o.nome || /^você/i.test(o.nome)) return false;
    if (o.banido || o.jaCumprimentado) return false;
    return o.agora - (o.ultimaBoasVindas || 0) >= 20000; // anti-spam
  }

  /* --- 4) Respostas repetidas automáticas --- */
  const INSULTOS = ["idiota", "burro", "lixo", "merda", "otario", "imbecil"];
  function ehSpamOuInsulto(texto) {
    const t = normalizar(texto);
    if (!t || t.length < 3) return true;
    if (/https?|www /.test(t)) return true;
    if (/(.)\1{7,}/.test(t.replace(/ /g, ""))) return true;
    return INSULTOS.some((i) => t.split(" ").includes(i));
  }
  const CATEGORIAS = [
    ["horario", /(que horas|qual horario|horario da live|quando comeca|comeca que horas|que dia.*live|dias de live)/],
    ["instagram", /(instagram|\binsta\b|rede social|seu @|qual seu @)/],
    ["pix", /(\bpix\b|como doar|quero doar|\bdoar\b|\bdoa\b|doacao|apoiar a live|como apoiar)/],
    ["jogo", /(que jogo|qual jogo|jogando o que|ta jogando|qual categoria|categoria da live|que video|qual video|react de que|o que.*assistindo)/],
  ];
  function categoriaPergunta(texto, personalizadas = []) {
    const t = normalizar(texto);
    if (!t || t.startsWith("!")) return null; // comando já tem resposta própria
    for (const p of personalizadas || []) {
      const chave = normalizar(p.chave);
      if (chave && t.includes(chave)) return { id: `custom:${chave}`, resposta: p.resposta };
    }
    for (const [id, re] of CATEGORIAS) if (re.test(t)) return { id };
    return null;
  }
  function preencherResposta(modelo, ctx) {
    return String(modelo ?? "")
      .replaceAll("{instagram}", `@${ctx.instagram || ""}`)
      .replaceAll("{horario}", ctx.horario || "ainda sem horário fixo")
      .replaceAll("{pix}", ctx.pix || "ainda não configurado")
      .replaceAll("{jogo}", ctx.jogo || "a live");
  }
  function respostaFrequente(texto, ctx, personalizadas = []) {
    if (ehSpamOuInsulto(texto)) return null;
    const cat = categoriaPergunta(texto, personalizadas);
    if (!cat) return null;
    let resposta;
    if (cat.resposta) resposta = preencherResposta(cat.resposta, ctx);
    else if (cat.id === "horario") resposta = ctx.horario
      ? `Horário das lives: ${ctx.horario}` : "Ainda sem horário fixo — segue o canal que a gente avisa.";
    else if (cat.id === "instagram") resposta = `Segue lá no Instagram: @${ctx.instagram}`;
    else if (cat.id === "pix") resposta = ctx.pix
      ? `Pra apoiar: Pix ${ctx.pix} — valeu demais!` : "O Pix de apoio ainda não foi configurado.";
    else resposta = `Agora estamos em: ${ctx.jogo || "a live"}.`;
    return { id: cat.id, resposta };
  }
  function podeResponderAutomatico(o) {
    if (!o.ligado) return false;
    if (o.agora - (o.ultimaGlobal || 0) < 8000) return false;
    return o.agora - (o.ultimaDaCategoria || 0) >= 30000;
  }

  /* --- 5) Corvo dos alertas --- */
  const CORVO_DURACAO_MS = 2800;
  function progressoCorvo(inicio, agora) {
    if (!inicio) return null;
    const p = (agora - inicio) / CORVO_DURACAO_MS;
    return p >= 0 && p <= 1 ? p : null;
  }

  /* --- 6) Saúde do PC: pressão e degraus com histerese --- */
  function pressaoPc(l) {
    if (!l) return 0;
    const cpuProg = l.cpu_programa || 0, cpuSis = l.cpu_sistema || 0;
    const memProg = l.memoria_programa_mb || 0, memSis = l.memoria_sistema_percentual || 0;
    if (cpuProg > 70 || cpuSis > 92 || memProg > 900 || memSis > 93) return 3;
    if (cpuProg > 45 || cpuSis > 82 || memProg > 600 || memSis > 87) return 2;
    if (cpuProg > 30 || cpuSis > 70 || memProg > 400 || memSis > 80) return 1;
    return 0;
  }
  /* Sobe um degrau após 3 leituras seguidas acima do nível atual;
     desce um após 10 seguidas com folga. Sem oscilar. */
  function passoSaude(saude, leitura, automatica) {
    const pressao = pressaoPc(leitura);
    saude.pressao = pressao;
    if (!automatica) { saude.acima = 0; saude.abaixo = 0; return saude; }
    if (pressao > saude.nivel) {
      saude.acima = (saude.acima || 0) + 1; saude.abaixo = 0;
      if (saude.acima >= 3) { saude.nivel += 1; saude.acima = 0; saude.mudou = true; }
    } else if (pressao < saude.nivel) {
      saude.abaixo = (saude.abaixo || 0) + 1; saude.acima = 0;
      if (saude.abaixo >= 10) { saude.nivel -= 1; saude.abaixo = 0; saude.mudou = true; }
    } else { saude.acima = 0; saude.abaixo = 0; }
    return saude;
  }
  const ORDEM_QUALIDADE = ["1080p60", "1080p30", "720p30", "540p30"];
  function qualidadeEfetiva(escolhida, nivelSaude) {
    const i = ORDEM_QUALIDADE.indexOf(escolhida);
    if (i < 0) return "720p30";
    const descer = nivelSaude >= 3 ? 3 : nivelSaude >= 2 ? 1 : 0; // pressão máxima: direto pro degrau leve
    return ORDEM_QUALIDADE[Math.min(ORDEM_QUALIDADE.length - 1, i + descer)];
  }
  function intervalosPorNivel(nivel) {
    return {
      medidoresMs: [100, 200, 300, 500][Math.min(3, nivel)],
      previaVerticalMs: [100, 200, 350, 500][Math.min(3, nivel)],
      desenhoLiveFpsMax: [60, 30, 20, 12][Math.min(3, nivel)],
    };
  }

  /* --- 7) Suspeitos do chat (React true crime) ---
     Voto por número ("2", "voto 2", "#2") ou pelo nome do suspeito.
     Um voto por pessoa por rodada; votar de novo troca o voto. */
  function votoSuspeito(texto, opcoes) {
    if (!opcoes || !opcoes.length) return null;
    const t = normalizar(texto);
    if (!t) return null;
    const num = t.match(/^(?:voto|suspeito|#)?\s*([1-9])$/);
    if (num) {
      const i = Number(num[1]) - 1;
      return i < opcoes.length ? i : null;
    }
    let achado = null;
    opcoes.forEach((nome, i) => {
      const n = normalizar(nome);
      if (!n) return;
      const primeiro = n.split(" ")[0];
      const bate = t === n || t === primeiro
        || t.includes(` ${n} `) || t.startsWith(`${n} `) || t.endsWith(` ${n}`)
        || t === `voto ${primeiro}` || t === `suspeito ${primeiro}`;
      if (bate) achado = achado == null ? i : -1; // nome ambíguo não conta
    });
    return achado != null && achado >= 0 ? achado : null;
  }
  function placarSuspeitos(opcoes, votos) {
    const contagem = (opcoes || []).map(() => 0);
    Object.values(votos || {}).forEach((i) => { if (contagem[i] != null) contagem[i] += 1; });
    const total = contagem.reduce((a, b) => a + b, 0);
    return contagem.map((v, i) => ({
      nome: opcoes[i], votos: v,
      percentual: total ? Math.round(v * 100 / total) : 0,
    }));
  }

  /* --- 8) Termômetro do chat (ritmo real de mensagens) --- */
  function nivelTermometroChat(marcas, agora) {
    const ultimos60 = marcas.filter((t) => agora - t < 60000).length;
    const ultimos15 = marcas.filter((t) => agora - t < 15000).length;
    if (ultimos60 >= 25 || ultimos15 >= 8) return { nivel: 3, rotulo: "explodindo", porMinuto: ultimos60 };
    if (ultimos60 >= 10) return { nivel: 2, rotulo: "quente", porMinuto: ultimos60 };
    if (ultimos60 >= 3) return { nivel: 1, rotulo: "morno", porMinuto: ultimos60 };
    return { nivel: 0, rotulo: "frio", porMinuto: ultimos60 };
  }
  function podeAvisarPedirFollow(o) {
    if (!o.aoVivo || o.nivel < 2) return false;
    if (["pausa", "fim", "inicio"].includes(o.cena)) return false;
    return o.agora - (o.ultimoAviso || 0) >= 600000; // 10 min entre avisos
  }

  /* --- 9) Carta da Muninn (fim da live, dados reais) --- */
  function dadosCarta(resumo, pessoas, contagemChat, cortes) {
    let mvp = null;
    Object.entries(contagemChat || {}).forEach(([nome, msgs]) => {
      if (!mvp || msgs > mvp.mensagens) mvp = { nome, mensagens: msgs };
    });
    if (mvp && mvp.mensagens < 2) mvp = null; // sem inventar MVP
    const ultimoCorte = (cortes || []).length ? cortes[cortes.length - 1] : null;
    const melhorMomento = ultimoCorte
      ? `${ultimoCorte.titulo} (${ultimoCorte.origem || "corte marcado"})`
      : (resumo && resumo.pico >= 3 ? `Pico de ${resumo.pico} pessoas no chat ao mesmo tempo` : null);
    return { mvp, melhorMomento };
  }

  return {
    normalizar, silencioDevePuxarAssunto, passoDucking,
    votoSuspeito, placarSuspeitos, nivelTermometroChat, podeAvisarPedirFollow, dadosCarta,
    textoBoasVindas, podeDarBoasVindas,
    ehSpamOuInsulto, categoriaPergunta, respostaFrequente, podeResponderAutomatico,
    CORVO_DURACAO_MS, progressoCorvo,
    pressaoPc, passoSaude, qualidadeEfetiva, intervalosPorNivel,
  };
})();
if (typeof module !== "undefined" && module.exports) module.exports = RegrasMuninn;
