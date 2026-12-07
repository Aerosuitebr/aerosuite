package com.aerosuite.service;

import com.aerosuite.domain.ItemInspecao;
import com.aerosuite.domain.OS;
import jakarta.ws.rs.BadRequestException;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static com.aerosuite.domain.ItemInspecao.Categoria.BOLETIM;
import static com.aerosuite.domain.ItemInspecao.Categoria.DIRETRIZ;
import static com.aerosuite.domain.ItemInspecao.Categoria.INSPECAO;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class OsChecklistInspecaoTest {
    @Test
    void somenteLiberaConclusaoComTodosOsItensMarcados() {
        OS os = new OS();
        var concluidoEm = LocalDateTime.of(2026, 12, 7, 10, 0);
        os.checklistInspecao = new ItemInspecao[] {
                new ItemInspecao("1", INSPECAO, "Inspeção", 42, "Mecânico", concluidoEm),
                new ItemInspecao("2", BOLETIM, "Boletim", 42, "Mecânico", concluidoEm),
                new ItemInspecao("3", DIRETRIZ, "Diretriz", null, null, null)
        };
        assertThrows(BadRequestException.class, () -> OsChecklistInspecao.exigirConcluido(os));

        os.checklistInspecao[2] = new ItemInspecao("3", DIRETRIZ, "Diretriz", 42, "Mecânico", concluidoEm);
        assertDoesNotThrow(() -> OsChecklistInspecao.exigirConcluido(os));
    }

    @Test
    void osSemChecklistContinuaNoFluxoExistente() {
        OS os = new OS();
        assertDoesNotThrow(() -> OsChecklistInspecao.exigirConcluido(os));
        os.checklistInspecao = new ItemInspecao[0];
        assertDoesNotThrow(() -> OsChecklistInspecao.exigirConcluido(os));
    }
}
