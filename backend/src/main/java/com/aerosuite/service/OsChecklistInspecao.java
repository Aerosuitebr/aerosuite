package com.aerosuite.service;

import com.aerosuite.domain.ItemInspecao;
import com.aerosuite.domain.OS;
import com.aerosuite.domain.TipoServico;
import jakarta.ws.rs.BadRequestException;
import java.util.Arrays;
import java.util.Objects;

public final class OsChecklistInspecao {
    private OsChecklistInspecao() {}

    public static void selecionar(OS os, Integer tipoId) {
        if (tipoId == null) return;
        if (Objects.equals(tipoId, os.tipoServicoCatalogoId)) {
            TipoServico tipo = TipoServico.buscarVisivel(tipoId, false);
            validarFabricante(os, tipo);
            if (tipo != null) os.tipoServico = tipo.nome;
            return;
        }
        TipoServico tipo = TipoServico.buscarVisivel(tipoId, true);
        if (tipo == null) throw new BadRequestException("Tipo de serviço inválido.");
        validarFabricante(os, tipo);
        boolean encerrada = os.execucaoFinalizadaEm != null;
        boolean checklistEmUso = os.checklistInspecao != null && os.checklistInspecao.length > 0 &&
                (os.execucaoIniciadaEm != null || Arrays.stream(os.checklistInspecao).anyMatch(item -> item.concluidoEm() != null));
        if (encerrada || checklistEmUso) {
            throw new BadRequestException("A inspeção já tem execução registrada. O tipo de serviço não pode ser trocado.");
        }
        os.tipoServicoCatalogoId = tipo.id;
        os.tipoServico = tipo.nome;
        os.checklistInspecao = tipo.checklistObrigatorio == null ? new ItemInspecao[0] : tipo.checklistObrigatorio.clone();
    }

    private static void validarFabricante(OS os, TipoServico tipo) {
        if (tipo != null && tipo.fabricanteId != null && !Objects.equals(tipo.fabricanteId, os.idFabricante)) {
            throw new BadRequestException("O tipo de serviço deve corresponder ao fabricante da OS.");
        }
    }

    public static void exigirConcluido(OS os) {
        if (os.checklistInspecao == null) return;
        long pendentes = Arrays.stream(os.checklistInspecao).filter(item -> item.concluidoEm() == null).count();
        if (pendentes > 0) {
            throw new BadRequestException("Conclua os itens obrigatórios do checklist da inspeção. Itens pendentes: " + pendentes + ".");
        }
    }
}
