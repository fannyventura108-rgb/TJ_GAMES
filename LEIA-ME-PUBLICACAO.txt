TJ GAMES CONTROL — CORREÇÃO DO LOGIN

O QUE FOI AJUSTADO
- Configuração preenchida com a URL do projeto Supabase e a chave pública publishable.
- Ao validar a senha, a tela informa “Senha correta” ou “Senha incorreta”.
- Se a senha estiver correta, o painel tenta carregar os dados da conta autorizada.
- Se a autenticação funcionar, mas a tabela de dados não estiver configurada, o sistema informa que a senha foi aceita e que falta configurar os dados.

IMPORTANTE SOBRE SEGURANÇA
- O arquivo supabase-config.js contém somente a chave pública sb_publishable_, adequada para uso no navegador quando as políticas RLS estão configuradas.
- Nunca coloque uma chave sb_secret_ ou service_role no site ou no GitHub.
- Como uma chave secreta foi compartilhada anteriormente, revogue-a no Supabase e gere outra.

PUBLICAÇÃO
1. Faça backup dos arquivos atuais do repositório.
2. Extraia este ZIP.
3. Envie todos os arquivos para a raiz do repositório, substituindo os arquivos antigos com o mesmo nome.
4. Faça o commit das alterações e aguarde o GitHub Pages publicar.
5. No iPhone/computador, atualize o site. Se estiver instalado como app, feche-o completamente e abra novamente.

BANCO DE DADOS
Se o login disser “Senha correta”, mas não abrir o painel e aparecer aviso sobre os dados, abra o SQL Editor do projeto Supabase e execute o arquivo schema.sql incluído neste pacote.

CONTA AUTORIZADA
O login usa o e-mail tj.gamer2812@gmail.com. A senha é a senha dessa conta em Supabase Authentication > Users.
