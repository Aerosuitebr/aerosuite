package com.aerosuite.integration;

import com.aerosuite.domain.Fornecedor;
import com.aerosuite.domain.Invoice;
import com.aerosuite.domain.InvoiceItem;
import com.aerosuite.domain.ItemEstoque;
import com.aerosuite.domain.MovimentacaoEstoque;
import com.aerosuite.dto.RecebimentoInvoiceDto;
import com.aerosuite.dto.RecebimentoInvoiceDto.Linha;
import com.aerosuite.service.EstoqueService;
import io.quarkus.test.TestTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@QuarkusTest
class RecebimentoInvoiceIT {
    @Inject EstoqueService estoque;

    @Test
    @TestTransaction
    void verificaSaldoAntesDeGravarERepeticaoNaoDuplicaEntrada() {
        Fornecedor fornecedor = new Fornecedor();
        fornecedor.codigo = "RECEBIMENTO-IT";
        fornecedor.razaoSocial = "Fornecedor Recebimento IT";
        fornecedor.aslStatus = "APROVADO";
        fornecedor.persist();

        Invoice invoice = new Invoice();
        invoice.numeroInvoice = "RECEBIMENTO-IT";
        invoice.fornecedor = fornecedor;
        invoice.dataEmissao = LocalDate.now();
        invoice.persist();
        InvoiceItem item = new InvoiceItem();
        item.invoice = invoice;
        item.linha = 1;
        item.partNumber = "PN-IT";
        item.quantidade = new BigDecimal("3");
        item.persist();
        Invoice.getEntityManager().flush();
        Invoice.getEntityManager().clear();

        var excesso = pedido(new Linha("pn-it", new BigDecimal("2"), 1, null, null),
                new Linha("PN-IT", new BigDecimal("2"), 1, null, null));
        var rejeitado = estoque.receberInvoice(invoice.id, excesso, 42L, "Operador IT");
        assertEquals(0, rejeitado.registradas());
        assertTrue(rejeitado.revisao().stream().allMatch(linha -> linha.problemas().contains("excess")));
        assertEquals(0, ItemEstoque.count("invoice.id", invoice.id));

        var parcial = pedido(new Linha(" pn-it ", BigDecimal.ONE, null, "SERIE-1", "A-01"));
        assertTrue(estoque.revisarRecebimentoInvoice(invoice.id, parcial).getFirst().problemas().isEmpty());
        assertEquals(1, estoque.receberInvoice(invoice.id, parcial, 42L, "Operador IT").registradas());
        assertEquals(1, estoque.receberInvoice(invoice.id, parcial, 42L, "Operador IT").registradas());
        assertEquals(1, ItemEstoque.count("invoice.id", invoice.id));
        assertEquals(1, MovimentacaoEstoque.count("invoiceId", invoice.id));
        InvoiceItem atualizado = InvoiceItem.findById(item.id);
        assertEquals(0, atualizado.quantidadePendente.compareTo(new BigDecimal("2")));
        assertEquals(InvoiceItem.StatusItem.PARCIAL, atualizado.status);

        var repetido = pedido(new Linha("PN-IT", BigDecimal.ONE, 1, "serie-1", null));
        assertTrue(estoque.revisarRecebimentoInvoice(invoice.id, repetido).getFirst().problemas()
                .contains("serialDuplicate"));
    }

    private static RecebimentoInvoiceDto pedido(Linha... linhas) {
        return new RecebimentoInvoiceDto(UUID.randomUUID(), List.of(linhas));
    }
}
