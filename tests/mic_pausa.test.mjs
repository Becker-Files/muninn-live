// Pausa/Fim mutam o microfone; cena normal restaura a preferência.
import { readFileSync } from "node:fs";
import assert from "node:assert";
const fonte = readFileSync(new URL("../ui/app.js", import.meta.url), "utf8");
const trecho = fonte.match(/function cenaMutaMic\(cena\) \{[^}]*\}/)[0];
const cenaMutaMic = eval(`(${trecho.replace("function cenaMutaMic", "function")})`);
assert.equal(cenaMutaMic("pausa"), true);
assert.equal(cenaMutaMic("fim"), true);
for (const cena of ["camera", "jogo", "poker", "react", "vibecode", "inicio", "insta"])
  assert.equal(cenaMutaMic(cena), false, cena);
assert.match(fonte, /aplicarMuteMic\(\); \/\/ Pausa\/Fim/);
assert.match(fonte, /t\.enabled = !micMudo\(\)/);
console.log("mic_pausa: ok");
