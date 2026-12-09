package com.aerosuite.api;

import com.aerosuite.domain.ServicoComplementar;
import com.aerosuite.domain.ServicoComplementarFinalidade;
import com.aerosuite.security.RequiresFuncionalidades;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import org.hibernate.exception.ConstraintViolationException;
import org.hibernate.Session;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Path("/api/servicos-complementares")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class ServicoComplementarResource {
    public record Dados(Long id, String nome, String descricao, boolean ativo, boolean emUso,
                        long quantidadeOs, Instant criadoEm, Instant atualizadoEm, String finalidade) {
        static Dados de(ServicoComplementar servico) {
            return de(servico, 0);
        }

        static Dados de(ServicoComplementar servico, long quantidadeOs) {
            return new Dados(servico.id, servico.nome, servico.descricao, servico.ativo,
                    quantidadeOs > 0, quantidadeOs, servico.criadoEm, servico.atualizadoEm, servico.finalidade);
        }
    }

    public record Disponibilidade(Boolean ativo) {}
    public record Finalidade(String id, String nome) {}
    public record NovaFinalidade(String nome) {}

    @GET
    @Path("/finalidades")
    @RequiresFuncionalidades(anyOf = {"TIPOS_SERVICO", "ORDEM_SERVICO"})
    public List<Finalidade> listarFinalidades() {
        return ServicoComplementarFinalidade.<ServicoComplementarFinalidade>list(
                        "where tenantId is null or tenantId = ?1 order by ordem, nome, id", tenantAtual())
                .stream().map(item -> new Finalidade(item.id, item.nome)).toList();
    }

    @POST
    @Path("/finalidades")
    @Transactional
    @RequiresFuncionalidades(allOf = {"TIPOS_SERVICO"})
    public Finalidade criarFinalidade(NovaFinalidade dados) {
        String nome = dados == null || dados.nome() == null ? "" : dados.nome().strip().replaceAll("\\s+", " ");
        if (nome.isEmpty() || nome.length() > 80) {
            throw new BadRequestException("Informe um nome de finalidade com até 80 caracteres.");
        }
        String tenant = tenantAtual();
        if (ServicoComplementarFinalidade.count(
                "lower(nome) = lower(?1) and (tenantId is null or tenantId = ?2)", nome, tenant) > 0) {
            throw new ClientErrorException("Já existe uma finalidade com esse nome.", 409);
        }
        var finalidade = new ServicoComplementarFinalidade();
        finalidade.id = UUID.randomUUID().toString();
        finalidade.tenantId = tenant;
        finalidade.nome = nome;
        finalidade.ordem = 100;
        try {
            finalidade.persistAndFlush();
        } catch (ConstraintViolationException e) {
            if (e.getConstraintName() != null && e.getConstraintName().contains("uq_finalidade_complementar_tenant_nome")) {
                throw new ClientErrorException("Já existe uma finalidade com esse nome.", 409, e);
            }
            throw e;
        }
        return new Finalidade(finalidade.id, finalidade.nome);
    }

    private String tenantAtual() {
        return ServicoComplementar.getEntityManager().unwrap(Session.class).getTenantIdentifier();
    }

    @GET
    @RequiresFuncionalidades(allOf = {"TIPOS_SERVICO"})
    public List<Dados> listar() {
        List<ServicoComplementar> catalogo = ServicoComplementar.list("order by ativo desc, nome, id");
        if (catalogo.isEmpty()) return List.of();
        Map<Long, Long> quantidadePorServico = contarOrdensVinculadas();
        return catalogo.stream().map(servico -> Dados.de(servico, quantidadePorServico.getOrDefault(servico.id, 0L))).toList();
    }

    private Map<Long, Long> contarOrdensVinculadas() {
        var em = ServicoComplementar.getEntityManager();
        String tenant = tenantAtual();
        List<?> resultado = em.createNativeQuery("""
                SELECT vinculo.servico_id, COUNT(DISTINCT os.id)
                FROM os
                CROSS JOIN JSON_TABLE(os.servicos_complementares, '$[*]'
                    COLUMNS (servico_id BIGINT PATH '$.servicoId')) AS vinculo
                WHERE os.tenant_id = :tenant AND os.is_active = TRUE
                    AND vinculo.servico_id IS NOT NULL
                GROUP BY vinculo.servico_id
                """).setParameter("tenant", tenant).getResultList();
        Map<Long, Long> quantidades = new HashMap<>();
        for (Object registro : resultado) {
            Object[] colunas = (Object[]) registro;
            quantidades.put(((Number) colunas[0]).longValue(), ((Number) colunas[1]).longValue());
        }
        return quantidades;
    }

    @GET
    @Path("/opcoes-os")
    @RequiresFuncionalidades(allOf = {"ORDEM_SERVICO"})
    public List<Dados> listarOpcoesOs() {
        return ServicoComplementar.<ServicoComplementar>list("ativo = true order by nome, id")
                .stream().map(Dados::de).toList();
    }

    @POST
    @Transactional
    @RequiresFuncionalidades(allOf = {"TIPOS_SERVICO"})
    public Dados criar(Dados dados) {
        var servico = new ServicoComplementar();
        aplicar(servico, dados);
        try {
            servico.persistAndFlush();
        } catch (ConstraintViolationException e) {
            throw duplicado(e);
        }
        return Dados.de(servico);
    }

    @PUT
    @Path("/{id}")
    @Transactional
    @RequiresFuncionalidades(allOf = {"TIPOS_SERVICO"})
    public Dados atualizar(@PathParam("id") Long id, Dados dados) {
        ServicoComplementar servico = buscarParaEdicao(id);
        aplicar(servico, dados);
        try {
            ServicoComplementar.flush();
        } catch (ConstraintViolationException e) {
            throw duplicado(e);
        }
        return Dados.de(servico);
    }

    @PATCH
    @Path("/{id}/disponibilidade")
    @Transactional
    @RequiresFuncionalidades(allOf = {"TIPOS_SERVICO"})
    public Dados atualizarDisponibilidade(@PathParam("id") Long id, Disponibilidade disponibilidade) {
        if (disponibilidade == null || disponibilidade.ativo() == null) {
            throw new BadRequestException("Informe a disponibilidade do serviço.");
        }
        ServicoComplementar servico = buscarParaEdicao(id);
        servico.ativo = disponibilidade.ativo();
        ServicoComplementar.flush();
        return Dados.de(servico);
    }

    private ServicoComplementar buscarParaEdicao(Long id) {
        ServicoComplementar servico = ServicoComplementar.<ServicoComplementar>find("id", id)
                .withLock(LockModeType.PESSIMISTIC_WRITE).firstResult();
        if (servico == null) throw new NotFoundException("Serviço complementar não encontrado.");
        return servico;
    }

    private void aplicar(ServicoComplementar servico, Dados dados) {
        if (dados == null || dados.nome() == null || dados.nome().isBlank()) {
            throw new BadRequestException("Informe o nome do serviço.");
        }
        String nome = dados.nome().strip().replaceAll("\\s+", " ");
        String descricao = dados.descricao() == null ? "" : dados.descricao().strip();
        if (nome.length() > 120 || descricao.length() > 500) {
            throw new BadRequestException("Use até 120 caracteres no nome e 500 na descrição.");
        }
        if (dados.finalidade() != null) {
            ServicoComplementarFinalidade finalidade = ServicoComplementarFinalidade.findById(dados.finalidade());
            if (finalidade == null || !finalidade.id.equals(dados.finalidade())
                    || (finalidade.tenantId != null && !Objects.equals(finalidade.tenantId, tenantAtual()))) {
                throw new BadRequestException("Selecione uma finalidade válida.");
            }
        }
        servico.nome = nome;
        servico.descricao = descricao.isEmpty() ? null : descricao;
        servico.finalidade = dados.finalidade();
        servico.ativo = dados.ativo();
    }

    private RuntimeException duplicado(ConstraintViolationException e) {
        if (e.getConstraintName() != null && e.getConstraintName().contains("uq_servico_complementar_tenant_nome")) {
            return new ClientErrorException("Já existe um serviço complementar com esse nome.", 409, e);
        }
        return e;
    }
}
