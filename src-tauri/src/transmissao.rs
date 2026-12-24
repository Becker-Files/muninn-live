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
/// Nome fixo da credencial no cofre, igual em toda versão e
/// instalador — atualizar o programa nunca muda onde a chave mora.
const ALVO_COFRE: &str = "MuninnLive/chave-transmissao-kick";
/// Nomes que versões anteriores podem ter usado no cofre. A leitura
/// procura em todos e migra para o nome fixo, para a chave não
/// "sumir" numa atualização.
const ALVOS_ANTIGOS: [&str; 4] = [
    "chave-transmissao-kick.MuninnLive",
    "MuninnLive.chave-transmissao-kick",
    "MuninnLive",
    "chave-transmissao-kick",
];

pub fn estado() -> &'static str {
    "transmissao: RTMPS Kick nativa (chave no cofre do Windows, motor FFmpeg)"
}

/* ---------------- cofre do Windows ---------------- */

#[cfg(windows)]
fn entrada_cofre(alvo: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new_with_target(alvo, SERVICO_COFRE, USUARIO_COFRE)
        .map_err(|e| format!("cofre do Windows indisponível: {e}"))
}

/// Lê a chave distinguindo "não existe" de "cofre falhou" — antes
/// qualquer erro virava "não guardada" e a chave parecia ter sumido.
/// Procura no nome fixo e nos nomes antigos; achando num antigo,
/// migra para o fixo (sem apagar o antigo, para voltar de versão
/// continuar funcionando).
#[cfg(windows)]
fn ler_chave_resultado() -> Result<Option<String>, String> {
    let mut primeiro_erro: Option<String> = None;
    for alvo in std::iter::once(ALVO_COFRE).chain(ALVOS_ANTIGOS) {
        match entrada_cofre(alvo)?.get_password() {
            Ok(c) if !c.trim().is_empty() => {
                if alvo != ALVO_COFRE {
                    if let Ok(entrada) = entrada_cofre(ALVO_COFRE) {
                        let _ = entrada.set_password(c.trim());
                    }
                }
                return Ok(Some(c.trim().to_string()));
            }
            Ok(_) => {}
            Err(keyring::Error::NoEntry) => {}
            Err(e) => {
                if primeiro_erro.is_none() {
                    primeiro_erro = Some(format!("cofre do Windows não respondeu: {e}"));
                }
            }
        }
    }
    match primeiro_erro {
        Some(e) => Err(e),
        None => Ok(None),
    }
}

#[cfg(windows)]
pub fn salvar_chave(chave: &str) -> Result<(), String> {
    let chave = chave.trim();
    if chave.len() < 8 {
        return Err("chave de transmissão curta demais — confira no painel da Kick".into());
    }
    // Grava no nome fixo e também no nome que as versões antigas
    // liam, e só confirma depois de reler do cofre.
    entrada_cofre(ALVO_COFRE)?
        .set_password(chave)
        .map_err(|e| format!("não consegui guardar a chave no cofre: {e}"))?;
    if let Ok(antiga) = entrada_cofre(ALVOS_ANTIGOS[0]) {
        let _ = antiga.set_password(chave);
    }
    match ler_chave_resultado()? {
        Some(lida) if lida == chave => Ok(()),
        _ => Err("a chave não ficou guardada no cofre — tente colar de novo".into()),
    }
}

#[cfg(windows)]
pub fn ler_chave() -> Option<String> {
    ler_chave_resultado().ok().flatten()
}

#[cfg(windows)]
pub fn apagar_chave() -> Result<(), String> {
    let mut erro: Option<String> = None;
    for alvo in std::iter::once(ALVO_COFRE).chain(ALVOS_ANTIGOS) {
        match entrada_cofre(alvo)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(e) => erro = Some(format!("não consegui apagar a chave do cofre: {e}")),
        }
    }
    erro.map_or(Ok(()), Err)
}

#[cfg(not(windows))]
pub fn salvar_chave(_chave: &str) -> Result<(), String> {
    Err("o cofre de chaves só existe no Windows".into())
}
#[cfg(not(windows))]
fn ler_chave_resultado() -> Result<Option<String>, String> {
    Ok(None)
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

/// Nunca abrir janela de terminal visível ao chamar processo filho.
fn sem_janela(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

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
            for cand in [
                dir.join("ffmpeg.exe"),
                dir.join("resources").join("ffmpeg.exe"),
            ] {
                if cand.exists() {
                    return Some(cand);
                }
            }
        }
    }
    // PATH: testa executando -version uma vez só (a interface
    // consulta o estado várias vezes por segundo no progresso).
    static NO_PATH: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    let nome = if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    let achou = *NO_PATH.get_or_init(|| {
        sem_janela(&mut Command::new(nome))
            .arg("-version")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    });
    if achou {
        return Some(PathBuf::from(nome));
    }
    None
}

