package com.aerosuite.service;

import com.aerosuite.domain.OS;
import com.aerosuite.domain.ServicoComplementar;
import com.aerosuite.domain.Usuario;
import com.aerosuite.dto.ServicoComplementarOsDto;
import com.aerosuite.model.Perfil;
import com.aerosuite.security.JwtTokenService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.TestTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.ws.rs.BadRequestException;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.Map;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class OsServicosComplementaresTest {
    @Inject EntityManager em;
    @Inject JwtTokenService tokens;

    @Test
    void cadastraPelaApiComIdentificadorGeradoPelaColuna() {
        assertEquals("YES", em.createNativeQuery("""
                SELECT is_identity FROM information_schema.columns
                WHERE table_name = 'servico_complementar' AND column_name = 'id'
                """).getSingleResult());

        String token = QuarkusTransaction.requiringNew().call(() -> {
            var perfil = new Perfil("Administrador para teste de cadastro", null, "ADMIN");
            em.persist(perfil);
            var usuario = new Usuario();
            usuario.nome = "Administrador para teste de cadastro";
            usuario.email = "servicos-complementares-api@example.test";
            usuario.perfil = perfil;
            usuario.persist();
            return tokens.mintInternalToken(usuario);
        });

        given().auth().oauth2(token).contentType("application/json")
                .body(Map.of("nome", "Limpeza técnica via API", "descricao", "Após desmontagem", "ativo", true))
                .post("/api/servicos-complementares").then().statusCode(200)
                .body("id", notNullValue(), "nome", is("Limpeza técnica via API"),
                        "ativo", is(true), "criadoEm", notNullValue(), "atualizadoEm", notNullValue());
    }

    @Test
    @TestTransaction
    void persisteSelecaoEObservacaoEPreservaNomeDepoisDaInativacao() {
        var servico = new ServicoComplementar();
        servico.nome = "Serviço complementar de teste";
        servico.persist();

        var os = new OS();
        os.idOs = 999_122;
        OsServicosComplementares.aplicar(os, selecao(servico.id, "  Verificar o alojamento.  "));
        os.persist();
        Long osId = os.id;
        Long servicoId = servico.id;
        servico.ativo = false;
        servico.nome = "Limpeza atualizada";
        em.flush();
        em.clear();

        OS salvo = OS.findById(osId);
        assertEquals(new ServicoComplementarOsDto(servicoId, "Serviço complementar de teste", "Verificar o alojamento."),
                salvo.servicosComplementares[0]);
        assertThrows(BadRequestException.class,
                () -> OsServicosComplementares.aplicar(new OS(), selecao(servicoId, null)));
        var atendimento = LocalDateTime.of(2026, 12, 9, 10, 0);
        salvo.servicosComplementares = new ServicoComplementarOsDto[] {
                new ServicoComplementarOsDto(servicoId, "Serviço complementar de teste", "Verificar o alojamento.", 7, "Mecânico", atendimento)
        };
        OsServicosComplementares.aplicar(salvo, selecao(servicoId, "Nova observação."));
        em.flush();
        em.clear();
        OS atendida = OS.findById(osId);
        assertEquals(atendimento, atendida.servicosComplementares[0].concluidoEm());
        assertEquals("Mecânico", atendida.servicosComplementares[0].concluidoPorNome());
        assertEquals("Nova observação.", atendida.servicosComplementares[0].observacao());
        OS pendente = new OS();
        pendente.servicosComplementares = new ServicoComplementarOsDto[] { new ServicoComplementarOsDto(1L, "Pendente", null) };
        assertThrows(BadRequestException.class, () -> OsServicosComplementares.exigirAtendidos(pendente));
        assertDoesNotThrow(() -> OsServicosComplementares.exigirAtendidos(atendida));
        OsServicosComplementares.aplicar(atendida, null);
        assertEquals("Nova observação.", atendida.servicosComplementares[0].observacao());

        OsServicosComplementares.aplicar(atendida, new ServicoComplementarOsDto[0]);
        em.flush();
        em.clear();
        OS semSelecao = OS.findById(osId);
        assertEquals(0, semSelecao.servicosComplementares.length);
    }

    private ServicoComplementarOsDto[] selecao(Long id, String observacao) {
        return new ServicoComplementarOsDto[] { new ServicoComplementarOsDto(id, null, observacao) };
    }
}
