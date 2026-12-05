// Seu Voo · filtros sobre o HTML publicado (visual Atlas, 03/12/2026; todos os filtros à vista).
(() => {
  'use strict';
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  // Mantém a observação absoluta e atualiza a idade (também nas linhas trazidas de outra página das novas).
  const now = Date.now();
  function ages(root) {
    for (const time of all('time[data-visto]', root)) {
      const hours = (now - Date.parse(time.dateTime)) / 3600000;
      if (!(hours >= 0)) continue;
      const age = hours < 1 ? 'menos de 1 h' : hours < 48 ?
        Math.round(hours) + ' h' : Math.round(hours / 24) + ' dias';
      const line = time.querySelector('[data-idade]') || time;
      time.title = time.querySelector('span')?.textContent || time.textContent;
      line.textContent = 'visto há ' + age;
      time.classList.toggle('velho', hours > 12);
    }
  }
  ages(document);
  // Centraliza a aba ativa.
  const menu = document.querySelector('.menu');
  const tab = menu?.querySelector('[aria-current]');
  if (tab && menu.scrollWidth > menu.clientWidth) {
    menu.scrollLeft += tab.getBoundingClientRect().left - menu.getBoundingClientRect().left
      + (tab.offsetWidth - menu.clientWidth) / 2;
  }
  installCard();

  const form = document.querySelector('form[data-filtros]');
  if (!form) return;
  document.querySelector('.pular')?.addEventListener('click', e => {
    e.preventDefault();
    form.closest('main').focus();
  });
  const status = document.querySelector('[data-status]');
  const count = document.querySelector('[data-ativos]');
  // Ofertas abertas por lista e quantas o "Mostrar mais" acrescenta (pedido do usuário, 03/12/2026: "umas 100").
  const batch = 100;
  const fields = all('[name]', form);
  const groups = all('[data-grupo]').map(box => {
    const list = box.querySelector('[data-lista]');
    return { box, list, rows: [...list.children], more: box.querySelector('[data-mais]') };
  });
  // Novas em páginas (avaliação do ChatGPT, etapa 3, 03/12/2026): a 1ª página traz as 100 primeiras e o índice de
  // todas (site_publico.indice_novas). A busca e o "Mostrar mais" contam sobre o índice e trazem as linhas das outras
  // páginas (o mesmo HTML de quem está sem JavaScript) só quando precisam. Nas páginas 2 em diante (data-primeira), a
  // busca é feita na 1ª.
  let novas = null;
  try {
    novas = JSON.parse(document.getElementById('todas-as-novas')?.textContent || 'null');
  } catch (e) { novas = null; }
  const pager = document.querySelector('[data-paginas]');
  const firstPage = pager?.dataset.primeira;
  const novasGroup = novas && groups.find(g => g.box.dataset.grupo === 'novas');
  if (novasGroup) {
    // Cada nova do índice como os data-* de uma linha (para o mesmo matches()) e a página dela (0 = esta).
    novas.items = novas.o.map((o, i) => ({
      d: { origem: o[0], destino: o[1], data: o[2], pontos: o[3], tipo: o[4] ? 'ida-volta' : 'ida', intl: String(o[5]) },
      page: Math.floor(i / novas.n),
    }));
    novas.loaded = new Map([[0, novasGroup.rows]]);
    novas.pending = new Map();
    novas.failed = new Set();
  }
  // Busca de verdade: algum filtro, ou a ordem por data (a ordem por pontos é a das páginas).
  const isSearch = s => [...s].some(([k, v]) => v && !(k === 'ordem' && v === 'pontos'));
  // Quantas linhas o "Mostrar mais" pode abrir: nas novas, todas as do índice.
  const capOf = g => (g === novasGroup ? novas.items.length : g.rows.length);
  const pageUrl = k => new URL(novas.p[k - 1], location.href);
  // Traz a página k das novas (1 = a 2ª): as linhas dela entram escondidas na lista, sem id e com os links
  // absolutos (os relativos valiam para o endereço dela). Sem internet, a página fica em "failed".
  function loadPage(k) {
    if (!novas.pending.has(k)) {
      const url = pageUrl(k);
      novas.pending.set(k, fetch(url).then(r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      }).then(text => {
        const doc = new DOMParser().parseFromString(text, 'text/html');
        const rows = all('[data-grupo="novas"] [data-lista] > tr', doc).map(tr => {
          tr.removeAttribute('id');
          for (const a of all('a[href]', tr)) a.setAttribute('href', new URL(a.getAttribute('href'), url).href);
          const row = document.importNode(tr, true);
          row.hidden = true;
          ages(row);
          return row;
        });
        novas.loaded.set(k, rows);
        novasGroup.list.append(...rows);
        novasGroup.rows = [...novas.loaded.keys()].sort((a, b) => a - b).flatMap(i => novas.loaded.get(i));
      }).catch(() => { novas.failed.add(k); }));
    }
    return novas.pending.get(k);
  }
  // As novas que servem aos filtros (contadas no índice) e as páginas que a lista precisa: as das primeiras `limit`
  // (o índice está na ordem de pontos das listas); na ordem por data, todas as que têm alguma.
  function novasView(filters) {
    const hits = novas.items.filter(x => matches(x.d, filters));
    const pages = [...new Set((filters.ordem === 'data' ? hits : hits.slice(0, novasGroup.limit)).map(x => x.page))];
    return {
      count: hits.length,
      missing: pages.filter(k => !novas.loaded.has(k) && !novas.failed.has(k)),
      failed: pages.filter(k => novas.failed.has(k)),
    };
  }
  // Busca completa da inicial (avaliação do ChatGPT, etapa 2, 03/12/2026): todas as ofertas do site, por destino
  // (site_publico.catalogo). Com destino, leva à página dele com os filtros no endereço; sem destino, um cartão por
  // destino ("Para onde dá para ir") no lugar dos destaques.
  let catalog = null;
  try {
    catalog = JSON.parse(document.getElementById('todas-as-ofertas')?.textContent || 'null');
  } catch (e) { catalog = null; }
  const where = catalog && document.querySelector('[data-para-onde]');
  const highlights = document.querySelector('[data-destaques]');
  const searchKeys = ['saindo', 'destino', 'pontos', 'mes', 'intl', 'tipo'];
  const fmt = n => (+n).toLocaleString('pt-BR');
  const brDate = iso => iso.split('-').reverse().join('/');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  // Oferta do catálogo: [origem, 'AAAA-MM-DD', pontos, 1 se ida e volta].
  const offerMatches = (o, f) => (!f.saindo || f.saindo === o[0])
    && (!f.mes || o[1].startsWith(f.mes))
    && (!f.pontos || o[2] <= +f.pontos)
    && (!f.tipo || f.tipo === (o[3] ? 'ida-volta' : 'ida'));
  // Em reais (03/12/2026): [origem, 'AAAA-MM-DD', centavos, 1 se ida e volta]; o teto é em pontos, não vale aqui.
  const reaisMatches = (o, f) => offerMatches([o[0], o[1], 0, o[3]], f);
  const brl = c => 'R$ ' + Math.round(c / 100).toLocaleString('pt-BR');
  // O endereço da página do destino com os filtros que ela tem (o destino e a abrangência já estão no endereço).
  function destLink(dest, f) {
    const params = new URLSearchParams();
    for (const k of ['saindo', 'mes', 'pontos', 'tipo']) if (f[k]) params.set(k, f[k]);
    if (f.ordem === 'data') params.set('ordem', 'data');
    const hash = params.toString();
    return dest.u + (hash ? '#' + hash : '');
  }
  // Com destino escolhido e alguma oferta que serve: o endereço da página dele (senão, null).
  function destinationTarget(f) {
    const dest = catalog && f.destino && catalog.destinos.find(d => d.c === f.destino);
    return dest && dest.o.some(o => offerMatches(o, f)) ? destLink(dest, f) : null;
  }
  let state;
  function readHash() {
    const params = new URLSearchParams(location.hash.substring(1));
    form.reset();
    for (const el of fields) {
      const value = params.get(el.name);
      if (!value) continue;
      if (el.name === 'pontos' && !/^\d{1,9}$/.test(value)) continue;
      if (el.options && ![...el.options].some(o => o.value === value)) {
        const valid = (el.name === 'mes' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) ||
          (el.name === 'destino' && /^[A-Z]{3}$/.test(value));
        if (!valid) continue;
        el.add(new Option(value + ' (sem ofertas)', value));
      }
      el.value = value;
    }
    state = new URLSearchParams(new FormData(form));
    for (const g of groups) {
      const key = 'mais.' + g.box.dataset.grupo;
      const n = Number(params.get(key));
      g.limit = Number.isSafeInteger(n) && n >= batch ? Math.min(n, capOf(g)) : batch;
    }
  }
  function matches(d, f) {
    return (!f.saindo || f.saindo === (d.base || d.origem))
      && (!f.destino || f.destino === d.destino)
      && (!f.pontos || +d.pontos <= +f.pontos)
      && (!f.mes || d.data.startsWith(f.mes))
      && (!f.dia || f.dia === d.data)
      && (!f.volta || f.volta === d.volta)
      && (!f.intl || f.intl === d.intl)
      && (!f.tipo || f.tipo === d.tipo)
      && (!f.folga || f.folga === d.folga)
      && (!f.opcao || f.opcao === d.opcao)
      // "Horário da ida" (04/12/2026): abre em "Após as 17h" (1); "todos" mostra também as sem esse voo.
      && (!f.noite || f.noite === 'todos' || f.noite === d.noite);
  }
  // "Para onde dá para ir": o menor preço de cada destino com os filtros, sobre todas as ofertas do catálogo.
  function renderWhere(filters) {
    const byDate = filters.ordem === 'data';
    const f = { ...filters };
    const title = where.querySelector('[data-para-onde-titulo]');
    const note = where.querySelector('[data-para-onde-nota]');
    const list = where.querySelector('[data-para-onde-lista]');
    const also = where.querySelector('[data-para-onde-tambem]');
    note.replaceChildren();
    // Destino sem nenhuma oferta com esses filtros: avisa e mostra os outros destinos com os mesmos filtros.
    if (f.destino) {
      const dest = catalog.destinos.find(d => d.c === f.destino);
      const option = [...form.elements.destino.options].find(o => o.value === f.destino);
      note.append('Nenhuma opção para ' + (dest ? dest.n + ' (' + dest.c + ')' : option ? option.text : f.destino)
        + ' com esses filtros. ');
      if (dest) {
        const a = document.createElement('a');
        a.href = dest.u;
        a.textContent = 'Ver todas as datas de ' + dest.n + ' →';
        note.append(a, ' ');
      }
      note.append('Abaixo, os outros destinos com os mesmos filtros.');
      delete f.destino;
    } else {
      note.textContent = 'O menor preço de cada destino entre todas as ofertas do site. Clique no destino para '
        + 'ver as datas.';
    }
    const results = [];
    for (const dest of catalog.destinos) {
      if (f.intl && f.intl !== String(dest.i)) continue;
      const hits = dest.o.filter(o => offerMatches(o, f));
      if (!hits.length) continue;
      const best = hits.reduce((a, b) => (b[2] < a[2] || (b[2] === a[2] && b[1] < a[1]) ? b : a));
      const first = hits.reduce((a, b) => (b[1] < a[1] ? b : a));
      results.push({ dest, hits, best, first });
    }
    results.sort((a, b) => (byDate ? a.first[1].localeCompare(b.first[1]) || a.best[2] - b.best[2]
      : a.best[2] - b.best[2] || a.best[1].localeCompare(b.best[1])) || a.dest.n.localeCompare(b.dest.n));
    title.textContent = 'Para onde dá para ir' + (f.pontos ? ' com até ' + fmt(f.pontos) + ' pontos' : '');
    list.replaceChildren(...results.map(({ dest, hits, best, first }) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      const code = document.createElement('span');
      const price = document.createElement('span');
      const count = document.createElement('span');
      const b = document.createElement('b');
      a.href = destLink(dest, f);
      code.className = 'cod';
      code.textContent = dest.c;
      a.append(dest.n + ' ', code);
      b.textContent = fmt(best[2]);
      price.className = 'preco-destino';
      price.append('a partir de ', b, ' pts');
      const days = new Set(hits.map(o => o[1])).size;
      count.textContent = (best[3] ? 'ida e volta' : 'só ida') + ' · ' + plural(hits.length, 'opção', 'opções')
        + ' em ' + plural(days, 'data', 'datas') + (days > 1 ? ', a 1ª em ' : ', em ') + brDate(first[1]);
      if (!f.saindo) {
        const origins = [...new Set(hits.map(o => o[0]))].sort();
        count.textContent += ' · saindo de ' + (origins.length > 1
          ? origins.slice(0, -1).join(', ') + ' e ' + origins[origins.length - 1] : origins[0]);
      }
      li.append(a, price, count);
      const reais = (dest.r || []).filter(o => reaisMatches(o, f));
      if (reais.length) {
        const cheapest = reais.reduce((x, y) => (y[2] < x[2] || (y[2] === x[2] && y[1] < x[1]) ? y : x));
        const line = document.createElement('span');
        const rb = document.createElement('b');
        line.className = 'reais-destino';
        rb.textContent = brl(cheapest[2]);
        line.append('em reais, a partir de ', rb, cheapest[3] ? ' ida e volta' : ' só ida');
        li.append(line);
      }
      return li;
    }));
    // Feriados e fins de semana (ida e volta pelo mesmo aeroporto) saem dos destaques: link com os mesmos filtros.
    also.replaceChildren();
    if (results.length) {
      const params = new URLSearchParams();
      for (const k of ['saindo', 'mes', 'pontos', 'intl']) if (f[k]) params.set(k, f[k]);
      const hash = params.toString() ? '#' + params : '';
      const holidays = document.createElement('a');
      const weekends = document.createElement('a');
      holidays.href = 'feriados/' + hash;
      holidays.textContent = 'feriados e pontes';
      weekends.href = 'fins-de-semana/' + hash;
      weekends.textContent = 'fins de semana';
      also.append('Ida e volta pelo mesmo aeroporto, com esses filtros: ', holidays, ' · ', weekends);
    }
    const options = results.reduce((n, r) => n + r.hits.length, 0);
    list.hidden = !results.length;
    status.textContent = (filters.destino ? 'Nenhuma opção para o destino escolhido. ' : '') + (results.length
      ? (filters.destino ? 'Outros ' : '') + plural(results.length, 'destino', 'destinos') + ' com '
        + plural(options, 'opção.', 'opções.')
      : (filters.destino ? 'Nem para outros destinos. ' : 'Nenhuma opção com esses filtros. ') + 'Ajuste ou limpe os filtros.');
  }
  // Calendário de menor preço (avaliação do ChatGPT, etapa 4, 03/12/2026; site_publico.calendario_destino), na
  // página do destino: refeito a partir das linhas das listas desta página (os mesmos data-*), com os filtros da
  // busca (aeroporto, teto de pontos e mês), o modo (só ida ou ida e volta) e a duração. Ida e volta: o bilhete da
  // vitrine ou a soma da ida com a volta para o mesmo aeroporto (até data-max-dias dias depois). Tocar numa data
  // mostra as opções mais baratas dela, com a hora vista e o link de cada trecho.
  const calBox = document.querySelector('[data-calendario]');
  const calendar = calBox && setupCalendar(calBox);
  function setupCalendar(box) {
    const DAY = 864e5;
    const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro',
      'outubro', 'novembro', 'dezembro'];
    const WEEK = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const pad = n => String(n).padStart(2, '0');
    const dayNum = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY;
    const weekday = iso => WEEK[new Date(dayNum(iso) * DAY).getUTCDay()];
    const longDay = iso => weekday(iso) + ', ' + +iso.slice(8) + ' de ' + MONTHS[+iso.slice(5, 7) - 1];
    const shortDay = iso => weekday(iso).slice(0, 3) + ' ' + iso.slice(8) + '/' + iso.slice(5, 7);
    const days = n => plural(n, 'dia', 'dias');
    const make = (tag, cls, text) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      return el;
    };
    const rows = groups.flatMap(g => g.rows);
    const idas = rows.filter(r => !r.dataset.base && r.dataset.tipo === 'ida');
    const tickets = rows.filter(r => r.dataset.tipo === 'ida-volta');
    const backs = rows.filter(r => r.dataset.base);
    const departures = [...idas, ...tickets].map(r => r.dataset.data).sort();
    const months = [];
    for (let y = +departures[0].slice(0, 4), m = +departures[0].slice(5, 7); y + '-' + pad(m) <= departures.at(-1);) {
      months.push(y + '-' + pad(m));
      [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
    }
    const shorts = months.map(k => MONTHS[+k.slice(5) - 1].slice(0, 3));
    const monthLabel = (k, i) => shorts[i] + (shorts.indexOf(shorts[i]) !== shorts.lastIndexOf(shorts[i])
      ? '/' + k.slice(2, 4) : '');
    const st = { mode: box.dataset.modo, dur: '', day: null, dia: '', mes: '' };
    const maxSum = +box.dataset.maxDias || 30;
    const controls = box.querySelector('[data-cal-controles]');
    const durBox = box.querySelector('[data-cal-duracao]');
    const durSelect = durBox?.querySelector('select');
    const radios = all('input[name="cal-modo"]', box);
    const note = box.querySelector('[data-cal-nota]');
    const nav = box.querySelector('[data-cal-meses]');
    const grid = box.querySelector('[data-cal-grade]');
    const detail = box.querySelector('[data-cal-detalhe]');
    let filters = {};
    if (controls) controls.hidden = false;
    for (const r of radios) r.onchange = () => { st.mode = r.value; draw(); };
    if (durSelect) durSelect.onchange = () => { st.dur = durSelect.value; draw(); };
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    // Rola os quadros até o mês k, se ele não estiver inteiro à vista (no computador cabem 2 ou 3 meses).
    const showMonth = (k, smooth) => {
      const q = grid.querySelector('#cal-' + k);
      if (!q || (q.offsetLeft >= grid.scrollLeft - 1
        && q.offsetLeft + q.offsetWidth <= grid.scrollLeft + grid.clientWidth + 1)) return;
      grid.scrollTo({ left: q.offsetLeft, behavior: smooth && !calm.matches ? 'smooth' : 'auto' });
    };
    // As opções de cada data com os filtros, da mais barata para a mais cara (e a viagem mais curta no empate).
    function options() {
      const f = filters;
      const cap = f.pontos ? +f.pontos : Infinity;
      const ok = d => (!f.saindo || f.saindo === d.origem) && (!f.mes || d.data.startsWith(f.mes));
      const out = [];
      if (st.mode === 'ida') {
        for (const r of idas) {
          if (ok(r.dataset) && +r.dataset.pontos <= cap) out.push({ day: r.dataset.data, total: +r.dataset.pontos, dur: 0, ida: r });
        }
      } else {
        const [lo, hi] = st.dur ? st.dur.split('-').map((v, i) => (v ? +v : i ? Infinity : 1)) : [1, Infinity];
        for (const r of tickets) {
          const d = r.dataset, dur = dayNum(d.volta) - dayNum(d.data);
          if (ok(d) && +d.pontos <= cap && dur >= lo && dur <= hi) out.push({ day: d.data, total: +d.pontos, dur, ida: r, ticket: true });
        }
        for (const r of idas) {
          const d = r.dataset;
          if (!ok(d)) continue;
          for (const v of backs) {
            const dur = dayNum(v.dataset.data) - dayNum(d.data), total = +d.pontos + +v.dataset.pontos;
            if (v.dataset.base === d.origem && dur >= lo && dur <= Math.min(hi, maxSum) && total <= cap) {
              out.push({ day: d.data, total, dur, ida: r, volta: v });
            }
          }
        }
      }
      return out.sort((a, b) => a.total - b.total || a.dur - b.dur || a.ida.dataset.origem.localeCompare(b.ida.dataset.origem));
    }
    function draw() {
      const byDay = new Map();
      for (const o of options()) {
        if (!byDay.has(o.day)) byDay.set(o.day, []);
        byDay.get(o.day).push(o);
      }
      // Verde: o menor preço e o terço das datas mais baratas (por posição; site_publico.faixas).
      const prices = [...byDay.values()].map(l => l[0].total).sort((a, b) => a - b);
      const min = prices[0], cut = prices[Math.floor((prices.length - 1) / 3)];
      const monthMin = new Map();
      for (const [iso, l] of byDay) monthMin.set(iso.slice(0, 7), Math.min(monthMin.get(iso.slice(0, 7)) ?? Infinity, l[0].total));
      const iv = st.mode === 'ida-volta';
      for (const r of radios) r.checked = r.value === st.mode;
      if (durBox) {
        durBox.hidden = !iv;
        durSelect.value = st.dur;  // o navegador pode repor outra escolha ao recarregar a página
      }
      const searching = filters.saindo || filters.pontos || filters.mes;
      note.textContent = (iv ? (idas.length && backs.length
        ? 'O menor total de ida e volta em pontos de cada data de partida para ' + box.dataset.nome + ': o bilhete '
          + 'de ida e volta ou a ida mais a volta pelo mesmo aeroporto (até ' + maxSum + ' dias). Embaixo, os dias '
          + 'de viagem.'
        : 'O menor preço ida e volta em pontos de cada data de partida para ' + box.dataset.nome
          + ', entre as ofertas desta página, com os dias de viagem embaixo.')
        : 'O menor preço só ida em pontos de cada data de partida para ' + box.dataset.nome
          + ', entre as ofertas desta página.')
        + (byDay.size ? (searching ? ' Com os filtros da busca.' : '') + ' Toque numa data para ver as opções.'
          : ' Nenhuma data com esses filtros' + (iv && st.dur ? ' e essa duração' : '') + '.');
      nav.replaceChildren(...months.map((k, i) => {
        const a = make('a', '', monthLabel(k, i) + ' ');
        const best = monthMin.get(k);
        a.href = '#cal-' + k;
        a.dataset.calMes = k;
        a.title = MONTHS[+k.slice(5) - 1].replace(/^./, c => c.toUpperCase()) + ' de ' + k.slice(0, 4);
        a.append(make('b', '', best ? fmt(best) : '–'));
        if (filters.mes === k) a.setAttribute('aria-current', 'true');
        a.onclick = e => { e.preventDefault(); showMonth(k, true); };
        return a;
      }));
      const left = grid.scrollLeft;
      grid.replaceChildren(...months.map(k => {
        const wrap = make('div', 'cal-quadro');
        const table = make('table', 'cal-mes');
        const y = +k.slice(0, 4), m = +k.slice(5);
        wrap.id = 'cal-' + k;
        table.createCaption().append(MONTHS[m - 1].replace(/^./, c => c.toUpperCase()) + ' de ' + y,
          make('span', 'sr', ', menor preço ' + (iv ? 'ida e volta' : 'só ida') + ' em pontos de cada data'));
        const head = table.createTHead().insertRow();
        WEEK.forEach(w => {
          const th = make('th', '', w.slice(0, 3));
          th.scope = 'col';
          th.abbr = w;
          head.append(th);
        });
        const body = table.createTBody();
        const cells = Array.from({ length: new Date(Date.UTC(y, m - 1, 1)).getUTCDay() }, () => make('td'));
        for (let d = 1, n = new Date(Date.UTC(y, m, 0)).getUTCDate(); d <= n; d++) {
          const iso = k + '-' + pad(d), list = byDay.get(iso), td = make('td');
          cells.push(td);
          if (!list) {
            if (iso < box.dataset.hoje) td.className = 'passou';
            td.append(make('span', 'cal-n', d));
            continue;
          }
          const best = list[0], chosen = iso === st.day;
          const b = make('button');
          td.className = 'tem' + (best.total === min ? ' menor' : best.total <= cut ? ' barato' : '') + (chosen ? ' escolhido' : '');
          b.type = 'button';
          b.dataset.dia = iso;
          b.setAttribute('aria-pressed', chosen);
          b.setAttribute('aria-label', longDay(iso) + ': ' + fmt(best.total) + ' pontos '
            + (iv ? 'ida e volta, ' + days(best.dur) + ' de viagem' : 'só ida')
            + (best.total === min ? ', o menor preço' : '') + ', ' + plural(list.length, 'opção', 'opções'));
          b.append(make('span', 'cal-n', d), make('b', '', fmt(best.total)));
          if (iv) b.append(make('small', '', days(best.dur)));
          b.onclick = () => {
            st.day = chosen ? null : iso;
            draw();
            showMonth(k);
            grid.querySelector('[data-dia="' + iso + '"]')?.focus({ preventScroll: true });
            if (st.day) detail.scrollIntoView({ block: 'nearest' });
          };
          td.append(b);
        }
        while (cells.length % 7) cells.push(make('td'));
        for (let i = 0; i < cells.length; i += 7) body.insertRow().append(...cells.slice(i, i + 7));
        wrap.append(table);
        return wrap;
      }));
      grid.scrollLeft = left;
      drawDetail(byDay.get(st.day), iv);
    }
    // As opções da data tocada (as 3 mais baratas), com a hora vista e o link de cada trecho (os das linhas da lista).
    function drawDetail(list, iv) {
      detail.replaceChildren();
      detail.hidden = !list;
      if (!list) return;
      const iso = st.day;
      detail.append(make('h3', '', longDay(iso).replace(/^./, c => c.toUpperCase()) + ' de ' + iso.slice(0, 4) + ': '
        + plural(list.length, 'opção', 'opções') + (list.length > 3 ? ' (as 3 mais baratas)' : '')));
      const ul = make('ul');
      for (const o of list.slice(0, 3)) {
        const li = make('li');
        const d = o.ida.dataset;
        const total = make('span', 'total');
        total.append(make('b', '', fmt(o.total)), ' pts');
        if (o.volta) total.append(' no total (' + fmt(d.pontos) + ' + ' + fmt(o.volta.dataset.pontos) + ')');
        const route = make('span', '', d.origem + ' → ' + d.destino + (o.volta
          ? ', volta ' + shortDay(o.volta.dataset.data) + ' (' + days(o.dur) + ')'
          : o.ticket ? ', ida e volta, volta ' + shortDay(d.volta) + ' (' + days(o.dur) + ')' : ', só ida'));
        li.append(total, route);
        [o.ida, o.volta].filter(Boolean).forEach((row, i, legs) => {
          const time = row.querySelector('time.visto');
          const age = make('span', 'visto', (legs.length > 1 ? (i ? 'volta: ' : 'ida: ') : '')
            + (row.querySelector('[data-idade]')?.textContent || ''));
          if (time) age.title = time.title || time.textContent;
          const link = row.querySelector('a.cia')?.cloneNode(true);
          if (link && legs.length > 1) link.textContent = link.textContent.replace(/^ver /, i ? 'ver a volta ' : 'ver a ida ');
          li.append(age);
          if (link) li.append(link);
        });
        ul.append(li);
      }
      detail.append(ul);
      if (form.elements.dia) {
        const p = make('p');
        const a = make('a', '', 'Ver na lista as ofertas com partida em ' + iso.slice(8) + '/' + iso.slice(5, 7) + '\u00a0→');
        a.href = '#dia=' + iso;
        a.onclick = e => {
          e.preventDefault();
          form.elements.dia.value = iso;
          apply();
          groups.find(g => !g.box.hidden)?.box.scrollIntoView({ block: 'start' });
        };
        p.append(a);
        detail.append(p);
      }
      if (iv && list.some(o => o.volta)) {
        detail.append(make('p', 'conferir', 'Ida e volta em dois bilhetes só ida: confira os dois trechos no site da '
          + 'companhia (cada preço foi visto numa hora).'));
      }
    }
    return {
      render(f) {
        filters = f;
        // "Partida em" da busca: mostra as opções dessa data e o quadro do mês dela; o mês da busca: o quadro dele.
        const dia = f.dia || '', mes = f.mes || '';
        const newDay = dia !== st.dia, newMonth = mes !== st.mes;
        st.dia = dia;
        st.mes = mes;
        if (newDay && dia) st.day = dia;
        draw();
        if (newDay && dia) showMonth(dia.slice(0, 7));
        else if (newMonth && mes) showMonth(mes);
      },
    };
  }
  function render() {
    const filters = Object.fromEntries(state);
    calendar?.render(filters);
    const searching = where && searchKeys.some(k => filters[k]);
    if (where) {
      where.hidden = !searching;
      if (highlights) highlights.hidden = searching;
    }
    renderGroups(filters);
    if (searching) renderWhere(filters);
    const choices = [];
    for (const el of fields) {
      const v = state.get(el.name);
      if (!v || (el.name === 'ordem' && v === 'pontos') || (el.name === 'noite' && v === 'todos')) continue;
      const option = el.options && [...el.options].find(o => o.value === v);
      const date = v.split('-').reverse().join('/');
      choices.push(option?.dataset.chip || option?.text || (el.name === 'pontos' ? 'Até ' + (+v).toLocaleString('pt-BR') + ' pts'
        : (el.name === 'volta' ? 'Volta ' : 'Partida ') + date));
    }
    count.textContent = choices.join(' · ');
    alertLink(filters);
  }
  // "Me avise neste celular" (alertas no celular, 04/12/2026): a página dos alertas com a busca escolhida (o aeroporto,
  // o destino, o mês e o teto) e o que a página fixa (data-alerta-*: o aeroporto, o destino ou o mês da página).
  const meAvise = document.querySelector('[data-me-avise]');
  if (meAvise) meAvise.textContent = 'Me avise neste ' + (matchMedia('(pointer: coarse)').matches ? 'celular' : 'computador');
  function alertLink(f) {
    if (!meAvise) return;
    const fixed = meAvise.dataset;
    const params = new URLSearchParams();
    const set = (k, v) => { if (v) params.set(k, v); };
    set('origem', f.saindo || fixed.alertaOrigem);
    set('destino', f.destino || fixed.alertaDestino);
    set('mes', f.mes || fixed.alertaMes);
    set('teto', f.pontos);
    const hash = params.toString();
    meAvise.href = meAvise.getAttribute('href').split('#')[0] + (hash ? '#' + hash : '');
    meAvise.hidden = false;
  }
  // Ordena registros do HTML, dentro de cada grupo.
  function renderGroups(filters) {
    let total = 0, visible = 0, backs = 0;
    const byDate = filters.ordem === 'data';
    const view = novasGroup && novasView(filters);
    if (view) {
      const fresh = view.missing.filter(k => !novas.pending.has(k));
      if (fresh.length) Promise.all(fresh.map(loadPage)).then(render);
      // Na 1ª página, os links "1 2 3" valem só para a lista sem busca e com as 100 dela.
      if (pager) pager.hidden = isSearch(state) || novasGroup.limit > novas.n;
    }
    for (const g of groups) {
      const rows = g.rows.filter(row => matches(row.dataset, filters)).sort((a, b) => {
        const price = +a.dataset.pontos - +b.dataset.pontos;
        const date = a.dataset.data.localeCompare(b.dataset.data);
        return (byDate ? date || price : price || date) ||
          (a.dataset.volta || '').localeCompare(b.dataset.volta || '');
      });
      const shown = rows.slice(0, g.limit);
      const keep = new Set(shown);
      for (const row of g.rows) row.hidden = !keep.has(row);
      const current = [...g.list.children].filter(row => !row.hidden);
      if (shown.some((row, i) => row !== current[i])) g.list.append(...shown);
      const size = g === novasGroup ? view.count : rows.length;
      g.box.hidden = !rows.length;
      g.more.hidden = shown.length >= size;
      total += size;
      visible += shown.length;
      backs += rows.filter(row => row.dataset.base).length;
    }
    // Na página do destino, as voltas para São Paulo e Campinas contam à parte: a busca da inicial conta só as idas
    // ("2 opções" lá; "4 opções (2 de ida e 2 de volta)" aqui).
    const split = backs && backs < total ? ' (' + (total - backs) + ' de ida e ' + backs + ' de volta)' : '';
    status.textContent = total ? (visible < total ? visible + ' de ' : '') + total + (total === 1 ? ' opção' : ' opções')
      + split + '.' : 'Nenhuma opção. Ajuste ou limpe os filtros.';
    if (view?.missing.length) {
      status.textContent = visible ? status.textContent + ' Abrindo mais páginas das novas…'
        : 'Buscando em todas as páginas das novas…';
    } else if (view?.failed.length) {
      // Sem internet (ou a página saiu do ar com a rodada nova): mostra o que abriu e os links das que faltaram.
      status.append(' Não deu para abrir ' + (view.failed.length === 1 ? 'a página ' : 'as páginas '));
      view.failed.forEach((k, i) => {
        const a = document.createElement('a');
        a.href = pageUrl(k).href;
        a.textContent = String(k + 1);
        status.append(i ? (i === view.failed.length - 1 ? ' e ' : ', ') : '', a);
      });
      status.append(' das novas agora.');
    }
  }
  // O que a página já mostra sem escolher nada não vai para o endereço: a ordem por pontos e o "Após as 17h".
  const isDefault = (k, v) => (k === 'ordem' && v === 'pontos') || (k === 'noite' && v === '1');
  // O endereço (#...) da busca: os filtros escolhidos e, com `more`, quantas linhas cada grupo mostra.
  function hashOf(more) {
    const params = new URLSearchParams(state);
    for (const [k, v] of state) if (!v || isDefault(k, v)) params.delete(k);
    if (more) for (const g of groups) if (g.limit > batch) params.set('mais.' + g.box.dataset.grupo, g.limit);
    return params.toString();
  }
  function save(replace = false) {
    const hash = hashOf(true);
    if (hash !== location.hash.slice(1)) {
      history[replace ? 'replaceState' : 'pushState'](null, '', hash ? '#' + hash : location.href.split('#')[0]);
    }
  }
  function apply() {
    const cap = form.elements.pontos;
    if (cap.value) cap.value = cap.value.replaceAll('.', '');
    state = new URLSearchParams(new FormData(form));
    for (const g of groups) g.limit = batch;
    // Nas páginas 2 em diante das novas, a busca (sobre todas) é feita na 1ª; esta continua sem filtro no Voltar.
    if (firstPage && isSearch(state)) {
      location.assign(new URL(firstPage, location.href).href.split('#')[0] + '#' + hashOf(false));
      return;
    }
    if (novasGroup) for (const k of novas.failed) { novas.failed.delete(k); novas.pending.delete(k); }
    // "Já sei para onde quero ir": a página do destino, com os filtros. A inicial guarda a busca sem o destino
    // (o Voltar mostra para onde dá para ir com os mesmos filtros, sem voltar para o destino de novo).
    const target = destinationTarget(Object.fromEntries(state));
    if (target) {
      state.delete('destino');
      save(true);
      location.assign(target);
      return;
    }
    save();
    render();
    status.focus();
  }
  form.onsubmit = e => { e.preventDefault(); apply(); };
  form.querySelector('[data-limpar]').onclick = () => { form.reset(); apply(); };
  for (const g of groups) g.more.onclick = async () => {
    const old = new Set(g.rows.filter(row => !row.hidden));
    g.limit = Math.min(capOf(g), g.limit + batch);
    save();
    render();
    if (g === novasGroup && novas.pending.size) {  // espera as páginas das novas que o render pediu
      await Promise.all(novas.pending.values());
      render();
    }
    [...g.list.children].find(row => !row.hidden && !old.has(row))?.focus();
  };
  function restore() {
    readHash();
    // Link com busca para uma página 2 em diante das novas: a busca é feita na 1ª, sobre todas.
    if (firstPage && isSearch(state)) {
      location.replace(new URL(firstPage + location.hash, location.href).href);
      return;
    }
    // Link da inicial com destino (#destino=LIS&pontos=...): vai direto para a página dele, se houver opção.
    const destination = destinationTarget(Object.fromEntries(state));
    if (destination) {
      location.replace(destination);
      return;
    }
    render();
    // O bilhete leva à linha da oferta (#destaque): sem filtro ela está na lista; centraliza e foca.
    const target = location.hash === '#destaque' && document.getElementById('destaque');
    if (target && !target.hidden) {
      target.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    }
  }
  window.addEventListener('hashchange', restore);
  // Voltar para uma página guardada pelo navegador (bfcache): ela volta como estava ao sair (na inicial, com o
  // destino ainda escolhido); refaz a busca com o endereço de agora.
  window.addEventListener('pageshow', e => { if (e.persisted) restore(); });
  restore();
  document.documentElement.classList.add('pronto');

  // Compartilhar a busca (etapa 5 da avaliação do ChatGPT, 04/12/2026): o endereço da página com os filtros (sem o
  // "Mostrar mais"), que abre a mesma busca. No celular, a janela de compartilhar do aparelho (WhatsApp etc.); no
  // computador, copia o link e avisa na linha das opções.
  const share = document.querySelector('[data-compartilhar]');
  if (share) {
    share.hidden = false;
    share.onclick = async () => {
      const hash = hashOf(false);
      const url = location.href.split('#')[0] + (hash ? '#' + hash : '');
      const what = document.querySelector('h1')?.textContent.trim() || document.title;
      const text = count.textContent ? what + ': ' + count.textContent : what;
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
          await navigator.share({ title: document.title, text, url });
          return;
        } catch (e) {
          if (e.name === 'AbortError') return;  // fechou a janela sem escolher
        }
      }
      const done = ' Link da busca copiado: é só colar.';
      try {
        await navigator.clipboard.writeText(url);
        status.textContent = status.textContent.replace(done, '') + done;
      } catch {
        window.prompt('Copie o link da busca:', url);
      }
    };
  }

  // "Instale o app Seu Voo" (pedido do usuário, 03/12/2026, como o Seu Lazer; "no android e no iphone" e "no pc
  // também"): no Android e no computador (Chrome, Edge, Samsung Internet), "Instalar" abre a janela de instalar do
  // próprio navegador; no iPhone (e no iPad), que não tem essa janela, o botão explica como pôr na Tela de Início.
  // Cartão fixo embaixo (não empurra a página). Não aparece com o app aberto, e o "×" esconde por 30 dias neste
  // aparelho.
  function installCard() {
    const key = 'seuvoo:instalar-fechado';
    const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let closed = false;
    try { closed = Date.now() - (+localStorage.getItem(key) || 0) < 30 * 864e5; } catch { /* sem armazenamento */ }
    let ask = null, card = null;
    function hide() {
      if (card) card.hidden = true;
      document.body.style.paddingBottom = '';
    }
    function show() {
      if (installed || closed || !(ask || iphone)) return hide();
      if (!card) {
        const icon = new URL('icone-192.png', document.querySelector('link[rel="manifest"]')?.href || location.href);
        card = document.createElement('aside');
        card.className = 'instalar';
        card.setAttribute('aria-label', 'Instalar o aplicativo Seu Voo');
        card.innerHTML = '<div class="instalar-linha"><img alt="" width="40" height="40">'
          + '<p class="instalar-texto"><strong>Instale o app Seu Voo</strong>'
          + '<small>Abra com um toque, direto da tela inicial</small></p>'
          + '<button type="button" class="instalar-botao">Instalar</button>'
          + '<button type="button" class="instalar-fechar" aria-label="Agora não" title="Agora não">×</button></div>'
          + '<p class="instalar-iphone" hidden>No iPhone: toque em <strong>Compartilhar</strong> (o quadrado com a '
          + 'seta para cima; no Safari pode estar no menu <strong>⋯</strong>) e depois em <strong>Adicionar à Tela '
          + 'de Início</strong>.</p>';
        card.querySelector('img').src = icon.href;
        const help = card.querySelector('.instalar-iphone');
        card.querySelector('.instalar-botao').onclick = async () => {
          if (!ask) {
            help.hidden = !help.hidden;
            return fit();
          }
          const a = ask;
          ask = null;
          await a.prompt();
          await a.userChoice.catch(() => null);
          show();
        };
        card.querySelector('.instalar-fechar').onclick = () => {
          try { localStorage.setItem(key, String(Date.now())); } catch { /* some só desta vez */ }
          closed = true;
          hide();
        };
        document.body.append(card);
      }
      card.hidden = false;
      fit();
    }
    // O fim da página continua à vista: o espaço do cartão embaixo.
    function fit() { document.body.style.paddingBottom = card.offsetHeight + 24 + 'px'; }
    window.addEventListener('resize', () => { if (card && !card.hidden) fit(); });
    // Sem a faixa automática do Chrome: o botão é o do cartão.
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; show(); });
    window.addEventListener('appinstalled', () => { ask = null; hide(); });
    show();
  }
})();
