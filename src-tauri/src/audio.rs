//! Áudio: microfone/mistura na interface + voz da Muninn real.
//!
//! A voz da Muninn sai pelo app Muse no Windows. Para ela entrar
//! na live (canal "Muninn" do mixer) sem eco do microfone dele, a
//! captura é por processo (WASAPI process loopback, crate `wasapi`):
//! só o áudio do processo do Muse e filhos — nada do microfone,
//! nada do jogo/pôquer. Os pedaços vão para a interface, que mistura
//! com o ganho do canal Muninn e anima o avatar pelo nível.
//!
//! Só captura enquanto a interface pede (live transmitindo ou
//! painel do mixer aberto). Mixagem por fonte dos outros canais e
//! ajuste automático continuam fase nativa.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub fn estado() -> &'static str {
    "audio: mixer na interface + voz da Muninn por processo (Muse)"
}

static VOZ_ATIVA: AtomicBool = AtomicBool::new(false);
static PARAR: std::sync::Mutex<Option<Arc<AtomicBool>>> = std::sync::Mutex::new(None);

#[cfg(windows)]
mod nativo {
    use super::*;
    use muninn_core::captura_react::codificar_base64;
    use serde::Serialize;
    use tauri::Emitter;

    #[derive(Clone, Serialize)]
    struct PedacoAudio {
        dados_base64: String,
        taxa: u32,
        canais: u16,
    }

    /// PIDs raiz do app Muse. No PC dele não há processo chamado
    /// "Muse": o app roda em WebView2 e só a linha de comando
    /// (pasta de dados) denuncia — a regra mora no núcleo testável.
    fn pids_muse() -> Vec<u32> {
        use sysinfo::{ProcessesToUpdate, System};
        let mut sistema = System::new();
        sistema.refresh_processes(ProcessesToUpdate::All, true);
        let processos: Vec<muninn_core::voz::ProcessoInfo> = sistema
            .processes()
            .values()
            .map(|p| muninn_core::voz::ProcessoInfo {
                pid: p.pid().as_u32(),
                pai: p.parent().map(|pai| pai.as_u32()),
                nome: p.name().to_string_lossy().to_string(),
                exe: p
                    .exe()
                    .map(|e| e.to_string_lossy().to_string())
                    .unwrap_or_default(),
                comando: p
                    .cmd()
                    .iter()
                    .map(|c| c.to_string_lossy().to_string())
                    .collect::<Vec<_>>()
                    .join(" "),
            })
            .collect();
        muninn_core::voz::processos_muse(&processos, std::process::id())
    }

