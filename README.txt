TJ GAMES CONTROL — ATUALIZAÇÃO DO LOGIN

ALTERAÇÕES
- Removida a mensagem fixa que aparecia abaixo do botão de desbloqueio.
- Mensagens de erro só aparecem depois de uma tentativa de login.
- Se o Supabase não estiver configurado, o sistema informa isso após clicar no botão.

IMPORTANTE: O LOGIN AINDA DEPENDE DO SUPABASE
No arquivo supabase-config.js, informe a URL do projeto e a chave pública (anon/publishable)
corretas, obtidas em Supabase > Project Settings > API.
Sem esses dois valores, nenhuma senha será validada e o painel não poderá ser desbloqueado.

Não coloque senha de usuário, service_role key ou qualquer segredo privado no GitHub.
A senha do administrador deve ser a senha da conta tj.gamer2812@gmail.com cadastrada
no Supabase Authentication.

PUBLICAÇÃO
Substitua os arquivos da raiz do repositório pelos arquivos deste ZIP.
Mantenha os arquivos diretamente na raiz, sem criar pastas.
Depois do commit, aguarde a execução do GitHub Pages terminar.

ATUALIZAÇÃO DESTA VERSÃO
A frase de bloqueio/configuração do Supabase foi removida da tela de login.
O Supabase ainda precisa estar corretamente configurado para autenticar o usuário.
