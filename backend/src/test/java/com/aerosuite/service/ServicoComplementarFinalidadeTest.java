package com.aerosuite.service;

import com.aerosuite.domain.Usuario;
import com.aerosuite.model.Perfil;
import com.aerosuite.security.JwtTokenService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

@QuarkusTest
class ServicoComplementarFinalidadeTest {
    @Inject EntityManager em;
    @Inject JwtTokenService tokens;

    @Test
    void criaFinalidadeEUsaSeuIdentificadorNoCadastroDoServico() {
        String token = QuarkusTransaction.requiringNew().call(() -> {
            var perfil = new Perfil("Administrador de finalidades", null, "ADMIN");
            em.persist(perfil);
            var usuario = new Usuario();
            usuario.nome = "Administrador de finalidades";
            usuario.email = "finalidades-complementares-api@example.test";
            usuario.perfil = perfil;
            usuario.persist();
            return tokens.mintInternalToken(usuario);
        });

        String finalidade = given().auth().oauth2(token).contentType("application/json")
                .body(Map.of("nome", "  Preservação   especial  "))
                .post("/api/servicos-complementares/finalidades").then().statusCode(200)
                .body("nome", is("Preservação especial")).extract().path("id");

        given().auth().oauth2(token).get("/api/servicos-complementares/finalidades")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.nome".formatted(finalidade), is("Preservação especial"));

        given().auth().oauth2(token).contentType("application/json")
                .body(Map.of("nome", "preservação especial"))
                .post("/api/servicos-complementares/finalidades").then().statusCode(409);

        given().auth().oauth2(token).contentType("application/json")
                .body(Map.of("nome", "Proteção para armazenagem", "ativo", true, "finalidade", finalidade))
                .post("/api/servicos-complementares").then().statusCode(200)
                .body("finalidade", is(finalidade));

        given().auth().oauth2(token).contentType("application/json")
                .body(Map.of("nome", "Tipo do catálogo", "descricao", "Descrição do teste"))
                .post("/api/tipos-servico").then().statusCode(201)
                .body("descricao", is("Descrição do teste"));

        given().auth().oauth2(token).queryParam("q", "Tipo do catálogo").queryParam("comChecklist", false)
                .get("/api/tipos-servico/catalogo").then().log().ifValidationFails().statusCode(200)
                .body("totalElements", is(1), "items[0].tipo.descricao", is("Descrição do teste"),
                        "items[0].quantidadeOs", is(0));
    }
}
