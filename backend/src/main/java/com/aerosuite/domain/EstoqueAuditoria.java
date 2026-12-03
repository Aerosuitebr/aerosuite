package com.aerosuite.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "estoque_auditoria")
public class EstoqueAuditoria extends PanacheEntityBase {
    @org.hibernate.annotations.TenantId
    @Column(name = "tenant_id", nullable = false, length = 64)
    public String tenantId;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "acao", nullable = false, length = 40)
    public String acao;

    @Column(name = "origem", length = 40)
    public String origem;

    @Column(name = "os_id")
    public Long osId;

    @Column(name = "fcu_id")
    public Integer fcuId;

    @Column(name = "movimentacao_referencia_id")
    public Long movimentacaoReferenciaId;

    @Column(name = "chave_grupo", length = 160)
    public String chaveGrupo;

    @Column(name = "motivo", nullable = false, columnDefinition = "TEXT")
    public String motivo;

    @Column(name = "detalhe_json", columnDefinition = "MEDIUMTEXT")
    public String detalheJson;

    @Column(name = "qtd_itens", nullable = false)
    public Integer qtdItens = 0;

    @Column(name = "quantidade_total", nullable = false, precision = 14, scale = 3)
    public BigDecimal quantidadeTotal = BigDecimal.ZERO;

    @Column(name = "usuario_id")
    public Long usuarioId;

    @Column(name = "usuario_nome", length = 200)
    public String usuarioNome;

    @Column(name = "usuario_email", length = 200)
    public String usuarioEmail;

    @Column(name = "ip_origem", length = 80)
    public String ipOrigem;

    @Column(name = "user_agent", length = 500)
    public String userAgent;

    @Column(name = "data_hora", nullable = false)
    public LocalDateTime dataHora;

    @PrePersist
    public void prePersist() {
        if (dataHora == null) {
            dataHora = LocalDateTime.now();
        }
        if (qtdItens == null) {
            qtdItens = 0;
        }
        if (quantidadeTotal == null) {
            quantidadeTotal = BigDecimal.ZERO;
        }
    }

    public static final String ACAO_ESTORNO_KIT_FCU = "ESTORNO_KIT_FCU";
    public static final String ORIGEM_KIT_FCU = "OS_FCU_KIT";
    public static final String ORIGEM_KIT_FCU_ESTORNO = "OS_FCU_KIT_ESTORNO";
}
