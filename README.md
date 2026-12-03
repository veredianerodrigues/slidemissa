# slideMissa-web

Gerador de slides para missa católica. Lê o arquivo de cantos padronizado (`_padronizado.docx`) e coloca a letra de cada canto no lugar do slide de título do canto no modelo da missa (rito `.pptx`).

Tudo roda no navegador: os arquivos não são enviados a nenhum servidor.

## Como funciona

1. Selecione o arquivo de cantos padronizado (`.docx`) e o modelo da missa (`.pptx`).
2. O app confere o arquivo contra o padrão, sem alterar nada:
   - **erros** impedem a geração (ex.: marcador fora do padrão, Cordeiro de Deus no arquivo);
   - **avisos** apontam o que a equipe deve conferir (ex.: verso em maiúsculas, repetição fora do padrão, canto do modelo que não está no arquivo).
3. A prévia mostra os slides de cada canto: até dois versos por slide, refrão em negrito e estrofe normal. Uma estrofe ou refrão de exatamente quatro versos curtos (até 40 caracteres cada) fica inteira num slide só. No Ato Penitencial, invocação e resposta ficam juntas.
4. Desmarque os cantos que não serão cantados (ex.: Glória no Advento e na Quaresma): o slide de título sai da apresentação.
5. Gere a apresentação. Se o arquivo não tiver a aclamação, ela entra com o texto padrão "Aleluia, Aleluia, Aleluia, Aleluia.".

### Marcadores

Cada canto começa com um marcador idêntico ao título do slide no modelo:

`CANTO DE ENTRADA`, `CANTO DO ATO PENITENCIAL`, `CANTO DO GLÓRIA`, `CANTO DE ACLAMAÇÃO`, `CANTO DO OFERTÓRIO`, `CANTO SANTO`, `CANTO DE COMUNHÃO`, `CANTO FINAL`.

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
