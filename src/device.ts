// Celular/tablet ou computador (notebook). Muda textos, resolução da câmera e a troca em pé/deitado.
export const isMobile = (): boolean =>
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** "o celular" ou "o notebook", para os textos. */
export const deviceName = (): string => (isMobile() ? 'celular' : 'notebook');
