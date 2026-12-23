//! Configurações locais e segredos. Nenhuma credencial no código/repo:
//! chave da Kick vai para o cofre do Windows em fase futura.
use serde::{Deserialize, Serialize};
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    pub canal_kick: String,
    pub instagram: String,
    pub cena_inicial: String,
    pub mesas_maximas: u8, // usuário não joga mais que 8
    pub meta_tipo: String, // meta principal: seguidores no Instagram
    pub meta_atual: u32,
    pub meta_objetivo: u32,
    pub meta_ligada: bool, // nasce desligada
    pub horario_lives: String,
}
impl Default for Config {
    fn default() -> Self { Self { canal_kick: String::new(), instagram: "becker.files".into(),
        cena_inicial: "inicio".into(), mesas_maximas: 8, meta_tipo: "instagram".into(),
        meta_atual: 0, meta_objetivo: 50, meta_ligada: false, horario_lives: String::new() } }
}
impl Config { pub fn validar(&self) -> Vec<&'static str> { let mut p=vec![];
    if !(1..=8).contains(&self.mesas_maximas) { p.push("mesas_maximas deve ficar entre 1 e 8"); }
    if self.meta_objetivo==0 { p.push("meta_objetivo deve ser positivo"); } p } }
pub fn obter_segredo(_nome: &str) -> Option<String> { None } // cofre do Windows: fase 3
