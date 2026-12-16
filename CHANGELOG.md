# Novidades

O que entrou em cada versão do Nuvilandia. Cada versão tem a sua seção aqui, e o texto dela vira as notas da
[release no GitHub](https://github.com/Alezihh/nuvilandia/releases) (`npm run release`), que o Nuvilandia abre em
**Configurações › Sobre › Ver o que mudou**.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), e os números seguem o
[versionamento semântico](https://semver.org/lang/pt-BR/): correção sobe o último número (0.2.**1**), novidade sobe o
do meio (0.**3**.0).

## [Não lançado]

### Alterado

- **Visual próprio do Nuvilandia.** Logo novo (um prédio sobre uma nuvem) no topo, no ícone do navegador, no ícone
  do app e na imagem de compartilhamento; paletas novas para as salas dos projetos (tons de céu e pastéis), grama
  verde-água e calçadas em cinza frio; e capturas de tela do README refeitas com o visual novo.
- **Personagens com estilo próprio.** Olhos maiores com um ponto de brilho, bochechas rosadas mais visíveis, contorno
  colorido (um tom escuro da própria cor no lugar do contorno quase preto) e roupas na paleta do Nuvilandia (tons de
  céu e pastéis). Os crachás dos subagentes também ganharam as cores novas.
- **Móveis com a cara do Nuvilandia.** Madeira clara (bétula) nas mesas e no piso do lounge, mesas com cantos
  arredondados, mesa escura em índigo, vasos de cerâmica azul-céu, folhagem verde-água, sofá lavanda com almofadas
  amarelas, pufes pastel, armários da copa azul-claros, máquina de lanches azul e cadeiras e canecas nas cores novas.

## [1.0.0] - 2026-12-16

### Adicionado

- **Primeira versão do Nuvilandia.** Baseado no [Habblaud](https://github.com/marmottajr/habblaud) 1.0.10 (licença
  MIT), com nome, endereço (`https://nuvilandia.localhost`), porta (4848), pastas (`~/.nuvilandia`) e variáveis de
  ambiente (`NUVILANDIA_*`) próprios, para rodar ao lado do Habblaud sem conflito.

### Alterado

- **Nuvilandia World desligado por padrão.** Só liga com `NUVILANDIA_WORLD_URL` apontando para um servidor do mundo.
