package com.aerosuite.integration;

import com.aerosuite.domain.Fabricante;
import com.aerosuite.domain.Product;
import com.aerosuite.service.ProductService;
import com.aerosuite.service.ProductService.ImportRow;
import io.quarkus.test.TestTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class ProductImportIT {
    @Inject ProductService service;

    @Test
    @TestTransaction
    void reviewsBeforeWritingAndPreventsDuplicateImports() {
        Fabricante manufacturer = new Fabricante();
        manufacturer.nome = "Fabricante Importação Teste";
        manufacturer.persist();
        var first = new ImportRow("IMPORT-001", "Arruela de teste", " fabricante importação teste ");
        var second = new ImportRow("IMPORT-002", "Anel de teste", manufacturer.nome);
        var incomplete = new ImportRow("IMPORT-003", "", "Fabricante ausente");

        var preview = service.reviewImport(List.of(first, incomplete,
                new ImportRow("import-001", "Outra descrição", manufacturer.nome)));
        assertEquals(List.of("duplicateFile"), preview.get(0).issues());
        assertEquals(List.of("missingDescription", "unknownManufacturer"), preview.get(1).issues());
        assertEquals(List.of("duplicateFile"), preview.get(2).issues());
        assertEquals(0, Product.count("productpn in ?1", List.of(first.pn(), second.pn())));

        var rejected = service.importProducts(List.of(first, incomplete));
        assertFalse(rejected.get(1).issues().isEmpty());
        assertEquals(0, Product.count("productpn", first.pn()));

        var created = service.importProducts(List.of(first, second));
        assertTrue(created.stream().allMatch(row -> row.issues().isEmpty()));
        Product stored = Product.find("productpn", first.pn()).firstResult();
        assertEquals(manufacturer.id, stored.idFabricante);
        assertEquals(first.description(), stored.description);
        assertEquals(0, stored.quantity);
        assertEquals(List.of("duplicateCatalog"), service.importProducts(List.of(first)).get(0).issues());
        assertEquals(2, Product.count("productpn in ?1", List.of(first.pn(), second.pn())));
    }
}
