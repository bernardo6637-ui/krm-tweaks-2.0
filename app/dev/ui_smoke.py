"""Teste de fumaça da interface: sobe o servidor real e abre o renderer no Chromium com uma ponte `window.krm`
simulada (só para desenvolvimento). A API de licenças usada aqui é a REAL; o hardware é o fixture simulado."""
import functools, http.server, json, os, subprocess, sys, tempfile, threading, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(OUT, exist_ok=True)
PORT, ADMIN_PW = 3917, 'senha-admin-teste-1'
data = tempfile.mkdtemp()
srv = subprocess.Popen(['node', '--disable-warning=ExperimentalWarning', 'index.js'], cwd=f'{ROOT}/server',
    env={**os.environ, 'PORT': str(PORT), 'KRM_DATA_DIR': data, 'KRM_ADMIN_PASSWORD': ADMIN_PW}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
for _ in range(50):
    try: urllib.request.urlopen(f'http://127.0.0.1:{PORT}/api/health'); break
    except Exception: time.sleep(0.2)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
web = http.server.ThreadingHTTPServer(('127.0.0.1', 3918), functools.partial(Quiet, directory=f'{ROOT}/app/renderer'))
threading.Thread(target=web.serve_forever, daemon=True).start()

hw = json.loads(subprocess.check_output(['node', '-e', "const {normalize}=require('./app/scanner/normalize');console.log(JSON.stringify(normalize(require('./app/scanner/fixture'),{simulated:true})))"], cwd=ROOT))
token = {'v': None}

def api(req):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}' + req['path'], method=req.get('method', 'GET'),
        data=json.dumps(req['body']).encode() if req.get('body') else None,
        headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + token['v']} if token['v'] else {})})
    try: res = urllib.request.urlopen(r); status, raw = res.status, res.read()
    except urllib.error.HTTPError as e: status, raw = e.code, e.read()
    d = json.loads(raw or b'{}')
    if status < 300 and d.get('token'): token['v'] = d.pop('token')
    if status == 401: token['v'] = None
    if req['path'].endswith('/logout'): token['v'] = None
    return {'status': status, 'data': d}

