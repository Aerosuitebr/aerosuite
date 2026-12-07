package com.aerosuite.service;

import com.aerosuite.i18n.ApiI18nMessages;

import com.aerosuite.domain.Fabricante;
import com.aerosuite.domain.ItemInspecao;
import com.aerosuite.domain.TipoServico;
import jakarta.ws.rs.BadRequestException;
import com.aerosuite.dto.TipoServicoDto;
import com.aerosuite.mapping.TipoServicoMapper;
import io.quarkus.hibernate.orm.panache.PanacheQuery;
import io.quarkus.panache.common.Page;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

import java.util.*;

@ApplicationScoped
public class TipoServicoService {

    @Inject TipoServicoMapper mapper;
    

    public TipoServicoDto getById(Integer id) {
        TipoServico e = TipoServico.buscarVisivel(id, true);
        return e != null ? mapper.toDto(e) : null;
    }

    public record SearchResult(List<TipoServicoDto> items, long total) {} 

    public SearchResult search(Integer page, Integer size, String sort, String q, Boolean isActive) {
        int p = page != null && page >= 0 ? page : 0;
        int s = size != null && size > 0 ? size : 10;

        Sort sortObj = Sort.by("id").ascending();
        if (sort != null && !sort.isBlank()) {
            String[] parts = sort.split(",");
            String field = parts[0].trim();
            boolean desc = parts.length > 1 && parts[1].trim().equalsIgnoreCase("desc");
            sortObj = desc ? Sort.by(field).descending() : Sort.by(field).ascending();
        }

        StringJoiner where = new StringJoiner(" and ");
        Map<String,Object> params = new HashMap<>();
        where.add(TipoServico.VISIVEL);
        params.put("tenant", TipoServico.tenantAtual());

        // Filtrar apenas ativos por padrão (se isActive não for especificado ou for true)
        if (isActive == null || isActive) {
            where.add("isActive = :isActive");
            params.put("isActive", true);
        }

        if (q != null && !q.isBlank()) { where.add("LOWER(nome) like :q"); params.put("q", "%"+q.toLowerCase()+"%"); }

        PanacheQuery<TipoServico> query = TipoServico.find(where.toString(), sortObj, params);

        long total = query.count();
        List<TipoServico> tipos = query.page(Page.of(p, s)).list();
        Set<Integer> ids = new HashSet<>();
        tipos.stream().map(tipo -> tipo.fabricanteId).filter(Objects::nonNull).forEach(ids::add);
        Map<Integer, String> nomes = new HashMap<>();
        if (!ids.isEmpty()) {
            Fabricante.<Fabricante>list("id in ?1", ids).forEach(fabricante -> nomes.put(fabricante.id, fabricante.nome));
        }
        List<TipoServicoDto> items = tipos.stream().map(tipo -> {
            TipoServicoDto dto = mapper.toDto(tipo);
            return new TipoServicoDto(dto.id(), dto.nome(), dto.isActive(), dto.fabricanteId(),
                    dto.checklistObrigatorio(), nomes.get(dto.fabricanteId()), dto.compartilhado());
        }).toList();
        return new SearchResult(items, total);
    }

    @Transactional
    public TipoServicoDto create(TipoServicoDto dto) {
        TipoServico e = mapper.toEntity(dto);
        e.tenantId = TipoServico.tenantAtual();
        configurarInspecao(e, dto);
        // Garantir que novos registros sejam sempre ativos
        if (e.isActive == null) {
            e.isActive = true;
        }
        e.persist();
        return mapper.toDto(e);
    }

    @Transactional
    public TipoServicoDto update(Integer id, TipoServicoDto dto) {
        TipoServico e = TipoServico.buscarVisivel(id, false);
        if (e == null) throw new IllegalArgumentException(ApiI18nMessages.encode(ApiI18nMessages.TIPO_SERVICO_NOT_FOUND, "id", String.valueOf(id)));
        
        // Se o DTO contém isActive=false, fazer soft delete (inativar) pelo ID
        if (dto != null && dto.isActive() != null && !dto.isActive()) {
            // Chamar método delete que faz UPDATE direto pelo ID
            return delete(id);
        }
        
        // Caso contrário, atualizar normalmente
        // Salvar o valor atual de isActive antes do update
        Boolean currentIsActive = e.isActive;
        if (e.tenantId == null && (dto.fabricanteId() != null ||
                (dto.checklistObrigatorio() != null && dto.checklistObrigatorio().length > 0))) {
            throw new BadRequestException("Cadastre uma inspeção por fabricante a partir deste tipo de serviço.");
        }
        if (e.fabricanteId != null && dto.fabricanteId() != null && !e.fabricanteId.equals(dto.fabricanteId())) {
            throw new BadRequestException("Cadastre um novo tipo de serviço para outro fabricante.");
        }
        mapper.updateEntity(dto, e);
        configurarInspecao(e, dto);
        // Restaurar o valor de isActive (não permitir alterar diretamente pelo update normal)
        e.isActive = currentIsActive;
        return mapper.toDto(e);
    }

    private void configurarInspecao(TipoServico tipo, TipoServicoDto dto) {
        if (tipo.nome == null || tipo.nome.isBlank()) {
            throw new BadRequestException("Informe o nome do tipo de serviço.");
        }
        tipo.nome = tipo.nome.trim();
        if (tipo.tenantId != null && tipo.nome.length() > 100) throw new BadRequestException("O nome da inspeção deve ter até 100 caracteres.");
        if (dto.fabricanteId() != null) {
            Fabricante fabricante = Fabricante.findById(dto.fabricanteId());
            if (fabricante == null || !Objects.equals(fabricante.tenantId, tipo.tenantId) || !Boolean.TRUE.equals(fabricante.isActive)) {
                throw new BadRequestException("Selecione um fabricante ativo.");
            }
        }
        if (tipo.checklistObrigatorio == null || tipo.checklistObrigatorio.length == 0) {
            tipo.checklistObrigatorio = null;
            return;
        }
        if (tipo.fabricanteId == null) throw new BadRequestException("Selecione o fabricante do checklist.");
        if (dto.checklistObrigatorio() == null) return;
        tipo.checklistObrigatorio = Arrays.stream(tipo.checklistObrigatorio).map(item -> {
            if (item == null || item.categoria() == null || item.descricao() == null ||
                    item.descricao().isBlank() || item.descricao().length() > 2000) {
                throw new jakarta.ws.rs.BadRequestException("Informe a categoria e a descrição de cada item obrigatório (até 2.000 caracteres).");
            }
            return new ItemInspecao(UUID.randomUUID().toString(), item.categoria(),
                    item.descricao().trim(), null, null, null);
        }).toArray(ItemInspecao[]::new);
    }

    @Transactional
    public TipoServicoDto delete(Integer id) {
        if (id == null) {
            throw new IllegalArgumentException(ApiI18nMessages.encode(ApiI18nMessages.TIPO_SERVICO_ID_REQUIRED));
        }
        TipoServico tipo = TipoServico.buscarVisivel(id, false);
        if (tipo == null) {
            throw new IllegalArgumentException(ApiI18nMessages.encode(ApiI18nMessages.TIPO_SERVICO_NOT_FOUND,
                    "id", String.valueOf(id)));
        }
        tipo.isActive = false;
        return mapper.toDto(tipo);
    }
    
    @Transactional
    public TipoServicoDto inactivate(Integer id) {
        return delete(id); // Alias para delete (soft delete)
    }
}
