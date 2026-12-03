package com.aerosuite.dto;

import java.util.ArrayList;
import java.util.List;

/**
 * Resultado da baixa automática do kit FCU para uma OS.
 */
public class KitFcuDebitoResultadoDto {
    public Long osId;
    public Integer fcuId;
    public boolean sucesso;
    public String mensagem;
    public int quantidadeItens;
    public int quantidadeItensDebitadosTotal;
    public int quantidadeItensParciais;
    public int quantidadeItensSemEstoque;
    public int quantidadeItensJaDebitados;
    public List<KitFcuDebitoItemDto> itens = new ArrayList<>();

    public KitFcuDebitoResultadoDto() {}
}
