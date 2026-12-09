package com.aerosuite.service;

import com.aerosuite.domain.Fabricante;
import com.aerosuite.domain.ItemInspecao;
import com.aerosuite.domain.OS;
import com.aerosuite.domain.Usuario;
import com.aerosuite.dto.TipoServicoDto;
import com.aerosuite.model.Funcionalidade;
import com.aerosuite.model.Perfil;
import com.aerosuite.security.JwtTokenService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.TestTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertNull;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;

@QuarkusTest
class OsChecklistPersistenciaIT {
    @Inject TipoServicoService tipos;
    @Inject EntityManager em;
    @Inject JwtTokenService tokens;

    @Test
    void marcaChecklistComoMecanicoEReabreOsComProgressoPersistido() {
        record Cenario(String token, Long osId, Integer mecanicoId) {}
        Cenario cenario = QuarkusTransaction.requiringNew().call(() -> {
            Funcionalidade ordens = em.createQuery("from Funcionalidade where codigo = :codigo", Funcionalidade.class)
                    .setParameter("codigo", "ORDEM_SERVICO").getResultStream().findFirst().orElseGet(() -> {
                        var funcionalidade = new Funcionalidade("Ordem de serviço", null, "ORDEM_SERVICO", null, "/os", 1);
                        funcionalidade.setSecao("Oficina");
                        em.persist(funcionalidade);
                        return funcionalidade;
                    });
            var perfil = new Perfil("Mecânico para teste", null, "MECANICO");
            perfil.setFuncionalidades(Set.of(ordens));
            em.persist(perfil);
            var mecanico = new Usuario();
            mecanico.nome = "Mecânico para teste";
            mecanico.email = "checklist-mecanico@example.test";
            mecanico.perfil = perfil;
            mecanico.persist();

            OS os = new OS();
            os.idOs = 999_002;
            os.dtAbertura = LocalDate.of(2026, 12, 7);
            os.isActive = true;
            os.mecanicoResponsavelId = mecanico.id;
            os.statusExecucao = "EM_ANDAMENTO";
            os.checklistInspecao = new ItemInspecao[] {
                    new ItemInspecao("a", ItemInspecao.Categoria.INSPECAO, "Serviço", null, null, null),
                    new ItemInspecao("b", ItemInspecao.Categoria.BOLETIM, "Boletim", null, null, null),
                    new ItemInspecao("c", ItemInspecao.Categoria.DIRETRIZ, "Diretriz", null, null, null)
            };
            os.persist();
            return new Cenario(tokens.mintInternalToken(mecanico), os.id, mecanico.id);
        });

        String endpoint = "/api/os/" + cenario.osId();
        for (String itemId : new String[]{"a", "b"}) {
            given().auth().oauth2(cenario.token()).contentType("application/json")
                    .body(java.util.Map.of("itemId", itemId, "concluido", true))
                    .put(endpoint + "/checklist-inspecao").then().statusCode(200)
                    .body("checklistInspecao.find { it.id == '" + itemId + "' }.concluidoEm", notNullValue());
        }
        given().auth().oauth2(cenario.token()).get(endpoint).then().statusCode(200)
                .body("checklistInspecao.size()", is(3))
                .body("checklistInspecao.findAll { it.concluidoEm != null }.id", is(java.util.List.of("a", "b")))
                .body("checklistInspecao[0].concluidoPorId", is(cenario.mecanicoId()))
                .body("checklistInspecao[1].concluidoPorId", is(cenario.mecanicoId()));
    }

    @Test
    void deleteHttpInativaTipoMesmoQuandoRepetido() {
        String token = QuarkusTransaction.requiringNew().call(() -> {
            var perfil = new Perfil("Administrador para teste", null, "ADMIN");
            em.persist(perfil);
            var usuario = new Usuario();
            usuario.nome = "Administrador para teste";
            usuario.email = "checklist-delete@example.test";
            usuario.perfil = perfil;
            usuario.persist();
            return tokens.mintInternalToken(usuario);
        });
        String endpoint = "/api/tipos-servico";
        int id = given().auth().oauth2(token).contentType("application/json")
                .body("{\"nome\":\"Tipo para inativar\"}")
                .post(endpoint).then().statusCode(201).extract().path("id");
        for (int tentativa = 0; tentativa < 2; tentativa++) {
            given().auth().oauth2(token).delete(endpoint + "/" + id)
                    .then().statusCode(200).body("isActive", is(false));
        }
        given().auth().oauth2(token).queryParam("isActive", true).queryParam("q", "Tipo para inativar")
                .get(endpoint).then().statusCode(200).body("totalElements", is(0));
    }

    @Test
    @TestTransaction
    void cadastraTipoSemChecklistELiberaConclusaoDaOs() {
        TipoServicoDto salvo = tipos.create(new TipoServicoDto(null, "Serviço sem checklist", true,
                null, new ItemInspecao[0], null));
        em.flush();
        em.clear();

        assertNull(tipos.getById(salvo.id()).checklistObrigatorio());
        OS os = new OS();
        OsChecklistInspecao.selecionar(os, salvo.id());
        assertEquals(0, os.checklistInspecao.length);
        assertDoesNotThrow(() -> OsChecklistInspecao.exigirConcluido(os));
    }

    @Test
    @TestTransaction
    void cadastraELeChecklistDoTipoDeServico() {
        Fabricante fabricante = new Fabricante();
        fabricante.nome = "Fabricante para teste de checklist";
        fabricante.persist();
        Integer fabricanteId = fabricante.id;

        var item = new ItemInspecao(null, ItemInspecao.Categoria.BOLETIM, "Referência do boletim", null, null, null);
        TipoServicoDto salvo = tipos.create(new TipoServicoDto(null, "Inspeção para teste de checklist", true,
                fabricante.id, new ItemInspecao[]{item}, null));
        em.flush();
        em.clear();

        TipoServicoDto recarregado = tipos.getById(salvo.id());
        ItemInspecao doCatalogo = recarregado.checklistObrigatorio()[0];
        assertEquals(item.descricao(), doCatalogo.descricao());
        assertEquals(item.categoria(), doCatalogo.categoria());

        OS os = new OS();
        os.idOs = 999_001;
        os.idFabricante = fabricanteId;
        OsChecklistInspecao.selecionar(os, salvo.id());
        os.persist();
        Long osId = os.id;
        em.flush();
        em.clear();

        OS osRecarregada = OS.findById(osId);
        assertEquals(doCatalogo, osRecarregada.checklistInspecao[0]);

        LocalDateTime concluidoEm = LocalDateTime.of(2026, 12, 7, 10, 0);
        var marcado = new ItemInspecao(doCatalogo.id(), doCatalogo.categoria(), doCatalogo.descricao(),
                42, "Mecânico", concluidoEm);
        osRecarregada.checklistInspecao = new ItemInspecao[]{marcado};
        em.flush();
        em.clear();

        assertEquals(marcado, OS.<OS>findById(osId).checklistInspecao[0]);

        tipos.update(salvo.id(), new TipoServicoDto(null, null, null, null, new ItemInspecao[0], null));
        em.flush();
        em.clear();
        assertNull(tipos.getById(salvo.id()).checklistObrigatorio());
        assertEquals(marcado, OS.<OS>findById(osId).checklistInspecao[0]);
        OS nova = new OS();
        nova.idFabricante = fabricanteId;
        OsChecklistInspecao.selecionar(nova, salvo.id());
        assertEquals(0, nova.checklistInspecao.length);
    }
}
