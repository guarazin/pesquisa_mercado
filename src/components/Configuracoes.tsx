import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarRange } from 'lucide-react';
import { buscarSemana, periodoDaSemana, salvarSemana, semanaAtual, useHoje, type Semana } from '../services/agenda';
import { SkeletonList } from './SkeletonList';

const CHAVE = ['admin', 'semana'];

function diaMes(date: Date): string {
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export const Configuracoes: React.FC<{ nome: string }> = ({ nome }) => {
  const queryClient = useQueryClient();
  const hoje = useHoje();
  const [salvando, setSalvando] = useState(false);
  const semanaQuery = useQuery({ queryKey: CHAVE, queryFn: buscarSemana });

  const config = semanaQuery.data?.config ?? null;
  const atual = config ? semanaAtual(config, hoje) : null;
  const { inicio, fim } = periodoDaSemana(hoje);
  const proxima = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() + 1);

  const escolher = async (semana: Semana) => {
    if (semana === atual) return;
    setSalvando(true);
    try {
      await salvarSemana(semana, nome);
      await queryClient.invalidateQueries({ queryKey: CHAVE });
      toast.success(`Pronto: estamos na semana ${semana}.`);
    } catch (error) {
      console.error('Erro ao salvar a semana:', error);
      toast.error('A semana não foi salva. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="animate-fade config">
      <section className="card">
        <h3><CalendarRange size={20} aria-hidden="true" /> Semana da agenda</h3>
        <p className="text-sm text-secondary">
          Informe em qual semana estamos. Depois o sistema alterna sozinho entre 1 e 2, toda segunda-feira.
        </p>

        {semanaQuery.isPending ? (
          <SkeletonList rows={1} height={52} />
        ) : semanaQuery.isError ? (
          <p className="notice is-danger">Não foi possível ler a configuração. Confira a internet e abra a aba de novo.</p>
        ) : (
          <>
            <div className="segmented" role="group" aria-label="Semana atual">
              {([1, 2] as const).map((semana) => (
                <button key={semana} type="button" aria-pressed={atual === semana} disabled={salvando} onClick={() => void escolher(semana)}>
                  Semana {semana}
                </button>
              ))}
            </div>
            {atual ? (
              <p className="config-status">
                De {diaMes(inicio)} a {diaMes(fim)}: <strong>semana {atual}</strong>. Em {diaMes(proxima)} começa a semana {atual === 1 ? 2 : 1}.
              </p>
            ) : (
              <p className="notice">Nenhuma semana informada. Os vendedores só veem os clientes do dia depois que você escolher.</p>
            )}
            {semanaQuery.data?.em && (
              <p className="text-xs text-secondary">
                Última alteração: {semanaQuery.data.por || 'Administrador'}, {new Date(semanaQuery.data.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
};
