package com.aerosuite.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

public class KitDebitoGrupoDetalheDto {
    public Long movimentacaoOrigemId;
    public Long osId;
    public Integer idOs;
    public String clienteNome;
    public LocalDateTime dtAberturaOs;
    public Integer fcuId;
    public String fcuPn;
    public String fcuCodigo;
    public String fcuDescricao;
    public String fcuModelo;
    public String origemSaida;
    public String motivoResumo;
    public LocalDateTime dataDebito;
    public String usuarioDebitoNome;
    public int quantidadeItens;
    public BigDecimal quantidadeTotal;
    public int quantidadeItensPendentesEstorno;
    public int quantidadeItensJaEstornados;
    public boolean podeEstornar;
    public boolean jaEstornadoIntegralmente;
    public String mensagem;
    public List<KitDebitoGrupoItemDto> itens = new ArrayList<>();
}
