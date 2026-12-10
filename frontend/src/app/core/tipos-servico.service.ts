import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../environments/environment';

export interface Page<T> { items: T[]; totalElements: number; totalPages: number; page: number; size: number; sort?: string; }

export const categoriasInspecao = [
  { id: 'INSPECAO', nome: 'Serviços de inspeção' },
  { id: 'BOLETIM', nome: 'Boletins de serviço' },
  { id: 'DIRETRIZ', nome: 'Diretrizes de aeronavegabilidade (ADs/DAs)' }
] as const;

export interface ItemObrigatorio {
  categoria: typeof categoriasInspecao[number]['id'];
  descricao: string;
}

export interface ItemChecklistInspecao extends ItemObrigatorio {
  id: string;
  concluidoEm?: string | null;
  concluidoPorNome?: string | null;
}

export interface TipoServico {
  id?: number;
  nome?: string;
  descricao?: string | null;
  fabricanteId?: number | null;
  fabricanteNome?: string | null;
  compartilhado?: boolean;
  checklistObrigatorio?: ItemObrigatorio[] | null;
  [key: string]: any;
}

export interface TipoServicoCatalogoItem {
  tipo: TipoServico;
  quantidadeOs: number;
}

export interface TipoServicoCatalogo {
  items: TipoServicoCatalogoItem[];
  totalElements: number;
  page: number;
  size: number;
  resumo: Record<'todos' | 'comChecklist' | 'semChecklist', number>;
}

function nomeNormalizado(nome?: string): string {
  return nome?.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR') ?? '';
}

export function opcoesTipoServicoOs(catalogo: TipoServico[], fabricanteId: number | null, selecionado: number | null) {
  const corresponde = (tipo: TipoServico) => tipo.fabricanteId != null && tipo.fabricanteId === fabricanteId;
  const nomesComChecklist = new Set(catalogo
    .filter(tipo => corresponde(tipo) && !!tipo.checklistObrigatorio?.length)
    .map(tipo => nomeNormalizado(tipo.nome)));
  return catalogo
    .filter(tipo => tipo.id === selecionado || corresponde(tipo) || (tipo.fabricanteId == null &&
      !nomesComChecklist.has(nomeNormalizado(tipo.nome))))
    .map(tipo => ({
      ...tipo,
      rotulo: tipo.fabricanteId != null
        ? `${tipo.nome} · ${tipo.fabricanteNome || 'Fabricante ' + tipo.fabricanteId}`
        : `${tipo.nome} · Sem checklist`
    }));
}

@Injectable({ providedIn: 'root' })
export class TipoServicoService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/tipos-servico`;
  list(params: any = {}) {
    let hp = new HttpParams();
    // Filtrar apenas registros ativos por padrão
    hp = hp.set('isActive', 'true');
    for (const [k,v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') hp = hp.set(k, String(v));
    return this.http.get<Page<TipoServico>>(this.base, { params: hp });
  }
  getById(id: number) { return this.http.get<TipoServico>(`${this.base}/${id}`); }
  catalogo(page: number, size: number, q: string, comChecklist?: boolean) {
    const params = new HttpParams({ fromObject: { page, size, q,
      ...(comChecklist == null ? {} : { comChecklist }) } });
    return this.http.get<TipoServicoCatalogo>(this.base + '/catalogo', { params });
  }
  update(id: number, body: any) { return this.http.put<TipoServico>(`${this.base}/${id}`, body); }
  delete(id: number) { return this.http.delete<TipoServico>(`${this.base}/${id}`); }
  create(body: any) { return this.http.post<TipoServico>(this.base, body); }
}
