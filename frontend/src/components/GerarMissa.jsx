import { useEffect, useMemo, useState } from 'react';
import { extrairParagrafos } from '../lib/missa/docx';
import { aclamacaoPadrao, blocosParaLinhas, conferirCanto, lerCantos, linhasParaBlocos, MSG_SEM_LINHA_EM_BRANCO, ordenarMarcadores, slidesDoCanto } from '../lib/missa/cantos';
import { gerarDocxPadronizado, MSG_MARCADOR_CORRIGIDO, padronizar } from '../lib/missa/padronizar';
import { gerarApresentacao, listarTitulosDoRito } from '../lib/missa/pptx';
import { downloadFile } from '../hooks/download';
import EditorLetra from './EditorLetra';
import './GerarMissa.css';

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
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

/** Continuam sendo conferidas/corrigidas, mas não aparecem na página. */
const MENSAGENS_OCULTAS = new Set([MSG_SEM_LINHA_EM_BRANCO, MSG_MARCADOR_CORRIGIDO]);
const visivel = ({ mensagem }) => !MENSAGENS_OCULTAS.has(mensagem);

function Conferencia({ apontamentos, correcoes }) {
  const erros = apontamentos.filter((a) => a.gravidade === 'erro');
  const avisos = apontamentos.filter((a) => a.gravidade === 'aviso' && visivel(a));
  const correcoesVisiveis = correcoes.filter(visivel);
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
      {correcoesVisiveis.length > 0 && (
        <details className="conferencia-correcoes">
          <summary>{correcoesVisiveis.length} correção(ões) automática(s) aplicada(s) - clique para ver</summary>
          <ul>
            {correcoesVisiveis.map((c, i) => (
              <li key={i}>
                {c.canto && <strong>{c.canto}: </strong>}
                {c.mensagem}
                <span className="conferencia-trecho">
                  “{c.de}” → {c.para === null ? <em>retirado</em> : `“${c.para}”`}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!apontamentos.length && (
        <div className="conferencia-ok">
          ✓ {correcoes.length ? 'Depois das correções, o arquivo segue o padrão.' : 'O arquivo segue o padrão.'}
        </div>
      )}
      {apontamentos.length > 0 && !erros.length && !avisos.length && (
        <div className="conferencia-ok">✓ Nenhum erro encontrado.</div>
      )}
      {erros.length > 0 && (
        <div className="conferencia-erros">
          <h4>{erros.length} erro(s) - corrija no Word antes de gerar</h4>
          {lista(erros)}
        </div>
      )}
      {avisos.length > 0 && (
        <div className="conferencia-avisos">
          <h4>{avisos.length} aviso(s): confira; dá para corrigir em “Editar letra”, e não impedem a geração</h4>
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
  /** Letra editada na prévia, por marcador (linhas do editor). */
  const [edicoes, setEdicoes] = useState(new Map());
  const [editando, setEditando] = useState(new Set());
  const [nomeSaida, setNomeSaida] = useState('missa');
  const [log, setLog] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLeitura(null);
    setEdicoes(new Map());
    setEditando(new Set());
    if (!docxFile) return;
    let cancelado = false;
    extrairParagrafos(docxFile)
      .then((paragrafos) => {
        if (cancelado) return;
        const { paragrafos: corrigidos, correcoes } = padronizar(paragrafos);
        setLeitura({ ...lerCantos(corrigidos), correcoes });
      })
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

  /** Cantos do arquivo (já padronizado) com as edições feitas na prévia. */
  const cantosDoArquivo = useMemo(() => {
    if (!leitura) return null;
    const cantos = new Map(leitura.cantos);
    for (const [marcador, linhas] of edicoes) {
      const blocos = linhasParaBlocos(linhas);
      if (blocos.length) cantos.set(marcador, { marcador, blocos });
      else cantos.delete(marcador);
    }
    return cantos;
  }, [leitura, edicoes]);

  // Junta o arquivo com o modelo: slides de cada canto e o que falta de um lado ou de outro
  const analise = useMemo(() => {
    if (!leitura) return null;
    const noRito = titulosRito ? new Set(titulosRito.map((t) => t.marcador)) : null;
    const cantos = new Map(cantosDoArquivo);
    const apontamentos = [...leitura.estrutura, ...[...cantos.values()].flatMap(conferirCanto)];

    let aclamacaoPadraoUsada = false;
    if (noRito?.has(ACLAMACAO) && !cantos.get(ACLAMACAO)?.blocos.length) {
      cantos.set(ACLAMACAO, aclamacaoPadrao());
      aclamacaoPadraoUsada = true;
    }
    if (noRito) {
      for (const marcador of noRito) {
        if (!cantos.has(marcador)) {
          apontamentos.push({ gravidade: 'aviso', canto: marcador, mensagem: 'Está no modelo, mas não no arquivo: veio desmarcado e o título sai da apresentação. Marque abaixo para manter o slide de título, ou use “Escrever letra”.' });
        }
      }
      for (const marcador of cantos.keys()) {
        if (!noRito.has(marcador)) {
          apontamentos.push({ gravidade: 'aviso', canto: marcador, mensagem: 'Não há slide de título deste canto no modelo: a letra não vai entrar.' });
        }
      }
    }

    // Com modelo, vale a ordem dele (é a da apresentação); sem modelo, a do arquivo
    const doRito = titulosRito?.map((t) => t.marcador) ?? [];
    const ordem = [...doRito, ...ordenarMarcadores(cantos.keys(), leitura.cantos.keys(), doRito)];
    const itens = [...new Set(ordem)].map((marcador) => {
      const canto = cantos.get(marcador);
      return {
        marcador,
        canto,
        slides: canto ? slidesDoCanto(canto) : [],
        noArquivo: cantosDoArquivo.has(marcador),
        noRito: noRito ? noRito.has(marcador) : null,
        padrao: marcador === ACLAMACAO && aclamacaoPadraoUsada,
      };
    });
    const temErro = apontamentos.some((a) => a.gravidade === 'erro');
    return { apontamentos, itens, temErro };
  }, [leitura, titulosRito, cantosDoArquivo]);

  const alternar = (marcador) => {
    setOcultos((prev) => {
      const novo = new Set(prev);
      if (novo.has(marcador)) novo.delete(marcador);
      else novo.add(marcador);
      return novo;
    });
  };

  const editar = (item) => {
    if (!edicoes.has(item.marcador)) {
      setEdicoes((prev) => new Map(prev).set(item.marcador, blocosParaLinhas(item.canto?.blocos ?? [])));
    }
    setEditando((prev) => new Set(prev).add(item.marcador));
  };

  const concluirEdicao = (marcador) => {
    setEditando((prev) => {
      const novo = new Set(prev);
      novo.delete(marcador);
      return novo;
    });
  };

  const desfazerEdicao = (marcador) => {
    setEdicoes((prev) => {
      const novo = new Map(prev);
      novo.delete(marcador);
      return novo;
    });
    concluirEdicao(marcador);
  };

  const mudarLetra = (marcador, linhas) => {
    const tinhaLetra = linhasParaBlocos(edicoes.get(marcador) ?? []).length > 0;
    setEdicoes((prev) => new Map(prev).set(marcador, linhas));
    // Canto que estava sem letra (e por isso desmarcado) passa a entrar ao ganhar letra
    if (!tinhaLetra && linhasParaBlocos(linhas).length) {
      setOcultos((prev) => {
        const novo = new Set(prev);
        novo.delete(marcador);
        return novo;
      });
    }
  };

  const escolherDocx = (e) => {
    const f = e.target.files?.[0] ?? null;
    setError(null);
    setLog([]);
    setDocxFile(f);
    if (f) setNomeSaida(nomeBase(f));
  };

  const baixarDocx = async () => {
    setError(null);
    try {
      const cantos = ordenarMarcadores(cantosDoArquivo.keys(), leitura.cantos.keys(), titulosRito?.map((t) => t.marcador) ?? [])
        .map((m) => cantosDoArquivo.get(m))
        .filter((c) => c.blocos.length);
      const arquivo = await gerarDocxPadronizado(cantos);
      downloadFile(new Blob([arquivo], { type: DOCX_MIME }), `${nomeBase(docxFile)}_padronizado.docx`);
    } catch (err) {
      setError('Erro ao gravar o DOCX: ' + err.message);
    }
  };

  const handleGerar = async (e) => {
    e.preventDefault();
    setLog([]);
    setError(null);
    if (!docxFile) return setError('Selecione o arquivo de cantos (.docx).');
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
  /** A letra editada difere da do arquivo? (Só abrir o editor não conta.) */
  const foiEditado = (marcador) =>
    edicoes.has(marcador) &&
    JSON.stringify(linhasParaBlocos(edicoes.get(marcador))) !== JSON.stringify(leitura.cantos.get(marcador)?.blocos ?? []);
  const alterado = leitura && (leitura.correcoes.length > 0 || [...edicoes.keys()].some(foiEditado));

  return (
    <div className="gm-container">
      <form onSubmit={handleGerar}>
        <section className="gm-card">
          <h2>Arquivos</h2>
          <div className="gm-arquivos">
            <label className="gm-arquivo">
              <span className="gm-arquivo-rotulo">Cantos da missa (.docx)</span>
              <input type="file" accept=".docx" onChange={escolherDocx} disabled={loading} />
              <span className="gm-arquivo-nome">{docxFile ? `✓ ${docxFile.name}` : 'Selecionar arquivo .docx'}</span>
            </label>
            <label className="gm-arquivo">
              <span className="gm-arquivo-rotulo">Modelo da missa (rito em .pptx)</span>
              <input type="file" accept=".pptx" onChange={(e) => { setError(null); setLog([]); setRitoFile(e.target.files?.[0] ?? null); }} disabled={loading} />
              <span className="gm-arquivo-nome">{ritoFile ? `✓ ${ritoFile.name}` : 'Selecionar modelo .pptx'}</span>
            </label>
          </div>
          {error && <div className="error-message">{error}</div>}
        </section>

        {analise && (
          <section className="gm-card">
            <h2>Conferência do arquivo</h2>
            <Conferencia apontamentos={analise.apontamentos} correcoes={leitura.correcoes} />
            <div className="gm-baixar-docx">
              <button type="button" className="btn-secundario" onClick={baixarDocx} disabled={loading || analise.temErro || !cantosDoArquivo.size}>
                Baixar .docx padronizado
              </button>
              <span>
                {alterado
                  ? 'Guarde o arquivo com as correções e edições, para usar de novo sem refazê-las.'
                  : 'O arquivo já está no padrão; o .docx baixado traz a mesma letra.'}
              </span>
            </div>
          </section>
        )}

        {analise && (
          <section className="gm-card">
            <div className="gm-cantos-cabecalho">
              <h2>Cantos</h2>
              <span>{totalSlides} slide(s) de letra</span>
            </div>
            <p className="gm-ajuda">
              Cada quadro é um slide (até dois versos, ou quatro versos curtos; refrão em negrito). A letra entra no lugar do slide de título do canto.
              {titulosRito && ' Desmarque os cantos que não serão cantados: o slide de título sai da apresentação.'}
              {' '}Para mudar a letra ou a divisão, use “Editar letra”.
            </p>
            <div className="gm-cantos">
              {analise.itens.map((item) => {
                const marcavel = item.noRito === true;
                const incluido = marcavel && !ocultos.has(item.marcador);
                const emEdicao = editando.has(item.marcador);
                const editado = foiEditado(item.marcador);
                const status = item.noRito === false
                  ? 'não está no modelo - não entra'
                  : !item.slides.length
                    ? (incluido ? 'sem letra no arquivo - fica só o título' : 'sem letra no arquivo - o título sai')
                    : item.padrao
                      ? 'texto padrão (não está no arquivo)'
                      : `${item.slides.length} slide(s)${editado ? ' · editado' : ''}`;
                return (
                  <details
                    key={item.marcador}
                    className={`gm-canto ${titulosRito && !incluido ? 'gm-canto-fora' : ''}`}
                    open={emEdicao || (incluido && item.slides.length > 0)}
                  >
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
                    <div className="gm-canto-acoes">
                      {emEdicao ? (
                        <button type="button" className="btn-link" onClick={() => concluirEdicao(item.marcador)}>Concluir edição</button>
                      ) : (
                        <button type="button" className="btn-link" onClick={() => editar(item)} disabled={loading}>
                          {item.slides.length ? 'Editar letra' : 'Escrever letra'}
                        </button>
                      )}
                      {editado && (
                        <button type="button" className="btn-link" onClick={() => desfazerEdicao(item.marcador)} disabled={loading}>
                          Desfazer alterações
                        </button>
                      )}
                    </div>
                    {emEdicao && (
                      <EditorLetra
                        linhas={edicoes.get(item.marcador)}
                        onChange={(linhas) => mudarLetra(item.marcador, linhas)}
                        disabled={loading}
                      />
                    )}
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
