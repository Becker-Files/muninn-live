// Automações escolhidas em 2026-12-23 (9 ideias): regras puras.
import assert from "node:assert";
import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("../ui/regras.js");

// 1) Detector de silêncio
const baseSilencio = {
  ligado: true, aoVivo: true, cena: "react", semMic: false,
  micMudo: false, micPronto: true, agora: 100000, ultimoSom: 0, limiteSegundos: 45,
};
assert.equal(R.silencioDevePuxarAssunto(baseSilencio), true);
assert.equal(R.silencioDevePuxarAssunto({ ...baseSilencio, ultimoSom: 90000 }), false); // falou há pouco
for (const cena of ["pausa", "fim", "inicio", "insta"])
  assert.equal(R.silencioDevePuxarAssunto({ ...baseSilencio, cena }), false, cena);
assert.equal(R.silencioDevePuxarAssunto({ ...baseSilencio, semMic: true }), false);
assert.equal(R.silencioDevePuxarAssunto({ ...baseSilencio, micMudo: true }), false);
assert.equal(R.silencioDevePuxarAssunto({ ...baseSilencio, ligado: false }), false);

// 2) Volume inteligente (ducking): abaixa com voz, segura, restaura suave
const duck = { fator: 1, ativo: false, ultimaVoz: 0 };
R.passoDucking(duck, true, 1000, 65, true);
assert.equal(duck.ativo, true);
assert.ok(duck.fator < 1 && duck.fator > 0.44, `ataque suave: ${duck.fator}`);
for (let t = 1250; t <= 3000; t += 250) R.passoDucking(duck, true, t, 65, true);
assert.ok(Math.abs(duck.fator - 0.4475) < 0.02, `fundo do ducking: ${duck.fator}`);
// histerese: 0,5s depois da fala ainda segura
R.passoDucking(duck, false, 3500, 65, true);
assert.equal(duck.ativo, true);
// silêncio longo restaura até 1 sem pular
let anterior = duck.fator;
for (let t = 4000; t <= 16000; t += 250) {
  R.passoDucking(duck, false, t, 65, true);
  assert.ok(duck.fator >= anterior - 1e-9, "liberação monotônica");
  anterior = duck.fator;
}
assert.equal(duck.fator, 1);
const duckOff = { fator: 1, ativo: false, ultimaVoz: 0 };
R.passoDucking(duckOff, true, 1000, 100, false);
assert.equal(duckOff.fator, 1); // desligado não mexe

// 3) Boas-vindas: retorno personalizado, 1x por live, anti-spam
assert.match(R.textoBoasVindas("ana", { retorno: true, lives: 4 }), /Voltou!.*ana.*4 lives/);
assert.match(R.textoBoasVindas("bia", { retorno: false }), /Boas-vindas, bia/);
assert.equal(R.podeDarBoasVindas({ ligado: true, nome: "ana", agora: 100000, ultimaBoasVindas: 0 }), true);
assert.equal(R.podeDarBoasVindas({ ligado: true, nome: "ana", agora: 100000, ultimaBoasVindas: 90000 }), false);
assert.equal(R.podeDarBoasVindas({ ligado: true, nome: "ana", agora: 100000, ultimaBoasVindas: 0, jaCumprimentado: true }), false);
assert.equal(R.podeDarBoasVindas({ ligado: true, nome: "spam", agora: 100000, ultimaBoasVindas: 0, banido: true }), false);

// 4) Respostas repetidas: normalização, match, cooldown, sem duplicar comando
const ctx = { instagram: "becker.files", horario: "seg a sex, 20h", pix: "chave@exemplo.com", jogo: "pôquer" };
assert.equal(R.normalizar("Que HORAS começa?!"), "que horas comeca");
assert.match(R.respostaFrequente("qual seu instagram?", ctx).resposta, /@becker\.files/);
assert.match(R.respostaFrequente("QUE HORAS COMEÇA A LIVE", ctx).resposta, /20h/);
assert.match(R.respostaFrequente("como faço pra doar?", ctx).resposta, /chave@exemplo\.com/);
assert.match(R.respostaFrequente("tá jogando o quê?", ctx).resposta, /pôquer/);
assert.equal(R.respostaFrequente("!instagram", ctx), null); // comando já responde
assert.equal(R.respostaFrequente("https://spam.example instagram", ctx), null);
assert.equal(R.respostaFrequente("qual seu instagram seu idiota", ctx), null);
assert.equal(R.respostaFrequente("boa noite pessoal", ctx), null);
const custom = [{ chave: "spin", resposta: "Hoje tem Spin! Segue {instagram}" }];
assert.match(R.respostaFrequente("vai ter spin hoje?", ctx, custom).resposta, /@becker\.files/);
assert.equal(R.podeResponderAutomatico({ ligado: true, agora: 100000, ultimaGlobal: 0, ultimaDaCategoria: 0 }), true);
assert.equal(R.podeResponderAutomatico({ ligado: true, agora: 100000, ultimaGlobal: 95000, ultimaDaCategoria: 0 }), false);
assert.equal(R.podeResponderAutomatico({ ligado: true, agora: 100000, ultimaGlobal: 0, ultimaDaCategoria: 80000 }), false);

