// Sugestão de palavras para a escrita: a pessoa digita o começo, o app completa.
// Lista curta de palavras comuns em português, em ordem de prioridade (as primeiras
// ganham quando duas começam igual). Acentos entram sozinhos: digitar AGUA sugere ÁGUA.

export const WORDS: string[] = `
eu você sim não quero preciso estou está obrigado obrigada por favor
água comer comida beber banheiro dor frio calor sede fome sono cansado cansada
mãe pai filho filha irmão irmã esposa marido amor família amigo médico enfermeira
cama posição virar deitar sentar levantar travesseiro coberta lençol janela porta luz
televisão tv música rádio celular telefone óculos remédio injeção oxigênio aspirar
cabeça olho olhos nariz boca garganta braço braços perna pernas pé pés mão mãos costas barriga peito
coçando coceira incomodando apertado apertada molhado molhada sujo suja limpar trocar fralda
ajuda ajudar chamar agora depois hoje amanhã ontem noite dia manhã tarde
bom boa bem mal melhor pior muito pouco mais menos tudo nada
casa quarto sala cozinha rua passear sair ficar ir vir voltar
gosto gosta amo te ama saudade feliz triste medo raiva calma
oi olá tchau bom dia boa tarde boa noite
quando onde como porque quem qual quanto
um uma dois três o a os as de do da no na em com sem para pra que e ou
ouvir ver falar ler escrever assistir dormir acordar banho escovar dentes cabelo barba unha
devagar rápido alto baixo quente gelado gelada doce salgado café leite suco chá pão fruta
`.split(/\s+/).filter(Boolean);

/** Tira acentos e passa para maiúsculas, para comparar. */
export function plain(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/Ç/g, 'C');
}

/** Última palavra sendo escrita (depois do último espaço). */
export function lastToken(text: string): string {
  const i = text.lastIndexOf(' ');
  return text.slice(i + 1);
}

/** Melhor palavra para o começo digitado, em maiúsculas; null se não houver. */
export function suggest(prefix: string): string | null {
  if (!prefix) return null;
  const p = plain(prefix);
  // A palavra exata vem antes: DE, COM e POR são palavras prontas, não só o começo de outras.
  const w = WORDS.find((word) => plain(word) === p) ?? WORDS.find((word) => plain(word).startsWith(p));
  return w ? w.toUpperCase() : null;
}

/** Troca a palavra em andamento pela sugerida e põe um espaço. */
export function complete(text: string, word: string): string {
  const i = text.lastIndexOf(' ');
  return text.slice(0, i + 1) + word + ' ';
}

/** Até n palavras para o começo digitado, em maiúsculas, na ordem de prioridade. */
export function suggestMany(prefix: string, n: number): string[] {
  if (!prefix) return [];
  const p = plain(prefix);
  const out: string[] = [];
  for (const w of WORDS) {
    if (plain(w).startsWith(p) && !out.includes(w.toUpperCase())) out.push(w.toUpperCase());
    if (out.length >= n) break;
  }
  return out;
}
