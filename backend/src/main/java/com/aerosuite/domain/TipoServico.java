package com.aerosuite.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;
import org.hibernate.Session;
import java.util.List;
import java.util.Map;

@Entity
@Table(name = "tipo_servico")
public class TipoServico extends PanacheEntityBase {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Integer id;
    public String nome;

    @Column(length = 500)
    public String descricao;
    
    @Column(name = "tenant_id")
    public String tenantId;

    public static String tenantAtual() {
        return getEntityManager().unwrap(Session.class).getTenantIdentifier();
    }

    public static final String VISIVEL = "(tenantId is null or tenantId = :tenant)";

    public static TipoServico buscarVisivel(Integer id, boolean somenteAtivo) {
        return find(VISIVEL + " and id = :id" + (somenteAtivo ? " and isActive = true" : ""),
                Map.of("tenant", tenantAtual(), "id", id)).firstResult();
    }

    public static List<TipoServico> ativosVisiveis() {
        return list(VISIVEL + " and isActive = true order by nome", Map.of("tenant", tenantAtual()));
    }

    @Column(name = "fabricante_id")
    public Integer fabricanteId;

    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
    @Column(name = "checklist_obrigatorio", columnDefinition = "json")
    public ItemInspecao[] checklistObrigatorio;

    @Column(name = "isActive", nullable = false)
    public Boolean isActive = true; // Valor padrão true para novos registros
}
