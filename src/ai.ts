// Ajuda da IA na escrita: a partir do que já foi digitado (e das últimas frases faladas),
// o Claude propõe frases curtas para escolher com o olhar.
// A chave da API é colada pelo cuidador nos Ajustes e fica só neste aparelho.
// O SDK só é carregado quando a IA está ligada (o app abre igual sem internet).

export type AiModel = 'claude-opus-5-5' | 'claude-haiku-5-5';

export const AI_MODELS: { id: AiModel; label: string }[] = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (mais inteligente)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (mais rápido e barato)' },
];

const SYSTEM = `Você ajuda uma pessoa com ELA que só se comunica com os olhos, escolhendo letra por letra num celular. Cada letra custa muito esforço, então sua tarefa é adivinhar a frase que ela quer dizer.

Você recebe o texto digitado até agora (em maiúsculas, sem acentos, a última palavra pode estar pela metade) e as últimas frases que ela falou.

Proponha 3 frases diferentes, em português do Brasil, em ordem da mais provável para a menos provável:
- Comece pelo que já foi digitado, completando a última palavra se estiver pela metade. Corrija erros óbvios de digitação.
- Frases curtas (no máximo 8 palavras), em primeira pessoa, naturais, com acentos e pontuação.
- Pense em necessidades do dia a dia de quem está acamado: conforto, posição, dor, frio ou calor, sede, fome, higiene, remédio, chamar alguém, sentimentos, conversa com a família.
- Se nada foi digitado, proponha respostas prováveis para continuar a conversa a partir das últimas frases.`;

const SCHEMA = {
  type: 'object',
  properties: { sugestoes: { type: 'array', items: { type: 'string' } } },
  required: ['sugestoes'],
  additionalProperties: false,
} as const;

/** Limpa e filtra as sugestões: curtas, sem repetidas, no máximo n. */
export function cleanSuggestions(list: unknown, n = 3): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of list) {
    if (typeof s !== 'string') continue;
    const t = s.replace(/\s+/g, ' ').trim();
    if (!t || t.length > 80) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= n) break;
  }
  return out;
}

export function userPrompt(text: string, history: string[]): string {
  const h = history.slice(-5);
  return `Últimas frases que ela falou:\n${h.length ? h.map((x) => `- ${x}`).join('\n') : '(nenhuma ainda)'}\n\nTexto digitado agora: "${text.trim()}"`;
}

/** Pede sugestões ao Claude. Lança erro em falha de rede, chave inválida ou recusa. */
export async function aiSuggest(text: string, history: string[], key: string, model: AiModel, signal?: AbortSignal): Promise<string[]> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // A chave é do próprio cuidador e fica só neste aparelho; por isso o acesso direto do navegador.
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 20000 });
  const opus = model === 'claude-opus-5-5';
  const res = await client.beta.messages.create(
    {
      model,
      max_tokens: 2000,
      system: SYSTEM,
      messages: [{ role: 'user', content: userPrompt(text, history) }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      // No Opus, se a resposta for recusada, o servidor tenta outro modelo sozinho.
      ...(opus ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    },
    { signal },
  );
  if (res.stop_reason === 'refusal') throw new Error('a IA recusou esta frase');
  const txt = res.content.find((b) => b.type === 'text');
  if (!txt || txt.type !== 'text') throw new Error('resposta vazia');
  return cleanSuggestions(JSON.parse(txt.text).sugestoes);
}

/** Mensagem curta em português para um erro da IA. */
export function aiErrorText(err: unknown): string {
  const e = err as { status?: number; name?: string; message?: string };
  if (e?.name === 'AbortError') return '';
  if (e?.status === 401) return 'Chave da IA inválida. Confira nos Ajustes.';
  if (e?.status === 402 || /credit|billing/i.test(e?.message ?? '')) return 'A conta da IA está sem crédito.';
  if (e?.status === 429) return 'IA ocupada agora. Tente de novo em instantes.';
  if (!navigator.onLine) return 'Sem internet: usando só as sugestões de palavras.';
  return 'IA indisponível agora: usando só as sugestões de palavras.';
}
