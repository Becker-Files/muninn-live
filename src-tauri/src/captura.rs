//! Captura nativa do vídeo do React (link do YouTube/Vimeo).
//!
//! O iframe do vídeo é de outra origem e o canvas da composição não
//! lê os pixels dele — por isso o vídeo por link não saía na live.
//! Aqui o programa captura nativamente a região da própria janela
//! onde o iframe está (FFmpeg `gdigrab` sobre o desktop já composto
//! pelo Windows, sem cursor e sem seletor de aba) e manda os
//! quadros JPEG para a interface desenhar na composição. O áudio do
//! vídeo vem do loopback do Windows (o que sai no alto-falante) e
//! entra no canal React do mixer — só enquanto a cena React com
//! vídeo por link está no ar; fora disso nada é capturado.
//!
//! Captura nativa das janelas do cliente de pôquer (mesas reais,
//! mouse sobre a mesa) continua sendo fase seguinte — sem ler cartas.

use std::sync::atomic::{AtomicBool, Ordering};

pub fn estado() -> &'static str {
    "captura: React por link nativa (região da janela + loopback); mesas nativas pendentes"
}

static ATIVA: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
mod nativo {
    use super::*;
    use muninn_core::captura_react::{
        args_ffmpeg_captura, codificar_base64, extrair_quadros_jpeg, Retangulo,
    };
    use serde::Serialize;
    use std::io::Read;
    use std::process::{Child, Command, Stdio};
    use std::sync::{Arc, Mutex};
    use tauri::Emitter;

    pub struct Captura {
        filho: Child,
        parar: Arc<AtomicBool>,
    }

    pub static CAPTURA: Mutex<Option<Captura>> = Mutex::new(None);

    #[derive(Clone, Serialize)]
    struct PedacoAudio {
        dados_base64: String,
        taxa: u32,
        canais: u16,
    }

    fn sem_janela(cmd: &mut Command) -> &mut Command {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }

    pub fn iniciar(
        app: tauri::AppHandle,
        x: i32,
        y: i32,
        largura: u32,
        altura: u32,
    ) -> Result<String, String> {
        let ret = Retangulo::normalizar(x, y, largura, altura)
            .ok_or("região do vídeo pequena demais para capturar")?;
        parar();
        let ffmpeg = crate::transmissao::caminho_ffmpeg()
            .ok_or("motor de transmissão (FFmpeg) não encontrado — baixe pelo botão nos Ajustes")?;
        let mut filho = sem_janela(&mut Command::new(&ffmpeg))
            .args(args_ffmpeg_captura(&ret, 10))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("não consegui abrir a captura do vídeo: {e}"))?;
        let mut stdout = filho.stdout.take().ok_or("captura do vídeo sem saída")?;
        let stderr = filho.stderr.take();
        let parar_flag = Arc::new(AtomicBool::new(false));
        ATIVA.store(true, Ordering::SeqCst);

