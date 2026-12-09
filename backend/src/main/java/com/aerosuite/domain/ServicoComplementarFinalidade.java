package com.aerosuite.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "servico_complementar_finalidade")
public class ServicoComplementarFinalidade extends PanacheEntityBase {
    @Id
    @Column(length = 36)
    public String id;

    @Column(name = "tenant_id", length = 64)
    public String tenantId;

    @Column(nullable = false, length = 80)
    public String nome;

    @Column(nullable = false)
    public int ordem;
}
