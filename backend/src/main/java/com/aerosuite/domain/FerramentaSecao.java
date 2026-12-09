package com.aerosuite.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "ferramenta_secao")
public class FerramentaSecao extends PanacheEntityBase {
    @org.hibernate.annotations.TenantId
    @Column(name = "tenant_id", nullable = false, length = 64)
    public String tenantId;
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false, length = 120)
    public String nome;

    @Column(nullable = false)
    public boolean ativa = true;

    @Column(name = "criada_em", nullable = false)
    public LocalDateTime criadaEm;
}