    fn capturar_processo(app: tauri::AppHandle, pid: u32, parar: Arc<AtomicBool>) {
        use wasapi::{initialize_mta, AudioClient, Direction, SampleType, StreamMode, WaveFormat};
        let _ = initialize_mta();
        let resultado = (|| -> Result<(), String> {
            let mut cliente = AudioClient::new_application_loopback_client(pid, false)
                .map_err(|e| e.to_string())?;
            let formato = WaveFormat::new(32, 32, &SampleType::Float, 48_000, 2, None);
            let modo = StreamMode::EventsShared {
                autoconvert: true,
                buffer_duration_hns: 200_000,
            };
            cliente
                .initialize_client(&formato, &Direction::Capture, &modo)
                .map_err(|e| e.to_string())?;
            let evento = cliente.set_get_eventhandle().map_err(|e| e.to_string())?;
            let captura = cliente
                .get_audiocaptureclient()
                .map_err(|e| e.to_string())?;
            cliente.start_stream().map_err(|e| e.to_string())?;
            let mut buffer = vec![0u8; 48_000 * 2 * 4];
            let mut acumulado: Vec<i16> = Vec::with_capacity(48_000 / 25 * 2 * 2);
            let mut silenciosos = 0u32;
            while !parar.load(Ordering::SeqCst) {
                let _ = evento.wait_for_event(200);
                loop {
                    let tamanho = captura.get_next_packet_size().map_err(|e| e.to_string())?;
                    if tamanho.unwrap_or(0) == 0 {
                        break;
                    }
                    let (lidos, _info) = captura
                        .read_from_device(&mut buffer)
                        .map_err(|e| e.to_string())?;
                    let bytes = &buffer[..(lidos as usize * 2 * 4).min(buffer.len())];
                    for pedaco in bytes.chunks_exact(4) {
                        let v = f32::from_le_bytes([pedaco[0], pedaco[1], pedaco[2], pedaco[3]]);
                        acumulado.push((v.clamp(-1.0, 1.0) * i16::MAX as f32) as i16);
                    }
                    if acumulado.len() >= 48_000 / 25 * 2 {
                        // 16 processos: silêncio quase nunca vai
                        // (1 em 50 = batimento), senão são ~80
                        // eventos/s de base64+áudio na interface
                        // saturando CPU e zoando o áudio. Com voz,
                        // vai todos (medidor reage na hora).
                        let pico = acumulado.iter().map(|v| v.unsigned_abs()).max().unwrap_or(0);
                        silenciosos = if pico < 33 { silenciosos + 1 } else { 0 };
                        if VOZ_ATIVA.load(Ordering::SeqCst) && (silenciosos == 0 || silenciosos % 50 == 0) {
                            let bytes: Vec<u8> =
                                acumulado.iter().flat_map(|v| v.to_le_bytes()).collect();
                            let _ = app.emit(
                                "muninn-audio",
                                PedacoAudio {
                                    dados_base64: codificar_base64(&bytes),
                                    taxa: 48_000,
                                    canais: 2,
                                },
                            );
                        }
                        acumulado.clear();
                    }
                }
            }
            let _ = cliente.stop_stream();
            Ok(())
        })();
        if let Err(e) = resultado {
            if !parar.load(Ordering::SeqCst) {
                let _ = app.emit(
                    "muninn-voz-erro",
                    format!("voz da Muninn não entrou (processo {pid}): {e}"),
                );
                let _ = app.emit(
                    "muninn-voz-estado",
                    format!("captura da voz falhou ({e}) — tentando de novo sozinho"),
                );
            }
        }
    }

    pub fn iniciar(app: tauri::AppHandle) -> Result<String, String> {
        parar();
        let pids = pids_muse();
        if pids.is_empty() {
            return Err(
                "não achei o app Muse aberto no Windows para capturar a voz da Muninn".into(),
            );
        }
        let parar_flag = Arc::new(AtomicBool::new(false));
        VOZ_ATIVA.store(true, Ordering::SeqCst);
        for pid in pids.iter().take(16) {
            let app = app.clone();
            let parar_flag = parar_flag.clone();
            let pid = *pid;
            std::thread::spawn(move || capturar_processo(app, pid, parar_flag));
        }
        *PARAR.lock().unwrap_or_else(|e| e.into_inner()) = Some(parar_flag);
        let detalhe = format!(
            "capturando a voz da Muninn do app Muse ({} processo(s))",
            pids.len()
        );
        let _ = app.emit("muninn-voz-estado", detalhe.clone());
        Ok(detalhe)
    }

    pub fn parar() {
        VOZ_ATIVA.store(false, Ordering::SeqCst);
        if let Some(flag) = PARAR.lock().unwrap_or_else(|e| e.into_inner()).take() {
            flag.store(true, Ordering::SeqCst);
        }
    }
}

#[cfg(windows)]
pub fn iniciar_voz(app: tauri::AppHandle) -> Result<String, String> {
    nativo::iniciar(app)
}

#[cfg(not(windows))]
pub fn iniciar_voz(_app: tauri::AppHandle) -> Result<String, String> {
    Err("a captura da voz da Muninn só existe no Windows".into())
}

pub fn parar_voz() {
    #[cfg(windows)]
    nativo::parar();
    #[cfg(not(windows))]
    {
        VOZ_ATIVA.store(false, Ordering::SeqCst);
        if let Some(flag) = PARAR.lock().unwrap_or_else(|e| e.into_inner()).take() {
            flag.store(true, Ordering::SeqCst);
        }
    }
}
