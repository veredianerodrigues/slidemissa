import { useEffect, useMemo, useState } from 'react';
import { extrairParagrafos, MARCADORES } from '../lib/missa/docx';
import { aclamacaoPadrao, lerCantos, slidesDoCanto } from '../lib/missa/cantos';
import { gerarApresentacao, listarTitulosDoRito } from '../lib/missa/pptx';
import { downloadFile } from '../hooks/download';
import './GerarMissa.css';

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const ACLAMACAO = 'CANTO DE ACLAMAÇÃO';

const nomeBase = (arquivo) => arquivo.name.replace(/\.docx$/i, '').replace(/_padronizado$/i, '');

function PreviaSlides({ slides }) {
  return (
    <ol className="previa-slides">
      {slides.map((slide, i) => (
        <li key={i} className="previa-slide">
          <span className="previa-num">{i + 1}</span>
          {slide.map((linha, j) => (
            <div key={j} className={linha.bold ? 'previa-negrito' : ''}>{linha.texto}</div>
          ))}
        </li>
      ))}
    </ol>
  );
}

function Conferencia({ apontamentos }) {
  const erros = apontamentos.filter((a) => a.gravidade === 'erro');
  const avisos = apontamentos.filter((a) => a.gravidade === 'aviso');
  if (!apontamentos.length) {
    return <div className="conferencia conferencia-ok">✓ O arquivo segue o padrão.</div>;
  }
  const lista = (itens) => (
    <ul>
      {itens.map((a, i) => (
        <li key={i}>
          {a.canto && <strong>{a.canto}: </strong>}
          {a.mensagem}
          {a.trecho && <span className="conferencia-trecho">“{a.trecho}”</span>}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="conferencia">
      {erros.length > 0 && (
        <div className="conferencia-erros">
          <h4>{erros.length} erro(s) — corrija no Word antes de gerar</h4>
          {lista(erros)}
        </div>
      )}
      {avisos.length > 0 && (
        <div className="conferencia-avisos">
          <h4>{avisos.length} aviso(s) — confira; não impedem a geração</h4>
          {lista(avisos)}
        </div>
      )}
    </div>
  );
}

export default function GerarMissa() {
  const [docxFile, setDocxFile] = useState(null);
  const [ritoFile, setRitoFile] = useState(null);
  const [leitura, setLeitura] = useState(null);
  const [titulosRito, setTitulosRito] = useState(null);
  const [ocultos, setOcultos] = useState(new Set());
  const [nomeSaida, setNomeSaida] = useState('missa');
  const [log, setLog] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLeitura(null);
    if (!docxFile) return;
    let cancelado = false;
    extrairParagrafos(docxFile)
      .then((paragrafos) => { if (!cancelado) setLeitura(lerCantos(paragrafos)); })
      .catch((err) => { if (!cancelado) setError('Erro ao ler o DOCX: ' + err.message); });
    return () => { cancelado = true; };
  }, [docxFile]);

  useEffect(() => {
    setTitulosRito(null);
    setOcultos(new Set());
    if (!ritoFile) return;
    let cancelado = false;
    listarTitulosDoRito(ritoFile)
      .then((titulos) => { if (!cancelado) setTitulosRito(titulos); })
      .catch((err) => { if (!cancelado) setError('Erro ao ler o modelo: ' + err.message); });
    return () => { cancelado = true; };
  }, [ritoFile]);

  // Cantos do modelo sem letra no arquivo começam desmarcados (o título sai da
  // apresentação). A aclamação é exceção: entra com o texto padrão.
  useEffect(() => {
    if (!leitura || !titulosRito) return;
    setOcultos(new Set(
      titulosRito
        .map((t) => t.marcador)
        .filter((m) => m !== ACLAMACAO && !leitura.cantos.get(m)?.blocos.length),
    ));
  }, [leitura, titulosRito]);

  // Junta o DOCX com o modelo: slides de cada canto e o que falta de um lado ou de outro
  const analise = useMemo(() => {
    if (!leitura) return null;
    const noRito = titulosRito ? new Set(titulosRito.map((t) => t.marcador)) : null;
    const apontamentos = [...leitura.apontamentos];
    const cantos = new Map(leitura.cantos);

    if (docxFile && !/_padronizado\.docx$/i.test(docxFile.name)) {
      apontamentos.push({ gravidade: 'aviso', canto: null, mensagem: 'O nome do arquivo não termina em "_padronizado": confira se é o arquivo padronizado.' });
    }

    let aclamacaoPadraoUsada = false;
    if (noRito?.has(ACLAMACAO) && !cantos.get(ACLAMACAO)?.blocos.length) {
      cantos.set(ACLAMACAO, aclamacaoPadrao());
      aclamacaoPadraoUsada = true;
    }
    if (noRito) {
      for (const marcador of noRito) {
        if (!cantos.has(marcador)) {
          apontamentos.push({ gravidade: 'aviso', canto: marcador, mensagem: 'Está no modelo, mas não no arquivo: veio desmarcado e o título sai da apresentação. Marque abaixo se quiser manter o slide de título.' });
        }
      }
      for (const marcador of cantos.keys()) {
        if (!noRito.has(marcador)) {
          apontamentos.push({ gravidade: 'aviso', canto: marcador, mensagem: 'Não há slide de título deste canto no modelo: a letra não vai entrar.' });
        }
      }
    }

    const ordem = titulosRito
      ? [...titulosRito.map((t) => t.marcador), ...MARCADORES.filter((m) => cantos.has(m) && !noRito.has(m))]
      : MARCADORES.filter((m) => cantos.has(m));
    const itens = [...new Set(ordem)].map((marcador) => {
      const canto = cantos.get(marcador);
      return {
        marcador,
        slides: canto ? slidesDoCanto(canto) : [],
        noArquivo: !!canto,
        noRito: noRito ? noRito.has(marcador) : null,
        padrao: marcador === ACLAMACAO && aclamacaoPadraoUsada,
      };
    });
    const temErro = apontamentos.some((a) => a.gravidade === 'erro');
    return { apontamentos, itens, temErro };
  }, [leitura, titulosRito, docxFile]);

  const alternar = (marcador) => {
    setOcultos((prev) => {
      const novo = new Set(prev);
      if (novo.has(marcador)) novo.delete(marcador);
      else novo.add(marcador);
      return novo;
    });
  };

  const escolherDocx = (e) => {
    const f = e.target.files?.[0] ?? null;
    setError(null);
    setLog([]);
    setDocxFile(f);
    if (f) setNomeSaida(nomeBase(f));
  };

  const handleGerar = async (e) => {
    e.preventDefault();
    setLog([]);
    setError(null);
    if (!docxFile) return setError('Selecione o arquivo de cantos padronizado (.docx).');
    if (!ritoFile) return setError('Selecione o modelo da missa (.pptx).');
    if (!analise || analise.temErro) return setError('Corrija os erros do arquivo antes de gerar.');

    setLoading(true);
    const linhas = [];
    try {
      const letras = new Map(analise.itens.filter((i) => i.slides.length).map((i) => [i.marcador, i.slides]));
      const resultado = await gerarApresentacao(letras, ritoFile, {
        log: (msg) => linhas.push(msg),
        ocultar: ocultos,
      });
      if (!resultado.ok) {
        setError(resultado.msg);
        return;
      }
      const filename = nomeSaida.endsWith('.pptx') ? nomeSaida : nomeSaida + '.pptx';
      downloadFile(new Blob([resultado.arquivo], { type: PPTX_MIME }), filename);
      linhas.push(`✓ ${filename} baixado`);
    } finally {
      setLog(linhas);
      setLoading(false);
    }
  };

  const totalSlides = analise
    ? analise.itens.filter((i) => i.noRito !== false && !ocultos.has(i.marcador)).reduce((acc, i) => acc + i.slides.length, 0)
    : 0;

  return (
    <div className="gm-container">
      <form onSubmit={handleGerar}>
        <section className="gm-card">
          <h2>Arquivos</h2>
          <div className="gm-arquivos">
            <label className="gm-arquivo">
              <span className="gm-arquivo-rotulo">Cantos padronizados (.docx)</span>
              <input type="file" accept=".docx" onChange={escolherDocx} disabled={loading} />
              <span className="gm-arquivo-nome">{docxFile ? `✓ ${docxFile.name}` : 'Selecionar arquivo _padronizado.docx'}</span>
            </label>
            <label className="gm-arquivo">
              <span className="gm-arquivo-rotulo">Modelo da missa — rito (.pptx)</span>
              <input type="file" accept=".pptx" onChange={(e) => { setError(null); setLog([]); setRitoFile(e.target.files?.[0] ?? null); }} disabled={loading} />
              <span className="gm-arquivo-nome">{ritoFile ? `✓ ${ritoFile.name}` : 'Selecionar modelo .pptx'}</span>
            </label>
          </div>
          {error && <div className="error-message">{error}</div>}
        </section>

        {analise && (
          <section className="gm-card">
            <h2>Conferência do arquivo</h2>
            <Conferencia apontamentos={analise.apontamentos} />
          </section>
        )}

        {analise && (
          <section className="gm-card">
            <div className="gm-cantos-cabecalho">
              <h2>Cantos</h2>
              <span>{totalSlides} slide(s) de letra</span>
            </div>
            <p className="gm-ajuda">
              Cada quadro é um slide (até dois versos; refrão em negrito). A letra entra no lugar do slide de título do canto.
              {titulosRito && ' Desmarque os cantos que não serão cantados: o slide de título sai da apresentação.'}
              {' '}Para mudar a letra ou a divisão, corrija o arquivo no Word e selecione-o de novo.
            </p>
            <div className="gm-cantos">
              {analise.itens.map((item) => {
                const marcavel = item.noRito === true;
                const incluido = marcavel && !ocultos.has(item.marcador);
                const status = item.noRito === false
                  ? 'não está no modelo — não entra'
                  : !item.slides.length
                    ? (incluido ? 'sem letra no arquivo — fica só o título' : 'sem letra no arquivo — o título sai')
                    : item.padrao
                      ? 'texto padrão (não está no arquivo)'
                      : `${item.slides.length} slide(s)`;
                return (
                  <details key={item.marcador} className={`gm-canto ${titulosRito && !incluido ? 'gm-canto-fora' : ''}`} open={incluido && item.slides.length > 0}>
                    <summary>
                      {marcavel && (
                        <input
                          type="checkbox"
                          checked={incluido}
                          disabled={loading}
                          onChange={() => alternar(item.marcador)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Incluir ${item.marcador}`}
                        />
                      )}
                      <span className="gm-canto-titulo">{item.marcador}</span>
                      <span className="gm-canto-status">{status}</span>
                    </summary>
                    {item.slides.length > 0 && <PreviaSlides slides={item.slides} />}
                  </details>
                );
              })}
            </div>
          </section>
        )}

        <section className="gm-card">
          <div className="gm-saida">
            <label>
              <span className="gm-arquivo-rotulo">Nome do arquivo final</span>
              <div className="input-with-suffix">
                <input type="text" value={nomeSaida} onChange={(e) => setNomeSaida(e.target.value)} disabled={loading} />
                <span>.pptx</span>
              </div>
            </label>
            <button type="submit" className="btn-primary" disabled={loading || !analise || !titulosRito || analise.temErro}>
              {loading ? 'Gerando...' : 'Gerar apresentação'}
            </button>
          </div>
          {log.length > 0 && (
            <div className="log-content">
              {log.map((msg, idx) => <div key={idx} className="log-line">{msg}</div>)}
            </div>
          )}
        </section>
      </form>
    </div>
  );
}
