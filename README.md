# TJ Games Control 1.0 — MVP inicial

Sistema local para administrar sessões de computadores em uma Lan House.

## Requisitos
- Windows 10 ou Windows 11
- Python 3.10 ou superior instalado
- Computadores na mesma rede local (roteador/switch)

## Instalação no computador servidor
1. Extraia esta pasta no computador que será o servidor.
2. Instale Python 3.10+ (marque "Add Python to PATH").
3. Execute `INICIAR_SERVIDOR.bat`.
4. Na primeira abertura, acesse `http://127.0.0.1:5000` e crie o administrador.
5. Descubra o IPv4 do servidor com `ipconfig` (ex.: 192.168.1.10).
6. Permita Python/porta TCP 5000 na rede privada do Firewall do Windows, se solicitado.

## Acesso dos computadores clientes
Em cada PC, abra o navegador e acesse:
`http://IP-DO-SERVIDOR:5000/client`
Exemplo: `http://192.168.1.10:5000/client`

O arquivo `ABRIR_CLIENTE.bat` também abre essa página após informar o IP.

## Primeiros passos
1. Entre no painel administrativo em `/login`.
2. Cadastre os clientes com usuário e senha.
3. Ajuste o preço por hora no painel.
4. No computador cliente, selecione a máquina e faça login.
5. Para encerrar, o cliente usa "Encerrar sessão"; o valor vai para pendências.
6. O administrador pode encerrar pelo painel e marcar como pago ou pendente.

## Limitações importantes desta versão 1.0
- MVP inicial: não é ainda um produto pronto para operação comercial.
- O cronômetro e a cobrança são registrados no servidor, mas esta versão não bloqueia o Windows nem impede que o usuário feche o navegador.
- O painel atualiza automaticamente a cada 30 segundos; atualize a página para ver mudanças imediatas.
- O encerramento pelo cliente registra a cobrança como pendente. O caixa/baixa de pagamentos será aprimorado na próxima versão.
- O servidor precisa permanecer ligado. Configure endereço IP reservado no roteador.
- Faça backup periódico do arquivo `tj_games.db`.
- Antes de uso real com clientes, recomendamos adicionar HTTPS/TLS local, proteção contra perda de conexão, logs de auditoria, recuperação de sessão, permissões e testes em todas as máquinas.

## Segurança
Crie uma senha administrativa forte e senhas individuais para os clientes. Não exponha a porta do servidor à internet. Use apenas em rede local confiável.


## Atualização visual
A imagem `static/lan-house-background.jpeg` foi aplicada como fundo nas telas internas do painel administrativo e do terminal cliente. As telas de abertura/configuração e login administrativo permanecem sem essa imagem.
