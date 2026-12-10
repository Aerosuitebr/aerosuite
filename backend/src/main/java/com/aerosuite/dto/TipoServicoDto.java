package com.aerosuite.dto;

import com.aerosuite.domain.ItemInspecao;

public record TipoServicoDto(
        Integer id,
        String nome,
        Boolean isActive,
        Integer fabricanteId,
        ItemInspecao[] checklistObrigatorio,
        String fabricanteNome,
        boolean compartilhado,
        String descricao
) {
    public TipoServicoDto(Integer id, String nome, Boolean isActive, Integer fabricanteId,
                          ItemInspecao[] checklistObrigatorio, String fabricanteNome, boolean compartilhado) {
        this(id, nome, isActive, fabricanteId, checklistObrigatorio, fabricanteNome, compartilhado, null);
    }

    public TipoServicoDto(Integer id, String nome, Boolean isActive, Integer fabricanteId,
                          ItemInspecao[] checklistObrigatorio, String fabricanteNome) {
        this(id, nome, isActive, fabricanteId, checklistObrigatorio, fabricanteNome, false);
    }
}
