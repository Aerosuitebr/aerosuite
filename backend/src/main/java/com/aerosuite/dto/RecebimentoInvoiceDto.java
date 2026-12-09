package com.aerosuite.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record RecebimentoInvoiceDto(UUID requisicaoId, List<Linha> linhas) {
    public record Linha(String pn, BigDecimal quantidade, Integer linhaInvoice, String serial, String localizacao) {}
    public record Revisao(Linha entrada, Long itemInvoiceId, Integer linhaInvoice,
                          BigDecimal pendente, List<String> problemas) {}
    public record Resultado(int registradas, List<Revisao> revisao) {}
}