INIT = """
const call = (n, ...a) => window.__bridge(n, JSON.stringify(a)).then(JSON.parse);
let timer = null; const subs = [];
window.krm = {
  win: { minimize(){}, toggleMaximize(){}, close(){} },
  config: { get: () => call('cfg'), setServerUrl: () => Promise.resolve({ok:true}) },
  api: (method, path, body, opts) => call('api', {method, path, body, opts}),
  hasSession: () => call('has'),
  hw: { machineId: () => Promise.resolve('a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'), scan: () => call('scan'),
    startMetrics(){ let t=0; timer=setInterval(()=>{ t++; const cpu=25+20*Math.sin(t/5)+Math.random()*8, gpu=45+35*Math.sin(t/7+1)+Math.random()*6, ram=62+4*Math.sin(t/20);
      const s={t:Date.now(),cpu:{usage:cpu,mhz:3900,tempC:null},ram:{totalBytes:17179869184,usedBytes:17179869184*ram/100,usagePct:ram},gpu:{util:gpu,temp:null,clockMhz:null,source:'windows-counters'}}; subs.forEach(f=>f(s)); },1000); return Promise.resolve(); },
    stopMetrics(){ clearInterval(timer); return Promise.resolve(); }, onMetrics(cb){ subs.push(cb); return ()=>{ subs.splice(subs.indexOf(cb),1); }; } },
  app: { info: () => Promise.resolve({version:'0.1.0',platform:'linux',electron:'dev-harness'}) },

  engine: (() => {
    const T = [
      {id:'game-mode',title:'Ativar o Modo de Jogo do Windows',category:'Jogos',risk:'Baixo',takesEffect:'Imediato',summary:'Pede ao Windows que priorize o jogo em primeiro plano e evite atualizações de driver durante a partida.',changes:['HKCU\\\\Software\\\\Microsoft\\\\GameBar · AutoGameModeEnabled = 1']},
      {id:'game-dvr',title:'Desligar a gravação em segundo plano (Game DVR)',category:'Jogos',risk:'Baixo',takesEffect:'Ao reabrir os jogos',summary:'Impede a Xbox Game Bar de gravar clipes em segundo plano, o que consome CPU, GPU e disco.',changes:['HKCU\\\\System\\\\GameConfigStore · GameDVR_Enabled = 0']},
      {id:'power-plan',title:'Usar o plano de energia Alto desempenho',category:'Energia',risk:'Baixo',takesEffect:'Imediato',laptopWarning:true,summary:'Mantém o processador em frequências altas em vez de reduzir quando ocioso. Aumenta consumo e calor.',changes:['Plano de energia ativo → Alto desempenho']},
    ];
    const applied = {}; const hist = []; let id = 1; let cleaned = false;
    const start = [{name:'Discord',command:'C:\\\\Users\\\\kr\\\\AppData\\\\Local\\\\Discord\\\\Update.exe --processStart Discord.exe',scope:'user',enabled:true,canToggle:true,hint:{level:'suggest',text:'Programa que costuma abrir junto com o Windows e pesa na inicialização. Desative se você não precisa dele logo ao ligar o PC.'}},
      {name:'SecurityHealth',command:'C:\\\\Windows\\\\system32\\\\SecurityHealthSystray.exe',scope:'system',enabled:true,canToggle:false,hint:{level:'protect',text:'Parece ligado à segurança, ao áudio ou ao driver de vídeo. Não recomendamos desativar.'}}];
    return async (m, a) => {
      if (m === 'tweaks.list') return {ok:true,data:T.map(t=>({...t,applied:!!applied[t.id],entryId:applied[t.id]||null}))};
      if (m === 'tweaks.apply') { const t=T.find(x=>x.id===a); const e={id:id++,type:'tweak',title:t.title,ts:Date.now(),status:'applied',undoable:true}; hist.push(e); applied[a]=e.id; return {ok:true,data:{entry:e,restorePoint:'not_admin'}}; }
      if (m === 'history.list') return {ok:true,data:[...hist].reverse()};
      if (m === 'history.revert') { const e=hist.find(x=>x.id===a); e.status='reverted'; e.undoable=false; for(const k in applied) if(applied[k]===a) delete applied[k]; return {ok:true,data:{ok:true}}; }
      if (m === 'cleanup.scan') return {ok:true,data:cleaned?{files:0,bytes:0}:{files:1284,bytes:861000000}};
      if (m === 'cleanup.run') { cleaned=true; hist.push({id:id++,type:'cleanup',title:'Limpeza de temporários: 1281 arquivo(s) removido(s)',ts:Date.now(),status:'info',undoable:false}); return {ok:true,data:{removed:1281,bytes:861000000,skipped:3}}; }
      if (m === 'startup.list') return {ok:true,data:start};
      if (m === 'startup.set') { start.find(x=>x.name===a.name).enabled=a.enabled; return {ok:true,data:{}}; }
      return {ok:false,message:'?'};
    };
  })(),
};
"""

def bridge(name, args_json):
    a = json.loads(args_json)
    if name == 'cfg': return json.dumps({'serverUrl': f'http://127.0.0.1:{PORT}'})
    if name == 'api': return json.dumps(api(a[0]))
    if name == 'has': return json.dumps(bool(token['v']))
    if name == 'scan': return json.dumps({'ok': True, 'data': hw})
    return 'null'

