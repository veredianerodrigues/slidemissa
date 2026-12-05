import { MARCADORES } from '../lib/missa/docx';
import { ACLAMACAO_PADRAO, MAX_CARACTERES_VERSO_CURTO } from '../lib/missa/cantos';
import './Ajuda.css';

const ERROS = [
  ['Marcador repetido', 'O mesmo marcador aparece duas vezes no arquivo. Deixe só um e junte as letras, ou use um CANTO EXTRA.'],
  ['Nenhum marcador do padrão foi encontrado', 'O arquivo não tem nenhum dos marcadores listados nesta página. Escreva o marcador antes da letra de cada canto.'],
];

const AVISOS = [
  ['Texto antes do primeiro marcador', 'Esse texto não entra nos slides. Se for a letra de um canto, coloque um marcador antes dele.'],
  ['Canto sem letra: só o marcador', 'Há o marcador, mas nenhuma letra depois dele. Use “Escrever letra” ou complete no Word.'],
  ['Está no modelo, mas não no arquivo', 'O canto vem desmarcado e o slide de título sai da apresentação. Marque o canto para manter o título, ou use “Escrever letra”.'],
  ['Não há slide de título deste canto no modelo', 'A letra não entra na apresentação. Crie no modelo um slide só com o nome do marcador.'],
  ['Numeração ou rótulo no início do verso', 'Exemplos: “1.” e “Refrão:”. O app retira ao ler o arquivo. O aviso pode aparecer quando você edita a letra.'],
  ['Espaços duplos ou tabulação', 'O app corrige ao ler o arquivo. O aviso pode aparecer quando você edita a letra.'],
  ['Repetição fora do padrão', 'Escreva (2x) ou (Bis), entre parênteses. O app corrige ao ler o arquivo. O aviso pode aparecer quando você edita a letra.'],
  ['Caractere especial no verso', 'Há um símbolo incomum, como * ou /. Apague-o, se não fizer parte da letra.'],
];

function Lista({ itens }) {
  return (
    <dl>
      {itens.map(([titulo, texto]) => (
        <div key={titulo}>
          <dt>{titulo}</dt>
          <dd>{texto}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Ajuda() {
  return (
    <div className="ajuda">
      <a className="ajuda-voltar" href="#">← Voltar para gerar slides</a>
      <h2>Ajuda</h2>

      <section>
        <h3>Como usar</h3>
        <ol>
          <li>Escolha o arquivo de cantos (.docx) e o modelo da missa (.pptx).</li>
          <li>Veja os erros e avisos, se houver.</li>
          <li>Confira a prévia. Se precisar, clique em “Editar letra”.</li>
          <li>Desmarque os cantos que não serão cantados.</li>
          <li>Gere a apresentação.</li>
        </ol>
        <p>Seus arquivos não são enviados a nenhum servidor: tudo acontece no seu navegador.</p>
      </section>

      <section>
        <h3>Marcadores</h3>
        <p>Marcador é o nome que vem antes da letra de cada canto. O app reconhece só estes:</p>
        <ul className="ajuda-marcadores">
          {MARCADORES.map((m) => <li key={m}>{m}</li>)}
        </ul>
        <ul>
          <li><strong>No .docx:</strong> escreva o marcador sozinho na linha. Variações como “Canto de Comunhão” são corrigidas automaticamente.</li>
          <li><strong>No .pptx:</strong> o slide de título deve ter só o marcador, em maiúsculas. Pode faltar o acento.</li>
          <li><strong>Vela:</strong> no .pptx, o slide pode ter ACENDER A VELA, COROA DO ADVENTO ou CANTO VELA DO ADVENTO. No .docx, “Coroa do Advento” e “Canto vela do advento” também são aceitos.</li>
          <li><strong>Marcador desconhecido:</strong> é lido como um verso do canto anterior. Confira a prévia.</li>
        </ul>
      </section>

      <section>
        <h3>Como os slides são montados</h3>
        <ul>
          <li>A letra entra no lugar do slide de título do canto, na ordem do modelo (.pptx).</li>
          <li>O .docx padronizado mantém a ordem dos cantos do seu arquivo.</li>
          <li>Cada slide tem até dois versos. Um trecho de exatamente quatro versos curtos (até {MAX_CARACTERES_VERSO_CURTO} caracteres cada) fica em um slide só.</li>
          <li>Uma linha em branco separa estrofes e refrões.</li>
          <li>O negrito do arquivo é mantido. Use negrito no refrão.</li>
          <li>No Ato Penitencial, invocação e resposta ficam juntas.</li>
          <li>Se o modelo tiver o título da aclamação e o arquivo não tiver a letra, entra o texto: “{ACLAMACAO_PADRAO}”</li>
        </ul>
      </section>

      <section>
        <h3>Correções automáticas</h3>
        <ul>
          <li>Marcador escrito fora do padrão.</li>
          <li>Cordeiro de Deus: é retirado com a letra, até o próximo marcador.</li>
          <li>Espaços duplos e tabulação.</li>
          <li>Numeração e rótulos no início do verso, como “1.” e “Refrão:”.</li>
          <li>Repetição: “2x” vira “(2x)” e “bis” vira “(Bis)”.</li>
        </ul>
        <p>As correções de marcador, espaços e repetição são feitas sem aparecer na lista da página.</p>
        <p>Seu arquivo original não muda. Use “Baixar .docx padronizado” para guardar as correções e edições.</p>
      </section>

      <section>
        <h3>Erros: impedem gerar a apresentação</h3>
        <Lista itens={ERROS} />
      </section>

      <section>
        <h3>Avisos: confira, mas dá para gerar</h3>
        <Lista itens={AVISOS} />
        <p>
          O app também confere se há uma linha em branco entre estrofe e refrão, mas não mostra aviso.
          Se os versos saírem misturados na prévia, separe-os em “Editar letra”.
        </p>
      </section>

      <section>
        <h3>Sobre</h3>
        <p>DAV WEB - Versão 1.0</p>
        <p>Desenvolvido por <strong>Verediane Rodrigues S Monteiro</strong>.</p>
      </section>
    </div>
  );
}
