CREATE TABLE servico_complementar (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL,
    nome VARCHAR(120) NOT NULL,
    descricao VARCHAR(500) NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE KEY uq_servico_complementar_tenant_nome (tenant_id, nome)
);

ALTER TABLE os ADD COLUMN servicos_complementares JSON NULL;
