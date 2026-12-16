// O Claude Code copia só a pasta do plugin. Este subconjunto dos dicionários compartilhados
// fica aqui para funcionar sem imports externos; server/test/mod-i18n.test.ts confere a paridade.
const dictionaries: Record<string, Readonly<Record<string, string>>> = {
  "en": {
    "responder no terminal": "answer in the terminal",
    "🏢 {0} precisa de você em {1}": "🏢 {0} needs you in {1}",
    "🏢 {0} precisam de você: {1}{2}": "🏢 {0} need you: {1}{2}",
    " e mais {0}": " and {0} more",
    "1 agente": "1 agent",
    "{0} agentes": "{0} agents",
    "ninguém precisa de você": "nobody needs you",
    "1 precisa de você": "1 needs you",
    "{0} precisam de você": "{0} need you",
    "Nuvilandia {0} em {1}": "Nuvilandia {0} at {1}",
    "{0} · {1} trabalhando · {2}": "{0} · {1} working · {2}",
    " · dá para responder pelo escritório": " · you can reply from the office",
    "O Nuvilandia não respondeu em {0}. Para subir: npm run docker:up na pasta do Nuvilandia.": "Nuvilandia did not respond at {0}. To start it: npm run docker:up in the Nuvilandia folder.",
    "O Nuvilandia em {0} está numa versão sem a rota do mod. Para atualizar: git pull e npm run docker:up na pasta do Nuvilandia.": "Nuvilandia at {0} is running a version without the mod endpoint. To update: git pull and npm run docker:up in the Nuvilandia folder.",
    "Resumo do Nuvilandia: quantos agentes, quem trabalha e quem precisa de você": "Nuvilandia summary: agent counts, who is working and who needs you"
  },
  "es": {
    "responder no terminal": "responder en la terminal",
    "🏢 {0} precisa de você em {1}": "🏢 {0} te necesita en {1}",
    "🏢 {0} precisam de você: {1}{2}": "🏢 {0} te necesitan: {1}{2}",
    " e mais {0}": " y {0} más",
    "1 agente": "1 agente",
    "{0} agentes": "{0} agentes",
    "ninguém precisa de você": "nadie te necesita",
    "1 precisa de você": "1 te necesita",
    "{0} precisam de você": "{0} te necesitan",
    "Nuvilandia {0} em {1}": "Nuvilandia {0} en {1}",
    "{0} · {1} trabalhando · {2}": "{0} · {1} trabajando · {2}",
    " · dá para responder pelo escritório": " · puedes responder desde la oficina",
    "O Nuvilandia não respondeu em {0}. Para subir: npm run docker:up na pasta do Nuvilandia.": "Nuvilandia no respondió en {0}. Para iniciarlo: npm run docker:up en la carpeta de Nuvilandia.",
    "O Nuvilandia em {0} está numa versão sem a rota do mod. Para atualizar: git pull e npm run docker:up na pasta do Nuvilandia.": "Nuvilandia en {0} usa una versión sin la ruta del mod. Para actualizar: git pull y npm run docker:up en la carpeta de Nuvilandia.",
    "Resumo do Nuvilandia: quantos agentes, quem trabalha e quem precisa de você": "Resumen de Nuvilandia: cuántos agentes hay, quién trabaja y quién te necesita"
  },
  "fr": {
    "responder no terminal": "répondre dans le terminal",
    "🏢 {0} precisa de você em {1}": "🏢 {0} a besoin de vous dans {1}",
    "🏢 {0} precisam de você: {1}{2}": "🏢 {0} ont besoin de vous : {1}{2}",
    " e mais {0}": " et {0} autres",
    "1 agente": "1 agent",
    "{0} agentes": "{0} agents",
    "ninguém precisa de você": "personne n’a besoin de vous",
    "1 precisa de você": "1 a besoin de vous",
    "{0} precisam de você": "{0} ont besoin de vous",
    "Nuvilandia {0} em {1}": "Nuvilandia {0} sur {1}",
    "{0} · {1} trabalhando · {2}": "{0} · {1} au travail · {2}",
    " · dá para responder pelo escritório": " · vous pouvez répondre depuis le bureau",
    "O Nuvilandia não respondeu em {0}. Para subir: npm run docker:up na pasta do Nuvilandia.": "Nuvilandia ne répond pas sur {0}. Pour le démarrer : npm run docker:up dans le dossier Nuvilandia.",
    "O Nuvilandia em {0} está numa versão sem a rota do mod. Para atualizar: git pull e npm run docker:up na pasta do Nuvilandia.": "Nuvilandia sur {0} utilise une version sans la route du mod. Pour le mettre à jour : git pull et npm run docker:up dans le dossier Nuvilandia.",
    "Resumo do Nuvilandia: quantos agentes, quem trabalha e quem precisa de você": "Résumé de Nuvilandia : nombre d’agents, qui travaille et qui a besoin de vous"
  }
}

let locale = 'pt'

/** NUVILANDIA_LANG explícito; sem configuração, preserva o português. */
export function setLanguage(value: string | undefined): void {
  locale = (value ?? '').trim().toLowerCase().split(/[-_.]/)[0]
}

export function tr(src: string, args: readonly unknown[] = []): string {
  const text = dictionaries[locale]?.[src] ?? src
  return text.replace(/\{(\d+)\}/g, (match, index: string) => Number(index) < args.length ? String(args[Number(index)]) : match)
}
