-- Expand: seções do acervo (coluna nullable; app exige secaoId em create/update)
CREATE TABLE IF NOT EXISTS ferramenta_secao (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL,
    nome VARCHAR(120) NOT NULL,
    ativa TINYINT(1) NOT NULL DEFAULT 1,
    criada_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY uk_ferramenta_secao_tenant_nome (tenant_id, nome)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO ferramenta_secao (tenant_id, nome, ativa)
SELECT CAST(id AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci, 'Geral', 1 FROM tenant
UNION
SELECT DISTINCT tenant_id COLLATE utf8mb4_0900_ai_ci, 'Geral', 1 FROM ferramenta;

ALTER TABLE ferramenta
    ADD COLUMN secao_id BIGINT NULL AFTER posicao;

UPDATE ferramenta f
SET f.secao_id = (SELECT s.id FROM ferramenta_secao s WHERE s.tenant_id = f.tenant_id AND s.nome = 'Geral' LIMIT 1)
WHERE f.secao_id IS NULL;

ALTER TABLE ferramenta
    ADD INDEX ix_ferramenta_secao (secao_id),
    ADD CONSTRAINT fk_ferramenta_secao FOREIGN KEY (secao_id) REFERENCES ferramenta_secao(id);
