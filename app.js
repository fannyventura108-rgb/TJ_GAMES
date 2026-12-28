
(() => {
  const $ = s => document.querySelector(s);
  const money = n => (Number(n) || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
  const now = () => new Date().toISOString();

  const AUTHORIZED_EMAIL = 'tj.gamer2812@gmail.com';

  const cfg =
    typeof window.TJ_SUPABASE_URL === 'string' &&
    /^https:\/\//.test(window.TJ_SUPABASE_URL) &&
    typeof window.TJ_SUPABASE_ANON_KEY === 'string' &&
    window.TJ_SUPABASE_ANON_KEY.length > 20 &&
    window.supabase?.createClient;

  const sb = cfg
    ? window.supabase.createClient(
        window.TJ_SUPABASE_URL,
        window.TJ_SUPABASE_ANON_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      )
    : null;

  let user = null;
  let cloud = false;
  let recoveryMode = false;
  let suppressSignOut = false;

  let state = {
    machines: Array.from({ length: 10 }, (_, i) => ({
      id: crypto.randomUUID(),
      name: `PC ${String(i + 1).padStart(2, '0')}`,
      active: true
    })),
    clients: [],
    sessions: [],
    rate: 5
  };

  let timer = null;
  let saveQueue = Promise.resolve();
  let localRevision = 0;
  let savedRevision = 0;
  let realtimeChannel = null;
  let activatingUser = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  // =========================================
  // RECUPERAÇÃO DE SENHA
  // =========================================

  function recoveryScreen() {
    recoveryMode = true;

    $('#app').innerHTML = `
      <main class="auth">
        <div class="logo">TJ <b>GAMES</b></div>
        <p class="muted">CENTRAL DE CONTROLE • LAN HOUSE</p>

        <h1>Nova senha</h1>

        <p class="muted">
          Cadastre uma nova senha para acessar o sistema.
        </p>

        <form id="recoveryForm">
          <label>Nova senha</label>
          <input
            type="password"
            name="password"
            required
            minlength="6"
            autocomplete="new-password"
            placeholder="Digite sua nova senha"
          >

          <label>Confirme a nova senha</label>
          <input
            type="password"
            name="confirmPassword"
            required
            minlength="6"
            autocomplete="new-password"
            placeholder="Digite novamente a senha"
          >

          <button type="submit">Salvar nova senha</button>
        </form>

        <p id="recoveryMsg" class="muted" hidden></p>
      </main>
    `;

    $('#recoveryForm').onsubmit = async e => {
      e.preventDefault();

      const form = e.target;
      const password = new FormData(form).get('password');
      const confirmation = new FormData(form).get('confirmPassword');
      const msg = $('#recoveryMsg');
      const btn = form.querySelector('button');

      msg.hidden = true;
      msg.textContent = '';

      if (password.length < 6) {
        msg.hidden = false;
        msg.textContent = 'A senha precisa ter pelo menos 6 caracteres.';
        return;
      }

      if (password !== confirmation) {
        msg.hidden = false;
        msg.textContent = 'As senhas não são iguais. Confira e tente novamente.';
        return;
      }

      if (!sb) {
        msg.hidden = false;
        msg.textContent = 'Não foi possível conectar ao sistema.';
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Salvando...';

      try {
        const { error } = await sb.auth.updateUser({
          password: password
        });

        if (error) throw error;

        recoveryMode = false;
        suppressSignOut = true;

        recoverySuccessScreen();

        await sb.auth.signOut();

        user = null;
        cloud = false;
        activatingUser = null;

      } catch (error) {
        console.error('Erro ao atualizar senha:', error);

        msg.hidden = false;

        if (
          error.message?.toLowerCase().includes('session') ||
          error.message?.toLowerCase().includes('token')
        ) {
          msg.textContent =
            'O link de recuperação expirou ou já foi utilizado. Solicite um novo e-mail de recuperação.';
        } else {
          msg.textContent =
            'Não foi possível alterar a senha. Verifique o link e tente novamente.';
        }

        btn.disabled = false;
        btn.textContent = 'Salvar nova senha';
      }
    };
  }

  function recoverySuccessScreen() {
    $('#app').innerHTML = `
      <main class="auth">
        <div class="logo">TJ <b>GAMES</b></div>

        <h1>Senha alterada!</h1>

        <p class="muted">
          Sua nova senha foi cadastrada com sucesso.
          Agora você já pode acessar o sistema.
        </p>

        <button id="backToLogin">
          Voltar para o acesso
        </button>
      </main>
    `;

    $('#backToLogin').onclick = () => {
      authScreen();
    };
  }

  // =========================================
  // ARMAZENAMENTO E SINCRONIZAÇÃO
  // =========================================

  function persist() {
    localStorage.setItem('tj-games-state', JSON.stringify(state));
    localRevision++;

    if (sb && user) queueCloudSave();
  }

  function queueCloudSave() {
    const revision = localRevision;
    const snapshot = JSON.parse(JSON.stringify(state));
    const owner = user?.id;

    if (!owner) return;

    saveQueue = saveQueue.catch(() => {}).then(async () => {
      if (!user || user.id !== owner) return;

      const { error } = await sb
        .from('app_state')
        .upsert(
          {
            owner_id: owner,
            data: snapshot,
            updated_at: now()
          },
          { onConflict: 'owner_id' }
        );

      if (error) {
        console.error('Falha ao sincronizar:', error);
        showSyncError(
          'Não foi possível sincronizar. Verifique sua conexão e tente novamente.'
        );
        return;
      }

      savedRevision = Math.max(savedRevision, revision);

      if (localRevision > savedRevision) {
        queueCloudSave();
      } else {
        showSyncStatus();
      }
    });
  }

  function showSyncError(message) {
    const el = document.querySelector('.sidefoot');

    if (el) {
      el.innerHTML = `
        <span class="dot" style="background:#ffbd59"></span>
        ${esc(message)}
        <button id="logout" class="ghost">Sair</button>
      `;
    }

    $('#logout')?.addEventListener('click', async () => {
      await sb?.auth.signOut();
    });
  }

  function showSyncStatus() {
    const el = document.querySelector('.sidefoot');

    if (el) {
      el.innerHTML = `
        <span class="dot"></span>
        Sincronização online
        <button id="logout" class="ghost">Sair</button>
      `;
    }

    $('#logout')?.addEventListener('click', async () => {
      await sb?.auth.signOut();
    });
  }

  async function loadCloud() {
    const { data, error } = await sb
      .from('app_state')
      .select('data')
      .eq('owner_id', user.id)
      .maybeSingle();

    if (error) throw error;

    if (data?.data && typeof data.data === 'object') {
      state = { ...state, ...data.data };

      state.machines = Array.isArray(state.machines)
        ? state.machines
        : [];

      state.clients = Array.isArray(state.clients)
        ? state.clients
        : [];

      state.sessions = Array.isArray(state.sessions)
        ? state.sessions
        : [];

      state.rate = Number.isFinite(Number(state.rate))
        ? Number(state.rate)
        : 5;

    } else {
      try {
        const local = JSON.parse(
          localStorage.getItem('tj-games-state') || 'null'
        );

        if (local && typeof local === 'object') {
          state = { ...state, ...local };
        }
      } catch {}

      localRevision++;
      queueCloudSave();
    }

    localStorage.setItem('tj-games-state', JSON.stringify(state));

    if (realtimeChannel) {
      await sb.removeChannel(realtimeChannel);
    }

    realtimeChannel = sb
      .channel(`tj-state-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_state',
          filter: `owner_id=eq.${user.id}`
        },
        payload => {
          if (payload.new?.data && localRevision <= savedRevision) {
            state = { ...state, ...payload.new.data };
            localStorage.setItem(
              'tj-games-state',
              JSON.stringify(state)
            );
            render();
          }
        }
      )
      .subscribe();
  }

  // =========================================
  // TELA DE LOGIN
  // =========================================

  function authScreen() {
    recoveryMode = false;

    const fixedEmail = AUTHORIZED_EMAIL;

    $('#app').innerHTML = `
      <main class="auth">
        <div class="logo">TJ <b>GAMES</b></div>
        <p class="muted">CENTRAL DE CONTROLE • LAN HOUSE</p>

        <h1>Acesso restrito</h1>

        <form id="auth">
          <label>E-mail autorizado</label>

          <input
            type="email"
            name="email"
            value="${fixedEmail}"
            readonly
          >

          <label>Senha</label>

          <input
            type="password"
            name="password"
            required
            autocomplete="current-password"
            placeholder="Digite sua senha"
          >

          <button type="submit">Desbloquear sistema</button>
        </form>

        <p id="authmsg" class="muted" hidden></p>
      </main>
    `;

    $('#auth').onsubmit = async e => {
      e.preventDefault();

      const password = new FormData(e.target).get('password');
      const msg = $('#authmsg');
      const btn = e.target.querySelector('button');

      msg.hidden = true;
      msg.textContent = '';

      if (!sb) {
        msg.hidden = false;
        msg.textContent = 'Não foi possível verificar a senha.';
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Verificando...';

      try {
        const { data, error } = await sb.auth.signInWithPassword({
          email: fixedEmail,
          password
        });

        if (error) throw error;

        if (
          data.user?.email?.toLowerCase() !== AUTHORIZED_EMAIL
        ) {
          await sb.auth.signOut();
          throw new Error('Invalid login credentials');
        }

        msg.hidden = false;
        msg.textContent = 'Senha correta';

        await activate(data.session);

      } catch (error) {
        msg.hidden = false;

        msg.textContent =
          error.message === 'Invalid login credentials'
            ? 'Senha incorreta'
            : 'Não foi possível verificar a senha.';

        btn.disabled = false;
        btn.textContent = 'Desbloquear sistema';
      }
    };
  }

  // =========================================
  // MENU E ESTRUTURA DO PAINEL
  // =========================================

  function nav(active) {
    return `
      <aside class="side">
        <div class="logo">TJ <b>GAMES</b></div>
        <small>GAME CENTER MANAGEMENT</small>

        <nav>
          ${[
            ['home', 'Visão geral', '⌂'],
            ['pcs', 'Computadores', '▦'],
            ['cash', 'Caixa', '＄'],
            ['reports', 'Relatórios', '▤'],
            ['settings', 'Configurações', '⚙']
          ].map(([id, title, icon]) => `
            <button
              class="nav ${active === id ? 'selected' : ''}"
              data-page="${id}"
            >
              <i>${icon}</i>${title}
            </button>
          `).join('')}
        </nav>

        <div class="sidefoot">
          <span class="dot"></span>
          ${cloud ? 'Sincronização online' : 'Dados neste dispositivo'}
          <button id="logout" class="ghost">Sair</button>
        </div>
      </aside>
    `;
  }

  function shell(page, body) {
    $('#app').innerHTML = `
      ${nav(page)}

      <main class="main">
        <header>
          <div>
            <small>PAINEL ADMINISTRATIVO</small>
            <h1>
              ${({
                home: 'Visão geral',
                pcs: 'Computadores',
                cash: 'Caixa',
                reports: 'Relatórios',
                settings: 'Configurações'
              })[page]}
            </h1>
          </div>

          <div class="date">
            ${new Date().toLocaleDateString('pt-BR', {
              dateStyle: 'full'
            })}
          </div>
        </header>

        ${body}
      </main>
    `;

    document.querySelectorAll('[data-page]').forEach(b => {
      b.onclick = () => render(b.dataset.page);
    });

    $('#logout').onclick = async () => {
      if (sb) await sb.auth.signOut();

      user = null;
      authScreen();
    };
  }

  // =========================================
  // FUNÇÕES DAS SESSÕES
  // =========================================

  function elapsed(s) {
    return Math.max(
      0,
      Math.floor((Date.now() - new Date(s.startedAt)) / 1000)
    );
  }

  function total(s) {
    return elapsed(s) / 3600 * s.rate;
  }

  function clientName(session) {
    return (
      session?.clientName ||
      state.clients.find(c => c.id === session?.clientId)?.name ||
      'Cliente avulso'
    );
  }

  function historyTable(rows) {
    return `
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Computador</th>
              <th>Início</th>
              <th>Valor</th>
              <th>Status</th>
              <th>Ação</th>
            </tr>
          </thead>

          <tbody>
            ${rows.map(s => `
              <tr>
                <td>${esc(clientName(s))}</td>

                <td>
                  ${esc(
                    state.machines.find(m => m.id === s.machineId)?.name || '—'
                  )}
                </td>

                <td>${new Date(s.startedAt).toLocaleString('pt-BR')}</td>

                <td>${money(s.end ? s.amount : total(s))}</td>

                <td>
                  <span class="tag ${
                    !s.end ? 'blue' : s.paid ? 'green' : 'orange'
                  }">
                    ${
                      !s.end
                        ? 'Em andamento'
                        : s.paid
                          ? 'Pago'
                          : 'Pendente'
                    }
                  </span>
                </td>

                <td>
                  ${
                    s.end && !s.paid
                      ? `<button class="smallbtn pay" data-id="${s.id}">Dar baixa</button>`
                      : s.end
                        ? '—'
                        : `<button class="smallbtn end" data-id="${s.id}">Encerrar</button>`
                  }
                </td>
              </tr>
            `).join('') || `
              <tr>
                <td colspan="6">Nenhuma sessão registrada.</td>
              </tr>
            `}
          </tbody>
        </table>
      </div>
    `;
  }

  // =========================================
  // VISÃO GERAL
  // =========================================

  function dashboard() {
    let active = state.sessions.filter(s => !s.end);
    let today = new Date().toDateString();

    let done = state.sessions.filter(
      s => s.end && new Date(s.end).toDateString() === today
    );

    let paid = done
      .filter(s => s.paid)
      .reduce((a, s) => a + s.amount, 0);

    let pending = state.sessions
      .filter(s => s.end && !s.paid)
      .reduce((a, s) => a + s.amount, 0);

    return `
      <section class="stats">
        <article>
          <small>COMPUTADORES</small>
          <strong>${state.machines.filter(m => m.active).length}</strong>
          <span>máquinas ativas</span>
        </article>

        <article>
          <small>EM UTILIZAÇÃO</small>
          <strong>${active.length}</strong>
          <span>sessões abertas</span>
        </article>

        <article>
          <small>RECEBIDO HOJE</small>
          <strong>${money(paid)}</strong>
          <span>pagamentos confirmados</span>
        </article>

        <article>
          <small>PENDÊNCIAS</small>
          <strong>${money(pending)}</strong>
          <span>aguardando pagamento</span>
        </article>
      </section>

      <section class="panel">
        <div class="heading">
          <h2>Status dos computadores</h2>
          <button class="smallbtn" data-page="pcs">
            Gerenciar PCs
          </button>
        </div>

        <div class="machinegrid">
          ${state.machines.map(m => {
            let s = active.find(x => x.machineId === m.id);

            return `
              <article class="machine ${
                s ? 'busy' : m.active ? 'free' : 'off'
              }">
                <b>${esc(m.name)}</b>

                <span>
                  ${s ? 'EM USO' : m.active ? 'LIVRE' : 'DESATIVADO'}
                </span>

                ${
                  s
                    ? `
                      <p>${esc(clientName(s))}</p>

                      <strong
                        class="live"
                        data-start="${s.startedAt}"
                        data-rate="${s.rate}"
                      >00:00:00</strong>

                      <button class="smallbtn end" data-id="${s.id}">
                        Encerrar sessão
                      </button>
                    `
                    : ''
                }
              </article>
            `;
          }).join('')}
        </div>
      </section>

      <section class="panel">
        <h2>Últimas sessões</h2>

        ${historyTable(
          state.sessions
            .slice()
            .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
            .slice(0, 8)
        )}
      </section>
    `;
  }

  // =========================================
  // RENDERIZAÇÃO DAS TELAS
  // =========================================

  function render(page = 'home') {
    let body = '';

    if (page === 'home') {
      body = dashboard();
    }

    if (page === 'pcs') {
      body = `
        <section class="panel">
          <div class="heading">
            <h2>Estações de jogo</h2>

            <form id="machineform" class="inline">
              <input
                name="name"
                placeholder="Nome do computador"
                required
              >
              <button>Adicionar PC</button>
            </form>
          </div>

          <div class="machinegrid">
            ${state.machines.map(m => {
              let s = state.sessions.find(
                x => x.machineId === m.id && !x.end
              );

              return `
                <article class="machine ${
                  s ? 'busy' : m.active ? 'free' : 'off'
                }">
                  <b>${esc(m.name)}</b>

                  <span>
                    ${s ? 'EM USO' : m.active ? 'LIVRE' : 'DESATIVADO'}
                  </span>

                  ${
                    s
                      ? `
                        <p>${esc(clientName(s))}</p>

                        <strong
                          class="live"
                          data-start="${s.startedAt}"
                          data-rate="${s.rate}"
                        >00:00:00</strong>

                        <button class="smallbtn end" data-id="${s.id}">
                          Encerrar / cobrar
                        </button>
                      `
                      : `
                        <button class="smallbtn toggle" data-id="${m.id}">
                          ${m.active ? 'Desativar' : 'Ativar'}
                        </button>

                        <button class="smallbtn start" data-id="${m.id}">
                          Iniciar sessão
                        </button>
                      `
                  }
                </article>
              `;
            }).join('')}
          </div>
        </section>
      `;
    }

    if (page === 'cash') {
      body = `
        <section class="panel">
          <h2>Movimentações e pendências</h2>

          ${historyTable(
            state.sessions
              .filter(s => s.end)
              .sort((a, b) => b.end.localeCompare(a.end))
          )}
        </section>
      `;
    }

    if (page === 'reports') {
      let totalAmount = state.sessions
        .filter(s => s.end)
        .reduce((a, s) => a + s.amount, 0);

      let received = state.sessions
        .filter(s => s.end && s.paid)
        .reduce((a, s) => a + s.amount, 0);

      body = `
        <section class="stats">
          <article>
            <small>FATURAMENTO TOTAL</small>
            <strong>${money(totalAmount)}</strong>
          </article>

          <article>
            <small>RECEBIDO</small>
            <strong>${money(received)}</strong>
          </article>

          <article>
            <small>EM ABERTO</small>
            <strong>${money(totalAmount - received)}</strong>
          </article>

          <article>
            <small>SESSÕES FINALIZADAS</small>
            <strong>${state.sessions.filter(s => s.end).length}</strong>
          </article>
        </section>

        <section class="panel">
          <div class="heading">
            <h2>Histórico completo</h2>

            <button class="smallbtn" onclick="print()">
              Imprimir relatório
            </button>
          </div>

          ${historyTable(
            state.sessions
              .slice()
              .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
          )}
        </section>
      `;
    }

    if (page === 'settings') {
      body = `
        <section class="panel narrow">
          <h2>Configurações da Lan House</h2>

          <label>
            Nome do estabelecimento
            <input value="TJ Games" disabled>
          </label>

          <label>
            Valor por hora (R$)
            <input
              id="rate"
              type="number"
              min="0"
              step="0.5"
              value="${state.rate}"
            >
          </label>

          <button id="saveRate">Salvar configurações</button>

          <p class="muted">
            A cobrança é proporcional ao tempo utilizado.
            O cronômetro continua sendo calculado pelo horário de início,
            mesmo que a página seja fechada.
          </p>
        </section>
      `;
    }

    shell(page, body);
    bind(page);
    tick();
  }

  // =========================================
  // AÇÕES DOS BOTÕES
  // =========================================

  function bind(page) {
    document.querySelectorAll('.smallbtn[data-page]').forEach(b => {
      b.onclick = () => render(b.dataset.page);
    });

    $('#machineform')?.addEventListener('submit', e => {
      e.preventDefault();

      let name = new FormData(e.target).get('name').trim();

      if (
        name &&
        !state.machines.some(
          m => m.name.toLowerCase() === name.toLowerCase()
        )
      ) {
        state.machines.push({
          id: crypto.randomUUID(),
          name,
          active: true
        });

        persist();
        render('pcs');
      }
    });

    document.querySelectorAll('.toggle').forEach(b => {
      b.onclick = () => {
        let m = state.machines.find(x => x.id === b.dataset.id);

        m.active = !m.active;

        persist();
        render(page);
      };
    });

    document.querySelectorAll('.start').forEach(b => {
      b.onclick = () => {
        let machineId = b.dataset.id;

        let active = state.sessions.find(
          s => s.machineId === machineId && !s.end
        );

        if (active) return;

        let name =
          prompt('Nome do cliente (deixe em branco para cliente avulso):')
            ?.trim() || 'Cliente avulso';

        state.sessions.push({
          id: crypto.randomUUID(),
          machineId,
          clientId: 'walkin',
          clientName: name,
          startedAt: now(),
          rate: Number(state.rate),
          end: null,
          amount: 0,
          paid: false
        });

        persist();
        render(page);
      };
    });

    document.querySelectorAll('.end').forEach(b => {
      b.onclick = () => finish(b.dataset.id, page);
    });

    document.querySelectorAll('.pay').forEach(b => {
      b.onclick = () => {
        let s = state.sessions.find(x => x.id === b.dataset.id);

        s.paid = true;

        persist();
        render(page);
      };
    });

    $('#saveRate')?.addEventListener('click', () => {
      state.rate = Math.max(0, Number($('#rate').value) || 0);

      persist();

      alert('Valor por hora atualizado.');
    });
  }

  function finish(id, page) {
    let s = state.sessions.find(x => x.id === id);

    if (!s || s.end) return;

    let sec = elapsed(s);

    s.end = now();
    s.amount = Math.round(sec / 3600 * s.rate * 100) / 100;

    s.paid = confirm(
      `Total da sessão: ${money(s.amount)}.\n\n` +
      'OK = marcar como PAGO\n' +
      'Cancelar = deixar PENDENTE'
    );

    persist();
    render(page);
  }

  // =========================================
  // CRONÔMETRO
  // =========================================

  function tick() {
    clearInterval(timer);

    timer = setInterval(() => {
      document.querySelectorAll('.live').forEach(el => {
        let sec = Math.max(
          0,
          Math.floor(
            (Date.now() - new Date(el.dataset.start)) / 1000
          )
        );

        let h = String(Math.floor(sec / 3600)).padStart(2, '0');
        let m = String(Math.floor(sec % 3600 / 60)).padStart(2, '0');
        let s = String(sec % 60).padStart(2, '0');

        el.textContent =
          `${h}:${m}:${s} • ${money(
            sec / 3600 * Number(el.dataset.rate)
          )}`;
      });
    }, 1000);
  }

  // =========================================
  // ATIVAÇÃO DA CONTA
  // =========================================

  async function activate(session) {
    if (!session?.user || recoveryMode) return;

    if (
      session.user.email?.toLowerCase() !== AUTHORIZED_EMAIL
    ) {
      await sb.auth.signOut();
      return;
    }

    if (
      activatingUser === session.user.id &&
      user?.id === session.user.id
    ) {
      return;
    }

    activatingUser = session.user.id;
    user = session.user;

    try {
      await loadCloud();

      cloud = true;
      render();

    } catch (e) {
      console.error('Erro ao carregar os dados:', e);

      user = null;
      activatingUser = null;

      authScreen();

      const msg = $('#authmsg');

      if (msg) {
        msg.hidden = false;
        msg.textContent =
          'Senha correta, mas não foi possível carregar os dados do sistema. Verifique a tabela app_state e as políticas do Supabase.';
      }
    }
  }

  // =========================================
  // INICIALIZAÇÃO E EVENTOS DO SUPABASE
  // =========================================

  async function start() {
    if (!sb) {
      authScreen();
      return;
    }

    // Primeiro registra os eventos de autenticação.
    // Isso evita perder o evento PASSWORD_RECOVERY.

    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        recoveryMode = true;
        recoveryScreen();
        return;
      }

      if (event === 'SIGNED_OUT') {
        user = null;
        cloud = false;
        activatingUser = null;

        if (suppressSignOut) {
          suppressSignOut = false;
          return;
        }

        if (!recoveryMode) {
          authScreen();
        }

        return;
      }

      // Durante a recuperação, não abrir o painel.
      if (recoveryMode) return;

      if (session?.user) {
        queueMicrotask(() => activate(session));
      }
    });

    const { data, error } = await sb.auth.getSession();

    if (error) {
      authScreen();

      const msg = $('#authmsg');

      if (msg) {
        msg.hidden = false;
        msg.textContent =
          'Não foi possível verificar a sessão. Atualize a página.';
      }

      return;
    }

    // O evento PASSWORD_RECOVERY tem prioridade.
    if (recoveryMode) return;

    if (data.session) {
      await activate(data.session);
    } else {
      authScreen();
    }
  }

  start();

})();
