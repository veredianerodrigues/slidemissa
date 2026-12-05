# slideMissa-web

Gerador de slides para missa católica. Lê o arquivo de cantos (`.docx`), padroniza o que dá para corrigir sozinho e coloca a letra de cada canto no lugar do slide de título do canto no modelo da missa (rito `.pptx`).

Tudo roda no navegador: os arquivos não são enviados a nenhum servidor.

## Como funciona

1. Selecione o arquivo de cantos (`.docx`) e o modelo da missa (`.pptx`).
2. O app padroniza o arquivo automaticamente e lista as correções feitas (a de marcador é feita sem aparecer na lista):
   - marcador escrito fora do padrão (`Canto de Comunhão` → `CANTO DE COMUNHÃO`);
   - Cordeiro de Deus retirado, com a letra;
   - espaços duplos e tabulação;
   - numeração e rótulos no início do verso (`1.`, `Refrão:`);
   - repetição escrita como `(2x)` e `(Bis)`.
3. Depois confere o que precisa de alguém olhar:
   - **erros** impedem a geração (ex.: marcador repetido, nenhum marcador no arquivo);
   - **avisos** apontam o que conferir (ex.: caractere especial no verso, canto do modelo que não está no arquivo).
4. A prévia mostra os slides de cada canto: até dois versos por slide, refrão em negrito e estrofe normal. Uma estrofe ou refrão de exatamente quatro versos curtos (até 40 caracteres cada) fica inteira num slide só. No Ato Penitencial, invocação e resposta ficam juntas.
5. Em **Editar letra**, mude a letra ou a divisão na própria prévia: um verso por linha, linha em branco separa estrofe e refrão, **N** (ou Ctrl+B) põe o verso em negrito. Num canto sem letra, **Escrever letra** cria a letra.
6. **Baixar .docx padronizado** grava o arquivo com as correções e edições, para usar de novo sem refazê-las. Os cantos ficam na ordem do seu arquivo.
7. Desmarque os cantos que não serão cantados (ex.: Glória no Advento e na Quaresma): o slide de título sai da apresentação.
8. Gere a apresentação. Se o arquivo não tiver a aclamação, ela entra com o texto padrão "Aleluia, Aleluia, Aleluia, Aleluia.".

### Marcadores

Cada canto começa com um marcador idêntico ao título do slide no modelo:

`CANTO DE ENTRADA`, `ACENDER A VELA` (opcional; no modelo, também `COROA DO ADVENTO` ou `CANTO VELA DO ADVENTO`), `CANTO DO ATO PENITENCIAL`, `CANTO DO GLÓRIA`, `CANTO DE ACLAMAÇÃO`, `CANTO DO OFERTÓRIO`, `CANTO SANTO`, `CANTO DE COMUNHÃO`, `CANTO FINAL`.

Opcionais, sem lugar fixo: `CANTO EXTRA 1`, `CANTO EXTRA 2`, `CANTO EXTRA 3`, `CANTO EXTRA 4`, `CANTO EXTRA 5`.

Os nomes dos cantos são sempre em maiúsculas. No modelo, o título do slide pode estar sem acento (`CANTO DO GLORIA`), mas não em minúsculas (`Canto do Glória` não é reconhecido).

No arquivo, uma linha em branco separa estrofes, refrões e cantos.

## Stack

- React + Vite
- TypeScript para a lógica (`frontend/src/lib/missa`), com JSZip para ler o DOCX e gravar o PPTX

## Executar localmente

```bash
cd frontend
npm install
npm run dev
```

Acesse: `http://localhost:5173`

Testes e checagem de tipos:

```bash
npm test
npm run typecheck
```

## Executar com Docker

```bash
docker-compose up
```

## Publicar

`npm run build` gera um site estático em `frontend/dist`, que pode ser hospedado em qualquer servidor de arquivos estáticos.
