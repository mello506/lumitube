# LUMITUBE

Catálogo pessoal de vídeos, publicado como site estático no GitHub Pages.

## Primeira versão

- Catálogo responsivo com capas, títulos, categorias e pesquisa.
- Player integrado para links diretos de vídeo, Google Drive e YouTube.
- Administração local no navegador.
- Importação e exportação de catálogo JSON.
- Sem cadastro de usuários.

## Limitação desta versão

O painel de administração salva as alterações no armazenamento local do navegador. Isso permite testar o cadastro e a reprodução, mas não publica automaticamente os novos vídeos para os demais visitantes. Para publicar o catálogo compartilhado, os dados deverão ser enviados ao arquivo `catalog.json` no repositório. A integração segura de administração remota será definida em uma etapa posterior.

Não inserir tokens, senhas ou chaves privadas em arquivos publicados pelo GitHub Pages.

## Publicação

O projeto usa somente HTML, CSS e JavaScript e pode ser publicado pelo GitHub Pages usando a branch `main` e a pasta raiz `/ (root)`.

Endereço esperado: https://mello506.github.io/lumitube/
