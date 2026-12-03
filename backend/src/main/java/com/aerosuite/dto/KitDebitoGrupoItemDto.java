package com.aerosuite.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public class KitDebitoGrupoItemDto {
    public Long movimentacaoId;
    public Long itemEstoqueId;
    public String itemCodigoRastreio;
    public String partNumber;
    public String produtoNome;
    public Integer produtoCatalogoId;
    public BigDecimal quantidade;
    public String chaveIdempotencia;
    public String motivo;
    public String usuarioNome;
    public LocalDateTime dataMovimentacao;
    public boolean jaEstornado;
    public Long movimentacaoEstornoId;
}
