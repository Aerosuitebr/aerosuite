package com.aerosuite.service;

import com.aerosuite.domain.OS;
import com.aerosuite.domain.ServicoComplementar;
import com.aerosuite.dto.ServicoComplementarOsDto;
import jakarta.ws.rs.BadRequestException;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;

final class OsServicosComplementares {
    private OsServicosComplementares() {}

    static void aplicar(OS os, ServicoComplementarOsDto[] selecao) {
        if (selecao == null) return;

        var anteriores = new HashMap<Long, ServicoComplementarOsDto>();
        if (os.servicosComplementares != null) {
            for (var item : os.servicosComplementares) {
                if (item != null && item.servicoId() != null) anteriores.put(item.servicoId(), item);
            }
        }

        var ids = new HashSet<Long>();
        for (var item : selecao) {
            if (item == null || item.servicoId() == null || !ids.add(item.servicoId())) {
                throw new BadRequestException("Selecione cada serviço complementar apenas uma vez.");
            }
        }

        var nomesNovos = new HashMap<Long, String>();
        ids.removeAll(anteriores.keySet());
        if (!ids.isEmpty()) {
            for (ServicoComplementar servico : ServicoComplementar.<ServicoComplementar>list("ativo = true and id in ?1", ids)) {
                nomesNovos.put(servico.id, servico.nome);
            }
        }

        os.servicosComplementares = Arrays.stream(selecao).map(item -> {
            ServicoComplementarOsDto anterior = anteriores.get(item.servicoId());
            String nome = anterior != null ? anterior.nome() : nomesNovos.get(item.servicoId());
            if (nome == null) {
                throw new BadRequestException("Um dos serviços complementares selecionados está indisponível.");
            }
            String observacao = item.observacao() == null ? "" : item.observacao().strip();
            if (observacao.length() > 1000) {
                throw new BadRequestException("Limite a observação do serviço complementar a 1000 caracteres.");
            }
            String texto = observacao.isEmpty() ? null : observacao;
            if (anterior == null) return new ServicoComplementarOsDto(item.servicoId(), nome, texto);
            return new ServicoComplementarOsDto(item.servicoId(), nome, texto,
                    anterior.concluidoPorId(), anterior.concluidoPorNome(), anterior.concluidoEm());
        }).toArray(ServicoComplementarOsDto[]::new);
    }

    static ServicoComplementarOsDto[] atender(ServicoComplementarOsDto[] atuais, Long servicoId, boolean concluido,
            Integer usuarioId, String usuarioNome, LocalDateTime agora) {
        if (atuais == null || servicoId == null) throw new BadRequestException("Serviço complementar inválido.");
        var copia = atuais.clone();
        for (int i = 0; i < copia.length; i++) {
            ServicoComplementarOsDto item = copia[i];
            if (item == null || !servicoId.equals(item.servicoId())) continue;
            if (concluido == (item.concluidoEm() != null)) return atuais;
            copia[i] = new ServicoComplementarOsDto(item.servicoId(), item.nome(), item.observacao(),
                    concluido ? usuarioId : null, concluido ? usuarioNome : null, concluido ? agora : null);
            return copia;
        }
        throw new BadRequestException("Serviço complementar inválido.");
    }

    public static void exigirAtendidos(OS os) {
        if (os == null || os.servicosComplementares == null) return;
        long pendentes = Arrays.stream(os.servicosComplementares).filter(item -> item == null || item.concluidoEm() == null).count();
        if (pendentes > 0) {
            throw new BadRequestException("Conclua os serviços complementares da OS. Serviços pendentes: " + pendentes + ".");
        }
    }
}
