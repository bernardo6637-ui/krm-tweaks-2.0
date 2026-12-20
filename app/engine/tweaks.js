'use strict';
// Catálogo de ajustes. Todos usam HKCU (sem administrador) ou o plano de energia, e todos são reversíveis
// porque o motor guarda o valor original antes de mexer. Nenhum promete ganho de FPS.
const HP_GUID = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';    // "Alto desempenho"
const ULT_GUID = 'e9a42b02-d5df-448d-aa00-03f14749eb61';   // "Desempenho máximo"

const dword = (path, name, value) => ({ kind: 'reg', path, name, type: 'REG_DWORD', value });
const sz = (path, name, value) => ({ kind: 'reg', path, name, type: 'REG_SZ', value });

const TWEAKS = {
  'game-mode': {
    title: 'Ativar o Modo de Jogo do Windows', category: 'Jogos', risk: 'Baixo', takesEffect: 'Imediato',
    summary: 'Pede ao Windows que priorize o jogo em primeiro plano e evite atualizações de driver durante a partida.',
    changes: ['HKCU\\Software\\Microsoft\\GameBar · AutoGameModeEnabled = 1'],
    steps: [dword('HKCU\\Software\\Microsoft\\GameBar', 'AutoGameModeEnabled', 1)],
  },
  'game-dvr': {
    title: 'Desligar a gravação em segundo plano (Game DVR)', category: 'Jogos', risk: 'Baixo', takesEffect: 'Ao reabrir os jogos',
    summary: 'Impede a Xbox Game Bar de gravar clipes em segundo plano, o que consome CPU, GPU e disco. Capturas manuais continuam funcionando.',
    changes: ['HKCU\\System\\GameConfigStore · GameDVR_Enabled = 0', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR · AppCaptureEnabled = 0'],
    steps: [dword('HKCU\\System\\GameConfigStore', 'GameDVR_Enabled', 0), dword('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', 'AppCaptureEnabled', 0)],
  },
  'mouse-accel': {
    title: 'Desligar a aceleração do mouse', category: 'Jogos', risk: 'Baixo', takesEffect: 'Ao reiniciar a sessão do Windows',
    summary: 'Desativa "Aprimorar a precisão do ponteiro". A mira passa a responder de forma proporcional ao movimento da mão. Pode parecer estranho nos primeiros dias.',
    changes: ['HKCU\\Control Panel\\Mouse · MouseSpeed = 0', 'HKCU\\Control Panel\\Mouse · MouseThreshold1 = 0', 'HKCU\\Control Panel\\Mouse · MouseThreshold2 = 0'],
    steps: [sz('HKCU\\Control Panel\\Mouse', 'MouseSpeed', '0'), sz('HKCU\\Control Panel\\Mouse', 'MouseThreshold1', '0'), sz('HKCU\\Control Panel\\Mouse', 'MouseThreshold2', '0')],
  },
  'transparency': {
    title: 'Desligar efeitos de transparência', category: 'Windows', risk: 'Baixo', takesEffect: 'Imediato',
    summary: 'Remove o efeito de vidro do menu Iniciar e das janelas. O ganho é pequeno e só costuma ser perceptível em PCs com vídeo integrado ou fracos.',
    changes: ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize · EnableTransparency = 0'],
    steps: [dword('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'EnableTransparency', 0)],
  },
  'power-plan': {
    title: 'Usar o plano de energia Alto desempenho', category: 'Energia', risk: 'Baixo', takesEffect: 'Imediato', laptopWarning: true,
    summary: 'Mantém o processador em frequências altas em vez de reduzir quando ocioso. Aumenta consumo e calor; em notebook, reduz a duração da bateria.',
    changes: ['Plano de energia ativo → Alto desempenho (o plano atual é guardado e volta ao desfazer)'],
    steps: [{ kind: 'power', guid: HP_GUID }],
  },
};
module.exports = { TWEAKS, HP_GUID, ULT_GUID };
