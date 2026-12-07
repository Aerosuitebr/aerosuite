ALTER TABLE tipo_servico
    ADD COLUMN tenant_id VARCHAR(64) NULL,
    ADD COLUMN fabricante_id INT NULL,
    ADD COLUMN checklist_obrigatorio JSON NULL;

ALTER TABLE os
    ADD COLUMN tipo_servico_catalogo_id INT NULL,
    ADD COLUMN checklist_inspecao JSON NULL,
    ADD COLUMN panes_piloto TEXT NULL,
    ADD COLUMN panes_mecanico TEXT NULL;
