//! Transmissão nativa para a Kick, dentro do programa (sem OBS).
//!
//! A interface compõe o palco num canvas (só o palco: sem dock,
//! sem painéis, sem chat privado), grava em WebM e manda os pedaços
//! para cá; este módulo repassa para o FFmpeg, que codifica
//! H.264 CBR (até 8.000 kbps, keyframe de 2s, até 1080p60) +
//! AAC estéreo 48 kHz e envia por RTMPS para a Kick.
//!
//! A chave de transmissão fica SÓ no cofre do Windows (Credential
//! Manager): nunca em arquivo comum, nunca no chat, nunca no
//! repositório e nunca em log (o log do FFmpeg passa por
//! `esconder_chave`). Título/categoria são definidos no painel
//! da Kick.

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use muninn_core::transmissao::{self as core, Qualidade};
use serde::Serialize;

pub const DESTINO: &str = "Kick";
const SERVICO_COFRE: &str = "MuninnLive";
const USUARIO_COFRE: &str = "chave-transmissao-kick";

pub fn estado() -> &'static str {
    "transmissao: RTMPS Kick nativa (chave no cofre do Windows, motor FFmpeg)"
}

/* ---------------- cofre do Windows ---------------- */

#[cfg(windows)]
fn entrada_cofre() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICO_COFRE, USUARIO_COFRE)
        .map_err(|e| format!("cofre do Windows indisponível: {e}"))
}

#[cfg(windows)]
pub fn salvar_chave(chave: &str) -> Result<(), String> {
    let chave = chave.trim();
    if chave.len() < 8 {
        return Err("chave de transmissão curta demais — confira no painel da Kick".into());
    }
    entrada_cofre()?
        .set_password(chave)
        .map_err(|e| format!("não consegui guardar a chave no cofre: {e}"))
}

#[cfg(windows)]
pub fn ler_chave() -> Option<String> {
    entrada_cofre().ok()?.get_password().ok().filter(|c| !c.trim().is_empty())
}

#[cfg(windows)]
pub fn apagar_chave() -> Result<(), String> {
    match entrada_cofre()?.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("não consegui apagar a chave do cofre: {e}")),
    }
}

#[cfg(not(windows))]
pub fn salvar_chave(_chave: &str) -> Result<(), String> {
    Err("o cofre de chaves só existe no Windows".into())
}
#[cfg(not(windows))]
pub fn ler_chave() -> Option<String> {
    None
}
#[cfg(not(windows))]
pub fn apagar_chave() -> Result<(), String> {
    Err("o cofre de chaves só existe no Windows".into())
}

/* ---------------- motor FFmpeg ---------------- */

fn pasta_motor() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("MuninnLive").join("ffmpeg"))
}

/// Procura o FFmpeg: variável de ambiente, pasta do programa
/// (baixado pelo botão nos Ajustes), ao lado do executável, PATH.
pub fn caminho_ffmpeg() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("MUNINN_FFMPEG") {
        let p = PathBuf::from(p);
        if p.exists() {
            return Some(p);
        }
    }
    if let Some(p) = pasta_motor().map(|d| d.join("ffmpeg.exe")) {
        if p.exists() {
            return Some(p);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for cand in [dir.join("ffmpeg.exe"), dir.join("resources").join("ffmpeg.exe")] {
                if cand.exists() {
                    return Some(cand);
                }
            }
        }
    }
    // PATH: testa executando -version rapidinho
    let nome = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
    if Command::new(nome).arg("-version").stdout(Stdio::null()).stderr(Stdio::null()).status().map(|s| s.success()).unwrap_or(false) {
        return Some(PathBuf::from(nome));
    }
    None
}

/// Baixa o motor de transmissão (FFmpeg, build essentials da
/// gyan.dev) para a pasta do programa. Só roda quando o usuário
/// aperta o botão nos Ajustes — nada é baixado escondido.
#[cfg(windows)]
pub fn baixar_ffmpeg() -> Result<String, String> {
    if caminho_ffmpeg().is_some() {
        return Ok("motor de transmissão já está pronto".into());
    }
    let pasta = pasta_motor().ok_or("não achei a pasta do programa no Windows")?;
    std::fs::create_dir_all(&pasta).map_err(|e| format!("não consegui criar a pasta do motor: {e}"))?;
    let script = format!(
        "$ErrorActionPreference='Stop'; \
         $zip=Join-Path $env:TEMP 'muninn-ffmpeg.zip'; \
         Invoke-WebRequest -Uri 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' -OutFile $zip; \
         $tmp=Join-Path $env:TEMP 'muninn-ffmpeg'; \
         if (Test-Path $tmp) {{ Remove-Item $tmp -Recurse -Force }}; \
         Expand-Archive -Path $zip -DestinationPath $tmp -Force; \
         $exe=Get-ChildItem $tmp -Recurse -Filter ffmpeg.exe | Select-Object -First 1; \
         if (-not $exe) {{ throw 'ffmpeg.exe nao encontrado no pacote' }}; \
         Copy-Item $exe.FullName -Destination '{}' -Force; \
         Remove-Item $zip -Force; Remove-Item $tmp -Recurse -Force",
        pasta.join("ffmpeg.exe").display()
    );
    let saida = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
        .output()
        .map_err(|e| format!("não consegui baixar o motor: {e}"))?;
    if !saida.status.success() {
        let erro = String::from_utf8_lossy(&saida.stderr);
        return Err(format!("download do motor falhou: {}", erro.trim().chars().take(300).collect::<String>()));
    }
    if caminho_ffmpeg().is_some() {
        Ok("motor de transmissão baixado e pronto".into())
    } else {
        Err("o motor foi baixado mas não foi encontrado depois".into())
    }
}

