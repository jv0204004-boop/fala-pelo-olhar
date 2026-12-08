# Fala pelo Olhar (nome provisório)

Aplicativo de comunicação para quem não fala nem move as mãos. A tela tem quatro botões
grandes, um em cada canto. O centro é área de descanso: olhar para ele não aciona nada.
O texto escolhido é falado em voz alta pela voz do próprio celular ou computador.

É um protótipo para demonstração e testes acompanhados. Não substitui equipamento de
comunicação nem serve como único meio de pedir ajuda: o botão Chamar só toca um som no aparelho.

## Como a pessoa escolhe

| Modo | Como funciona |
| --- | --- |
| Toque ou mouse | Parar o mouse sobre o botão por 1,5 s, ou tocar no botão. |
| Varredura | Os cantos acendem um por vez. Escolhe com a tecla de espaço, um toque em qualquer lugar ou uma piscada longa. |
| Olhar | A câmera frontal lê para qual canto a pessoa olha. Olhar fixo por 1,5 s escolhe; a piscada longa também. |

Os tempos, a voz, as frases e o modo ficam em **Ajustes**, no painel do centro (só por toque ou clique do cuidador).

## Como usar o olhar no celular

1. Abra o app pelo endereço **https** no Chrome (Android) ou Safari (iPhone).
2. Apoie o celular num suporte, de pé, a uns 30 a 40 cm do rosto, com luz de frente e sem contraluz.
3. Toque em **Começar**, depois em **Ajustes > Calibrar olhar**. A pessoa olha para o ponto amarelo
   enquanto ele passa pelo centro e pelos quatro cantos (cerca de 25 segundos).
4. Em **Ajustes > Testar precisão**, a pessoa olha para 20 alvos. Com menos de 18 acertos, recalibre
   ou use a varredura com piscada longa, que é mais confiável.
5. Se o celular ou a pessoa mudar de posição, calibre de novo.

Para instalar como aplicativo: no menu do navegador, toque em **Adicionar à tela inicial**.

## Privacidade

O vídeo da câmera é processado no próprio aparelho, com o MediaPipe Face Landmarker, e nunca é gravado
nem enviado. Não há cadastro. Ajustes e calibração ficam guardados só no aparelho (localStorage).

## Para quem programa

```bash
npm install
npm run dev      # abre em http://localhost:5173 (a câmera só funciona em localhost ou https)
npm test         # testes automáticos
npm run build    # gera a pasta dist/ para publicar em qualquer hospedagem https
```

- `src/model.ts`: telas, botões e escrita (sem dependência de navegador).
- `src/dwell.ts` e `src/scan.ts`: escolha por tempo e varredura.
- `src/gaze.ts`: sinais dos olhos, calibração por canto, suavização e piscada longa.
- `src/camera.ts`: câmera frontal e MediaPipe. O modelo e os arquivos WASM estão em `public/mediapipe/`,
  então o app não depende de outros servidores depois de aberto.
- `src/main.ts`: interface, entradas e ajustes.

O modelo `face_landmarker.task` vem do Google MediaPipe (licença Apache 2.0).
