package com.aerosuite.mapping;

import com.aerosuite.domain.TipoServico;
import com.aerosuite.dto.TipoServicoDto;
import org.mapstruct.*;

@Mapper(componentModel = "cdi")
public interface TipoServicoMapper {
    @Mapping(target = "nome", expression = "java(com.aerosuite.util.DisplayTextRepair.repair(e.nome))")
    @Mapping(target = "fabricanteNome", ignore = true)
    @Mapping(target = "compartilhado", expression = "java(e.tenantId == null)")
    TipoServicoDto toDto(TipoServico e);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "tenantId", ignore = true)
    @BeanMapping(nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.IGNORE)
    void updateEntity(TipoServicoDto dto, @MappingTarget TipoServico entity);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "isActive", ignore = true)
    @Mapping(target = "tenantId", ignore = true)
    TipoServico toEntity(TipoServicoDto dto);
}
