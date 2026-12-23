//! Muninn Live — motor Rust (Tauri).
//! REGRA DURA (CoinPoker): nunca analisar mão ao vivo nem sugerir
//! jogada com o cliente aberto. Análise só pós-sessão, cliente fechado.
pub mod atualizacao; pub mod audio; pub mod captura; pub mod chat; pub mod plataformas;
pub mod config; pub mod cortes; pub mod mesas; pub mod transmissao;

#[tauri::command]
fn estado() -> String {
    let cfg = config::Config::default();
    format!("Muninn Live 0.1.0 · cena {} · meta Instagram {} · máx {} mesas",
        cfg.cena_inicial, if cfg.meta_ligada {"ligada"} else {"desligada"}, cfg.mesas_maximas)
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![estado])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Muninn Live");
}