problems = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1280, 'height': 800})
        pg.on('console', lambda m: m.type in ('error', 'warning') and problems.append(f'console.{m.type}: {m.text}'))
        pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
        pg.expose_function('__bridge', bridge); pg.add_init_script(INIT)
        pg.goto('http://127.0.0.1:3918/index.html')
        pg.wait_for_timeout(1500); pg.screenshot(path=f'{OUT}/1_splash.png')
        pg.wait_for_selector('.auth', timeout=15000); pg.wait_for_timeout(700); pg.screenshot(path=f'{OUT}/2_login.png')

        # cadastro com key inválida
        pg.click('.tabs button:nth-child(2)'); pg.fill('#u', 'cliente1'); pg.fill('#p', 'minha-senha-1'); pg.fill('#p2', 'minha-senha-1'); pg.fill('#k', 'KRM-AAAA-BBBB-CCCC-DDDD')
        pg.click('.auth .btn.primary'); pg.wait_for_selector('.err'); print('erro key invalida:', pg.inner_text('.err')); pg.screenshot(path=f'{OUT}/3_key_invalida.png')

        # admin entra e gera uma key
        pg.click('.tabs button:nth-child(1)'); pg.fill('#u', 'krm'); pg.fill('#p', ADMIN_PW); pg.click('.auth .btn.primary')
        pg.wait_for_selector('.shell'); pg.wait_for_timeout(2500); pg.screenshot(path=f'{OUT}/4_dashboard_admin.png')
        pg.click('text=Painel admin'); pg.wait_for_selector('text=Gerar novas keys'); pg.click('button:has-text("Gerar")'); pg.wait_for_selector('.keylist code')
        key = pg.inner_text('.keylist code'); print('key gerada:', key); pg.screenshot(path=f'{OUT}/5_admin_key.png')
        pg.click('.modal .btn.primary'); pg.wait_for_timeout(600); pg.screenshot(path=f'{OUT}/6_admin_keys.png')
        pg.click('.tabs button:nth-child(2)'); pg.wait_for_timeout(500)
        pg.click('text=Minha conta'); pg.wait_for_timeout(300); pg.click('text=Sair da conta')
        pg.wait_for_selector('.auth'); pg.wait_for_timeout(500)

        # cliente cria conta com a key gerada
        pg.click('.tabs button:nth-child(2)'); pg.fill('#u', 'cliente1'); pg.fill('#p', 'minha-senha-1'); pg.fill('#p2', 'minha-senha-1'); pg.fill('#k', key)
        pg.click('.auth .btn.primary'); pg.wait_for_selector('.shell'); pg.wait_for_timeout(3500)
        print('menu admin visivel para cliente:', pg.locator('text=Painel admin').count())
        pg.screenshot(path=f'{OUT}/7_dashboard_cliente.png'); pg.evaluate("document.querySelector('.main').scrollTo(0, 700)"); pg.wait_for_timeout(400); pg.screenshot(path=f'{OUT}/8_dashboard_hw.png')
        pg.click('text=Jogos'); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/9_placeholder.png')
        pg.click('text=Minha conta'); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/10_conta.png')


        # ---- Fase 2: ajustes, histórico, limpeza e inicialização ----
        pg.click('nav >> text=Otimizações'); pg.wait_for_selector('.tw'); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/11_otimizacoes.png')
        pg.locator('.tw .btn.primary').first.click(); pg.wait_for_selector('.modal'); pg.screenshot(path=f'{OUT}/12_confirmar_ajuste.png')
        pg.click('.modal .btn.primary'); pg.wait_for_selector('.toast'); print('toast aplicar:', pg.inner_text('.toast').strip()[:120]); pg.wait_for_timeout(600)
        print('badges aplicado:', pg.locator('.badge.ok:has-text("Aplicado")').count())
        pg.click('.tabs button:nth-child(2)'); pg.wait_for_selector('.tbl'); pg.screenshot(path=f'{OUT}/13_historico.png')
        pg.locator('.tbl .btn:has-text("Desfazer")').first.click(); pg.click('.modal .btn.primary'); pg.wait_for_timeout(700)
        print('estado apos desfazer:', pg.locator('.tbl .badge').first.inner_text())
        pg.click('nav >> text=Windows Tweaks'); pg.wait_for_selector('text=Arquivos temporários'); pg.click('button:has-text("Analisar")'); pg.wait_for_selector('.stat'); pg.screenshot(path=f'{OUT}/14_limpeza.png')
        pg.click('button:has-text("Limpar agora")'); pg.wait_for_selector('.modal'); pg.click('.modal .btn.danger'); pg.wait_for_timeout(600); print('limpeza:', pg.locator('.toast').last.inner_text().strip())
        pg.click('.tabs button:nth-child(2)'); pg.wait_for_selector('.tbl'); pg.screenshot(path=f'{OUT}/15_inicializacao.png')
        pg.locator('.tbl .btn:has-text("Desativar")').first.click(); pg.click('.modal .btn.primary'); pg.wait_for_timeout(700)
        print('discord agora:', pg.locator('.tbl tr:has-text("Discord") .badge').first.inner_text(), '| botao sistema desabilitado:', pg.locator('.tbl tr:has-text("SecurityHealth") .btn').count() == 0)

        # a mesma key não pode ser reutilizada
        pg.click('nav >> text=Minha conta'); pg.wait_for_timeout(300); pg.click('text=Sair da conta'); pg.wait_for_selector('.auth'); pg.click('.tabs button:nth-child(2)')
        pg.fill('#u', 'cliente2'); pg.fill('#p', 'minha-senha-1'); pg.fill('#p2', 'minha-senha-1'); pg.fill('#k', key); pg.click('.auth .btn.primary'); pg.wait_for_selector('.err'); print('reuso da key:', pg.inner_text('.err'))
        b.close()
finally:
    srv.terminate(); print('PROBLEMAS (parcial):', problems)
print('PROBLEMAS:', problems if problems else 'nenhum')
