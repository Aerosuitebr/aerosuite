package com.aerosuite.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Linha da listagem de movimentações em modo accordion:
 * {@code KIT_FCU} agrupa todas as saídas do kit de uma OS; {@code UNITARIO} é um lançamento isolado.
 */
public class MovimentacaoGrupoDto {
    public String tipoGrupo; // KIT_FCU | UNITARIO
    public String chaveGrupo;
    public Long osId;
    public Integer idOs;
    public String clienteNome;
    public Integer fcuId;
    public String fcuPn;
    public String fcuDescricao;
    public String fcuModelo;
    public String tipoMovimentacao;
    public String origemSaida;
    public String motivo;
    public String usuarioNome;
    public LocalDateTime dataMovimentacao;
    public int quantidadeItens;
    public BigDecimal quantidadeTotal;
    /** ID de uma movimentação do grupo (para abrir detalhe/estorno). */
    public Long movimentacaoAmostraId;
    public boolean expandivel;
    public List<MovimentacaoEstoqueDto> itens = new ArrayList<>();
}
