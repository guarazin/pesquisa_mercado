import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PenLine, Reply, Search, Send } from 'lucide-react';
import { buscarContatos, LIMITE_TEXTO, type CaixaMensagens, type Contato, type Mensagem } from '../services/mensagens';
import { SELLER_CHANNELS, canaisDoPerfil, perfilTemCanal } from '../services/supabase';
import { semAcento } from '../services/texto';
import { useOverlayBack, withViewTransition } from '../services/nativeUi';
import { readScreen, writeScreen } from '../services/screenMemory';
import { SkeletonList } from './SkeletonList';
import { TelaTopo } from './TelaTopo';

type Tela = { tipo: 'lista' } | { tipo: 'ler'; id: string } | { tipo: 'nova' };
type Pasta = 'recebidas' | 'enviadas';
type Modo = 'todos' | 'canais' | 'pessoa';
type Rascunho = { tela?: Tela; pasta?: Pasta; texto?: string; para?: { id: string; nome: string } | null; modo?: Modo; canais?: string[] };

interface MensagensProps {
  usuarioId: string;
  caixa: CaixaMensagens;
  regra?: string;
  canal?: string | null;
  /** Abre direto nesta mensagem, pronta para responder. */
  abrirId?: string | null;
  onVoltar?: () => void;
}

function doCanal(contato: Contato, canal: string): boolean {
  return perfilTemCanal(contato.canal, canal);
}

function destinatariosDoEnvio(contatos: Contato[], regra: string | undefined, canal: string | null | undefined, modo: Modo, canais: string[]): Contato[] {
  if (modo === 'pessoa') return [];
  const equipe = regra === 'Gerente'
    ? contatos.filter((item) => item.regra === 'Vendedor' && perfilTemCanal(canal, item.canal))
    : contatos;
  if (modo === 'todos') return regra === 'Gerente' ? equipe : contatos;
  return equipe.filter((item) => canais.some((escolhido) => doCanal(item, escolhido)));
}

function grupoEnviado(lista: Mensagem[], mensagem: Mensagem): Mensagem[] {
  if (!mensagem.envio_id) return [mensagem];
  return lista.filter((item) => item.envio_id === mensagem.envio_id);
}

