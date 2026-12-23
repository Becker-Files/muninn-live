//! Qual processo é o app Muse no Windows (de onde sai a voz da
//! Muninn). Conferido no PC do usuário em 2026-12-23: não existe
//! processo chamado "Muse" — o app roda dentro de processos
//! WebView2 (`msedgewebview2`), e o que denuncia é a linha de
//! comando (pasta de dados do app). Por isso a busca olha nome,
//! caminho do executável E linha de comando, e nunca pega o
//! próprio Muninn Live nem os filhos dele (a interface dele também
//! é WebView2 e duplicaria/ecoaria o áudio).

use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone)]
pub struct ProcessoInfo {
    pub pid: u32,
    pub pai: Option<u32>,
    pub nome: String,
    pub exe: String,
    pub comando: String,
}

fn contem_muse(texto: &str) -> bool {
    let t = texto.to_lowercase();
    t.contains("muse") || t.contains("hatch")
}

/// O processo parece ser do app Muse (e não do Muninn Live)?
pub fn parece_muse(p: &ProcessoInfo) -> bool {
    let nome = p.nome.to_lowercase();
    if nome.contains("muninn") {
        return false;
    }
    // A pasta de dados do Muninn Live aparece na linha de comando
    // dos WebView2 dele — nunca é a voz da Muninn.
    let comando = p.comando.to_lowercase();
    if comando.contains("muninnlive") || comando.contains("muninn-live") {
        return false;
    }
    contem_muse(&nome) || contem_muse(&p.exe) || contem_muse(&comando)
}

fn eh_descendente(p: &ProcessoInfo, ancestral: u32, por_pid: &HashMap<u32, &ProcessoInfo>) -> bool {
    let mut atual = p.pai;
    let mut voltas = 0;
    while let Some(pid) = atual {
        if pid == ancestral {
            return true;
        }
        voltas += 1;
        if voltas > 32 {
            return false;
        }
        atual = por_pid.get(&pid).and_then(|pai| pai.pai);
    }
    false
}

/// Todos os processos do app Muse para capturar um a um (sem
/// incluir a árvore, para não duplicar): a voz da chamada pode sair
/// de um filho WebView2 (renderer/utility de áudio) cuja linha de
/// comando nem sempre denuncia o app — por isso filho de processo
/// Muse também entra. Exclui o próprio programa e a árvore dele.
/// Conferido no PC dele em 2026-12-23: capturar só a raiz com a
/// árvore incluída deixou o medidor parado com a Muninn falando.
pub fn processos_muse(processos: &[ProcessoInfo], meu_pid: u32) -> Vec<u32> {
    let por_pid: HashMap<u32, &ProcessoInfo> =
        processos.iter().map(|p| (p.pid, p)).collect();
    let raizes: Vec<u32> = processos
        .iter()
        .filter(|p| p.pid != meu_pid && parece_muse(p) && !eh_descendente(p, meu_pid, &por_pid))
        .map(|p| p.pid)
        .collect();
    processos
        .iter()
        .filter(|p| {
            p.pid != meu_pid
                && !eh_descendente(p, meu_pid, &por_pid)
                && (raizes.contains(&p.pid)
                    || raizes.iter().any(|r| eh_descendente(p, *r, &por_pid)))
        })
        .map(|p| p.pid)
        .collect()
}

/// Raízes do app Muse (a captura inclui a árvore, então filho de
/// outra raiz escolhida duplicaria o áudio).
pub fn raizes_muse(processos: &[ProcessoInfo], meu_pid: u32) -> Vec<u32> {
    let por_pid: HashMap<u32, &ProcessoInfo> =
        processos.iter().map(|p| (p.pid, p)).collect();
    let candidatos: Vec<&ProcessoInfo> = processos
        .iter()
        .filter(|p| {
            p.pid != meu_pid
                && parece_muse(p)
                && !eh_descendente(p, meu_pid, &por_pid)
        })
        .collect();
    let ids: HashSet<u32> = candidatos.iter().map(|p| p.pid).collect();
    candidatos
        .into_iter()
        .filter(|p| p.pai.map(|pai| !ids.contains(&pai)).unwrap_or(true))
        .map(|p| p.pid)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn proc(pid: u32, pai: Option<u32>, nome: &str, comando: &str) -> ProcessoInfo {
        ProcessoInfo {
            pid,
            pai,
            nome: nome.into(),
            exe: String::new(),
            comando: comando.into(),
        }
    }

    #[test]
    fn acha_muse_dentro_do_webview2_pela_linha_de_comando() {
        // Como no PC dele: nenhum processo chamado Muse; o app é
        // WebView2 com a pasta de dados dele na linha de comando.
        let processos = vec![
            proc(100, None, "muninn-live", "muninn-live.exe"),
            proc(
                101,
                Some(100),
                "msedgewebview2",
                "msedgewebview2.exe --user-data-dir=C:\\Users\\x\\AppData\\Local\\MuninnLive",
            ),
            proc(
                200,
                None,
                "msedgewebview2",
                "msedgewebview2.exe --user-data-dir=C:\\Users\\x\\AppData\\Local\\Muse",
            ),
            proc(
                201,
                Some(200),
                "msedgewebview2",
                "msedgewebview2.exe --type=renderer --user-data-dir=C:\\Users\\x\\AppData\\Local\\Muse",
            ),
            proc(300, None, "brave", "brave.exe"),
        ];
        assert_eq!(raizes_muse(&processos, 100), vec![200]);
    }

    #[test]
    fn nome_muse_tambem_serve_e_filho_nao_duplica() {
        let processos = vec![
            proc(100, None, "muninn-live", ""),
            proc(200, None, "Muse", ""),
            proc(201, Some(200), "Muse", "--type=utility"),
        ];
        assert_eq!(raizes_muse(&processos, 100), vec![200]);
        assert!(raizes_muse(&processos[..1], 100).is_empty());
    }

    #[test]
    fn captura_filho_de_audio_sem_muse_na_linha_de_comando() {
        // A voz pode sair do filho utility/renderer do WebView2,
        // sem "muse" na linha de comando dele; e o perfil do app
        // pode ter "muninn" no caminho sem ser o Muninn Live.
        let processos = vec![
            proc(100, None, "muninn-live", "muninn-live.exe"),
            proc(101, Some(100), "msedgewebview2", "msedgewebview2.exe --type=renderer --user-data-dir=C:\\x\\MuninnLive"),
            proc(200, None, "msedgewebview2", "msedgewebview2.exe --user-data-dir=C:\\x\\Muse\\muninn"),
            proc(201, Some(200), "msedgewebview2", "msedgewebview2.exe --type=utility --utility-sub-type=audio.mojom.AudioService"),
            proc(202, Some(201), "msedgewebview2", "msedgewebview2.exe --type=renderer"),
            proc(300, None, "brave", "brave.exe"),
        ];
        assert_eq!(processos_muse(&processos, 100), vec![200, 201, 202]);
    }
}
