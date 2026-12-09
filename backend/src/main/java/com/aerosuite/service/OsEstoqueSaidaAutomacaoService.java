package com.aerosuite.service;

import org.jboss.logging.Logger;
import com.aerosuite.domain.AssociacaoFcu;
import com.aerosuite.domain.OS;
import com.aerosuite.domain.OsKitFcuDeficit;
import com.aerosuite.domain.OsSolicitacaoTrocaItem;
import com.aerosuite.domain.Product;
import com.aerosuite.dto.ConsultaDisponibilidadeLinhaDto;
import com.aerosuite.dto.DisponibilidadePnResultDto;
import com.aerosuite.dto.KitFcuDebitoItemDto;
import com.aerosuite.dto.KitFcuDebitoResultadoDto;
import com.aerosuite.dto.KitFcuDeficitItemDto;
import com.aerosuite.dto.KitFcuDeficitPreviewDto;
import com.aerosuite.dto.OSSolicitacaoTrocaItemDto;
import com.aerosuite.i18n.ApiI18nMessages;
import com.aerosuite.security.TenantDataAccess;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Débito automático de estoque ligado à OS: kit do FCU e itens de troca eventual marcados como pagos.
 */
@ApplicationScoped
public class OsEstoqueSaidaAutomacaoService {
    private void enriquecerDeficits(List<KitFcuDeficitItemDto> itens) {
        for (KitFcuDeficitItemDto item : itens) {
            String pn = item.productPn == null ? "" : item.productPn.trim().toLowerCase(Locale.ROOT);
            item.cadastradoNoCatalogo = !pn.isBlank() && Product.count("lower(trim(productpn)) = ?1", pn) > 0;
            item.temEntradaEstoque = !pn.isBlank() && com.aerosuite.domain.ItemEstoque.count("lower(trim(partNumber)) = ?1 and isActive = true", pn) > 0;
            item.quantidadeEntradaPendente = item.deficit;
            item.situacaoEstoque = !item.cadastradoNoCatalogo ? "SEM_CADASTRO" : !item.temEntradaEstoque ? "SEM_ENTRADA" : item.quantidadeDisponivel <= 0 ? "SEM_DISPONIVEL" : "INSUFICIENTE";
            item.situacaoLabel = switch (item.situacaoEstoque) {
                case "SEM_CADASTRO" -> "Sem cadastro no catálogo";
                case "SEM_ENTRADA" -> "Cadastrado no catálogo, sem entrada no estoque";
                case "SEM_DISPONIVEL" -> "Sem unidades disponíveis";
                default -> "Estoque insuficiente";
            };
        }
    }

    private static final Logger LOG = Logger.getLogger(OsEstoqueSaidaAutomacaoService.class);

    public static final String ORIGEM_KIT_FCU = "OS_FCU_KIT";
    public static final String ORIGEM_TROCAS_EVENTUAL = "TROCAS_EVENTUAL";

    @Inject
    EstoqueService estoqueService;

    @Inject
    OsKitFcuDeficitWriter deficitWriter;

    @Inject
    jakarta.enterprise.event.Event<CapacidadeFilaSyncService.DeficitAtualizado> deficitAtualizado;

    @Inject
    TenantDataAccess tenantDataAccess;

    /**
     * Calcula o déficit do kit FCU em relação ao estoque atualmente disponível.
     * Não persiste nada; é usado para o preview antes de salvar a OS.
     */
    public KitFcuDeficitPreviewDto previewDeficitKitFcu(Integer fcuId) {
        KitFcuDeficitPreviewDto out = new KitFcuDeficitPreviewDto();
        out.fcuId = fcuId;
        if (fcuId == null || fcuId <= 0) {
            return out;
        }
        List<KitFcuDeficitItemDto> deficits = calcularDeficitParaFcu(fcuId.longValue());
        out.itens = deficits;
        out.quantidadeItensFaltantes = deficits.size();
        out.temDeficit = !deficits.isEmpty();
        return out;
    }

    public void registrarKitFcuAposSalvarOs(OS os, Long usuarioId, String usuarioNome) {
        debitarKitFcuComResultado(os, usuarioId, usuarioNome);
    }

