//! Atualização dentro do programa, sem ir ao GitHub.
//!
//! O repositório é PRIVADO: sem login, ninguém baixa release nem
//! artefato dele, e embutir um token no programa vazaria acesso ao
//! repositório para quem pegasse o .exe. Por isso a atualização lê
//! um manifesto público HTTPS (update.json) + .exe público, no
//! domínio do usuário. Enquanto esse endereço não estiver publicado,
//! "Verificar atualização" avisa isso claramente, sem fingir.
//!
//! Aplicar: baixa o .exe novo (com progresso e conferência de
//! sha256 quando o manifesto traz), salva ao lado do atual como
//! MuninnLive-<versao>.exe, abre a versão nova e fecha esta.

use std::sync::Mutex;

use muninn_core::atualizacao::{tem_atualizacao, validar, Manifesto};
use serde::Serialize;

pub const URL_MANIFESTO_PADRAO: &str = "https://muninntracker.live/muninn-live/update.json";

pub fn estado() -> &'static str {
    "atualizacao: dentro do programa (manifesto publico HTTPS)"
}

fn url_manifesto() -> String {
    std::env::var("MUNINN_UPDATE_URL").unwrap_or_else(|_| URL_MANIFESTO_PADRAO.into())
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct EstadoAtualizacao {
    pub versao_atual: String,
    pub versao_nova: String,
    pub notas: String,
    pub tem_atualizacao: bool,
    pub baixando: bool,
    pub baixados: u64,
    pub total: u64,
    pub erro: String,
}

static ESTADO: Mutex<Option<EstadoAtualizacao>> = Mutex::new(None);
static MANIFESTO: Mutex<Option<Manifesto>> = Mutex::new(None);

fn definir(f: impl FnOnce(&mut EstadoAtualizacao)) {
    if let Ok(mut g) = ESTADO.lock() {
        f(g.get_or_insert_with(|| EstadoAtualizacao {
            versao_atual: muninn_core::VERSAO.into(),
            ..Default::default()
        }));
    }
}

pub fn estado_atualizacao() -> EstadoAtualizacao {
    ESTADO
        .lock()
        .map(|g| {
            g.clone().unwrap_or_else(|| EstadoAtualizacao {
                versao_atual: muninn_core::VERSAO.into(),
                ..Default::default()
            })
        })
        .unwrap_or_default()
}

#[cfg(windows)]
fn agente() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(20))
        .timeout_read(std::time::Duration::from_secs(60))
        .build()
}

#[cfg(windows)]
pub fn verificar() -> Result<EstadoAtualizacao, String> {
    let url = url_manifesto();
    let resposta = agente().get(&url).call().map_err(|e| {
        format!("ainda não há atualização publicada no endereço do programa ({url}) — {e}")
    })?;
    let texto = resposta
        .into_string()
        .map_err(|e| format!("não consegui ler o manifesto de atualização: {e}"))?;
    let manifesto: Manifesto = serde_json::from_str(&texto)
        .map_err(|e| format!("manifesto de atualização inválido: {e}"))?;
    validar(&manifesto)?;
    let tem = tem_atualizacao(muninn_core::VERSAO, &manifesto);
    definir(|e| {
        e.versao_nova = manifesto.versao.clone();
        e.notas = manifesto.notas.clone();
        e.tem_atualizacao = tem;
        e.erro = String::new();
    });
    if let Ok(mut g) = MANIFESTO.lock() {
        *g = Some(manifesto);
    }
    Ok(estado_atualizacao())
}

#[cfg(not(windows))]
pub fn verificar() -> Result<EstadoAtualizacao, String> {
    Err("a atualização automática só existe no Windows".into())
}

#[cfg(windows)]
pub fn baixar_e_aplicar() -> Result<EstadoAtualizacao, String> {
    use sha2::Digest;
    use std::io::Read;
    let manifesto = MANIFESTO
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .ok_or("verifique a atualização antes de baixar")?;
    if !tem_atualizacao(muninn_core::VERSAO, &manifesto) {
        return Err("você já está na versão mais nova".into());
    }
    if estado_atualizacao().baixando {
        return Err("a atualização já está baixando".into());
    }
    definir(|e| {
        e.baixando = true;
        e.baixados = 0;
        e.total = 0;
        e.erro = String::new();
    });
    let resultado = (|| -> Result<std::path::PathBuf, String> {
        let resposta = agente()
            .get(&manifesto.url_download)
            .call()
            .map_err(|e| format!("não consegui baixar a atualização (tenta de novo): {e}"))?;
        let total: u64 = resposta
            .header("Content-Length")
            .and_then(|v| v.parse().ok())
            .unwrap_or(0);
        definir(|e| e.total = total);
        let exe_atual = std::env::current_exe()
            .map_err(|e| format!("não achei a pasta do programa: {e}"))?;
        let pasta = exe_atual
            .parent()
            .ok_or("não achei a pasta do programa")?
            .to_path_buf();
        let destino = pasta.join(format!("MuninnLive-{}.exe", manifesto.versao));
        let tmp = pasta.join("MuninnLive-atualizacao.part");
        let baixar = (|| -> Result<(), String> {
            let mut leitor = resposta.into_reader();
            let mut arquivo = std::fs::File::create(&tmp)
                .map_err(|e| format!("não consegui salvar a atualização: {e}"))?;
            let mut hasher = sha2::Sha256::new();
            let mut buf = [0u8; 65536];
            let mut baixados: u64 = 0;
            loop {
                let n = leitor
                    .read(&mut buf)
                    .map_err(|e| format!("o download da atualização caiu (tenta de novo): {e}"))?;
                if n == 0 {
                    break;
                }
                use std::io::Write;
                arquivo
                    .write_all(&buf[..n])
                    .map_err(|e| format!("não consegui salvar a atualização: {e}"))?;
                hasher.update(&buf[..n]);
                baixados += n as u64;
                definir(|e| e.baixados = baixados);
            }
            drop(arquivo);
            if baixados < 500_000 {
                return Err("a atualização baixada veio menor que o esperado — tenta de novo".into());
            }
            if !manifesto.sha256.is_empty() {
                let soma = format!("{:x}", hasher.finalize());
                if !soma.eq_ignore_ascii_case(&manifesto.sha256) {
                    return Err("a atualização baixada não confere (sha256) — não apliquei".into());
                }
            }
            std::fs::rename(&tmp, &destino)
                .map_err(|e| format!("não consegui instalar a atualização: {e}"))?;
            Ok(())
        })();
        let _ = std::fs::remove_file(&tmp);
        baixar?;
        Ok(destino)
    })();
    match resultado {
        Ok(destino) => {
            definir(|e| e.baixando = false);
            // Abre a versão nova e fecha esta, sem janela de terminal.
            let mut cmd = std::process::Command::new(&destino);
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000);
            }
            cmd.spawn()
                .map_err(|e| format!("baixei a atualização mas não consegui abrir: {e}"))?;
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_millis(800));
                std::process::exit(0);
            });
            Ok(estado_atualizacao())
        }
        Err(e) => {
            definir(|est| {
                est.baixando = false;
                est.erro = e.clone();
            });
            Err(e)
        }
    }
}

#[cfg(not(windows))]
pub fn baixar_e_aplicar() -> Result<EstadoAtualizacao, String> {
    Err("a atualização automática só existe no Windows".into())
}
