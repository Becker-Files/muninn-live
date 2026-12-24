//! Muninn Live — programa desktop (Rust + Tauri).
//! Interface completa em `ui/` (a aprovada no Space), regras no
//! crate `muninn-core`, foco de live/chat só na Kick.
//! REGRA DURA (CoinPoker): nunca analisar mão ao vivo nem sugerir
//! jogada com o cliente aberto. Análise só pós-sessão, cliente fechado.

pub mod atualizacao;
pub mod chat;
pub mod audio;
pub mod captura;
pub mod saude;
pub mod transmissao;

use muninn_core::{chat_kick, config::Config, doacoes, verificacao};

#[tauri::command]
fn estado() -> String {
    let cfg = Config::default();
    format!(
        "Muninn Live {} · foco Kick · meta Instagram {} · máx {} mesas",
        muninn_core::VERSAO,
        if cfg.meta_ligada {
            "ligada"
        } else {
            "desligada"
        },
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
fn verificar(camera: bool, microfone: bool, config: Config) -> Vec<String> {
    let trans = transmissao::estado_transmissao();
    let entradas = verificacao::Entradas {
        camera,
        microfone,
        chave_transmissao_no_cofre: trans.chave_guardada,
        motor_transmissao_pronto: trans.ffmpeg_pronto,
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
        chat::estado().into(),
        saude::estado().into(),
    ]
}

#[tauri::command]
fn estado_transmissao() -> transmissao::EstadoTransmissao {
    transmissao::estado_transmissao()
}

#[tauri::command]
fn salvar_chave_kick(chave: String) -> Result<transmissao::EstadoTransmissao, String> {
    transmissao::salvar_chave(&chave)?;
    Ok(transmissao::estado_transmissao())
}

#[tauri::command]
fn apagar_chave_kick() -> Result<transmissao::EstadoTransmissao, String> {
    transmissao::apagar_chave()?;
    Ok(transmissao::estado_transmissao())
}

#[tauri::command]
async fn baixar_motor_transmissao() -> Result<transmissao::EstadoTransmissao, String> {
    tauri::async_runtime::spawn_blocking(transmissao::baixar_ffmpeg)
        .await
        .map_err(|e| format!("download do motor interrompido: {e}"))??;
    Ok(transmissao::estado_transmissao())
}

#[tauri::command]
async fn verificar_atualizacao() -> Result<atualizacao::EstadoAtualizacao, String> {
    tauri::async_runtime::spawn_blocking(atualizacao::verificar)
        .await
        .map_err(|e| format!("verificação de atualização interrompida: {e}"))?
}

#[tauri::command]
fn estado_atualizacao() -> atualizacao::EstadoAtualizacao {
    atualizacao::estado_atualizacao()
}

#[tauri::command]
async fn baixar_atualizacao() -> Result<atualizacao::EstadoAtualizacao, String> {
    tauri::async_runtime::spawn_blocking(atualizacao::baixar_e_aplicar)
        .await
        .map_err(|e| format!("download da atualização interrompido: {e}"))?
}

#[tauri::command]
async fn iniciar_transmissao(
    largura: u32,
    altura: u32,
    fps: u32,
    bitrate_kbps: u32,
    formato: String,
) -> Result<transmissao::EstadoTransmissao, String> {
    tauri::async_runtime::spawn_blocking(move || {
        transmissao::iniciar(largura, altura, fps, bitrate_kbps, &formato)
    })
    .await
    .map_err(|e| format!("motor de transmissão interrompido: {e}"))?
}

#[tauri::command]
async fn enviar_pedaco_transmissao(dados_base64: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || transmissao::enviar_pedaco(&dados_base64))
        .await
        .map_err(|e| format!("envio de vídeo interrompido: {e}"))?
}

#[tauri::command]
fn posicao_janela(window: tauri::WebviewWindow) -> Result<(i32, i32, f64), String> {
    let pos = window.inner_position().map_err(|e| e.to_string())?;
    let escala = window.scale_factor().map_err(|e| e.to_string())?;
    Ok((pos.x, pos.y, escala))
}

#[tauri::command]
fn iniciar_captura_react(
    app: tauri::AppHandle,
    x: i32,
    y: i32,
    largura: u32,
    altura: u32,
) -> Result<String, String> {
    captura::iniciar(app, x, y, largura, altura)
}

#[tauri::command]
fn parar_captura_react() {
    captura::parar();
}

#[tauri::command]
fn iniciar_voz_muninn(app: tauri::AppHandle) -> Result<String, String> {
    audio::iniciar_voz(app)
}

#[tauri::command]
fn parar_voz_muninn() {
    audio::parar_voz();
}

#[tauri::command]
fn conectar_chat_kick(app: tauri::AppHandle, canal: String) -> Result<String, String> {
    chat::conectar(app, canal)
}

#[tauri::command]
async fn espectadores_kick(canal: String) -> Option<u64> {
    tauri::async_runtime::spawn_blocking(move || chat::espectadores(&canal))
        .await
        .ok()
        .flatten()
}

#[tauri::command]
fn parar_chat_kick() {
    chat::parar();
}

#[tauri::command]
fn saude_pc() -> muninn_core::saude::LeituraPc {
    saude::ler()
}

#[tauri::command]
async fn parar_transmissao() -> transmissao::EstadoTransmissao {
    tauri::async_runtime::spawn_blocking(transmissao::parar)
        .await
        .unwrap_or_else(|_| transmissao::estado_transmissao())
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            estado,
            config_padrao,
            resposta_comando,
            payload_pix,
            verificar,
            estado_nativo,
            estado_transmissao,
            salvar_chave_kick,
            apagar_chave_kick,
            baixar_motor_transmissao,
            verificar_atualizacao,
            estado_atualizacao,
            baixar_atualizacao,
            iniciar_transmissao,
            enviar_pedaco_transmissao,
            parar_transmissao,
            posicao_janela,
            iniciar_captura_react,
            parar_captura_react,
            iniciar_voz_muninn,
            parar_voz_muninn,
            saude_pc,
            conectar_chat_kick,
            espectadores_kick,
            parar_chat_kick
        ])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Muninn Live");
}