    /**
     * Baixa o kit FCU da OS no estoque (modo tolerante) e devolve o detalhamento por P/N
     * para exibição premium no frontend.
     */
    public KitFcuDebitoResultadoDto debitarKitFcuComResultado(OS os, Long usuarioId, String usuarioNome) {
        KitFcuDebitoResultadoDto out = new KitFcuDebitoResultadoDto();
        if (os == null || os.id == null) {
            out.sucesso = false;
            out.mensagem = "OS inválida para débito de estoque.";
            return out;
        }
        OS.getEntityManager().lock(os, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        out.osId = os.id;
        out.fcuId = os.idFcu;
        if (os.idFcu == null || os.idFcu <= 0) {
            out.sucesso = false;
            out.mensagem = "A OS não possui Produto Aeronáutico (FCU) para debitar o kit.";
            return out;
        }

        List<AssociacaoFcu> assocs = AssociacaoFcu.list("idFcu = ?1 and isActive = true", os.idFcu.longValue());
        if (assocs == null || assocs.isEmpty()) {
            // Não fingir sucesso: sem kit não há baixa nem movimentação — evita falso “débito ok”.
            out.sucesso = false;
            out.mensagem = "Este Produto Aeronáutico (FCU) não possui produtos associados no kit. "
                    + "Cadastre as associações do FCU antes de debitar o estoque.";
            return out;
        }

        Long uid = usuarioId != null ? usuarioId : 0L;
        String unome = usuarioNome != null ? usuarioNome : "Sistema";
        Map<String, AggKitItem> kitPorPn = montarKitPorPn(assocs, true);

        for (AggKitItem agg : kitPorPn.values()) {
            String chaveLinha = ORIGEM_KIT_FCU + "|" + os.id + "|P" + agg.idProduto;
            KitFcuDebitoItemDto linha = new KitFcuDebitoItemDto();
            linha.produtoCatalogoId = agg.idProduto;
            linha.productPn = agg.pn;
            linha.productName = agg.nome;
            linha.quantidadeSolicitada = agg.quantidade;

            BigDecimal solicitada = BigDecimal.valueOf(agg.quantidade);
            BigDecimal jaDebitado = estoqueService.quantidadeDebitadaPorChaveLinha(chaveLinha);
            if (jaDebitado.compareTo(solicitada) >= 0) {
                linha.quantidadeDebitada = solicitada.doubleValue();
                linha.quantidadePendente = 0;
                linha.status = "JA_DEBITADO_ANTERIORMENTE";
                linha.statusLabel = "Já debitado anteriormente";
                out.quantidadeItensJaDebitados++;
            } else {
                BigDecimal pendente = estoqueService.consumirPorPartNumberFifo(
                        os.id,
                        agg.pn,
                        solicitada,
                        uid,
                        unome,
                        "Kit FCU na OS " + os.id + " (FCU " + os.idFcu + ")",
                        ORIGEM_KIT_FCU,
                        agg.idProduto,
                        chaveLinha,
                        false);
                BigDecimal totalDebitado = estoqueService.quantidadeDebitadaPorChaveLinha(chaveLinha);
                double debitado = totalDebitado != null ? totalDebitado.doubleValue() : 0d;
                double pend = Math.max(0d, agg.quantidade - debitado);
                // Preferir o maior “faltante” entre saldo pela chave e o retorno do FIFO desta tentativa
                if (pendente != null && pendente.doubleValue() > pend) {
                    pend = pendente.doubleValue();
                    debitado = Math.max(0d, agg.quantidade - pend);
                }
                linha.quantidadeDebitada = debitado;
                linha.quantidadePendente = pend;
                if (pend <= 0) {
                    linha.status = "DEBITADO_TOTAL";
                    linha.statusLabel = "Debitado integralmente";
                    out.quantidadeItensDebitadosTotal++;
                } else if (debitado > 0) {
                    linha.status = "DEBITADO_PARCIAL";
                    linha.statusLabel = "Debitado parcialmente";
                    out.quantidadeItensParciais++;
                } else {
                    linha.status = "SEM_ESTOQUE";
                    linha.statusLabel = "Sem estoque disponível";
                    out.quantidadeItensSemEstoque++;
                }
            }
            out.itens.add(linha);
        }

        // Query nativa de disponibilidade não vê alterações não flushadas na mesma TX.
        try {
            OS.getEntityManager().flush();
        } catch (Exception e) {
            System.err.println("OsEstoqueSaidaAutomacaoService - flush pós-débito (OS " + os.id
                    + "): " + e.getMessage());
        }

        // Déficit refletindo o estoque APÓS o débito (antes gravava o snapshot pré-baixa).
        List<KitFcuDeficitItemDto> deficits = calcularDeficit(kitPorPn, os.id);
        try {
            deficitWriter.substituirDeficitsDaOs(os, deficits);
            deficitAtualizado.fire(new CapacidadeFilaSyncService.DeficitAtualizado(os.id));
        } catch (Exception e) {
            LOG.warnf(e, "OsEstoqueSaidaAutomacaoService - persistência de deficit falhou (OS %s): %s",
                    os.id, e.getMessage());
        }

        out.quantidadeItens = out.itens.size();
        boolean parcialOuFalta = out.quantidadeItensParciais > 0 || out.quantidadeItensSemEstoque > 0;
        out.sucesso = true;
        if (out.quantidadeItens == 0) {
            out.mensagem = "Nenhum item para debitar.";
        } else if (out.quantidadeItensJaDebitados == out.quantidadeItens) {
            out.mensagem = "O kit desta OS já havia sido debitado anteriormente.";
        } else if (!parcialOuFalta) {
            out.mensagem = "Débito do kit FCU concluído com sucesso para todos os produtos.";
        } else if (out.quantidadeItensDebitadosTotal > 0 || out.quantidadeItensParciais > 0) {
            out.mensagem = "Débito parcial: alguns produtos foram baixados; outros ficaram em déficit.";
        } else {
            out.mensagem = "Nenhum produto pôde ser debitado por falta de estoque. Déficits registrados na OS.";
        }
        return out;
    }

    public KitFcuDebitoResultadoDto debitarKitFcuDaOs(Long osId, Long usuarioId, String usuarioNome) {
        KitFcuDebitoResultadoDto out = new KitFcuDebitoResultadoDto();
        if (osId == null) {
            out.sucesso = false;
            out.mensagem = "ID da OS não informado.";
            return out;
        }
        OS os = OS.findById(osId);
        if (os == null) {
            out.sucesso = false;
            out.mensagem = "OS não encontrada.";
            return out;
        }
        return debitarKitFcuComResultado(os, usuarioId, usuarioNome);
    }

    /**
     * Recalcula o déficit do kit FCU com base no estoque atual e sincroniza a tabela
     * {@code os_kit_fcu_deficit} (para o modal e o indicador na listagem).
     */
    public List<KitFcuDeficitItemDto> listarDeficitDaOs(Long osId) {
        if (osId == null) {
            return List.of();
        }
        try {
            OS os = OS.findById(osId);
            if (os == null) {
                return List.of();
            }
            return sincronizarDeficitPersistido(os);
        } catch (Exception e) {
            LOG.warnf(e, "OsEstoqueSaidaAutomacaoService.listarDeficitDaOs (OS %s): %s", osId, e.getMessage());
            return List.of();
        }
    }

    /**
     * IDs com linhas em {@code os_kit_fcu_deficit} — leitura rápida para a listagem (sem recalcular estoque).
     */
    public Set<Long> osIdsComDeficitPersistido(Set<Long> osIds) {
        if (osIds == null || osIds.isEmpty()) {
            return Set.of();
        }
        try {
            @SuppressWarnings("unchecked")
            List<OsKitFcuDeficit> rows =
                    (List<OsKitFcuDeficit>) (List<?>) OsKitFcuDeficit.list("osId in ?1", osIds);
            if (rows == null || rows.isEmpty()) {
                return Set.of();
            }
            return rows.stream()
                    .map(r -> r.osId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
        } catch (Exception e) {
            LOG.warnf(e, "OsEstoqueSaidaAutomacaoService.osIdsComDeficitPersistido: %s", e.getMessage());
            return Set.of();
        }
    }

    /**
     * Subconjunto de IDs de OS que ainda possuem déficit de kit FCU após recalcular
     * contra o estoque disponível atual.
     */
    public Set<Long> filtrarOsIdsComDeficitKitFcu(Set<Long> osIds) {
        if (osIds == null || osIds.isEmpty()) {
            return Set.of();
        }
        try {
            List<OS> oss = OS.find("id in ?1", osIds).list();
            if (oss == null || oss.isEmpty()) {
                return Set.of();
            }
            Set<Long> comDeficit = new java.util.HashSet<>();
            for (OS os : oss) {
                if (os.id == null) {
                    continue;
                }
                List<KitFcuDeficitItemDto> deficits = sincronizarDeficitPersistido(os);
                if (!deficits.isEmpty()) {
                    comDeficit.add(os.id);
                }
            }
            return comDeficit;
        } catch (Exception e) {
            LOG.warnf(e, "OsEstoqueSaidaAutomacaoService.filtrarOsIdsComDeficitKitFcu: %s", e.getMessage());
            return Set.of();
        }
    }

    private List<KitFcuDeficitItemDto> sincronizarDeficitPersistido(OS os) {
        if (os == null || os.id == null) {
            return List.of();
        }
        List<KitFcuDeficitItemDto> deficits = List.of();
        if (os.idFcu != null && os.idFcu > 0) {
            deficits = calcularDeficit(montarKitPorPn(AssociacaoFcu.list(
                    "idFcu = ?1 and isActive = true", os.idFcu.longValue()), true), os.id);
        }
        try {
            deficitWriter.substituirDeficitsDaOs(os, deficits);
            deficitAtualizado.fire(new CapacidadeFilaSyncService.DeficitAtualizado(os.id));
        } catch (Exception e) {
            LOG.warnf(e, "OsEstoqueSaidaAutomacaoService - sync deficit falhou (OS %s): %s",
                    os.id, e.getMessage());
        }
        enriquecerDeficits(deficits);
        return deficits;
    }

    public void debitarTrocasEventuaisPagas(long osPk,
            List<OsSolicitacaoTrocaItem> existing,
            List<OSSolicitacaoTrocaItemDto> incoming,
            Long usuarioId,
            String usuarioNome) {
        if (incoming == null || incoming.isEmpty()) {
            return;
        }
        Map<Long, OsSolicitacaoTrocaItem> oldById = existing == null ? Map.of() : existing.stream()
                .filter(e -> e.id != null)
                .collect(Collectors.toMap(e -> e.id, e -> e, (x, y) -> x));
        Long uid = usuarioId != null ? usuarioId : 0L;
        String unome = usuarioNome != null ? usuarioNome : "Sistema";
        int ni = 0;
        for (OSSolicitacaoTrocaItemDto it : incoming) {
            boolean willPay = Boolean.TRUE.equals(it.pago);
            if (it.id != null) {
                OsSolicitacaoTrocaItem old = oldById.get(it.id);
                if (old != null && !Boolean.TRUE.equals(old.pago) && willPay) {
                    String chave = ORIGEM_TROCAS_EVENTUAL + "|" + osPk + "|L" + it.id;
                    debitarLinhaTroca(osPk, it, chave, uid, unome);
                }
            } else if (willPay) {
                int h = Objects.hash(it.produtoPn, it.quantidade, it.idProduto, it.ordem, ni);
                String chave = ORIGEM_TROCAS_EVENTUAL + "|" + osPk + "|N" + ni + "_" + h;
                debitarLinhaTroca(osPk, it, chave, uid, unome);
            }
            ni++;
        }
    }

    private void debitarLinhaTroca(long osPk, OSSolicitacaoTrocaItemDto it, String chaveLinha, Long uid, String unome) {
        if (it.produtoPn == null || it.produtoPn.isBlank()) {
            // Sem P/N não há como baixar no estoque; apenas registra aviso e segue (não bloqueia o pagamento).
            // A notificação de déficit em OsNotificacaoDeficitTrocaService cobrirá o caso para o Suprimento.
            LOG.warnf("OsEstoqueSaidaAutomacaoService.debitarLinhaTroca - linha sem P/N (OS %s, item id=%s, nome=%s). Pulando baixa de estoque.",
                    osPk, it.id, it.produtoNome);
            return;
        }
        int qtd = it.quantidade != null && it.quantidade > 0 ? it.quantidade.intValue() : 1;
        Integer idProd = it.idProduto != null ? it.idProduto.intValue() : null;
        // IMPORTANTE: modo tolerante (lancarSeFaltar = false). Caso o item esteja no catálogo de
        // produtos mas ainda não tenha entrada no módulo de estoque (item_estoque), a marcação de
        // "pago" pelo Suprimento NÃO pode ser bloqueada — a equipe de equalização do estoque é
        // notificada por OsNotificacaoDeficitTrocaService após o salvamento.
        try {
            estoqueService.consumirPorPartNumberFifo(
                    osPk,
                    it.produtoPn.trim(),
                    BigDecimal.valueOf(qtd),
                    uid,
                    unome,
                    "Troca eventual paga (OS " + osPk + ")",
                    ORIGEM_TROCAS_EVENTUAL,
                    idProd,
                    chaveLinha,
                    false);
        } catch (Exception e) {
            // Defesa adicional: nenhum erro inesperado aqui deve cancelar o save da OS.
            LOG.warnf(e, "OsEstoqueSaidaAutomacaoService.debitarLinhaTroca - falha ao consumir estoque (OS %s, PN %s): %s",
                    osPk, it.produtoPn, e.getMessage());
        }
    }

    /**
     * Calcula o déficit por P/N do kit do FCU comparando a quantidade necessária no
     * cadastro do FCU contra o estoque atualmente disponível. Usado no preview.
     */
    private List<KitFcuDeficitItemDto> calcularDeficitParaFcu(long fcuId) {
        List<AssociacaoFcu> assocs = AssociacaoFcu.list(
                "idFcu = ?1 and isActive = true", fcuId);
        if (assocs == null || assocs.isEmpty()) {
            return List.of();
        }
        return calcularDeficit(montarKitPorPn(assocs, false), null);
    }

    private List<KitFcuDeficitItemDto> calcularDeficit(Map<String, AggKitItem> kitPorPn, Long osId) {
        if (kitPorPn.isEmpty()) {
            return List.of();
        }

        List<ConsultaDisponibilidadeLinhaDto> linhas = new ArrayList<>();
        for (AggKitItem agg : kitPorPn.values()) {
            ConsultaDisponibilidadeLinhaDto l = new ConsultaDisponibilidadeLinhaDto();
            l.partNumber = agg.pn;
            l.quantidade = (double) agg.quantidade;
            linhas.add(l);
        }
        List<DisponibilidadePnResultDto> resultados = estoqueService.consultarDisponibilidadeParaLinhas(linhas);

        Map<String, DisponibilidadePnResultDto> resPorChave = new LinkedHashMap<>();
        for (DisponibilidadePnResultDto r : resultados) {
            if (r.partNumber != null) {
                resPorChave.put(r.partNumber.trim().toLowerCase(Locale.ROOT), r);
            }
        }

        List<KitFcuDeficitItemDto> deficits = new ArrayList<>();
        for (Map.Entry<String, AggKitItem> e : kitPorPn.entrySet()) {
            AggKitItem agg = e.getValue();
            DisponibilidadePnResultDto r = resPorChave.get(e.getKey());
            double baixado = osId == null ? 0 : estoqueService.quantidadeDebitadaPorChaveLinha(
                    ORIGEM_KIT_FCU + "|" + osId + "|P" + agg.idProduto).doubleValue();
            double sol = Math.max(0, agg.quantidade - baixado);
            double disp = r != null ? r.quantidadeDisponivel : 0.0;
            double def = Math.max(0.0, sol - disp);
            if (def > 0.0) {
                deficits.add(new KitFcuDeficitItemDto(
                        agg.idProduto, agg.pn, agg.nome, (int) Math.ceil(sol), disp, def));
            }
        }
        enriquecerDeficits(deficits);
        return deficits;
    }

    /**
     * Agrega as associações por P/N (somando qtd_product). Se {@code estrito} é true, lança quando
     * encontra produto sem P/N (consistente com a lógica original do débito do kit FCU).
     */
    private Map<String, AggKitItem> montarKitPorPn(List<AssociacaoFcu> assocs, boolean estrito) {
        Map<String, AggKitItem> kitPorPn = new LinkedHashMap<>();
        for (AssociacaoFcu a : assocs) {
            if (a.idProduct == null) {
                continue;
            }
            Product p = Product.find("id = ?1", a.idProduct).firstResult();
            if (p == null || p.productpn == null || p.productpn.isBlank()) {
                if (estrito) {
                    throw new IllegalStateException(
                            ApiI18nMessages.encode(
                                    "estoque.error.fcu_assoc_sem_pn", "id", String.valueOf(a.idProduct)));
                }
                continue;
            }
            int q = a.qtdProduct != null && a.qtdProduct > 0 ? a.qtdProduct : 1;
            String pn = p.productpn.trim();
            String chave = pn.toLowerCase(Locale.ROOT);
            AggKitItem agg = kitPorPn.get(chave);
            if (agg == null) {
                agg = new AggKitItem();
                agg.pn = pn;
                agg.idProduto = a.idProduct;
                agg.nome = p.name != null ? p.name : "";
                agg.quantidade = 0;
                kitPorPn.put(chave, agg);
            }
            agg.quantidade += q;
        }
        return kitPorPn;
    }

    private static class AggKitItem {
        String pn;
        String nome;
        Integer idProduto;
        int quantidade;
    }
}
