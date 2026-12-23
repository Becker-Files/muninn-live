//! Mesas de pôquer na transmissão (máx. 8, grades 2/4/6/8).
//! Foco automático aprovado: 1) mesa pedindo ação; 2) mesa sob o
//! mouse; 3) primeira. É organização de janela/transmissão, NUNCA
//! assistência de jogo: nenhuma leitura de cartas, nenhuma sugestão
//! de jogada (política do CoinPoker).

pub const MAX_MESAS: usize = 8;
pub const GRADES_VALIDAS: [usize; 4] = [2, 4, 6, 8];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mesa {
    pub titulo: String,
    pub pedindo_acao: bool,
    pub sob_mouse: bool,
}

/// Índice da mesa em foco, seguindo ação > mouse > primeira.
pub fn escolher_foco(mesas: &[Mesa]) -> Option<usize> {
    assert!(mesas.len() <= MAX_MESAS, "máximo de {MAX_MESAS} mesas");
    mesas
        .iter()
        .position(|m| m.pedindo_acao)
        .or_else(|| mesas.iter().position(|m| m.sob_mouse))
        .or(if mesas.is_empty() { None } else { Some(0) })
}

pub fn grade_valida(n: usize) -> bool {
    GRADES_VALIDAS.contains(&n)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mesa(titulo: &str, acao: bool, mouse: bool) -> Mesa {
        Mesa { titulo: titulo.into(), pedindo_acao: acao, sob_mouse: mouse }
    }

    #[test]
    fn acao_vence_mouse() {
        let ms = vec![mesa("a", false, true), mesa("b", true, false)];
        assert_eq!(escolher_foco(&ms), Some(1));
    }

    #[test]
    fn mouse_vence_primeira() {
        let ms = vec![mesa("a", false, false), mesa("b", false, true)];
        assert_eq!(escolher_foco(&ms), Some(1));
        assert_eq!(escolher_foco(&ms[..1]), Some(0));
        assert_eq!(escolher_foco(&[]), None);
    }

    #[test]
    fn grades() {
        assert!(grade_valida(8));
        assert!(!grade_valida(9));
    }
}
