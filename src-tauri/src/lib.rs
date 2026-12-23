//! Muninn Live — programa desktop (Rust + Tauri).
//! Interface completa em `ui/` (a aprovada no Space), regras no
//! crate `muninn-core`, foco de live/chat só na Kick.
//! REGRA DURA (CoinPoker): nunca analisar mão ao vivo nem sugerir
//! jogada com o cliente aberto. Análise só pós-sessão, cliente fechado.

pub mod atualizacao;
pub mod audio;
pub mod captura;
pub mod transmissao;

use muninn_core::{chat_kick, config::Config, doacoes, verificacao};

#[tauri::command]
fn estado() -> String {
    let cfg = Config::default();
    format!(
        "Muninn Live {} · foco Kick · meta Instagram {} · máx {} mesas",
        muninn_core::VERSAO,
        if cfg.meta_ligada { "ligada" } else { "desligada" },
        cfg.mesas_maximas
    )
}

#[tauri::command]
fn config_padrao() -> Config {
    Config::default()
}

#[tauri::command]
fn resposta_comando(texto: String, config: Config, uptime_segundos: Option<u64>) -> Option<String> {
    let ctx = chat_kick::ContextoChat {
        instagram: config.instagram,
        chave_pix: config.chave_pix,
        horario_lives: config.horario_lives,
        uptime_segundos,
    };
    chat_kick::resposta_comando(&texto, &ctx)
}

#[tauri::command]
fn payload_pix(chave: String, valor: Option<f64>) -> String {
    doacoes::payload_pix(&chave, "Muninn Live", "Brasil", valor)
}

#[tauri::command]
fn verificar(camera: bool, microfone: bool, captura_tela: bool, config: Config) -> Vec<String> {
    let entradas = verificacao::Entradas {
        camera,
        microfone,
        captura_tela,
        chat_kick_conectado: false,       // fase nativa
        chave_transmissao_no_cofre: false, // fase nativa (cofre do Windows)
        config_valida: config.validar().is_empty(),
    };
    verificacao::verificar(&entradas)
        .iter()
        .map(|i| format!("{}: {:?}", i.nome, i.estado))
        .collect()
}

#[tauri::command]
fn estado_nativo() -> Vec<String> {
    vec![
        captura::estado().into(),
        audio::estado().into(),
        transmissao::estado().into(),
        atualizacao::estado().into(),
    ]
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            estado,
            config_padrao,
            resposta_comando,
            payload_pix,
            verificar,
            estado_nativo
        ])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Muninn Live");
}
