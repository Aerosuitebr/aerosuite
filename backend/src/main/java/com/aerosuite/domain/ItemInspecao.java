package com.aerosuite.domain;

import java.io.Serializable;
import java.time.LocalDateTime;

// Hibernate deep-copies the persisted JSON array when tracking changes.
public record ItemInspecao(String id, Categoria categoria, String descricao,
                           Integer concluidoPorId, String concluidoPorNome, LocalDateTime concluidoEm) implements Serializable {
    public enum Categoria { INSPECAO, BOLETIM, DIRETRIZ }
}
