# Novidades

O que entrou em cada versão do Nuvilandia. Cada versão tem a sua seção aqui, e o texto dela vira as notas da
[release no GitHub](https://github.com/Alezihh/nuvilandia/releases) (`npm run release`), que o Nuvilandia abre em
**Configurações › Sobre › Ver o que mudou**.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), e os números seguem o
[versionamento semântico](https://semver.org/lang/pt-BR/): correção sobe o último número (0.2.**1**), novidade sobe o
do meio (0.**3**.0).

## [Não lançado]

## [1.0.0] - 2026-12-16

### Adicionado

- **Primeira versão do Nuvilandia.** Baseado no [Habblaud](https://github.com/marmottajr/habblaud) 1.0.10 (licença
  MIT), com nome, endereço (`https://nuvilandia.localhost`), porta (4848), pastas (`~/.nuvilandia`) e variáveis de
  ambiente (`NUVILANDIA_*`) próprios, para rodar ao lado do Habblaud sem conflito.

### Alterado

- **Nuvilandia World desligado por padrão.** Só liga com `NUVILANDIA_WORLD_URL` apontando para um servidor do mundo.
