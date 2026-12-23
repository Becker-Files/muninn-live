//! Icone do programa: avatar da Muninn.
//!
//! Os PNGs do icone (16-256px) ficam em `icons/icones.b64` (texto,
//! porque o envio ao repositorio e so de arquivos de texto). Antes do
//! `tauri_build::build()`, este script decodifica e grava
//! `icons/icon.ico`, `icons/icon.png`, `icons/32x32.png`,
//! `icons/128x128.png` e `icons/128x128@2x.png`, que sao os arquivos
//! que o Tauri usa para o .exe, a janela e a barra de tarefas.
//! Isso tambem sobrescreve qualquer icone provisorio gerado antes
//! na maquina de build.

use std::path::PathBuf;

fn valor_base64(c: u8) -> Option<u8> {
    match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

fn decodificar_base64(texto: &str) -> Option<Vec<u8>> {
    let limpo: Vec<u8> = texto.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if limpo.len() % 4 != 0 {
        return None;
    }
    let mut saida = Vec::with_capacity(limpo.len() / 4 * 3);
    for grupo in limpo.chunks(4) {
        let mut valores = [0u8; 4];
        let mut preenchimento = 0usize;
        for (i, &c) in grupo.iter().enumerate() {
            if c == b'=' {
                preenchimento += 1;
            } else if preenchimento > 0 {
                return None;
            } else {
                valores[i] = valor_base64(c)?;
            }
        }
        if preenchimento > 2 {
            return None;
        }
        let n = ((valores[0] as u32) << 18)
            | ((valores[1] as u32) << 12)
            | ((valores[2] as u32) << 6)
            | valores[3] as u32;
        saida.push((n >> 16) as u8);
        if preenchimento < 2 {
            saida.push((n >> 8) as u8);
        }
        if preenchimento < 1 {
            saida.push(n as u8);
        }
    }
    Some(saida)
}

/// Monta um .ico com os PNGs embutidos (formato aceito pelo Windows
/// desde o Vista e pelo empacotador do Tauri).
fn montar_ico(pngs: &[(u32, Vec<u8>)]) -> Vec<u8> {
    let mut ico = Vec::new();
    ico.extend_from_slice(&0u16.to_le_bytes()); // reservado
    ico.extend_from_slice(&1u16.to_le_bytes()); // tipo: icone
    ico.extend_from_slice(&(pngs.len() as u16).to_le_bytes());
    let mut deslocamento = 6 + 16 * pngs.len() as u32;
    for (tamanho, png) in pngs {
        let lado = if *tamanho >= 256 { 0 } else { *tamanho as u8 };
        ico.push(lado); // largura (0 = 256)
        ico.push(lado); // altura
        ico.push(0); // paleta
        ico.push(0); // reservado
        ico.extend_from_slice(&1u16.to_le_bytes()); // planos
        ico.extend_from_slice(&32u16.to_le_bytes()); // bits por pixel
        ico.extend_from_slice(&(png.len() as u32).to_le_bytes());
        ico.extend_from_slice(&deslocamento.to_le_bytes());
        deslocamento += png.len() as u32;
    }
    for (_, png) in pngs {
        ico.extend_from_slice(png);
    }
    ico
}

fn gerar_icones() {
    let raiz = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".into()));
    let pasta = raiz.join("icons");
    let fonte = pasta.join("icones.b64");
    println!("cargo:rerun-if-changed={}", fonte.display());
    let Ok(texto) = std::fs::read_to_string(&fonte) else {
        println!("cargo:warning=icones.b64 nao encontrado; mantendo icone atual");
        return;
    };
    let mut pngs: Vec<(u32, Vec<u8>)> = Vec::new();
    for linha in texto.lines() {
        let linha = linha.trim();
        if linha.is_empty() || linha.starts_with('#') {
            continue;
        }
        let Some((tamanho, dados)) = linha.split_once(' ') else {
            continue;
        };
        let (Ok(tamanho), Some(png)) = (tamanho.parse::<u32>(), decodificar_base64(dados))
        else {
            println!("cargo:warning=linha invalida em icones.b64; icone nao regenerado");
            return;
        };
        pngs.push((tamanho, png));
    }
    if pngs.is_empty() {
        println!("cargo:warning=icones.b64 vazio; mantendo icone atual");
        return;
    }
    pngs.sort_by_key(|(tamanho, _)| *tamanho);
    let maior = pngs.last().map(|(_, png)| png.clone()).unwrap_or_default();
    let por_tamanho = |alvo: u32| {
        pngs.iter()
            .find(|(tamanho, _)| *tamanho == alvo)
            .map(|(_, png)| png.clone())
            .unwrap_or_else(|| maior.clone())
    };
    let _ = std::fs::create_dir_all(&pasta);
    let arquivos: [(&str, Vec<u8>); 5] = [
        ("icon.ico", montar_ico(&pngs)),
        ("icon.png", maior.clone()),
        ("32x32.png", por_tamanho(32)),
        ("128x128.png", por_tamanho(128)),
        ("128x128@2x.png", maior),
    ];
    for (nome, conteudo) in arquivos {
        if let Err(erro) = std::fs::write(pasta.join(nome), conteudo) {
            println!("cargo:warning=nao consegui gravar icons/{nome}: {erro}");
        }
    }
}

fn main() {
    gerar_icones();
    #[cfg(not(test))]
    tauri_build::build()
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn base64_decodifica() {
        assert_eq!(decodificar_base64("TWFu").unwrap(), b"Man");
        assert_eq!(decodificar_base64("TWE=").unwrap(), b"Ma");
        assert_eq!(decodificar_base64("TQ==").unwrap(), b"M");
        assert_eq!(
            decodificar_base64("iVBORw0KGgo=").unwrap(),
            [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1a, b'\n']
        );
        assert!(decodificar_base64("!!!").is_none());
    }

    #[test]
    fn ico_tem_cabecalho_e_entradas() {
        let pngs = vec![(16u32, vec![1u8, 2, 3]), (256u32, vec![4u8, 5])];
        let ico = montar_ico(&pngs);
        assert_eq!(&ico[0..6], &[0, 0, 1, 0, 2, 0]);
        assert_eq!(ico[6], 16); // largura da primeira entrada
        assert_eq!(ico[6 + 16], 0); // 256 vira 0
        // dados dos PNGs no fim, na ordem
        assert_eq!(&ico[ico.len() - 5..], &[1, 2, 3, 4, 5]);
    }
}
