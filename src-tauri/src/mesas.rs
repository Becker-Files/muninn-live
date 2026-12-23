//! Detecção das mesas e foco automático (máx. 8). Ordem aprovada:
//! 1) mesa pedindo ação; 2) mesa sob o mouse; 3) primeira.
//! Organização de janelas/transmissão, NUNCA assistência de jogo:
//! nenhuma leitura de cartas, nenhuma sugestão (CoinPoker).
pub const MAX_MESAS: usize = 8;
pub const GRADES_VALIDAS: [usize; 4] = [2, 4, 6, 8];
#[derive(Debug, Clone)]
pub struct Mesa { pub titulo: String, pub pedindo_acao: bool, pub sob_mouse: bool }
pub fn escolher_foco(mesas: &[Mesa]) -> Option<&Mesa> {
    assert!(mesas.len() <= MAX_MESAS, "máximo de {MAX_MESAS} mesas");
    mesas.iter().find(|m| m.pedindo_acao)
        .or_else(|| mesas.iter().find(|m| m.sob_mouse))
        .or_else(|| mesas.first())
}
#[cfg(test)] mod tests { use super::*;
    #[test] fn acao_vence_mouse() { let ms=vec![Mesa{titulo:"a".into(),pedindo_acao:false,sob_mouse:true},
        Mesa{titulo:"b".into(),pedindo_acao:true,sob_mouse:false}];
        assert_eq!(escolher_foco(&ms).unwrap().titulo,"b"); } }