#[derive(Clone, Default)]
struct ProgressoMotor {
    baixando: bool,
    baixados: u64,
    total: u64,
    erro: String,
}
static PROGRESSO_MOTOR: Mutex<Option<ProgressoMotor>> = Mutex::new(None);
fn progresso_motor() -> ProgressoMotor {
    PROGRESSO_MOTOR
        .lock()
        .map(|g| g.clone().unwrap_or_default())
        .unwrap_or_default()
}
fn definir_progresso(f: impl FnOnce(&mut ProgressoMotor)) {
    if let Ok(mut g) = PROGRESSO_MOTOR.lock() {
        f(g.get_or_insert_with(Default::default));
    }
}

/// Baixa o motor de transmissão (FFmpeg, build essentials da
/// gyan.dev) para a pasta do programa. Só roda quando o usuário
/// aperta o botão nos Ajustes — nada é baixado escondido.
#[cfg(windows)]
pub fn baixar_ffmpeg() -> Result<String, String> {
    // Só o ffmpeg.exe (build essentials da gyan.dev, a mesma de
    // antes), gzip de ~29,6 MB — em vez do pacote completo de
    // 119 MB com ffplay/ffprobe que o programa não usa.
    const URL_MOTOR: &str =
        "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz";
    if caminho_ffmpeg().is_some() {
        return Ok("motor de transmissão já está pronto".into());
    }
    if progresso_motor().baixando {
        return Err("o motor já está baixando — espera terminar".into());
    }
    definir_progresso(|p| {
        *p = ProgressoMotor {
            baixando: true,
            ..Default::default()
        }
    });
    let resultado = baixar_motor_inner(URL_MOTOR);
    match &resultado {
        Ok(_) => definir_progresso(|p| p.baixando = false),
        Err(e) => definir_progresso(|p| {
            p.baixando = false;
            p.erro = e.clone();
        }),
    }
    resultado
}

#[cfg(windows)]
fn baixar_motor_inner(url: &str) -> Result<String, String> {
    use std::io::Read;
    let pasta = pasta_motor().ok_or("não achei a pasta do programa no Windows")?;
    std::fs::create_dir_all(&pasta)
        .map_err(|e| format!("não consegui criar a pasta do motor: {e}"))?;
    let agente = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(30))
        .timeout_read(std::time::Duration::from_secs(60))
        .build();
    let resposta = agente.get(url).call().map_err(|e| {
        format!("não consegui baixar o motor (confere a internet e tenta de novo): {e}")
    })?;
    let total: u64 = resposta
        .header("Content-Length")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    definir_progresso(|p| p.total = total);
    let gz_tmp = pasta.join("ffmpeg.exe.gz.part");
    let exe_tmp = pasta.join("ffmpeg.exe.part");
    let baixar = (|| -> Result<(), String> {
        let mut leitor = resposta.into_reader();
        let mut arquivo = std::fs::File::create(&gz_tmp)
            .map_err(|e| format!("não consegui salvar o motor: {e}"))?;
        let mut buf = [0u8; 65536];
        let mut baixados: u64 = 0;
        loop {
            let n = leitor
                .read(&mut buf)
                .map_err(|e| format!("o download do motor caiu no meio (tenta de novo): {e}"))?;
            if n == 0 {
                break;
            }
            arquivo
                .write_all(&buf[..n])
                .map_err(|e| format!("não consegui salvar o motor: {e}"))?;
            baixados += n as u64;
            definir_progresso(|p| p.baixados = baixados);
        }
        drop(arquivo);
        if total > 0 && baixados < total {
            return Err("o download do motor veio incompleto — tenta de novo".into());
        }
        let gz = std::fs::File::open(&gz_tmp)
            .map_err(|e| format!("não consegui abrir o motor baixado: {e}"))?;
        let mut dec = flate2::read::GzDecoder::new(gz);
        let mut exe = std::fs::File::create(&exe_tmp)
            .map_err(|e| format!("não consegui salvar o motor: {e}"))?;
        std::io::copy(&mut dec, &mut exe)
            .map_err(|e| format!("o motor baixado veio danificado — tenta de novo: {e}"))?;
        drop(exe);
        let tamanho = std::fs::metadata(&exe_tmp).map(|m| m.len()).unwrap_or(0);
        if tamanho < 10_000_000 {
            return Err("o motor baixado veio menor que o esperado — tenta de novo".into());
        }
        std::fs::rename(&exe_tmp, pasta.join("ffmpeg.exe"))
            .map_err(|e| format!("não consegui instalar o motor: {e}"))?;
        Ok(())
    })();
    let _ = std::fs::remove_file(&gz_tmp);
    let _ = std::fs::remove_file(&exe_tmp);
    baixar?;
    if caminho_ffmpeg().is_some() {
        Ok("motor de transmissão baixado e pronto".into())
    } else {
        Err("o motor foi baixado mas não foi encontrado depois — tenta de novo".into())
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
    // Fila limitada para a thread escritora: enviar nunca bloqueia
    // a interface; se o motor não acompanhar, erro claro em vez de
    // programa travado ("não respondendo").
    fila: std::sync::mpsc::SyncSender<Vec<u8>>,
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
    pub chave_erro: String,
    pub ffmpeg_pronto: bool,
    pub url_servidor: String,
    pub ultimo_erro: String,
    pub motor_baixando: bool,
    pub motor_baixados: u64,
    pub motor_total: u64,
    pub motor_erro: String,
}

