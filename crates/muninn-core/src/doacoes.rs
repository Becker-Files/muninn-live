//! Doações Pix (desenhadas na versão web; detecção automática via API
//! Pix própria ainda depende de instituição/conta — sem LivePix).
//! Aqui: payload Pix copia e cola (EMV) com CRC16, registro manual,
//! total, meta e ranking.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Doacao {
    pub nome: String,
    pub valor: f64,
    pub mensagem: String,
}

pub fn total(doacoes: &[Doacao]) -> f64 {
    doacoes.iter().map(|d| d.valor).sum()
}

pub fn ranking(doacoes: &[Doacao], limite: usize) -> Vec<(String, f64)> {
    let mut soma: Vec<(String, f64)> = vec![];
    for d in doacoes {
        match soma.iter_mut().find(|(n, _)| *n == d.nome) {
            Some((_, v)) => *v += d.valor,
            None => soma.push((d.nome.clone(), d.valor)),
        }
    }
    soma.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    soma.truncate(limite);
    soma
}

fn campo(id: &str, valor: &str) -> String {
    format!("{id}{:02}{valor}", valor.len())
}

fn crc16(dados: &str) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for b in dados.bytes() {
        crc ^= (b as u16) << 8;
        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 { (crc << 1) ^ 0x1021 } else { crc << 1 };
        }
    }
    crc
}

/// Payload Pix estático (copia e cola). Valor opcional.
pub fn payload_pix(chave: &str, nome: &str, cidade: &str, valor: Option<f64>) -> String {
    let conta = campo("00", "br.gov.bcb.pix") + &campo("01", chave.trim());
    let mut p = campo("00", "01");
    p += &campo("26", &conta);
    p += &campo("52", "0000");
    p += &campo("53", "986");
    if let Some(v) = valor {
        if v > 0.0 {
            p += &campo("54", &format!("{v:.2}"));
        }
    }
    p += &campo("58", "BR");
    p += &campo("59", &nome.chars().take(25).collect::<String>());
    p += &campo("60", &cidade.chars().take(15).collect::<String>());
    p += &campo("62", &campo("05", "***"));
    p += "6304";
    format!("{p}{:04X}", crc16(&p))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payload_tem_crc_valido() {
        let p = payload_pix("chave@exemplo.com", "Becker", "Sao Paulo", Some(10.0));
        assert!(p.starts_with("000201"));
        assert!(p.contains("br.gov.bcb.pix"));
        assert!(p.contains("540510.00"));
        let (corpo, crc) = p.split_at(p.len() - 4);
        assert_eq!(format!("{:04X}", crc16(corpo)), crc);
    }

    #[test]
    fn total_e_ranking() {
        let ds = vec![
            Doacao { nome: "ana".into(), valor: 10.0, mensagem: String::new() },
            Doacao { nome: "ana".into(), valor: 5.0, mensagem: String::new() },
            Doacao { nome: "bia".into(), valor: 20.0, mensagem: String::new() },
        ];
        assert_eq!(total(&ds), 35.0);
        assert_eq!(ranking(&ds, 1)[0].0, "bia");
    }
}
