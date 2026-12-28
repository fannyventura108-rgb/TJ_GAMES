TJ GAMES CONTROL — PACOTE SEM PASTAS

Todos os arquivos necessários estão diretamente na raiz deste ZIP. Não há pastas internas.

PUBLICAÇÃO NO GITHUB PAGES
1. Extraia o ZIP no computador.
2. Envie todos os arquivos diretamente para a raiz do repositório GitHub.
3. No arquivo supabase-config.js, preencha TJ_SUPABASE_URL e TJ_SUPABASE_ANON_KEY com os dados públicos do seu projeto Supabase. Nunca use service_role/secret no navegador.
4. No Supabase, abra SQL Editor e execute schema.sql.
5. Em Authentication > Users, confirme/crie o usuário administrador tj.gamer2812@gmail.com e defina uma senha forte.
6. Em Authentication > URL Configuration, configure Site URL e Redirect URLs com o endereço do GitHub Pages.
7. Confirme Realtime para public.app_state.
8. Teste login, computadores, início/fim de sessão, caixa, relatórios e sincronização em dois dispositivos.

TELA CLIENTES
A tela separada de clientes e o portal individual foram retirados. O nome informado ao iniciar uma sessão continua sendo usado para identificar o atendimento no histórico.

OBSERVAÇÃO
O GitHub Pages hospeda esta versão estática. Ele não executa o servidor Python/Flask. A conexão real com o Supabase depende de configurar as credenciais do seu projeto.
