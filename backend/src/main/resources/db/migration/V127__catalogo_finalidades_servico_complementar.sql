CREATE TABLE servico_complementar_finalidade (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    tenant_id VARCHAR(64) NULL,
    nome VARCHAR(80) NOT NULL,
    ordem INT NOT NULL,
    CONSTRAINT uq_finalidade_complementar_tenant_nome UNIQUE (tenant_id, nome)
);

INSERT INTO servico_complementar_finalidade (id, nome, ordem) VALUES
    ('RECEBIMENTO', 'Recebimento', 10),
    ('EXECUCAO', 'Execução', 20),
    ('EXPEDICAO', 'Expedição', 30),
    ('DOCUMENTACAO', 'Documentação', 40),
    ('ARMAZENAMENTO', 'Armazenamento', 50);

ALTER TABLE servico_complementar
    MODIFY COLUMN finalidade VARCHAR(36) NULL;

ALTER TABLE servico_complementar
    ADD CONSTRAINT fk_servico_complementar_finalidade
    FOREIGN KEY (finalidade) REFERENCES servico_complementar_finalidade (id);
