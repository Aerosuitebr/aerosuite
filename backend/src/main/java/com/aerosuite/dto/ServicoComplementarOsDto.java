package com.aerosuite.dto;

import java.io.Serializable;
import java.time.LocalDateTime;

public record ServicoComplementarOsDto(
        Long servicoId,
        String nome,
        String observacao,
        Integer concluidoPorId,
        String concluidoPorNome,
        LocalDateTime concluidoEm) implements Serializable {

    public ServicoComplementarOsDto(Long servicoId, String nome, String observacao) {
        this(servicoId, nome, observacao, null, null, null);
    }
}
