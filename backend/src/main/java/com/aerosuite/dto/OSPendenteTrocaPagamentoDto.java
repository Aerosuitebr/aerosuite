package com.aerosuite.dto;

import java.math.BigDecimal;

/**
 * Resumo de OS com ao menos um item de troca eventual sem pagamento confirmado (pago null ou false).
 */
public class OSPendenteTrocaPagamentoDto {
    public Long id;
    public Integer idOs;
    public String clienteNome;
    public String numOsOriginal;
    /** Quantidade de itens com pago IS NULL ou pago = 0 */
    public int itensPendentesPagamento;
    public int itensConfirmados;
    public int itensPendentesSemValor;
    public BigDecimal valorPendente;
    public Integer diasPendencia;

    public OSPendenteTrocaPagamentoDto() {}

    public OSPendenteTrocaPagamentoDto(Long id, Integer idOs, String clienteNome, String numOsOriginal,
            int itensPendentesPagamento, int itensConfirmados, int itensPendentesSemValor, BigDecimal valorPendente,
            Integer diasPendencia) {
        this.id = id;
        this.idOs = idOs;
        this.clienteNome = clienteNome;
        this.numOsOriginal = numOsOriginal;
        this.itensPendentesPagamento = itensPendentesPagamento;
        this.itensConfirmados = itensConfirmados;
        this.itensPendentesSemValor = itensPendentesSemValor;
        this.valorPendente = valorPendente;
        this.diasPendencia = diasPendencia;
    }
}
