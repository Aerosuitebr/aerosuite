import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface FinalidadeServicoComplementar {
  id: string;
  nome: string;
}

export interface ServicoComplementar {
  id: number;
  nome: string;
  descricao: string | null;
  ativo: boolean;
  finalidade?: string | null;
  emUso?: boolean;
  quantidadeOs?: number;
  criadoEm?: string | null;
  atualizadoEm?: string | null;
}

export interface ServicoComplementarOs {
  servicoId: number;
  nome: string;
  observacao: string | null;
  concluidoPorId?: number | null;
  concluidoPorNome?: string | null;
  concluidoEm?: string | null;
}

@Injectable({ providedIn: 'root' })
export class ServicosComplementaresService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/servicos-complementares';

  listar() {
    return this.http.get<ServicoComplementar[]>(this.url);
  }

  listarFinalidades() {
    return this.http.get<FinalidadeServicoComplementar[]>(this.url + '/finalidades');
  }

  criarFinalidade(nome: string) {
    return this.http.post<FinalidadeServicoComplementar>(this.url + '/finalidades', { nome });
  }

  opcoesOs() {
    return this.http.get<ServicoComplementar[]>(this.url + '/opcoes-os');
  }

  salvar(dados: Pick<ServicoComplementar, 'nome' | 'descricao' | 'ativo' | 'finalidade'>, id?: number) {
    return id == null
      ? this.http.post<ServicoComplementar>(this.url, dados)
      : this.http.put<ServicoComplementar>(this.url + '/' + id, dados);
  }

  atualizarDisponibilidade(id: number, ativo: boolean) {
    return this.http.patch<ServicoComplementar>(this.url + '/' + id + '/disponibilidade', { ativo });
  }
}
