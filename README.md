# Fala pelo Olhar (nome provisório)

Aplicativo de comunicação para quem não fala nem move as mãos. A tela tem quatro botões
grandes, um em cada canto. O centro é área de descanso: olhar para ele não aciona nada.
O texto escolhido é falado em voz alta pela voz do próprio celular ou computador.

É um protótipo para demonstração e testes acompanhados. Não substitui equipamento de
comunicação nem serve como único meio de pedir ajuda: o botão Chamar só toca um som no aparelho.

## Uso no dia a dia

1. Apoie o celular num suporte, de frente para o rosto.
2. Toque em **Começar**. Na primeira vez, o app calibra o olhar sozinho: a pessoa olha para o ponto amarelo.
3. A tela inicial tem **Conversa**, **Pedidos**, **Corpo** e **Mais** (Sim ou não, Escrever e Chamar).
   Conversa abre as frases direto (duas escolhas). Pedidos e Corpo abrem três grupos cada um, com miniaturas
   das frases (três escolhas). Frases prontas são cartões amarelos com desenho. Depois de falar, o app volta ao início.
   O desenho é escolhido pelas palavras da frase, também nas que o cuidador escreve em Ajustes > Frases.

O centro é o lugar de descanso: ali aparece um mapa pequeno com as quatro opções da tela, para a pessoa
ler sem acionar nada. Ao olhar para um canto, o botão primeiro só acende (tempo para ler) e depois começa
a encher. Depois de cada escolha, é preciso voltar o olhar ao centro antes da próxima: a borda do centro
pisca para lembrar.

Na escrita, a palavra sugerida (com acento) aparece no canto de baixo à direita depois de 2 letras. O Menu tem o
Espaço (ou a palavra com o acento certo: AGUA vira ÁGUA, já com o espaço), Apagar e Falar.

Os Ajustes do cuidador têm cinco abas: Básico (calibrar, recentrar, testar a voz, óculos), Escolha, Frases,
Voz e IA, e Avançado.

## Modo esquerda e direita

Em Ajustes > Escolha > Tela, escolha **Esquerda e direita**. As frases de Conversa, Comer e banheiro e Frio e
calor, mais Sim, Não e Chamar ajuda, ficam em duas colunas. A pessoa olha para o lado onde está o que quer: aquele lado vira a nova lista, dividida de novo,
até sobrar uma opção, que é falada (no máximo quatro olhadas). Só usa o olhar na horizontal, que é o mais
confiável numa câmera de celular, e aproveita a calibração que já existe. Fechar os olhos por um instante,
ou ficar 20 segundos sem escolher, volta para a lista completa. Funciona melhor com o celular deitado.

## Como a pessoa escolhe

| Modo | Como funciona |
| --- | --- |
| Toque ou mouse | Parar o mouse sobre o botão por 1,5 s, ou tocar no botão. |
| Varredura | Os cantos acendem um por vez. Escolhe com a tecla de espaço, um toque em qualquer lugar ou uma piscada longa. |
| Tobii | O Tobii move o cursor do Windows com o olhar; o app segue o cursor. Olhar fixo por 1,5 s escolhe. |
| Olhar | A câmera frontal lê para qual canto a pessoa olha. Olhar fixo por 1,5 s escolhe; a piscada longa também. |

Os tempos, a voz, as frases e o modo ficam em **Ajustes**, no painel do centro (só por toque ou clique do cuidador).

## Como usar com um Tobii no Windows

1. No programa da Tobii, abra **Gaze Interaction Settings > Windows Control** e escolha **Mouse Emulation**.
   Ligue o Windows Control e confira se o cursor segue o olhar. A calibração é a da Tobii.
2. Abra o app no Chrome ou no Edge, clique em **Usar com o Tobii** e em **Começar**. A escolha fica guardada.
3. Para abrir os Ajustes nesse modo, segure o botão por 1 segundo ou aperte A (assim o auto clique do Tobii
   não abre os Ajustes quando a pessoa descansa o olhar no centro).

O app não usa nenhum SDK da Tobii: só lê a posição do cursor, como com um mouse comum. Serve para qualquer
rastreador que mova o cursor. Se o olhar se perde e o cursor fica parado sobre um botão, o app pode fazer
no máximo uma escolha sem querer; depois espera o cursor voltar ao centro.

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

- `src/icons.ts`: desenhos dos cartões e regra que escolhe o desenho pela frase.
- `src/model.ts`: telas, botões e escrita (sem dependência de navegador).
- `src/dwell.ts` e `src/scan.ts`: escolha por tempo e varredura.
- `src/gaze.ts`: sinais dos olhos, calibração por canto, suavização e piscada longa.
- `src/camera.ts`: câmera frontal e MediaPipe. O modelo e os arquivos WASM estão em `public/mediapipe/`,
  então o app não depende de outros servidores depois de aberto.
- `src/main.ts`: interface, entradas e ajustes.

Desenhos dos cartões: [OpenMoji](https://openmoji.org), licença CC BY-SA 4.0. Sinais dos botões: Lucide, licença ISC.

O modelo `face_landmarker.task` vem do Google MediaPipe (licença Apache 2.0).

## Se a voz não sair

- Aumente o **volume de mídia** do celular (não o da campainha). No iPhone, confira também a chave de silencioso.
- Em **Ajustes > Voz**, toque em **Testar voz**. A mensagem abaixo do botão diz se a voz começou ou por que falhou.
- Se aparecer "Nenhuma voz em português", instale uma: no Android, em Configurações > Sistema > Idiomas >
  Saída de conversão de texto em voz, baixe o português (Brasil) no mecanismo do Google; no iPhone, em
  Ajustes > Acessibilidade > Conteúdo Falado > Vozes > Português.

## Pessoa de óculos

- Em Ajustes > Óculos, escolha **Com óculos**. Essa opção tem a sua própria calibração, separada da sem
  óculos. Ao trocar, o app usa a calibração certa ou calibra na hora.
- Calibre sempre com os mesmos óculos que ela vai usar. Lentes de grau mudam um pouco a posição dos olhos
  na imagem, e a calibração com óculos já leva isso em conta.
- Reflexo nas lentes é o maior problema: incline o celular um pouco para cima ou para baixo, tire lâmpadas
  e janelas da frente das lentes e diminua o brilho da tela à noite. Lentes antirreflexo ajudam.
- O app corta os saltos de um quadro causados por reflexo e avisa na tela quando a imagem treme demais.
- Se ainda assim errar muito, use a Tela **Esquerda e direita**, que só depende do olhar na horizontal.

## Para o olhar ficar mais preciso

- Celular firme num suporte, na altura dos olhos, sem tremer. Segurar na mão estraga a calibração.
- Luz de frente para o rosto; evite janela atrás da pessoa.
- Calibre de novo sempre que o celular ou a pessoa mudar de lugar, ou quando o app avisar.
- Se o teste der menos de 18 de 20, aumente o tempo de escolha em Ajustes ou use a varredura com piscada longa.
