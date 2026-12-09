INSERT INTO servico_complementar (tenant_id, nome, descricao, ativo, finalidade)
SELECT t.tenant_id, s.nome, s.descricao, 1, NULL
FROM (
    SELECT CAST(id AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci AS tenant_id FROM tenant
) t
CROSS JOIN (
    SELECT 'Limpeza Técnica' AS nome, 'Aplicar após a desmontagem do componente.' AS descricao
    UNION ALL SELECT 'Registro fotográfico', 'Registro das condições do componente no recebimento, das ocorrências identificadas durante o serviço ou da condição final antes da entrega.'
    UNION ALL SELECT 'Conferência de identificação', 'Conferência das marcações, do número de peça (P/N) e do número de série (S/N) com os dados da OS e da documentação de recebimento'
    UNION ALL SELECT 'Levantamento dimensional', 'Medição dos pontos indicados na OS, com registro dos resultados e da referência técnica utilizada'
    UNION ALL SELECT 'Preservação para armazenamento', 'Aplicação das medidas de proteção previstas para o componente durante o período de armazenamento, conforme a documentação aplicável.'
    UNION ALL SELECT 'Embalagem para transporte', 'Acondicionamento do componente com proteção e identificação adequadas às condições de transporte indicadas na OS.'
    UNION ALL SELECT 'Conferência de acessórios recebidos', 'Registro dos acessórios, conectores, tampas e demais itens enviados com o componente, para conferência na devolução.'
) s
WHERE NOT EXISTS (
    SELECT 1 FROM servico_complementar sc
    WHERE sc.tenant_id = t.tenant_id AND sc.nome = s.nome
);
