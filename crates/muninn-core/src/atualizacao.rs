//! Atualização do programa: compara versões e valida o manifesto
//! publicado (update.json). O repositório é privado, então o
//! manifesto e o .exe precisam estar num endereço público HTTPS
//! (ex.: o domínio do usuário) — sem token embutido no programa.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Manifesto {
    pub versao: String,
    pub url_download: String,
    #[serde(default)]
    pub notas: String,
    /// SHA-256 (hex) do .exe; se presente, é conferido antes de aplicar.
    #[serde(default)]
    pub sha256: String,
}

fn partes(v: &str) -> Vec<u64> {
    v.trim().trim_start_matches('v')
        .split(['.', '-', '+'])
        .map(|p| p.chars().take_while(|c| c.is_ascii_digit()).collect::<String>())
        .map(|p| p.parse().unwrap_or(0))
        .collect()
}

/// true se `nova` é maior que `atual` (comparação numérica por partes).
pub fn versao_maior(nova: &str, atual: &str) -> bool {
    let (a, b) = (partes(nova), partes(atual));
    for i in 0..a.len().max(b.len()) {
        let (x, y) = (a.get(i).copied().unwrap_or(0), b.get(i).copied().unwrap_or(0));
        if x != y {
            return x > y;
        }
    }
    false
}

pub fn validar(m: &Manifesto) -> Result<(), String> {
    if partes(&m.versao).iter().all(|&n| n == 0) {
        return Err("manifesto de atualização sem versão válida".into());
    }
    if !m.url_download.starts_with("https://") {
        return Err("manifesto de atualização sem endereço HTTPS".into());
    }
    if !m.sha256.is_empty()
        && !(m.sha256.len() == 64 && m.sha256.chars().all(|c| c.is_ascii_hexdigit()))
    {
        return Err("manifesto de atualização com sha256 inválido".into());
    }
    Ok(())
}

pub fn tem_atualizacao(atual: &str, m: &Manifesto) -> bool {
    validar(m).is_ok() && versao_maior(&m.versao, atual)
}

#[cfg(test)]
mod testes {
    use super::*;
    fn man(v: &str) -> Manifesto {
        Manifesto { versao: v.into(), url_download: "https://exemplo.com/MuninnLive.exe".into(), notas: String::new(), sha256: String::new() }
    }
    #[test]
    fn compara_versoes() {
        assert!(versao_maior("0.3.1", "0.3.0"));
        assert!(versao_maior("0.10.0", "0.9.9"));
        assert!(versao_maior("v1.0.0", "0.3.0"));
        assert!(!versao_maior("0.3.0", "0.3.0"));
        assert!(!versao_maior("0.2.9", "0.3.0"));
    }
    #[test]
    fn valida_manifesto() {
        assert!(tem_atualizacao("0.3.0", &man("0.4.0")));
        let mut m = man("0.4.0");
        m.url_download = "http://exemplo.com/x.exe".into();
        assert!(!tem_atualizacao("0.3.0", &m));
        m = man("0.4.0");
        m.sha256 = "abc".into();
        assert!(validar(&m).is_err());
    }
}