function quando(value: string): string {
  const data = new Date(value);
  const hoje = new Date().toDateString() === data.toDateString();
  return data.toLocaleString('pt-BR', hoje ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit' });
}

function dataCompleta(value: string): string {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export const Mensagens: React.FC<MensagensProps> = ({ usuarioId, caixa, regra, canal, abrirId, onVoltar }) => {
  const emMassa = regra === 'Administrador' || regra === 'Gerente';
  const canaisDisponiveis = regra === 'Gerente' ? canaisDoPerfil(canal) : SELLER_CHANNELS;
  const [rascunho] = useState(() => readScreen<Rascunho>('mensagens') ?? {});
  const [pasta, setPasta] = useState<Pasta>(rascunho.pasta === 'enviadas' ? 'enviadas' : 'recebidas');
  const [tela, setTela] = useState<Tela>(abrirId ? { tipo: 'ler', id: abrirId } : rascunho.tela ?? { tipo: 'lista' });
  const [texto, setTexto] = useState(abrirId ? '' : rascunho.texto ?? '');
  const [para, setPara] = useState<{ id: string; nome: string } | null>(rascunho.para ?? null);
  const [modo, setModo] = useState<Modo>(rascunho.modo === 'todos' || rascunho.modo === 'canais' || rascunho.modo === 'pessoa' ? rascunho.modo : 'pessoa');
  const [canais, setCanais] = useState<string[]>(rascunho.canais ?? []);
  const [contatos, setContatos] = useState<Contato[] | null>(null);
  const [erroContatos, setErroContatos] = useState(false);
  const [buscaContato, setBuscaContato] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    writeScreen('mensagens', { tela, pasta, texto, para, modo, canais });
  }, [tela, pasta, texto, para, modo, canais]);

  useEffect(() => {
    if (tela.tipo !== 'nova' || contatos) return;
    let ativo = true;
    setErroContatos(false);
    buscarContatos(usuarioId)
      .then((lista) => { if (ativo) setContatos(lista); })
      .catch(() => { if (ativo) setErroContatos(true); });
    return () => { ativo = false; };
  }, [tela.tipo, contatos, usuarioId]);

  const irPara = (proxima: Tela) => {
    withViewTransition(() => {
      setTela(proxima);
      setTexto('');
      setPara(null);
      setBuscaContato('');
    });
    window.scrollTo({ top: 0 });
  };
  const voltarLista = () => irPara({ tipo: 'lista' });
  useOverlayBack(tela.tipo !== 'lista', voltarLista);

  const abrir = (mensagem: Mensagem) => {
    caixa.marcarLida(mensagem.id);
    irPara({ tipo: 'ler', id: mensagem.id });
  };

  const enviar = async (destinatarioId: string, respostaA?: string) => {
    if (!texto.trim()) {
      toast.error('Escreva a mensagem antes de enviar.');
      return;
    }
    if (!navigator.onLine) {
      toast.error('Sem internet. O texto continua aqui para você enviar depois.');
      return;
    }
    setEnviando(true);
    try {
      await caixa.enviar(destinatarioId, texto, respostaA);
      navigator.vibrate?.(10);
      toast.success('Mensagem enviada');
      setPasta('enviadas');
      voltarLista();
    } catch (error) {
      console.error('Erro ao enviar mensagem:', error);
      toast.error('A mensagem não foi enviada. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  };

  const campoTexto = (rotulo: string) => (
    <div className="form-group">
      <label className="form-label" htmlFor="mensagem-texto">{rotulo}</label>
      <textarea
        id="mensagem-texto"
        className="input-field"
        rows={5}
        maxLength={LIMITE_TEXTO}
        value={texto}
        onChange={(event) => setTexto(event.target.value)}
        disabled={enviando}
      />
      {texto.length > LIMITE_TEXTO - 200 && <span className="text-xs text-secondary">{LIMITE_TEXTO - texto.length} letras restantes</span>}
    </div>
  );

  if (tela.tipo === 'nova') {
    const termo = semAcento(buscaContato.trim());
    const encontrados = (contatos ?? []).filter((item) => !termo || semAcento(`${item.nome} ${item.regra} ${item.canal || ''}`).includes(termo));
    const modoAtual: Modo = emMassa ? modo : 'pessoa';
    const grupo = destinatariosDoEnvio(contatos ?? [], regra, canal, modoAtual, canais);
    const rotulo = modoAtual === 'todos' ? 'Todos' : canais.join(', ');
    const enviarGrupo = async () => {
      if (!texto.trim()) {
        toast.error('Escreva a mensagem antes de enviar.');
        return;
      }
      if (grupo.length === 0) {
        toast.error('Escolha quem vai receber a mensagem.');
        return;
      }
      if (!navigator.onLine) {
        toast.error('Sem internet. O texto continua aqui para você enviar depois.');
        return;
      }
      setEnviando(true);
      try {
        await caixa.enviarVarios(grupo.map((item) => item.id), texto, rotulo);
        navigator.vibrate?.(10);
        toast.success(grupo.length === 1 ? 'Mensagem enviada' : `Mensagem enviada para ${grupo.length} pessoas`);
        setPasta('enviadas');
        voltarLista();
      } catch (error) {
        console.error('Erro ao enviar mensagem:', error);
        toast.error('A mensagem não foi enviada. Tente de novo.');
      } finally {
        setEnviando(false);
      }
    };
    const escolha = (
      <div className="card mensagem-destino">
        <div className="segmented" role="group" aria-label="Quem recebe">
          {([['todos', 'Todos'], ['canais', 'Canais'], ['pessoa', 'Individual']] as const).map(([id, nome]) => (
            <button key={id} type="button" aria-pressed={modoAtual === id} disabled={enviando} onClick={() => setModo(id)}>{nome}</button>
          ))}
        </div>
        {modoAtual === 'todos' && (
          <p className="text-sm text-secondary">
            {regra === 'Gerente' ? 'Todos os vendedores dos seus canais.' : 'Todos os usuários cadastrados, menos você.'}
          </p>
        )}
        {modoAtual === 'canais' && (
          <div className="canal-checks">
            {canaisDisponiveis.map((item) => {
              const marcado = canais.includes(item);
              return (
                <label key={item} className={`carteira-option${marcado ? ' is-selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={marcado}
                    disabled={enviando}
                    onChange={() => setCanais((atual) => marcado ? atual.filter((escolhido) => escolhido !== item) : [...atual, item])}
                  />
                  <span>{item}</span>
                </label>
              );
            })}
          </div>
        )}
        {modoAtual !== 'pessoa' && (
          <p className="mensagem-contagem">{grupo.length} {grupo.length === 1 ? 'pessoa vai receber' : 'pessoas vão receber'}</p>
        )}
      </div>
    );
    return (
      <div key="nova" className="mensagens screen-forward">
        <TelaTopo titulo="Nova mensagem" onVoltar={voltarLista} />
        {emMassa && escolha}
        {modoAtual === 'pessoa' && para ? (
          <form className="card" onSubmit={(event) => { event.preventDefault(); void enviar(para.id); }}>
            <div className="mensagem-para">
              <span>Para <strong>{para.nome}</strong></span>
              <button type="button" className="btn btn-text" onClick={() => setPara(null)} disabled={enviando}>Trocar</button>
            </div>
            {campoTexto('Mensagem')}
            <button type="submit" className="btn btn-primary" disabled={enviando}>
              <Send size={18} aria-hidden="true" /> {enviando ? 'Enviando...' : 'Enviar'}
            </button>
          </form>
        ) : modoAtual === 'pessoa' ? (
          <>
            <div className="field-icon tela-busca">
              <Search size={18} aria-hidden="true" />
              <input
                type="text"
                className="input-field"
                placeholder="Para quem?"
                aria-label="Buscar usuário"
                value={buscaContato}
                onChange={(event) => setBuscaContato(event.target.value)}
                autoComplete="off"
              />
            </div>
            {erroContatos ? (
              <p className="tela-vazia">Não foi possível carregar os usuários. Confira a internet e abra de novo.</p>
            ) : !contatos ? (
              <SkeletonList rows={4} />
            ) : encontrados.length === 0 ? (
              <p className="tela-vazia">Nenhum usuário encontrado.</p>
            ) : (
              <div className="mensagens-lista">
                {encontrados.map((item) => (
                  <button key={item.id} type="button" className="linha-mensagem" onClick={() => setPara({ id: item.id, nome: item.nome })}>
                    <span>
                      <strong>{item.nome}</strong>
                      <small>{[item.regra, item.canal].filter(Boolean).join(' · ')}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : !contatos ? (
          <SkeletonList rows={2} />
        ) : (
          <form className="card" onSubmit={(event) => { event.preventDefault(); void enviarGrupo(); }}>
            {campoTexto('Mensagem')}
            <button type="submit" className="btn btn-primary" disabled={enviando || grupo.length === 0}>
              <Send size={18} aria-hidden="true" /> {enviando ? 'Enviando...' : `Enviar para ${grupo.length}`}
            </button>
          </form>
        )}
      </div>
    );
  }

  if (tela.tipo === 'ler') {
    const mensagem = caixa.todas.find((item) => item.id === tela.id);
    const original = mensagem?.resposta_a ? caixa.todas.find((item) => item.id === mensagem.resposta_a) : undefined;
    const recebida = mensagem?.destinatario_id === usuarioId;
    const enviadasJuntas = mensagem && !recebida ? grupoEnviado(caixa.enviadas, mensagem) : [];
    const lidas = enviadasJuntas.filter((item) => item.lida_em).length;
    return (
      <div key={tela.id} className="mensagens screen-forward">
        <TelaTopo titulo={recebida ? 'Mensagem recebida' : 'Mensagem enviada'} onVoltar={voltarLista} />
        {!mensagem ? (
          <p className="tela-vazia">Esta mensagem não está mais disponível.</p>
        ) : (
          <>
            <article className="card">
              <div className="mensagem-topo">
                <strong>
                  {recebida
                    ? mensagem.remetente_nome
                    : `Para ${enviadasJuntas.length > 1 ? (mensagem.envio_para || `${enviadasJuntas.length} pessoas`) : mensagem.destinatario_nome}`}
                </strong>
                <small>
                  {recebida && `${mensagem.remetente_regra} · `}{dataCompleta(mensagem.criada_em)}
                  {!recebida && enviadasJuntas.length > 1 && ` · ${lidas} de ${enviadasJuntas.length} leram`}
                  {!recebida && enviadasJuntas.length === 1 && (mensagem.lida_em ? ` · Lida em ${dataCompleta(mensagem.lida_em)}` : ' · Ainda não lida')}
                </small>
              </div>
              {original && (
                <blockquote className="mensagem-original">
                  <small>{original.remetente_id === usuarioId ? 'Você escreveu' : `${original.remetente_nome} escreveu`}</small>
                  {original.texto}
                </blockquote>
              )}
              <p className="mensagem-texto">{mensagem.texto}</p>
            </article>
            {enviadasJuntas.length > 1 && (
              <section className="card">
                <h4>Quem recebeu</h4>
                <div className="mensagens-lista">
                  {enviadasJuntas.map((item) => (
                    <div key={item.id} className="linha-mensagem">
                      <span><strong>{item.destinatario_nome}</strong></span>
                      <span className="linha-mensagem-fim"><em>{item.lida_em ? 'Lida' : 'Não lida'}</em></span>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {recebida && mensagem.remetente_id && (
              <form className="card" onSubmit={(event) => { event.preventDefault(); void enviar(mensagem.remetente_id!, mensagem.id); }}>
                {campoTexto(`Responder para ${mensagem.remetente_nome}`)}
                <button type="submit" className="btn btn-primary" disabled={enviando}>
                  <Reply size={18} aria-hidden="true" /> {enviando ? 'Enviando...' : 'Responder'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    );
  }

  const lista = pasta === 'recebidas' ? caixa.recebidas : caixa.enviadas.filter((item, index, todas) =>
    !item.envio_id || todas.findIndex((outra) => outra.envio_id === item.envio_id) === index
  );
  return (
    <div className="mensagens">
      {onVoltar && <TelaTopo titulo="Mensagens" onVoltar={onVoltar} />}
      <button type="button" className="btn btn-primary" onClick={() => irPara({ tipo: 'nova' })}>
        <PenLine size={18} aria-hidden="true" /> Nova mensagem
      </button>
      <div className="segmented" role="group" aria-label="Mensagens">
        <button type="button" aria-pressed={pasta === 'recebidas'} onClick={() => setPasta('recebidas')}>
          Recebidas{caixa.naoLidas.length > 0 && ` (${caixa.naoLidas.length})`}
        </button>
        <button type="button" aria-pressed={pasta === 'enviadas'} onClick={() => setPasta('enviadas')}>Enviadas</button>
      </div>

      {caixa.erro && <p className="notice">Sem conexão com as mensagens agora. Mostrando as últimas guardadas.</p>}

      {!caixa.carregou && caixa.todas.length === 0 ? (
        <SkeletonList rows={4} />
      ) : lista.length === 0 ? (
        <p className="tela-vazia">{pasta === 'recebidas' ? 'Você ainda não recebeu mensagens.' : 'Você ainda não enviou mensagens.'}</p>
      ) : (
        <div className="mensagens-lista">
          {lista.map((item) => {
            const nova = pasta === 'recebidas' && !item.lida_em;
            const juntas = pasta === 'enviadas' ? grupoEnviado(caixa.enviadas, item) : [item];
            const lidas = juntas.filter((enviada) => enviada.lida_em).length;
            return (
              <button key={item.envio_id || item.id} type="button" className={`linha-mensagem${nova ? ' is-nova' : ''}`} onClick={() => abrir(item)}>
                <span>
                  <strong>
                    {pasta === 'recebidas'
                      ? item.remetente_nome
                      : juntas.length > 1 ? (item.envio_para || `${juntas.length} pessoas`) : item.destinatario_nome}
                  </strong>
                  <small>{item.texto}</small>
                </span>
                <span className="linha-mensagem-fim">
                  <time dateTime={item.criada_em}>{quando(item.criada_em)}</time>
                  {nova ? <b>Nova</b> : pasta === 'enviadas' && (
                    <em>{juntas.length > 1 ? `${lidas} de ${juntas.length} leram` : item.lida_em ? 'Lida' : 'Não lida'}</em>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
