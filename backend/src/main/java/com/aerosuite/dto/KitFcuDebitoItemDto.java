package com.aerosuite.dto;

/**
 * Linha do resultado da baixa automática do kit FCU no estoque.
 */
public class KitFcuDebitoItemDto {
    public Integer produtoCatalogoId;
    public String productPn;
    public String productName;
    public int quantidadeSolicitada;
    public double quantidadeDebitada;
    public double quantidadePendente;
    /** DEBITADO_TOTAL | DEBITADO_PARCIAL | SEM_ESTOQUE | JA_DEBITADO_ANTERIORMENTE */
    public String status;
    public String statusLabel;

    public KitFcuDebitoItemDto() {}
}
