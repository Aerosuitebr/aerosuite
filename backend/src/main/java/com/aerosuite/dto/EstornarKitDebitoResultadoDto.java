package com.aerosuite.dto;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

public class EstornarKitDebitoResultadoDto {
    public boolean sucesso;
    public String mensagem;
    public Long osId;
    public Integer fcuId;
    public Long auditoriaId;
    public int quantidadeItensEstornados;
    public BigDecimal quantidadeTotalEstornada;
    public List<KitDebitoGrupoItemDto> itens = new ArrayList<>();
}