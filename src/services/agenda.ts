import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type Semana = 1 | 2;

/** A semana vale a partir da segunda-feira em `inicio`; depois disso alterna sozinha. */
export interface ConfigSemana {
  semana: Semana;
  inicio: string;
}

const SIGLAS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
const NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const DIA_VISITA = /(DOM|SEG|TER|QUA|QUI|SEX|SAB)[A-Z]*(?:-FEIRA)?[\s\-_./]*([12])(?!\d)/g;

export const DIAS_VISITA = ([1, 2] as const).flatMap((semana) =>
  [1, 2, 3, 4, 5, 6].map((dia) => ({ codigo: `${SIGLAS[dia]}${semana}`, nome: `${NOMES[dia]} ${semana}` }))
);

/** Aceita "SEG1", "seg 1", "Segunda-feira 1" e mais de um dia; devolve "SEG1" ou "SEG1, SEG2". */
export function normalizarDiaVisita(value?: string | null): string {
  const clean = (value || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const dias = Array.from(clean.matchAll(DIA_VISITA), (match) => `${match[1]}${match[2]}`);
  return Array.from(new Set(dias)).join(', ');
}

export function visitaNoDia(diaVisita: string | null | undefined, codigo: string): boolean {
  return normalizarDiaVisita(diaVisita).split(', ').includes(codigo);
}

function dataLocal(date: Date): string {
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${mes}-${String(date.getDate()).padStart(2, '0')}`;
}

function segundaDaSemana(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
}

function lerData(value: string): Date {
  const [ano, mes, dia] = value.split('-').map(Number);
  return new Date(ano, mes - 1, dia);
}

export function lerConfigSemana(value: unknown): ConfigSemana | null {
  if (!value || typeof value !== 'object') return null;
  const { semana, inicio } = value as Partial<ConfigSemana>;
  if ((semana !== 1 && semana !== 2) || typeof inicio !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return null;
  return { semana, inicio };
}

export function semanaAtual(config: ConfigSemana, hoje: Date): Semana {
  const distancia = segundaDaSemana(hoje).getTime() - segundaDaSemana(lerData(config.inicio)).getTime();
  const semanas = Math.round(distancia / (7 * 24 * 60 * 60 * 1000));
  if (semanas % 2 === 0) return config.semana;
  return config.semana === 1 ? 2 : 1;
}

export function periodoDaSemana(hoje: Date): { inicio: Date; fim: Date } {
  const inicio = segundaDaSemana(hoje);
  return { inicio, fim: new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 6) };
}

export function diaDaAgenda(config: ConfigSemana | null, hoje: Date): { codigo: string; nome: string } | null {
  if (!config) return null;
  const semana = semanaAtual(config, hoje);
  return { codigo: `${SIGLAS[hoje.getDay()]}${semana}`, nome: `${NOMES[hoje.getDay()]} ${semana}` };
}

export function nomeDoDia(hoje: Date): string {
  return NOMES[hoje.getDay()];
}

export async function buscarSemana(): Promise<{ config: ConfigSemana | null; por: string | null; em: string | null }> {
  const { data, error } = await supabase
    .from('configuracoes')
    .select('valor, atualizado_por, atualizado_em')
    .eq('chave', 'semana')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return { config: lerConfigSemana(data?.valor), por: data?.atualizado_por ?? null, em: data?.atualizado_em ?? null };
}

export async function salvarSemana(semana: Semana, por: string): Promise<void> {
  const { error } = await supabase.from('configuracoes').upsert({
    chave: 'semana',
    valor: { semana, inicio: dataLocal(segundaDaSemana(new Date())) },
    atualizado_por: por,
    atualizado_em: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export function mesDe(date: Date): string {
  return dataLocal(date).slice(0, 7);
}

export function somarMes(mes: string, passo: number): string {
  const [ano, numero] = mes.split('-').map(Number);
  return mesDe(new Date(ano, numero - 1 + passo, 1));
}

export function limitesDoMes(mes: string): { inicio: string; fim: string } {
  return {
    inicio: lerData(`${mes}-01`).toISOString(),
    fim: lerData(`${somarMes(mes, 1)}-01`).toISOString(),
  };
}

export function nomeDoMes(mes: string, comAno = false): string {
  const nome = lerData(`${mes}-01`).toLocaleDateString('pt-BR', { month: 'long' });
  const titulo = nome.charAt(0).toUpperCase() + nome.slice(1);
  return comAno ? `${titulo} de ${mes.slice(0, 4)}` : titulo;
}

/** Só mostra 100% quando está tudo feito, e nunca 0% quando já há alguma feita. */
export function porcento(feitos: number, total: number): number {
  if (total <= 0 || feitos <= 0) return 0;
  if (feitos >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((feitos / total) * 100)));
}

/** Data de hoje que se atualiza se o app ficar aberto na virada do dia. */
export function useHoje(): Date {
  const [chave, setChave] = useState(() => dataLocal(new Date()));
  useEffect(() => {
    const conferir = () => setChave(dataLocal(new Date()));
    const timer = window.setInterval(conferir, 60_000);
    document.addEventListener('visibilitychange', conferir);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', conferir);
    };
  }, []);
  return lerData(chave);
}
