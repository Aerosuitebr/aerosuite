SET @tipo_servico_descricao_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'tipo_servico' AND column_name = 'descricao'),
    'SELECT 1',
    'ALTER TABLE tipo_servico ADD COLUMN descricao VARCHAR(500) NULL'
);
PREPARE tipo_servico_descricao_stmt FROM @tipo_servico_descricao_ddl;
EXECUTE tipo_servico_descricao_stmt;
DEALLOCATE PREPARE tipo_servico_descricao_stmt;
