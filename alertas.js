// Seu Voo · alertas no celular (página /alertas/; servidor em nuvem/alertas; docs/ALERTAS.md).
// Pedido do usuário (04/12/2026, a partir da sugestão do ChatGPT): qualquer visitante escolhe a rota, o período e o teto
// de pontos por trecho, toca em "Me avise neste celular", permite os avisos e recebe o aviso mesmo com o app fechado;
// edita, pausa ou exclui aqui mesmo. Sem cadastro: o servidor reconhece o aparelho pela inscrição de avisos do
// navegador (o endereço e a chave "auth", que só este navegador e o servidor conhecem).
// Ao abrir a página, nada é pedido ao servidor, a não ser que este navegador já esteja com os avisos ligados. No
// iPhone, os avisos só existem no app da Tela de Início (iOS 16.4 ou mais novo), e a permissão tem de ser pedida no
// próprio toque do botão: por isso ela é a primeira coisa que o "Me avise" faz.
(() => {
  'use strict';
  const caixa = document.querySelector('[data-alertas]');
  if (!caixa) return;
  const API = (caixa.dataset.api || '').replace(/\/+$/, '');
  const escopo = new URL(caixa.dataset.escopo || '../', location.href).href;
  const enderecoSw = new URL(caixa.dataset.sw || '../sw.js', location.href);
  enderecoSw.searchParams.set('api', API);
  const form = caixa.querySelector('form[data-alerta]');
  const campos = form.elements;
  const situacao = caixa.querySelector('[data-situacao]');
  const agora = caixa.querySelector('[data-agora]');
  const blocoDatas = caixa.querySelector('[data-datas]');
  const botao = form.querySelector('[data-criar]');
  const cancelar = form.querySelector('[data-cancelar]');
  const titulo = caixa.querySelector('[data-titulo-alerta]');
  const meus = caixa.querySelector('[data-meus]');
  const lista = caixa.querySelector('[data-lista]');
  const ajudaIphone = caixa.querySelector('[data-iphone]');
  const GUARDADO = 'seuvoo:avisos'; // a inscrição deste navegador ({endpoint, auth}): leva os alertas se ela mudar
  const FUSO = 'America/Sao_Paulo';

  const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const aparelho = matchMedia('(pointer: coarse)').matches ? 'celular' : 'computador';
  for (const el of document.querySelectorAll('[data-aparelho]')) el.textContent = aparelho;
  const rotuloBotao = botao.textContent;

  // --- datas e números (sempre em Brasília) ---------------------------------------------------------------
  const hoje = () => new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO }).format(new Date());
  function somarDias(iso, n) {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const ultimoDia = mes => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).toISOString().slice(0, 10);
  const dataBR = iso => iso.split('-').reverse().join('/');
  const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const diaCurto = iso => SEMANA[new Date(iso + 'T12:00:00Z').getUTCDay()] + ', ' + dataBR(iso);
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro',
    'outubro', 'novembro', 'dezembro'];
  const nomeMes = mes => MESES[+mes.slice(5, 7) - 1] + ' de ' + mes.slice(0, 4);
  const maiuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
  const fmt = n => Number(n).toLocaleString('pt-BR');
  const diaHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit' });
  const soHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const quando = iso => { const d = new Date(iso); return diaHora.format(d) + ' às ' + soHora.format(d); };

  // --- as rotas e os preços de agora (o mesmo arquivo que o servidor usa) ------------------------------------
  let ofertas = null;
  const rota = (o, d) => ofertas?.rotas[o + '-' + d];
  const todosDestinos = [...campos.destino.options].slice(1).map(op => [op.value, op.textContent]);
  const nomes = new Map([...campos.origem.options, ...campos.destino.options].map(op => [op.value, op.textContent]));
  const nome = c => ofertas?.lugares[c] || nomes.get(c) || c;
  const rotasDe = o => Object.keys(ofertas.rotas).filter(r => r.slice(0, 3) === o).map(r => r.slice(4));
  const rotasPara = d => Object.keys(ofertas.rotas).filter(r => r.slice(4) === d).map(r => r.slice(0, 3));
  const carregando = fetch(new URL('ofertas.json', location.href), { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : null)).catch(() => null)
    .then(o => { ofertas = o && o.v === 1 && o.rotas && o.lugares ? o : null; });

  // "Para": só os destinos da origem escolhida (sem origem, todos).
  function filtrarDestinos() {
    if (!ofertas) return;
    const sel = campos.destino;
    const atual = sel.value;
    const validos = campos.origem.value ? new Set(rotasDe(campos.origem.value)) : null;
    sel.length = 1;
    for (const [c, t] of todosDestinos) if (!validos || validos.has(c)) sel.add(new Option(t, c));
    sel.value = validos && !validos.has(atual) ? '' : atual;
  }
  // Destino escolhido sem origem: se só um aeroporto tem a rota, ele já fica escolhido.
  function origemSozinha() {
    if (!ofertas || campos.origem.value || !campos.destino.value) return;
    const os = rotasPara(campos.destino.value);
    if (os.length === 1) {
      campos.origem.value = os[0];
      filtrarDestinos();
    }
  }

  // --- o formulário ---------------------------------------------------------------------------------------
  function periodo() {
    const q = campos.quando.value;
    const h = hoje();
    if (q === 'datas') return { de: campos.de.value, ate: campos.ate.value };
    if (/^\d{4}-\d{2}$/.test(q)) {
      const de = q + '-01';
      return { de: de < h ? h : de, ate: ultimoDia(q) };
    }
    return { de: h, ate: somarDias(h, 364) }; // qualquer data: o próximo ano
  }
  function lerTeto() {
    const v = campos.teto.value.trim().replace(/\./g, '');
    return /^\d{1,9}$/.test(v) ? Number(v) : null;
  }
  function avisar(texto, tipo = '') {
    situacao.textContent = texto;
    situacao.dataset.tipo = tipo;
  }
  function erro(texto, campo) {
    avisar(texto, 'erro');
    campo?.focus();
    return null;
  }
  function lerPedido() {
    const origem = campos.origem.value;
    const destino = campos.destino.value;
    if (!origem || !destino) return erro('Escolha de onde sai e para onde vai.', origem ? campos.destino : campos.origem);
    const { de, ate } = periodo();
    if (!de || !ate || de > ate) return erro('Escolha as datas da viagem (a primeira antes da última).', campos.de);
    if (ate < hoje()) return erro('Esse período já passou. Escolha datas de hoje em diante.', campos.quando);
    const teto = lerTeto();
    if (!teto || teto < 1000) return erro('Diga até quantos pontos por trecho (ex.: 15.000).', campos.teto);
    return { origem, destino, de, ate, teto };
  }
  // "Agora": o que a vitrine tem nesse alerta neste momento.
  function previa() {
    blocoDatas.hidden = campos.quando.value !== 'datas';
    const r = rota(campos.origem.value, campos.destino.value);
    const { de, ate } = periodo();
    if (!r || !de || !ate || de > ate) {
      agora.textContent = '';
      return;
    }
    const h = hoje();
    const inicio = de > h ? de : h;
    const datas = r.o.filter(([x]) => x >= inicio && x <= ate);
    const menor = datas.reduce((m, x) => (!m || x[1] < m[1] ? x : m), null);
    const teto = lerTeto();
    const maisBarata = menor ? ` A mais barata do período: ${fmt(menor[1])} pontos (${diaCurto(menor[0])}).` : '';
    if (!teto) {
      agora.textContent = datas.length
        ? `Agora a vitrine tem ${datas.length === 1 ? '1 data' : datas.length + ' datas'} nesse período.` + maisBarata
        : 'Agora a vitrine não tem datas nesse período.';
      return;
    }
    const cabem = datas.filter(x => x[1] <= teto);
    if (cabem.length) {
      const m = cabem.reduce((a, x) => (x[1] < a[1] ? x : a));
      agora.textContent = `Agora ${cabem.length === 1 ? '1 data cabe' : cabem.length + ' datas cabem'} no teto, a partir de `
        + `${fmt(m[1])} pontos (${diaCurto(m[0])}): o aviso chega logo depois de ${editando ? 'salvar' : 'criar'} o alerta.`;
    } else {
      agora.textContent = 'Agora nenhuma data cabe no teto.' + maisBarata + ' O Seu Voo avisa quando aparecer.';
    }
  }
  // Link de outra página (#origem=VCP&destino=REC&mes=2027-03&teto=15000): o formulário já vem preenchido.
  function preencherDoEndereco() {
    const p = new URLSearchParams(location.hash.slice(1));
    const escolher = (sel, v) => { if (v && [...sel.options].some(op => op.value === v)) sel.value = v; };
    escolher(campos.origem, (p.get('origem') || '').toUpperCase());
    escolher(campos.destino, (p.get('destino') || '').toUpperCase());
    escolher(campos.quando, p.get('mes'));
    const teto = (p.get('teto') || p.get('pontos') || '').replace(/\./g, '');
    if (/^\d{1,9}$/.test(teto)) campos.teto.value = fmt(teto);
  }

  // --- o servidor dos alertas -----------------------------------------------------------------------------
  class ErroDoSite extends Error {}
  async function api(caminho, { metodo = 'GET', corpo, inscricao: sub } = {}) {
    const cabecalhos = {};
    if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
    if (sub) {
      const j = sub.toJSON();
      cabecalhos['X-Endpoint'] = j.endpoint;
      cabecalhos['X-Auth'] = j.keys.auth;
    }
    let r;
    try {
      r = await fetch(API + caminho, {
        method: metodo, headers: cabecalhos, cache: 'no-store',
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
    } catch {
      throw new ErroDoSite('Não consegui falar com o servidor dos alertas. Confira a internet e tente de novo em alguns '
        + 'minutos.');
    }
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new ErroDoSite(dados.erro || 'O servidor dos alertas não respondeu agora. Tente de novo em alguns minutos.');
      e.status = r.status;
      throw e;
    }
    return dados;
  }
  function mensagemDe(e) {
    if (e instanceof ErroDoSite) return e.message;
    if (e?.name === 'NotAllowedError') return textoSemPermissao(Notification.permission);
    return `Não deu para ligar os avisos neste ${aparelho} agora. Tente de novo; se continuar, use o Chrome (no Android) `
      + 'ou o app do Seu Voo na Tela de Início (no iPhone).';
  }
  function textoSemPermissao(p) {
    if (p !== 'denied') return 'Para receber os avisos, toque em "Permitir" quando o navegador perguntar.';
    if (iphone) return 'Os avisos do Seu Voo estão desligados. Ligue em Ajustes › Notificações › Seu Voo e toque de novo '
      + 'em "Me avise neste celular".';
    return `Os avisos do Seu Voo estão bloqueados neste navegador. Libere as notificações nas configurações do site (no `
      + `cadeado ao lado do endereço) ou do ${aparelho} e tente de novo.`;
  }
  function explicarSemSuporte(tocou) {
    if (iphone && !instalado) {
      ajudaIphone.hidden = false;
      if (tocou) {
        avisar('Primeiro, ponha o app do Seu Voo na Tela de Início (o passo a passo está acima).', 'erro');
        ajudaIphone.scrollIntoView({ block: 'center' });
      }
      return;
    }
    avisar(iphone ? 'Para receber os avisos, atualize o iPhone para o iOS 16.4 ou mais novo.'
      : 'Este navegador não recebe avisos. No Android, use o Chrome; no computador, o Chrome, o Edge ou o Firefox.', 'erro');
  }

  // --- a inscrição de avisos deste navegador --------------------------------------------------------------
  let inscricao = null;
  let chave = null;
  const lerGuardado = () => { try { return JSON.parse(localStorage.getItem(GUARDADO) || 'null'); } catch { return null; } };
  function guardar(v) {
    try {
      if (v) localStorage.setItem(GUARDADO, JSON.stringify(v));
      else localStorage.removeItem(GUARDADO);
    } catch { /* sem armazenamento: só não leva os alertas se a inscrição mudar */ }
  }
  function deB64url(t) {
    const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (t.length % 4)) % 4));
    return Uint8Array.from(s, c => c.charCodeAt(0));
  }
  function mesmaChave(sub, bytes) {
    const k = sub.options?.applicationServerKey;
    if (!k) return true;
    const a = new Uint8Array(k);
    return a.length === bytes.length && a.every((x, i) => x === bytes[i]);
  }
  // Conta ao servidor qual é a inscrição (nova ou renovada); `antigo` leva os alertas da anterior.
  async function sincronizar(sub) {
    const j = sub.toJSON();
    const corpo = { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } };
    const antes = lerGuardado();
    if (antes?.endpoint && antes.endpoint !== j.endpoint) corpo.antigo = antes;
    await api('/api/aparelho', { metodo: 'POST', corpo });
    guardar({ endpoint: j.endpoint, auth: j.keys.auth });
  }
  async function ligarAvisos() {
    // 1º a permissão, ainda dentro do toque (no iPhone, só vale assim; no Android também é o melhor momento).
    const permissao = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permissao !== 'granted') {
      avisar(textoSemPermissao(permissao), 'erro');
      return null;
    }
    if (!chave) chave = (await api('/api/chave')).publica;
    const bytes = deB64url(chave);
    await navigator.serviceWorker.register(enderecoSw.href, { scope: escopo });
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !mesmaChave(sub, bytes)) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    await sincronizar(sub);
    inscricao = sub;
    return sub;
  }

  // --- os alertas deste aparelho --------------------------------------------------------------------------
  let alertas = [];
  let editando = null;
  async function carregarLista() {
    try {
      alertas = (await api('/api/alertas', { inscricao })).alertas;
    } catch (e) {
      if (e.status !== 401) throw e;
      await sincronizar(inscricao); // o servidor não conhecia este aparelho (apagado por falta de uso)
      alertas = (await api('/api/alertas', { inscricao })).alertas;
    }
    desenhar();
  }
  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto) e.textContent = texto;
    return e;
  }
  function botaoDe(texto, acao, classe) {
    const b = el('button', classe, texto);
    b.type = 'button';
    b.onclick = acao;
    return b;
  }
  const doMes = a => a.de.slice(0, 7) === a.ate.slice(0, 7) && a.ate === ultimoDia(a.ate.slice(0, 7))
    && (a.de.endsWith('-01') || a.de <= hoje());
  function textoPeriodo(a) {
    if (doMes(a)) return maiuscula(nomeMes(a.ate.slice(0, 7)));
    if (a.de <= hoje()) return 'Datas até ' + dataBR(a.ate);
    return `De ${dataBR(a.de)} a ${dataBR(a.ate)}`;
  }
  function linkOfertas(a, r) {
    const base = ofertas.origens.includes(a.origem) ? a.origem : a.destino;
    const p = new URLSearchParams({ saindo: base });
    if (doMes(a)) p.set('mes', a.ate.slice(0, 7));
    p.set('pontos', String(a.teto));
    return new URL(r.u, escopo).href + '#' + p;
  }
  function itemDoAlerta(a) {
    const li = el('li', 'alerta-item');
    const terminou = a.ate < hoje();
    const estado = terminou ? 'Terminou' : a.ativo ? 'Ativo' : 'Pausado';
    li.append(el('p', 'alerta-rota', `${nome(a.origem)} → ${nome(a.destino)}`),
      el('p', 'alerta-regra', `${textoPeriodo(a)} · até ${fmt(a.teto)} pontos por trecho`),
      el('p', 'alerta-estado' + (a.ativo && !terminou ? ' ativo' : ''),
        estado + (a.ultimo_aviso ? ` · último aviso em ${quando(a.ultimo_aviso)}` : '')));
    const botoes = el('p', 'alerta-botoes');
    const r = rota(a.origem, a.destino);
    if (r) {
      const ver = el('a', 'botao', 'Ver ofertas');
      ver.href = linkOfertas(a, r);
      botoes.append(ver);
    }
    botoes.append(botaoDe('Editar', () => editar(a)));
    if (!terminou) botoes.append(botaoDe(a.ativo ? 'Pausar' : 'Retomar', () => pausar(a)));
    botoes.append(botaoDe('Excluir', () => excluir(a), 'perigo'));
    li.append(botoes);
    return li;
  }
  function desenhar() {
    meus.hidden = !inscricao;
    lista.replaceChildren(...alertas.map(itemDoAlerta));
    if (!alertas.length) lista.append(el('li', 'vazio', `Nenhum alerta neste ${aparelho} ainda.`));
  }
  function editar(a) {
    editando = a;
    titulo.textContent = 'Editar alerta';
    botao.textContent = 'Salvar alterações';
    cancelar.hidden = false;
    campos.origem.value = a.origem;
    filtrarDestinos();
    campos.destino.value = a.destino;
    const mes = a.ate.slice(0, 7);
    if (doMes(a) && [...campos.quando.options].some(op => op.value === mes)) {
      campos.quando.value = mes;
    } else {
      campos.quando.value = 'datas';
      campos.de.value = a.de < hoje() ? hoje() : a.de;
      campos.ate.value = a.ate;
    }
    campos.teto.value = fmt(a.teto);
    avisar('');
    previa();
    form.scrollIntoView({ block: 'start', behavior: 'smooth' });
    campos.origem.focus({ preventScroll: true });
  }
  function sairDaEdicao() {
    editando = null;
    titulo.textContent = 'Novo alerta';
    botao.textContent = rotuloBotao;
    cancelar.hidden = true;
    form.reset();
    filtrarDestinos();
    previa();
  }
  async function pausar(a) {
    try {
      const r = await api('/api/alertas/' + a.id, { metodo: 'PUT', corpo: { ativo: !a.ativo }, inscricao });
      avisar(a.ativo ? 'Alerta pausado: os avisos dele param até você retomar.'
        : 'Alerta retomado.' + (r.avisado ? ' Já tem data que cabe no teto: o aviso foi enviado agora.' : ''), 'ok');
      await carregarLista();
    } catch (e) {
      avisar(mensagemDe(e), 'erro');
    }
  }
  async function excluir(a) {
    if (!confirm(`Excluir o alerta ${nome(a.origem)} → ${nome(a.destino)}?`)) return;
    try {
      await api('/api/alertas/' + a.id, { metodo: 'DELETE', inscricao });
      if (editando?.id === a.id) sairDaEdicao();
      avisar('Alerta excluído.', 'ok');
    } catch (e) {
      if (e.status !== 404) return avisar(mensagemDe(e), 'erro');
    }
    await carregarLista().catch(e => avisar(mensagemDe(e), 'erro'));
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const pedido = lerPedido();
    if (!pedido) return;
    if (!suporta) return explicarSemSuporte(true);
    botao.disabled = true;
    try {
      if (editando) {
        const r = await api('/api/alertas/' + editando.id, { metodo: 'PUT', corpo: pedido, inscricao });
        sairDaEdicao();
        avisar('Alerta salvo.' + (r.avisado ? ' Já tem data que cabe no teto: o aviso foi enviado agora.' : ''), 'ok');
      } else {
        const sub = await ligarAvisos();
        if (!sub) return;
        const r = await api('/api/alertas', { metodo: 'POST', corpo: pedido, inscricao: sub });
        form.reset();
        filtrarDestinos();
        previa();
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
        avisar(r.avisado
          ? `Alerta criado! Já tem data que cabe no teto: o primeiro aviso foi enviado agora para este ${aparelho}.`
          : r.atende ? 'Alerta criado! O aviso das datas que já cabem no teto sai em instantes.'
            : `Alerta criado! Quando aparecer uma data até ${fmt(pedido.teto)} pontos, o aviso chega neste ${aparelho}.`,
        'ok');
      }
      await carregarLista();
    } catch (err) {
      avisar(mensagemDe(err), 'erro');
    } finally {
      botao.disabled = false;
      situacao.focus();
    }
  });
  campos.origem.addEventListener('change', () => { filtrarDestinos(); previa(); });
  campos.destino.addEventListener('change', () => { origemSozinha(); previa(); });
  campos.quando.addEventListener('change', () => {
    if (campos.quando.value === 'datas' && !campos.de.value) campos.de.value = hoje();
    previa();
    if (campos.quando.value === 'datas') campos.ate.focus();
  });
  for (const n of ['de', 'ate', 'teto']) campos[n].addEventListener('input', previa);
  campos.teto.addEventListener('blur', () => { const t = lerTeto(); if (t) campos.teto.value = fmt(t); });
  cancelar.addEventListener('click', () => { sairDaEdicao(); avisar(''); });
  caixa.querySelector('[data-teste]').addEventListener('click', async () => {
    try {
      const r = await api('/api/teste', { metodo: 'POST', inscricao });
      avisar(r.ok ? `Aviso de teste enviado. Se não aparecer em 1 minuto, confira se as notificações do Seu Voo estão `
        + `ligadas nas configurações do ${aparelho}.` : 'O serviço de avisos não aceitou o teste agora. Tente de novo em '
        + 'alguns minutos.', r.ok ? 'ok' : 'erro');
    } catch (e) {
      avisar(mensagemDe(e), 'erro');
      if (e.status === 410) {
        guardar(null);
        inscricao = null;
        alertas = [];
        desenhar();
      }
    }
  });
  caixa.querySelector('[data-apagar]').addEventListener('click', async () => {
    if (!confirm(`Apagar todos os seus alertas deste ${aparelho}? Os avisos param e o Seu Voo apaga o que guardou deste `
      + 'aparelho.')) return;
    try {
      await api('/api/aparelho', { metodo: 'DELETE', inscricao });
      await inscricao.unsubscribe().catch(() => {});
      guardar(null);
      inscricao = null;
      alertas = [];
      sairDaEdicao();
      desenhar();
      avisar(`Pronto: os alertas e os avisos deste ${aparelho} foram apagados.`, 'ok');
    } catch (e) {
      avisar(mensagemDe(e), 'erro');
    }
  });

  async function iniciar() {
    campos.de.min = campos.ate.min = hoje();
    preencherDoEndereco();
    previa();
    carregando.then(() => {
      filtrarDestinos();
      origemSozinha();
      previa();
      if (alertas.length) desenhar(); // os nomes e o "Ver ofertas" de cada alerta
    });
    if (!suporta) return explicarSemSuporte(false);
    if (Notification.permission === 'denied') avisar(textoSemPermissao('denied'), 'erro');
    const reg = await navigator.serviceWorker.getRegistration(escopo).catch(() => null);
    if (!reg) return;
    reg.update().catch(() => {});
    const sub = await reg.pushManager.getSubscription().catch(() => null);
    if (!sub) return;
    inscricao = sub;
    try {
      await sincronizar(sub);
      await carregando;
      await carregarLista();
    } catch (e) {
      meus.hidden = false;
      avisar(mensagemDe(e), 'erro');
    }
  }
  iniciar();
})();