        // Quadros JPEG -> interface (só o mais recente, ~30/s).
        {
            let app = app.clone();
            let parar_flag = parar_flag.clone();
            std::thread::spawn(move || {
                let mut buffer: Vec<u8> = Vec::new();
                let mut pedaco = [0u8; 65536];
                let mut ultimo_envio =
                    std::time::Instant::now() - std::time::Duration::from_millis(100);
                loop {
                    if parar_flag.load(Ordering::SeqCst) {
                        break;
                    }
                    match stdout.read(&mut pedaco) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            buffer.extend_from_slice(&pedaco[..n]);
                            let quadros = extrair_quadros_jpeg(&mut buffer);
                            if let Some(quadro) = quadros.into_iter().last() {
                                if ultimo_envio.elapsed() >= std::time::Duration::from_millis(100) {
                                    ultimo_envio = std::time::Instant::now();
                                    let _ = app.emit("react-quadro", codificar_base64(&quadro));
                                }
                            }
                        }
                    }
                }
            });
        }
        // Erro do motor de captura vira aviso honesto na interface.
        if let Some(mut stderr) = stderr {
            let app = app.clone();
            let parar_flag = parar_flag.clone();
            std::thread::spawn(move || {
                let mut texto = String::new();
                let _ = stderr.read_to_string(&mut texto);
                let texto = texto.trim();
                if !texto.is_empty() && !parar_flag.load(Ordering::SeqCst) {
                    let _ = app.emit(
                        "react-captura-erro",
                        format!(
                            "captura do vídeo do React falhou: {}",
                            texto.chars().take(240).collect::<String>()
                        ),
                    );
                }
            });
        }
        iniciar_audio_loopback(app, parar_flag.clone());
        *CAPTURA.lock().unwrap_or_else(|e| e.into_inner()) = Some(Captura {
            filho,
            parar: parar_flag,
        });
        Ok(format!(
            "capturando vídeo do React ({}x{})",
            ret.largura, ret.altura
        ))
    }

    /// Áudio do vídeo: loopback do dispositivo de saída padrão
    /// (WASAPI via cpal). Só roda junto da captura do React e só
    /// emite enquanto ela está ativa.
    fn iniciar_audio_loopback(app: tauri::AppHandle, parar_flag: Arc<AtomicBool>) {
        std::thread::spawn(move || {
            use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
            let host = cpal::default_host();
            let Some(dispositivo) = host.default_output_device() else {
                return;
            };
            let Ok(config_saida) = dispositivo.default_output_config() else {
                return;
            };
            let taxa = config_saida.sample_rate().0;
            let canais = config_saida.channels();
            let config: cpal::StreamConfig = config_saida.clone().into();
            let (tx, rx) = std::sync::mpsc::channel::<Vec<i16>>();
            let erro_fn = |_| {};
            // Acumula ~40 ms antes de mandar, para não inundar a interface.
            let alvo = (taxa as usize / 25) * canais as usize;
            let montar = |tx: std::sync::mpsc::Sender<Vec<i16>>| {
                let mut acumulado: Vec<i16> = Vec::with_capacity(alvo * 2);
                move |amostras: &[i16]| {
                    acumulado.extend_from_slice(amostras);
                    if acumulado.len() >= alvo {
                        let _ = tx.send(std::mem::take(&mut acumulado));
                    }
                }
            };
            let stream = match config_saida.sample_format() {
                cpal::SampleFormat::F32 => {
                    let mut enviar = montar(tx);
                    dispositivo.build_input_stream(
                        &config,
                        move |dados: &[f32], _: &cpal::InputCallbackInfo| {
                            let convertido: Vec<i16> = dados
                                .iter()
                                .map(|v| (v.clamp(-1.0, 1.0) * i16::MAX as f32) as i16)
                                .collect();
                            enviar(&convertido);
                        },
                        erro_fn,
                        None,
                    )
                }
                cpal::SampleFormat::I16 => {
                    let mut enviar = montar(tx);
                    dispositivo.build_input_stream(
                        &config,
                        move |dados: &[i16], _: &cpal::InputCallbackInfo| enviar(dados),
                        erro_fn,
                        None,
                    )
                }
                _ => return,
            };
            let Ok(stream) = stream else { return };
            if stream.play().is_err() {
                return;
            }
            while !parar_flag.load(Ordering::SeqCst) {
                match rx.recv_timeout(std::time::Duration::from_millis(200)) {
                    Ok(amostras) => {
                        if !ATIVA.load(Ordering::SeqCst) {
                            continue;
                        }
                        let bytes: Vec<u8> =
                            amostras.iter().flat_map(|v| v.to_le_bytes()).collect();
                        let _ = app.emit(
                            "react-audio",
                            PedacoAudio {
                                dados_base64: codificar_base64(&bytes),
                                taxa,
                                canais,
                            },
                        );
                    }
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
                    Err(_) => break,
                }
            }
            drop(stream);
        });
    }

    pub fn parar() {
        ATIVA.store(false, Ordering::SeqCst);
        let captura = CAPTURA.lock().unwrap_or_else(|e| e.into_inner()).take();
        if let Some(mut c) = captura {
            c.parar.store(true, Ordering::SeqCst);
            let _ = c.filho.kill();
            let _ = c.filho.wait();
        }
    }
}

#[cfg(windows)]
pub fn iniciar(
    app: tauri::AppHandle,
    x: i32,
    y: i32,
    largura: u32,
    altura: u32,
) -> Result<String, String> {
    nativo::iniciar(app, x, y, largura, altura)
}

#[cfg(not(windows))]
pub fn iniciar(
    _app: tauri::AppHandle,
    _x: i32,
    _y: i32,
    _largura: u32,
    _altura: u32,
) -> Result<String, String> {
    Err("a captura nativa do React só existe no Windows".into())
}

pub fn parar() {
    #[cfg(windows)]
    nativo::parar();
    #[cfg(not(windows))]
    ATIVA.store(false, Ordering::SeqCst);
}