#[cfg(not(windows))]
pub fn baixar_ffmpeg() -> Result<String, String> {
    Err("o download do motor só existe no Windows".into())
}

/* ---------------- processo de transmissão ---------------- */

struct Processo {
    filho: Child,
    chave: String, // só em memória, para esconder dos logs
}

static PROCESSO: Mutex<Option<Processo>> = Mutex::new(None);
static ULTIMO_ERRO: Mutex<String> = Mutex::new(String::new());

fn registrar_erro(texto: String) {
    if let Ok(mut e) = ULTIMO_ERRO.lock() {
        *e = texto;
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct EstadoTransmissao {
    pub transmitindo: bool,
    pub chave_guardada: bool,
    pub ffmpeg_pronto: bool,
    pub url_servidor: String,
    pub ultimo_erro: String,
}

pub fn estado_transmissao() -> EstadoTransmissao {
    let transmitindo = {
        let mut guarda = PROCESSO.lock().unwrap_or_else(|e| e.into_inner());
        match guarda.as_mut() {
            Some(p) => match p.filho.try_wait() {
                Ok(Some(status)) => {
                    registrar_erro(format!("a transmissão caiu (motor saiu com {status})"));
                    *guarda = None;
                    false
                }
                _ => true,
            },
            None => false,
        }
    };
    EstadoTransmissao {
        transmitindo,
        chave_guardada: ler_chave().is_some(),
        ffmpeg_pronto: caminho_ffmpeg().is_some(),
        url_servidor: core::URL_RTMPS_KICK.to_string(),
        ultimo_erro: ULTIMO_ERRO.lock().map(|e| e.clone()).unwrap_or_default(),
    }
}

pub fn iniciar(largura: u32, altura: u32, fps: u32, bitrate_kbps: u32) -> Result<EstadoTransmissao, String> {
    if estado_transmissao().transmitindo {
        return Ok(estado_transmissao());
    }
    let chave = ler_chave().ok_or(
        "chave de transmissão não guardada — cole a chave nos Ajustes (ela vai para o cofre do Windows)",
    )?;
    let ffmpeg = caminho_ffmpeg().ok_or(
        "motor de transmissão (FFmpeg) não encontrado — baixe pelo botão nos Ajustes",
    )?;
    let qualidade = Qualidade::dentro_dos_limites(largura, altura, fps, bitrate_kbps);
    let destino = core::destino_rtmps(&chave);
    let mut filho = Command::new(&ffmpeg)
        .args(core::args_ffmpeg(&qualidade, &destino))
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("não consegui abrir o motor de transmissão: {e}"))?;

    // Log do motor sem a chave, guardando só o último erro útil.
    if let Some(stderr) = filho.stderr.take() {
        let chave_log = chave.clone();
        std::thread::spawn(move || {
            for linha in BufReader::new(stderr).lines().map_while(Result::ok) {
                let limpa = core::esconder_chave(&linha, &chave_log);
                let l = limpa.to_lowercase();
                if l.contains("error") || l.contains("failed") || l.contains("invalid") {
                    registrar_erro(limpa.trim().chars().take(300).collect());
                }
            }
        });
    }
    registrar_erro(String::new());
    *PROCESSO.lock().unwrap_or_else(|e| e.into_inner()) = Some(Processo { filho, chave });
    Ok(estado_transmissao())
}

/// Recebe um pedaço da composição (WebM em base64) e repassa ao motor.
pub fn enviar_pedaco(base64: &str) -> Result<(), String> {
    let bytes = core::decodificar_base64(base64)?;
    let mut guarda = PROCESSO.lock().unwrap_or_else(|e| e.into_inner());
    let processo = guarda.as_mut().ok_or("transmissão não está ligada")?;
    let stdin = processo.filho.stdin.as_mut().ok_or("motor de transmissão sem entrada")?;
    stdin.write_all(&bytes).and_then(|()| stdin.flush()).map_err(|e| {
        let msg = format!("a transmissão caiu ao enviar vídeo: {e}");
        registrar_erro(msg.clone());
        msg
    })
}

pub fn parar() -> EstadoTransmissao {
    let processo = PROCESSO.lock().unwrap_or_else(|e| e.into_inner()).take();
    if let Some(mut p) = processo {
        // Fecha a entrada: o motor termina de enviar e encerra limpo.
        drop(p.filho.stdin.take());
        for _ in 0..30 {
            match p.filho.try_wait() {
                Ok(Some(_)) => break,
                _ => std::thread::sleep(std::time::Duration::from_millis(100)),
            }
        }
        let _ = p.filho.kill();
        let _ = p.filho.wait();
    }
    estado_transmissao()
}