pub fn estado_transmissao() -> EstadoTransmissao {
    let transmitindo = {
        let mut guarda = PROCESSO.lock().unwrap_or_else(|e| e.into_inner());
        match guarda.as_mut() {
            Some(p) => match p.filho.try_wait() {
                Ok(Some(status)) => {
                    // Não sobrescreve o erro útil do stderr do
                    // motor com o exit code genérico.
                    let atual = ULTIMO_ERRO.lock().map(|e| e.clone()).unwrap_or_default();
                    if atual.is_empty() {
                        registrar_erro(format!("a transmissão caiu (motor saiu com {status})"));
                    }
                    *guarda = None;
                    false
                }
                _ => true,
            },
            None => false,
        }
    };
    let (chave_guardada, chave_erro) = match ler_chave_resultado() {
        Ok(c) => (c.is_some(), String::new()),
        Err(e) => (false, e),
    };
    EstadoTransmissao {
        transmitindo,
        chave_guardada,
        chave_erro,
        ffmpeg_pronto: caminho_ffmpeg().is_some(),
        url_servidor: core::URL_RTMPS_KICK.to_string(),
        ultimo_erro: ULTIMO_ERRO.lock().map(|e| e.clone()).unwrap_or_default(),
        motor_baixando: progresso_motor().baixando,
        motor_baixados: progresso_motor().baixados,
        motor_total: progresso_motor().total,
        motor_erro: progresso_motor().erro,
    }
}

pub fn iniciar(
    largura: u32,
    altura: u32,
    fps: u32,
    bitrate_kbps: u32,
    formato: &str,
) -> Result<EstadoTransmissao, String> {
    if estado_transmissao().transmitindo {
        return Ok(estado_transmissao());
    }
    let chave = ler_chave().ok_or(
        "chave de transmissão não guardada — cole a chave nos Ajustes (ela vai para o cofre do Windows)",
    )?;
    let ffmpeg = caminho_ffmpeg()
        .ok_or("motor de transmissão (FFmpeg) não encontrado — baixe pelo botão nos Ajustes")?;
    let qualidade = Qualidade::dentro_dos_limites(largura, altura, fps, bitrate_kbps);
    let destino = core::destino_rtmps(&chave);
    let mut filho = sem_janela(&mut Command::new(&ffmpeg))
        .args(core::args_ffmpeg_formato(&qualidade, &destino, formato == "h264"))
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
    let mut stdin = filho
        .stdin
        .take()
        .ok_or("motor de transmissão sem entrada")?;
    let (tx, rx) = std::sync::mpsc::sync_channel::<Vec<u8>>(16);
    std::thread::spawn(move || {
        while let Ok(bytes) = rx.recv() {
            if stdin
                .write_all(&bytes)
                .and_then(|()| stdin.flush())
                .is_err()
            {
                registrar_erro("a transmissão caiu ao enviar vídeo para o motor".into());
                break;
            }
        }
    });
    *PROCESSO.lock().unwrap_or_else(|e| e.into_inner()) = Some(Processo {
        filho,
        chave,
        fila: tx,
    });
    Ok(estado_transmissao())
}

/// Recebe um pedaço da composição (WebM em base64) e enfileira para
/// a thread escritora. Nunca bloqueia: fila cheia = motor não
/// acompanha = erro claro para a interface parar e avisar.
pub fn enviar_pedaco(base64: &str) -> Result<(), String> {
    let bytes = core::decodificar_base64(base64)?;
    let guarda = PROCESSO.lock().unwrap_or_else(|e| e.into_inner());
    let processo = guarda.as_ref().ok_or("transmissão não está ligada")?;
    processo.fila.try_send(bytes).map_err(|e| {
        let msg = match e {
            std::sync::mpsc::TrySendError::Full(_) => {
                "o motor não acompanhou o vídeo (notebook sobrecarregado) — transmissão parada para o programa não travar; tente qualidade menor nos Ajustes".to_string()
            }
            std::sync::mpsc::TrySendError::Disconnected(_) => {
                "a transmissão caiu (motor encerrou)".to_string()
            }
        };
        registrar_erro(msg.clone());
        msg
    })
}

pub fn parar() -> EstadoTransmissao {
    let processo = PROCESSO.lock().unwrap_or_else(|e| e.into_inner()).take();
    if let Some(mut p) = processo {
        // Fecha a fila: a escritora fecha a entrada e o motor encerra.
        drop(p.fila);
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