// 5) Corvo dos alertas: progresso da travessia
assert.equal(R.progressoCorvo(0, 1000), null);
assert.equal(R.progressoCorvo(1000, 1000), 0);
assert.ok(Math.abs(R.progressoCorvo(1000, 2400) - 0.5) < 0.01);
assert.equal(R.progressoCorvo(1000, 1000 + R.CORVO_DURACAO_MS + 1), null);

// 6) Saúde do PC: pressão, degraus com histerese, qualidade
assert.equal(R.pressaoPc({ cpu_programa: 10 }), 0);
assert.equal(R.pressaoPc({ cpu_programa: 100 }), 3);
assert.equal(R.pressaoPc({ memoria_programa_mb: 1500 }), 3);
const saude = { nivel: 0, acima: 0, abaixo: 0 };
R.passoSaude(saude, { cpu_programa: 100 }, true);
R.passoSaude(saude, { cpu_programa: 100 }, true);
assert.equal(saude.nivel, 0); // ainda não: precisa sustentar
R.passoSaude(saude, { cpu_programa: 100 }, true);
assert.equal(saude.nivel, 1);
for (let i = 0; i < 9; i++) R.passoSaude(saude, { cpu_programa: 5 }, true);
assert.equal(saude.nivel, 1); // folga curta não desce (sem oscilar)
R.passoSaude(saude, { cpu_programa: 5 }, true);
assert.equal(saude.nivel, 0);
assert.equal(R.qualidadeEfetiva("1080p60", 2), "1080p30");
assert.equal(R.qualidadeEfetiva("1080p60", 3), "720p30");
assert.equal(R.qualidadeEfetiva("720p30", 3), "720p30");
assert.ok(R.intervalosPorNivel(3).medidoresMs > R.intervalosPorNivel(0).medidoresMs);

// 7) Suspeitos: voto por número/nome, troca atualiza, placar
const opcoes = ["Marta", "Paulo Silva", "Dona Rita"];
assert.equal(R.votoSuspeito("2", opcoes), 1);
assert.equal(R.votoSuspeito("voto 3", opcoes), 2);
assert.equal(R.votoSuspeito("#1", opcoes), 0);
assert.equal(R.votoSuspeito("foi a marta", opcoes), 0);
assert.equal(R.votoSuspeito("Paulo", opcoes), 1);
assert.equal(R.votoSuspeito("boa noite", opcoes), null);
assert.equal(R.votoSuspeito("9", opcoes), null);
const votos = { ana: 0, bia: 0, leo: 1 };
votos.ana = R.votoSuspeito("paulo", opcoes); // trocou: continua 1 voto dela
const placar = R.placarSuspeitos(opcoes, votos);
assert.deepEqual(placar.map((p) => p.votos), [1, 2, 0]);
assert.equal(placar[1].percentual, 67);

// 8) Termômetro do chat: limiares e cooldown do aviso
const agora = 1000000;
const marcas = (n, idadeMs) => Array.from({ length: n }, () => agora - idadeMs);
assert.equal(R.nivelTermometroChat(marcas(2, 5000), agora).rotulo, "frio");
assert.equal(R.nivelTermometroChat(marcas(5, 30000), agora).rotulo, "morno");
assert.equal(R.nivelTermometroChat(marcas(12, 30000), agora).rotulo, "quente");
assert.equal(R.nivelTermometroChat(marcas(30, 30000), agora).rotulo, "explodindo");
assert.equal(R.nivelTermometroChat(marcas(9, 2000), agora).rotulo, "explodindo"); // rajada
assert.equal(R.nivelTermometroChat(marcas(30, 120000), agora).rotulo, "frio"); // velhas não contam
assert.equal(R.podeAvisarPedirFollow({ aoVivo: true, nivel: 2, cena: "react", agora, ultimoAviso: 0 }), true);
assert.equal(R.podeAvisarPedirFollow({ aoVivo: true, nivel: 2, cena: "react", agora, ultimoAviso: agora - 60000 }), false);
assert.equal(R.podeAvisarPedirFollow({ aoVivo: true, nivel: 1, cena: "react", agora, ultimoAviso: 0 }), false);
assert.equal(R.podeAvisarPedirFollow({ aoVivo: true, nivel: 3, cena: "pausa", agora, ultimoAviso: 0 }), false);

// 9) Carta da Muninn: dados reais, sem inventar MVP/momento
const carta = R.dadosCarta({ pico: 5 }, {}, { ana: 12, bia: 3 },
  [{ titulo: "corte-21:00", origem: "marcador manual (tecla C)" }]);
assert.equal(carta.mvp.nome, "ana");
assert.match(carta.melhorMomento, /corte-21:00/);
const cartaVazia = R.dadosCarta({ pico: 1 }, {}, { ana: 1 }, []);
assert.equal(cartaVazia.mvp, null);
assert.equal(cartaVazia.melhorMomento, null);

console.log("automacoes: ok (9 ideias)");
