# Novidades

O que entrou em cada versão do Nuvilandia. Cada versão tem a sua seção aqui, e o texto dela vira as notas da
[release no GitHub](https://github.com/Alezihh/nuvilandia/releases) (`npm run release`), que o Nuvilandia abre em
**Configurações › Sobre › Ver o que mudou**.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), e os números seguem o
[versionamento semântico](https://semver.org/lang/pt-BR/): correção sobe o último número (0.2.**1**), novidade sobe o
do meio (0.**3**.0).

## [Não lançado]

### Adicionado

- **O escritório em 3D, com um andar por empresa.** O botão **3D** no topo mostra o mesmo escritório em
  volume, de noite e em neon: móveis pretos, cada projeto com a sua cor acesa nas mesas, a cidade em volta (com neve no
  fim do ano) e os agentes andando e trabalhando. Em **Prédio todo**
  cada empresa é um andar; clique num andar (ou no nome da empresa) para **entrar nela** e ver só ela. Em **Empresas**
  você dá nome e cor a cada uma, escolhe a ordem dos andares e de qual empresa é cada projeto, criando a empresa na própria lista (o que não tem empresa
  fica no andar **Outros**; tudo salvo neste navegador). Arraste para mover, use o botão direito (ou dois dedos) para
  girar e a roda para aproximar; clique num personagem para abrir o painel dele. O escritório 2D continua igual.
- **Modo Jogar: o seu personagem dentro do escritório.** Botão do controle no topo (ou tecla **J**): crie o seu
  personagem (nome e aparência, salvos neste navegador) e ele sai do elevador com o crachá **VOCÊ**. Ande com WASD ou
  setas (Shift corre) ou com um clique no chão, e use **E** para interagir com o que está perto: falar com um agente
  (abre o painel dele, com mensagem e aprovação de pedidos), pegar café, água ou lanche, sentar em sofás e bancos e
  sair pelo elevador.
- **Primeira coisa ao abrir: criar o seu personagem.** Na primeira vez, a janela **Bem-vindo ao Nuvilandia!** pede o
  nome e a aparência; em **Entrar no escritório** ele já aparece andando pela recepção. **Depois** adia até a próxima
  aba, e o modo demonstração (`?mock=1`) não pergunta.

### Alterado

- **Logo nova:** uma nuvem sorridente carregando o prédio do escritório, no topo da tela, na abertura, no ícone da aba
  e nos ícones do app. As versões para site e redes (horizontal, vertical, perfil do Instagram e SVG) ficam em `docs/marca`.
- **Visual próprio do Nuvilandia.** Logo novo (um prédio sobre uma nuvem) no topo, no ícone do navegador, no ícone
  do app e na imagem de compartilhamento; paletas novas para as salas dos projetos (tons de céu e pastéis), grama
  verde-água e calçadas em cinza frio; e capturas de tela do README refeitas com o visual novo.
- **Personagens com estilo próprio.** Olhos maiores com um ponto de brilho, bochechas rosadas mais visíveis, contorno
  colorido (um tom escuro da própria cor no lugar do contorno quase preto) e roupas na paleta do Nuvilandia (tons de
  céu e pastéis). Os crachás dos subagentes também ganharam as cores novas.
- **Móveis com a cara do Nuvilandia.** Madeira clara (bétula) nas mesas e no piso do lounge, mesas com cantos
  arredondados, mesa escura em índigo, vasos de cerâmica azul-céu, folhagem verde-água, sofá lavanda com almofadas
  amarelas, pufes pastel, armários da copa azul-claros, máquina de lanches azul e cadeiras e canecas nas cores novas.

### Corrigido

- **Uso do plano com várias contas em pastas de mesmo nome** (como os perfis do Orca): cada conta grava num arquivo só
  dela. Antes uma apagava o registro da outra, e só a última aparecia em dia no topo.
- **Mensagens com várias contas em pastas de mesmo nome** (como os perfis do Orca, todos em `home`): a caixa de mensagem
  agora funciona em todas elas, não só na primeira.
- **Aviso da caixa de mensagem:** numa sessão aberta antes de instalar o plugin, a caixa agora ensina a digitar
  `/reload-plugins` nela, em vez de só mandar instalar de novo.
- A janela "Meu personagem" agora rola em telas baixas, com Salvar e Cancelar sempre à vista no pé.

## [1.0.0] - 2026-12-16

### Adicionado

- **Primeira versão do Nuvilandia.** Baseado no [Habblaud](https://github.com/marmottajr/habblaud) 1.0.10 (licença
  MIT), com nome, endereço (`https://nuvilandia.localhost`), porta (4848), pastas (`~/.nuvilandia`) e variáveis de
  ambiente (`NUVILANDIA_*`) próprios, para rodar ao lado do Habblaud sem conflito.

### Alterado

- **Nuvilandia World desligado por padrão.** Só liga com `NUVILANDIA_WORLD_URL` apontando para um servidor do mundo.
